import { get } from '../room/cache';

function isDepositTarget(structure) {
    return structure.structureType === STRUCTURE_TERMINAL ||
        structure.structureType === STRUCTURE_STORAGE ||
        structure.structureType === STRUCTURE_CONTAINER;
}

const roleMineralMiner = {
    run(creep) {
        const mineral = creep.memory.mineralId
            ? Game.getObjectById(creep.memory.mineralId)
            : creep.pos.findClosestByRange(FIND_MINERALS, {
                filter: (candidate) => candidate.mineralAmount > 0
            });

        if (!mineral) return;
        creep.memory.mineralId = mineral.id;

        if (creep.memory.delivering && creep.store.getUsedCapacity() === 0) {
            creep.memory.delivering = false;
        }
        if (!creep.memory.delivering && creep.store.getFreeCapacity() === 0) {
            creep.memory.delivering = true;
        }

        if (creep.memory.delivering) {
            const resource = Object.keys(creep.store).find((name) => creep.store[name] > 0);
            if (!resource) {
                creep.memory.delivering = false;
                return;
            }

            let target = creep.memory.depositId
                ? Game.getObjectById(creep.memory.depositId)
                : null;
            // @ts-ignore
            if (!target || !isDepositTarget(target) || target.store.getFreeCapacity(resource) <= 0) {
                target = get(creep.room, FIND_STRUCTURES)
                    .filter((structure) =>
                        isDepositTarget(structure) &&
                        structure.store.getFreeCapacity(resource) > 0
                    )
                    .sort((a, b) => creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b))[0] || null;
                creep.memory.depositId = target ? target.id : null;
            }

            if (target) {
                if (creep.transfer(target, resource) === ERR_NOT_IN_RANGE) {
                    creep.moveTo(target, { reusePath: 8, ignoreCreeps: true, maxRooms: 1 });
                }
            }
            return;
        }

        const extractor = mineral.pos.lookFor(LOOK_STRUCTURES)
            .find((structure) => structure.structureType === STRUCTURE_EXTRACTOR);
        if (!extractor || mineral.mineralAmount <= 0) return;

        if (creep.harvest(mineral) === ERR_NOT_IN_RANGE) {
            creep.moveTo(mineral, { reusePath: 8, ignoreCreeps: true, maxRooms: 1 });
        }
    }
};

export default roleMineralMiner;
