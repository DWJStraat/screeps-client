import path from '../laypath';
import traffic from '../../room/traffic';
import relay from '../relay';
import query from './query'
import select from "./select";

const WORK_FLAGS = new Set(['deposit', 'build', 'upgrade', 'guard', 'mine']);
const SCAVENGER_ROLES = new Set(['carrier', 'harvester']);

function isSourceLink(target) {
    return Boolean(
        target &&
        target.structureType === STRUCTURE_LINK &&
        target.pos.findInRange(FIND_SOURCES, 2).length > 0
    );
}

const ActionScavenge = {
    run(creep, makepath = false, minAmount = 1, reserve = Memory.reserveEnergy !== false) {
        if (!SCAVENGER_ROLES.has(creep.memory.role) && traffic.hasCarriers(creep.room)) {
            delete creep.memory.scavengeId;
            return false;
        }

        if (
            creep.memory.role === 'static_miner' ||
            creep.getActiveBodyparts(CARRY) === 0 ||
            creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0 ||
            WORK_FLAGS.has(creep.memory.flag)
        ) {
            delete creep.memory.scavengeId;
            return false;
        }

        const isCarrier = creep.memory.role === 'carrier';
        const containers = isCarrier
            ? query.getContainers(creep.room, minAmount)
            : { sourceContainers: [], bufferContainers: [] };

        const context = {
            looseCandidates: query.getLooseCandidates(creep.room, minAmount),
            sourceContainers: containers.sourceContainers,
            bufferContainers: containers.bufferContainers,
            loadedMiners: isCarrier ? query.getLoadedMiners(creep.room, minAmount) : []
        };

        let target = creep.memory.scavengeId ? Game.getObjectById(creep.memory.scavengeId) : null;
        if (isSourceLink(target)) {
            delete creep.memory.scavengeId;
            target = null;
        }

        target = select.validateExistingTarget(creep, target, context, reserve);

        if (!target) {
            target = select.pickNewTarget(creep, minAmount, reserve, context);
        }

        if (!target || isSourceLink(target)) {
            delete creep.memory.scavengeId;
            return false;
        }

        if (makepath) {
            path.run(creep, target);
        }

        if (target instanceof Creep) {
            if (!creep.pos.isNearTo(target)) {
                const moveResult = creep.moveTo(target, {
                    visualizePathStyle: { stroke: '#ffaa00' },
                    reusePath: 2,
                    costCallback: traffic.avoidMiningSpotsCostCallback
                });
                if (moveResult === ERR_NO_PATH) {
                    delete creep.memory.scavengeId;
                    return false;
                }
            }
            return true;
        }

        const result = target instanceof Resource
            ? creep.pickup(target)
            : creep.withdraw(target, RESOURCE_ENERGY);

        if (result === ERR_NOT_IN_RANGE) {
            const moveResult = creep.moveTo(target, {
                visualizePathStyle: { stroke: '#ffaa00' },
                reusePath: 2,
                costCallback: traffic.avoidMiningSpotsCostCallback
            });
            if (moveResult === ERR_NO_PATH) {
                delete creep.memory.scavengeId;
                return false;
            }
        } else if (result === OK) {
            if (
                target.structureType === STRUCTURE_STORAGE ||
                target.structureType === STRUCTURE_LINK ||
                query.isBufferContainer(target)
            ) {
                creep.memory.fromReserveStorage = true;
            } else {
                delete creep.memory.fromReserveStorage;
            }

            if (
                target.structureType === STRUCTURE_CONTAINER ||
                target.structureType === STRUCTURE_STORAGE ||
                target.structureType === STRUCTURE_LINK
            ) {
                // @ts-ignore
                relay.drawTransferLine(target.pos, creep.pos, '#ff00ff', target, creep);
                delete creep.memory.scavengeId;
            } else {
                // @ts-ignore
                relay.drawTransferLine(target.pos, creep.pos, '#00ff88', target, creep);
                const remainingAfter = query.getAvailableEnergy(target) - creep.store.getFreeCapacity(RESOURCE_ENERGY);
                if (remainingAfter <= 0) {
                    delete creep.memory.scavengeId;
                }
            }
        } else if (result !== ERR_BUSY) {
            delete creep.memory.scavengeId;
            return false;
        }

        return true;
    },

    getAvailableEnergy(target) {
        return query.getAvailableEnergy(target);
    }
};
export default ActionScavenge;
module.exports = ActionScavenge;
