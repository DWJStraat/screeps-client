const path = require('./action.laypath');
const traffic = require('./room.traffic');
const relay = require('./action.relay');

const ActionDeposit = {
    run(creep, makepath = true) {
        if (creep.store[RESOURCE_ENERGY] === 0) {
            return false;
        }

        const flows = Memory.flows || {};
        const allowTowers = flows.towers !== false;

        let target = creep.pos.findClosestByPath(FIND_STRUCTURES, {
            filter: (s) =>
                (s.structureType === STRUCTURE_EXTENSION ||
                 s.structureType === STRUCTURE_SPAWN ||
                 (allowTowers && s.structureType === STRUCTURE_TOWER)) &&
                s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
        });

        if (!target && creep.room.storage && creep.room.storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
            target = creep.room.storage;
        }

        if (!target) {
            return false;
        }

        if (makepath) {
            path.run(creep, target);
        }

        const result = relay.transferWithTrace(creep, target, '#ffff00');
        if (result === ERR_NOT_IN_RANGE) {
            creep.moveTo(target, {
                visualizePathStyle: { stroke: '#ffffff' },
                reusePath: 3,
                costCallback: traffic.avoidMiningSpotsCostCallback
            });
        }

        return true;
    }
};

module.exports = ActionDeposit;
