import traffic from "../room/traffic";
import relay from "./relay";

const REFUEL_ROLES = new Set(['upgrader', 'builder']);

const CarrierRefuel = {
    getClaimedRefuelIds(excludeCreepId) {
        const claimed = new Set();
        for (const name in Game.creeps) {
            const other = Game.creeps[name];
            if (
                other.id !== excludeCreepId &&
                other.memory.role === 'carrier' &&
                other.memory.flag === 'deposit' &&
                other.memory.refuelTargetId
            ) {
                claimed.add(other.memory.refuelTargetId);
            }
        }
        return claimed;
    },

    validateExistingTarget(creep) {
        if (!creep.memory.refuelTargetId) return null;

        const target = Game.getObjectById(creep.memory.refuelTargetId);
        if (
            !target ||
            target.room.name !== creep.room.name ||
            target.store.getFreeCapacity(RESOURCE_ENERGY) === 0
        ) {
            delete creep.memory.refuelTargetId;
            return null;
        }
        return target;
    },

    pickNextTarget(creep, flows, claimedIds, excludeId = null) {
        const allNeedy = creep.room.find(FIND_MY_CREEPS, {
            filter: (c) => {
                if (c.id === creep.id || c.id === excludeId) return false;
                if (!REFUEL_ROLES.has(c.memory.role)) return false;
                if (c.memory.role === 'upgrader' && flows.upgrading === false) return false;
                if (c.memory.role === 'builder' && flows.building === false) return false;

                const cap = c.store.getCapacity(RESOURCE_ENERGY);
                const free = c.store.getFreeCapacity(RESOURCE_ENERGY);
                if (cap === 0 || free === 0) return false;

                const pct = c.store[RESOURCE_ENERGY] / cap;
                return pct < 0.75 || free >= creep.store[RESOURCE_ENERGY];
            }
        });

        const unclaimedNeedy = allNeedy.filter((c) => !claimedIds.has(c.id));
        const pool = unclaimedNeedy.length > 0 ? unclaimedNeedy : allNeedy;

        if (pool.length === 0) return null;

        pool.sort((/** @type {{ memory: { role: string; }; store: { [x: string]: number; getCapacity: (arg0: string) => number; }; }} */ a, /** @type {{ memory: { role: string; }; store: { [x: string]: number; getCapacity: (arg0: string) => number; }; }} */ b) => {
            const prioA = a.memory.role === 'upgrader' ? 0 : 1;
            const prioB = b.memory.role === 'upgrader' ? 0 : 1;
            if (prioA !== prioB) {
                return prioA - prioB;
            }

            const pctA = a.store[RESOURCE_ENERGY] / a.store.getCapacity(RESOURCE_ENERGY);
            const pctB = b.store[RESOURCE_ENERGY] / b.store.getCapacity(RESOURCE_ENERGY);
            if (Math.abs(pctA - pctB) > 0.01) {
                return pctA - pctB;
            }

            return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
        });

        return pool.at(0);
    },

    run(creep, flows) {
        const claimedIds = this.getClaimedRefuelIds(creep.id);
        let needyCreep = this.validateExistingTarget(creep);

        if (!needyCreep) {
            needyCreep = this.pickNextTarget(creep, flows, claimedIds, creep.memory.lastRefueledId);
            if (needyCreep) {
                creep.memory.refuelTargetId = needyCreep.id;
            }
        }

        if (!needyCreep) {
            return false;
        }

        // @ts-ignore
        const transferResult = relay.transferWithTrace(creep, needyCreep, '#ffaa00');
        if (transferResult === ERR_NOT_IN_RANGE) {
            creep.moveTo(needyCreep, {
                visualizePathStyle: { stroke: '#00ff88' },
                reusePath: 3,
                costCallback: traffic.avoidMiningSpotsCostCallback
            });
            return true;
        }

        if (transferResult === OK) {
            const finishedId = needyCreep.id;
            creep.memory.lastRefueledId = finishedId;
            delete creep.memory.refuelTargetId;

            const energyLeft = creep.store[RESOURCE_ENERGY] - needyCreep.store.getFreeCapacity(RESOURCE_ENERGY);
            if (energyLeft > 0) {
                // @ts-ignore
                const nextCreep = this.pickNextTarget(creep, flows, claimedIds, finishedId);
                if (nextCreep) {
                    creep.memory.refuelTargetId = nextCreep.id;
                    creep.moveTo(nextCreep, {
                        visualizePathStyle: { stroke: '#00ff88' },
                        reusePath: 3,
                        costCallback: traffic.avoidMiningSpotsCostCallback
                    });
                    return true;
                }
                return false;
            }
            return true;
        }

        return false;
    }
};

module.exports = CarrierRefuel;
