import traffic from './../room/traffic';
import path from './laypath';

const ActionBuild = {
    /**
     * @param {{ pos: { findClosestByPath: (arg0: number) => any; }; build: (arg0: any) => number; moveTo: (arg0: any, arg1: { visualizePathStyle: { stroke: string; }; reusePath: number; costCallback: any; }) => void; }} creep
     */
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
                // @ts-ignore
                costCallback: traffic.avoidMiningSpotsCostCallback
            });
        }

        return true;
    }
};

module.exports = ActionBuild;
