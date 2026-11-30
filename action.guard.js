const path = require('./action.laypath');
const scavenge = require('./action.scavenge');
const traffic = require('./room.traffic');

const ActionGather = {
    run(creep, makepath = false) {
        if (creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0) {
            return false;
        }

        // 1. Always check dropped energy, tombstones, ruins, and containers first
        if (scavenge.run(creep, makepath)) {
            return true;
        }

        // 2. Do not walk up to sources to mine if static_miners are active in this room
        if (traffic.hasStaticMiners(creep.room)) {
            return false;
        }

        // 3. Fallback: harvest directly from the closest active source
        const source = creep.pos.findClosestByPath(FIND_SOURCES_ACTIVE);
        if (!source) {
            return false;
        }

        if (makepath) {
            path.run(creep, source);
        }

        if (creep.harvest(source) === ERR_NOT_IN_RANGE) {
            creep.moveTo(source, {
                visualizePathStyle: { stroke: '#ffaa00' },
                reusePath: 3,
                costCallback: traffic.avoidMiningSpotsCostCallback
            });
        }

        return true;
    }
};

module.exports = ActionGather;
