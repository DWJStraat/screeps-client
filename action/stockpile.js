const deposit = require('./action.deposit');
const traffic = require('./room.traffic');
const relay = require('./action.relay');
const query = require('./scavenge.query');

const CarrierStockpile = {
    needsPrimaryDeposit(room, allowTowers) {
        return room.find(FIND_STRUCTURES, {
            filter: (s) =>
                (s.structureType === STRUCTURE_EXTENSION ||
                 s.structureType === STRUCTURE_SPAWN ||
                 (allowTowers && s.structureType === STRUCTURE_TOWER)) &&
                s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
        }).length > 0;
    },

    runPrimary(creep) {
        delete creep.memory.refuelTargetId;
        delete creep.memory.lastRefueledId;
        deposit.run(creep);
    },

    runSurplus(creep) {
        delete creep.memory.refuelTargetId;

        // Never dump energy back into buffer containers or Storage if it was drawn from Storage/buffers
        if (creep.memory.fromReserveStorage) {
            return false;
        }

        // Priority 3: Fill non-source buffer Containers
        const bufferContainer = creep.pos.findClosestByPath(FIND_STRUCTURES, {
            filter: (s) => query.isBufferContainer(s) && s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
        });

        if (bufferContainer) {
            const res = relay.transferWithTrace(creep, bufferContainer, '#ffff00');
            if (res === ERR_NOT_IN_RANGE) {
                creep.moveTo(bufferContainer, {
                    visualizePathStyle: { stroke: '#00ff88' },
                    reusePath: 3,
                    costCallback: traffic.avoidMiningSpotsCostCallback
                });
            }
            return true;
        }

        // Priority 4: Stockpile surplus energy into Main Storage
        if (creep.room.storage && creep.room.storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
            const res = relay.transferWithTrace(creep, creep.room.storage, '#ffff00');
            if (res === ERR_NOT_IN_RANGE) {
                creep.moveTo(creep.room.storage, {
                    visualizePathStyle: { stroke: '#00ff88' },
                    reusePath: 3,
                    costCallback: traffic.avoidMiningSpotsCostCallback
                });
            }
            return true;
        }

        return false;
    }
};

module.exports = CarrierStockpile;
