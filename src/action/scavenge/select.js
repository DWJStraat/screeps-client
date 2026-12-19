import { getAvailableEnergy, getReservedIds, isBlockedByHostileRampart, needsPrimaryEnergy, hasNeedyWorkers } from './query';

function getReceiverLinksWithEnergy(room, minAmount) {
    const sources = room.find(FIND_SOURCES);
    return room.find(FIND_MY_STRUCTURES, {
        filter: (s) =>
            s.structureType === STRUCTURE_LINK &&
            (s.store[RESOURCE_ENERGY] || 0) >= minAmount &&
            !sources.some((src) => s.pos.inRangeTo(src, 2))
    });
}

const ScavengeSelect = {
    validateExistingTarget(creep, target, context, reserve) {
        if (!target) return null;

        const isCarrier = creep.memory.role === 'carrier';
        const isContainer = target.structureType === STRUCTURE_CONTAINER;
        const isStorage = target.structureType === STRUCTURE_STORAGE;
        const isLink = target.structureType === STRUCTURE_LINK;
        const isCreepTarget = target instanceof Creep;
        const isValidMiner = isCreepTarget && target.memory.role === 'static_miner';
        const targetEnergy = getAvailableEnergy(target);
        const targetDistance = Math.max(1, creep.pos.getRangeTo(target));
        const reservedIds = getReservedIds(creep.id, reserve);

        // If any receiver link has energy, cancel trips to miners or source containers
        const receiverLinks = getReceiverLinksWithEnergy(creep.room, 1);
        const sources = creep.room.find(FIND_SOURCES);
        const isMineTarget =
            isValidMiner ||
            (isContainer && sources.some((src) => target.pos.inRangeTo(src, 2))) ||
            (target instanceof Resource && sources.some((src) => target.pos.inRangeTo(src, 2)));

        if (!isLink && receiverLinks.length > 0 && isMineTarget) {
            delete creep.memory.scavengeId;
            return null;
        }

        const hasBetterLooseTarget =
            !isContainer &&
            !isStorage &&
            !isLink &&
            !isCreepTarget &&
            context.looseCandidates.some((candidate) => {
                if (
                    candidate.id === target.id ||
                    (reserve && reservedIds.has(candidate.id)) ||
                    isBlockedByHostileRampart(candidate)
                ) {
                    return false;
                }

                const energy = getAvailableEnergy(candidate);
                const distance = Math.max(1, creep.pos.getRangeTo(candidate));
                return energy > targetEnergy || (energy === targetEnergy && distance < targetDistance);
            });

        const invalid =
            targetEnergy === 0 ||
            (!isCarrier && (isContainer || isStorage || isCreepTarget)) ||
            (isCreepTarget && !isValidMiner) ||
            (isValidMiner && (context.looseCandidates.length > 0 || context.sourceContainers.length > 0)) ||
            ((isContainer || isStorage) && context.looseCandidates.length > 0) ||
            hasBetterLooseTarget;

        if (invalid) {
            delete creep.memory.scavengeId;
            return null;
        }

        return target;
    },

    scoreBestCandidate(creep, pool, minAmount, reservedIds, reserve) {
        let best = null;
        let bestEnergy = -1;
        let bestDistance = Infinity;

        for (const candidate of pool) {
            if (reserve && reservedIds.has(candidate.id)) {
                continue;
            }

            const totalEnergy = getAvailableEnergy(candidate);
            if (totalEnergy < minAmount) {
                continue;
            }

            if (isBlockedByHostileRampart(candidate)) {
                continue;
            }

            const distance = Math.max(1, creep.pos.getRangeTo(candidate));
            if (totalEnergy > bestEnergy || (totalEnergy === bestEnergy && distance < bestDistance)) {
                bestEnergy = totalEnergy;
                bestDistance = distance;
                best = candidate;
            }
        }

        return best;
    },

    pickNewTarget(creep, minAmount, reserve, context) {
        const isCarrier = creep.memory.role === 'carrier';
        const reservedIds = getReservedIds(creep.id, reserve);

        // Priority 0: Receiver links (never walk to miners/mines when a link has energy)
        const receiverLinks = getReceiverLinksWithEnergy(creep.room, minAmount);
        let target = this.scoreBestCandidate(creep, receiverLinks, minAmount, reservedIds, reserve);
        if (!target && receiverLinks.length > 0) {
            // Even if reserved by another creep, share the receiver link instead of walking to a miner
            target = this.scoreBestCandidate(creep, receiverLinks, minAmount, new Set(), false);
        }

        // Priority 1: Loose dropped energy, tombstones, and ruins (skip mine-adjacent drops if any link has energy)
        if (!target) {
            const anyLinkHasEnergy = creep.room.find(FIND_MY_STRUCTURES, {
                filter: (s) => s.structureType === STRUCTURE_LINK && (s.store[RESOURCE_ENERGY] || 0) > 0
            }).length > 0;

            const sources = anyLinkHasEnergy ? creep.room.find(FIND_SOURCES) : [];
            const filteredLoose = anyLinkHasEnergy
                ? context.looseCandidates.filter((c) => !sources.some((src) => c.pos.inRangeTo(src, 2)))
                : context.looseCandidates;

            target = this.scoreBestCandidate(creep, filteredLoose, minAmount, reservedIds, reserve);
        }

        // Priority 2: Source containers (carriers only, and only when no link has energy)
        const anyLinkHasEnergy = creep.room.find(FIND_MY_STRUCTURES, {
            filter: (s) => s.structureType === STRUCTURE_LINK && (s.store[RESOURCE_ENERGY] || 0) > 0
        }).length > 0;

        if (!target && isCarrier && !anyLinkHasEnergy && context.sourceContainers.length > 0) {
            target = this.scoreBestCandidate(creep, context.sourceContainers, minAmount, reservedIds, reserve);
        }

        // Priority 3: Static miners holding energy (carriers only, and only when no link has energy)
        if (!target && isCarrier && !anyLinkHasEnergy && context.loadedMiners.length > 0) {
            const availableMiners = context.loadedMiners.filter((m) => !reserve || !reservedIds.has(m.id));
            if (availableMiners.length > 0) {
                availableMiners.sort((a, b) => {
                    const energyDiff = b.store[RESOURCE_ENERGY] - a.store[RESOURCE_ENERGY];
                    if (energyDiff !== 0) {
                        return energyDiff;
                    }
                    return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
                });
                target = availableMiners.at(0);
            }
        }

        // Priority 4: Storage & Buffer containers when sources have run out (or primary structures need energy)
        if (!target && isCarrier) {
            const room = creep.room;
            const sourcesDepleted = room.find(FIND_SOURCES_ACTIVE).length === 0;
            const primaryNeeded = needsPrimaryEnergy(room);
            const workersNeedy = hasNeedyWorkers(room);

            if ((sourcesDepleted && (primaryNeeded || workersNeedy)) || primaryNeeded) {
                const storagePool = [];
                if (room.storage && room.storage.store[RESOURCE_ENERGY] >= minAmount) {
                    storagePool.push(room.storage);
                }
                storagePool.push(...context.bufferContainers);

                if (storagePool.length > 0) {
                    if (storagePool.at(0).structureType === STRUCTURE_STORAGE) {
                        target = storagePool.at(0);
                    } else {
                        target = this.scoreBestCandidate(creep, storagePool, minAmount, reservedIds, reserve);
                    }
                }
            }
        }

        if (target) {
            creep.memory.scavengeId = target.id;
        }

        return target;
    }
};

export default ScavengeSelect;
