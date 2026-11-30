const path = require('./action.laypath');
const scavenge = require('./action.scavenge');
const traffic = require('./room.traffic');

const ActionGather = {
    run(creep, makepath = false) {
        if (creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0) {
            delete creep.memory.scavengeId;
            return false;
        }

        // 1. Try scavenging first (harvesters and carriers)
        if (scavenge.run(creep, makepath)) {
            return true;
        }

        delete creep.memory.scavengeId;

        // 2. Find an active source that either has no static miners in the room,
        // OR has > 3 total mining spots with at least 2 spots remaining open for static miners
        const source = creep.pos.findClosestByPath(FIND_SOURCES_ACTIVE, {
            filter: (s) => traffic.canNonMinerUseSource(s, creep.id)
        });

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
