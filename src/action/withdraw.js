import { get } from '../room/cache';

const DEFAULT_PRIORITY = [
    STRUCTURE_LINK,
    STRUCTURE_STORAGE,
    STRUCTURE_CONTAINER,
    STRUCTURE_TERMINAL
];

/**
 * Unified resource withdrawal helper for both workers and carriers.
 * Replaces EnergyRepository.
 */
function withdrawResource(creep, resourceType, options = {}) {
    const {
        allowPartial = false,           // true for carriers topping off; false for workers
        minAmountRatio = 1,             // 1 = must fill creep; 0 = any amount > 0
        excludeSourceContainers = false,
        usePriorityOrder = false,       // true = Link > Storage > Container > Terminal; false = closest overall
        customMove = null               // Optional move callback: (creep, target) => void
    } = options;

    const freeCap = creep.store.getFreeCapacity(resourceType);
    if (freeCap === 0) {
        return false;
    }

    if (!allowPartial && creep.store.getUsedCapacity(resourceType) > 0) {
        return false;
    }

    const sources = get(creep.room, FIND_SOURCES);
    const minRequired = Math.floor(freeCap * minAmountRatio);

    let target = creep.memory.withdrawTargetId ? Game.getObjectById(creep.memory.withdrawTargetId) : null;

    const isValidTarget = (structure) => {
        if (!structure || !structure.store) return false;
        if (!DEFAULT_PRIORITY.includes(structure.structureType)) return false;

        // Adopted from EnergyRepository: containers are neutral, owned structures must be ours
        if (structure.structureType !== STRUCTURE_CONTAINER && !structure.my) {
            return false;
        }

        const resourceAmount = structure.store.getUsedCapacity(resourceType);
        if (resourceAmount <= 0 || resourceAmount < minRequired) {
            return false;
        }

        // Protect Terminal alliance/market reserve
        if (structure.structureType === STRUCTURE_TERMINAL) {
            const terminalReserve = resourceType === RESOURCE_ENERGY ? 2500 : 1000;
            return resourceAmount - Math.min(freeCap, resourceAmount) >= terminalReserve;
        }

        // Never drain source links (within 3 tiles of a source)
        if (structure.structureType === STRUCTURE_LINK) {
            return !sources.some((src) => structure.pos.inRangeTo(src, 3));
        }

        // Optional: skip source containers when links are handling source output
        if (excludeSourceContainers && structure.structureType === STRUCTURE_CONTAINER) {
            return !sources.some((src) => structure.pos.inRangeTo(src, 2));
        }

        return true;
    };

    if (!isValidTarget(target)) {
        target = null;
        delete creep.memory.withdrawTargetId;
    }

    if (!target) {
        const structures = get(creep.room, FIND_STRUCTURES);

        if (usePriorityOrder) {
            // Replicates EnergyRepository's strict tier priority when desired
            for (const type of DEFAULT_PRIORITY) {
                const tierCandidates = structures.filter(
                    (s) => s.structureType === type && isValidTarget(s)
                );
                if (tierCandidates.length > 0) {
                    target = creep.pos.findClosestByRange(tierCandidates) || tierCandidates.at(0);
                    break;
                }
            }
        } else {
            const candidates = structures.filter(isValidTarget);
            if (candidates.length > 0) {
                target = creep.pos.findClosestByPath(candidates) || candidates.at(0);
            }
        }
    }

    if (!target) {
        return false;
    }

    creep.memory.withdrawTargetId = target.id;
    const result = creep.withdraw(target, resourceType);

    if (result === OK) {
        if (target.structureType === STRUCTURE_LINK) {
            creep.memory.loadedFromLink = true;
        }
        delete creep.memory.withdrawTargetId;
        return OK;
    }

    if (result === ERR_NOT_IN_RANGE) {
        if (customMove) {
            customMove(creep, target);
        } else {
            creep.moveTo(target, { reusePath: 6 });
        }
        return ERR_NOT_IN_RANGE;
    }

    delete creep.memory.withdrawTargetId;
    return false;
}

export { withdrawResource };
