const path = require('./action.laypath');
const traffic = require('./room.traffic');

const ActionBuild = {
    run(creep, makepath = false) {
        const target = creep.pos.findClosestByPath(FIND_CONSTRUCTION_SITES);
        if (!target) {
            return false;
        }

        if (makepath) {
            path.run(creep, target);
        }

        if (creep.build(target) === ERR_NOT_IN_RANGE) {
            creep.moveTo(target, {
                visualizePathStyle: { stroke: '#ffffff' },
                reusePath: 3,
                costCallback: traffic.avoidMiningSpotsCostCallback
            });
        }

        return true;
    }
};

module.exports = ActionBuild;
