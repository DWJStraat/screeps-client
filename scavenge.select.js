const query = require('./scavenge.query');

const ScavengeSelect = {
    validateExistingTarget(creep, target, context) {
        if (!target) return null;

        const isCarrier = creep.memory.role === 'carrier';
        const isContainer = target.structureType === STRUCTURE_CONTAINER;
        const isStorage = target.structureType === STRUCTURE_STORAGE;
        const isCreepTarget = target instanceof Creep;
        const isValidMiner = isCreepTarget && target.memory.role === 'static_miner';

        const invalid =
            query.getAvailableEnergy(target) === 0 ||
            (!isCarrier && (isContainer || isStorage || isCreepTarget)) ||
            (isCreepTarget && !isValidMiner) ||
            (isValidMiner && (context.looseCandidates.length > 0 || context.sourceContainers.length > 0)) ||
            ((isContainer || isStorage) && context.looseCandidates.length > 0);

        if (invalid) {
            delete creep.memory.scavengeId;
            return null;
        }

        return target;
    },

    scoreBestCandidate(creep, pool, minAmount, reservedIds, reserve) {
        let best = null;
        let bestScore = -1;

        for (const candidate of pool) {
            if (reserve && reservedIds.has(candidate.id)) {
                continue;
            }

            const totalEnergy = query.getAvailableEnergy(candidate);
            if (totalEnergy < minAmount) {
                continue;
            }

            if (query.isBlockedByHostileRampart(candidate)) {
                continue;
            }

            const distance = Math.max(1, creep.pos.getRangeTo(candidate));
            const score = totalEnergy / distance;

            if (score > bestScore) {
                bestScore = score;
                best = candidate;
            }
        }

        return best;
    },

    pickNewTarget(creep, minAmount, reserve, context) {
        const isCarrier = creep.memory.role === 'carrier';
        const reservedIds = query.getReservedIds(creep.id, reserve);

        // Priority 1: Loose dropped energy, tombstones, and ruins
        let target = this.scoreBestCandidate(creep, context.looseCandidates, minAmount, reservedIds, reserve);

        // Priority 2: Source containers (carriers only)
        if (!target && isCarrier && context.sourceContainers.length > 0) {
            target = this.scoreBestCandidate(creep, context.sourceContainers, minAmount, reservedIds, reserve);
        }

        // Priority 3: Static miners holding energy (most energy first, carriers only)
        if (!target && isCarrier && context.loadedMiners.length > 0) {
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
            const primaryNeeded = query.needsPrimaryEnergy(room);
            const workersNeedy = query.hasNeedyWorkers(room);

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

module.exports = ScavengeSelect;
