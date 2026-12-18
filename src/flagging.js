import { hasCarriers } from 'room.traffic';
import { getReservedIds, getAvailableEnergy, getLooseCandidates, isSourceContainer, getLoadedMiners, hasNeedyWorkers, isBufferContainer } from 'scavenge.query';

const Flagging = {
    run(creep, reserve = Memory.reserveEnergy !== false) {
        const stores = creep.room.find(FIND_STRUCTURES, {
            filter: (structure) => {
                return (
                    structure.structureType === STRUCTURE_EXTENSION ||
                    structure.structureType === STRUCTURE_SPAWN ||
                    structure.structureType === STRUCTURE_TOWER
                ) && structure.store.getFreeCapacity(RESOURCE_ENERGY) > 0;
            }
        });

        const enemies = creep.room.find(FIND_HOSTILE_CREEPS);
        const roomHasCarriers = hasCarriers(creep.room);

        if (creep.memory.role === 'harvester') {
            const currentEnergy = creep.store[RESOURCE_ENERGY];

            if (currentEnergy === 0) {
                creep.memory.flag = 'harvest';
            }

            if (creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0) {
                delete creep.memory.scavengeId;
                if (stores.length > 0) {
                    creep.memory.flag = 'deposit';
                } else if (creep.room.find(FIND_CONSTRUCTION_SITES).length > 0) {
                    creep.memory.flag = 'build';
                } else {
                    creep.memory.flag = 'upgrade';
                }
            }

            if (creep.memory.flag !== 'harvest' && currentEnergy > 0) {
                if (stores.length > 0) {
                    creep.memory.flag = 'deposit';
                } else if (creep.room.find(FIND_CONSTRUCTION_SITES).length > 0) {
                    creep.memory.flag = 'build';
                } else {
                    creep.memory.flag = 'upgrade';
                }
            }
        }

        if (creep.memory.role === 'builder') {
            if (roomHasCarriers) {
                creep.memory.flag = creep.room.find(FIND_CONSTRUCTION_SITES).length > 0 ? 'build' : 'upgrade';
            } else {
                if (creep.store[RESOURCE_ENERGY] === 0) {
                    creep.memory.flag = 'harvest';
                } else if (creep.store.getFreeCapacity() === 0) {
                    creep.memory.flag = creep.room.find(FIND_CONSTRUCTION_SITES).length > 0 ? 'build' : 'upgrade';
                }
            }
        }

        if (creep.memory.role === 'upgrader') {
            if (roomHasCarriers) {
                creep.memory.flag = 'upgrade';
            } else {
                if (creep.store[RESOURCE_ENERGY] === 0) {
                    creep.memory.flag = 'harvest';
                } else if (creep.store.getFreeCapacity() === 0) {
                    creep.memory.flag = 'upgrade';
                }
            }
        }

        if (creep.memory.role === 'carrier') {
            const reservedIds = getReservedIds(creep.id, reserve);
            const isAvailable = (id) => !reserve || !reservedIds.has(id);

            const myTarget = creep.memory.scavengeId ? Game.getObjectById(creep.memory.scavengeId) : null;
            const myTargetHasEnergy = reserve && myTarget && getAvailableEnergy(myTarget) > 0;

            const looseTargets = getLooseCandidates(creep.room, 1).filter((c) => isAvailable(c.id));
            const sourceContainerTargets = creep.room.find(FIND_STRUCTURES, {
                filter: (s) => isSourceContainer(s) && s.store[RESOURCE_ENERGY] > 0 && isAvailable(s.id)
            });
            const minerTargets = getLoadedMiners(creep.room, 1).filter((m) => isAvailable(m.id));

            const sourcesDepleted = creep.room.find(FIND_SOURCES_ACTIVE).length === 0;
            const canDrawFromReserve =
                (sourcesDepleted && (stores.length > 0 || hasNeedyWorkers(creep.room))) ||
                stores.length > 0;

            const hasReserveEnergy = canDrawFromReserve && (
                (creep.room.storage && creep.room.storage.store[RESOURCE_ENERGY] > 0) ||
                creep.room.find(FIND_STRUCTURES, {
                    filter: (s) => isBufferContainer(s) && s.store[RESOURCE_ENERGY] > 0 && isAvailable(s.id)
                }).length > 0
            );

            const hasPrimaryFieldEnergy =
                looseTargets.length > 0 ||
                sourceContainerTargets.length > 0 ||
                minerTargets.length > 0;

            const hasScavengeTargets =
                myTargetHasEnergy ||
                hasPrimaryFieldEnergy ||
                hasReserveEnergy;

            // 1. Always scavenge when completely empty
            if (creep.store[RESOURCE_ENERGY] === 0) {
                delete creep.memory.fromReserveStorage;
                creep.memory.flag = 'scavenge';
            }

            // 2. If partially loaded (< 80% full) and loose drops or source containers have energy waiting,
            // switch back to 'scavenge' so we don't idle next to storage with a partial load
            if (
                creep.memory.flag === 'deposit' &&
                creep.store[RESOURCE_ENERGY] < creep.store.getCapacity(RESOURCE_ENERGY) * 0.8 &&
                (looseTargets.length > 0 || sourceContainerTargets.length > 0)
            ) {
                delete creep.memory.fromReserveStorage;
                delete creep.memory.refuelTargetId;
                creep.memory.flag = 'scavenge';
            }

            // 3. Switch to 'deposit' when full, OR when carrying energy and nothing left to scavenge
            if (
                creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0 ||
                (creep.memory.flag === 'scavenge' && creep.store[RESOURCE_ENERGY] > 0 && !hasScavengeTargets)
            ) {
                delete creep.memory.scavengeId;
                creep.memory.flag = 'deposit';
            }
        }

        if (creep.memory.role === 'static_miner') {
            creep.memory.flag = 'mine';
        }

        if (creep.memory.role === 'guard') {
            if (enemies.length > 0) {
                creep.memory.flag = 'guard';
            } else {
                if (creep.store[RESOURCE_ENERGY] === 0) {
                    creep.memory.flag = 'harvest';
                } else if (creep.store.getFreeCapacity() === 0) {
                    creep.memory.flag = 'deposit';
                }
            }
        }
    }
};

export default Flagging;
