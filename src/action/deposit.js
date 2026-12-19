import path from './laypath';
import traffic from './../room/traffic';
import relay from './relay';

const ActionDeposit = {
    run(creep, makepath = true) {
        if (creep == null) {
            return false;
        }
        // @ts-ignore
        if (creep.store[RESOURCE_ENERGY] === 0) {
            return false;
        }

        const flows = Memory.flows || {};
        // @ts-ignore
        const allowTowers = flows.towers !== false;

        // @ts-ignore
        let target = creep.pos.findClosestByPath(FIND_STRUCTURES, {
            filter: (/** @type {{ structureType: string; store: { getFreeCapacity: (arg0: string) => number; }; }} */ s) =>
                (s.structureType === STRUCTURE_EXTENSION ||
                 s.structureType === STRUCTURE_SPAWN ||
                 (allowTowers && s.structureType === STRUCTURE_TOWER)) &&
                s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
        });

        // @ts-ignore
        if (!target && creep.room.storage && creep.room.storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
            // @ts-ignore
            target = creep.room.storage;
        }

        if (!target) {
            return false;
        }

        if (makepath) {
            // @ts-ignore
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
export default ActionDeposit;
module.exports = ActionDeposit;
