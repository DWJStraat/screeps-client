import { transferWithTrace } from '../action/relay';
import { get } from '../room/cache';

function getEnergyRatio(obj) {
    if (!obj || !obj.store) return 1;
    const cap = obj.store.getCapacity(RESOURCE_ENERGY);
    if (!cap || cap <= 0) return 1;
    return (obj.store[RESOURCE_ENERGY] || 0) / cap;
}

function getAvailableEnergy(obj) {
    if (!obj) return 0;
    if (obj instanceof Resource) {
        return obj.resourceType === RESOURCE_ENERGY ? (obj.amount || 0) : 0;
    }
    return obj.store ? (obj.store[RESOURCE_ENERGY] || 0) : 0;
}

function smartMove(creep, target, strokeColor) {
    const posKey = `${creep.pos.x},${creep.pos.y}`;
    if (creep.memory.lastPos === posKey && creep.fatigue === 0) {
        creep.memory.stuckTicks = (creep.memory.stuckTicks || 0) + 1;
    } else {
        creep.memory.stuckTicks = 0;
    }
    creep.memory.lastPos = posKey;

    const isStuck = (creep.memory.stuckTicks || 0) >= 3;
    if (isStuck) {
        delete creep.memory.deliveryTargetId;
        delete creep.memory.pickupTargetId;
    }

    creep.moveTo(target, {
        visualizePathStyle: { stroke: strokeColor },
        reusePath: isStuck ? 0 : 6,
        ignoreCreeps: !isStuck,
        maxRooms: 1
    });
}

const roleCarrier = {
    run: function(creep) {
        const assignedRoom = creep.memory.targetRoom || creep.memory.homeRoom;
if (assignedRoom && creep.room.name !== assignedRoom) {
    creep.moveTo(new RoomPosition(25, 25, assignedRoom), { range: 20, reusePath: 8 });
    return;
}
if (creep.memory.targetRoom && creep.room.name === creep.memory.targetRoom) {
    delete creep.memory.targetRoom;
}

        const flows = Memory.flows || {};
        // @ts-ignore
        if (flows.carriers === false) {
            return;
        }

        const carried = creep.store[RESOURCE_ENERGY] || 0;
        const freeCap = creep.store.getFreeCapacity(RESOURCE_ENERGY);

        if (carried === 0) {
            delete creep.memory.loadedFromLink;
        }
        if (creep.memory.delivering && carried === 0) {
            creep.memory.delivering = false;
            delete creep.memory.deliveryTargetId;
        }
        if (!creep.memory.delivering && freeCap === 0) {
            creep.memory.delivering = true;
            delete creep.memory.pickupTargetId;
        }

        const room = creep.room;
        const myStructures = get(room, FIND_MY_STRUCTURES);
        const allStructures = get(room, FIND_STRUCTURES);
        const myCreeps = get(room, FIND_MY_CREEPS);
        const hostiles = get(room, FIND_HOSTILE_CREEPS);
        const sources = get(room, FIND_SOURCES);

        // ============================================================
        // PHASE 1: DELIVER TO LOWEST RELATIVE ENERGY CONSUMER
        // ============================================================
        if (creep.memory.delivering) {
            let target = creep.memory.deliveryTargetId ? Game.getObjectById(creep.memory.deliveryTargetId) : null;
            if (target) {
                // @ts-ignore
                const targetFree = target.store ? target.store.getFreeCapacity(RESOURCE_ENERGY) : 0;
                // @ts-ignore
                const isSourceStorage = target.structureType === STRUCTURE_CONTAINER &&
                    // @ts-ignore
                    sources.some((source) => target.pos.inRangeTo(source, 2));
                if (
                    targetFree === 0 ||
                    (creep.memory.loadedFromLink &&
                        // @ts-ignore
                        (target.structureType === STRUCTURE_LINK || isSourceStorage))
                ) {
                    target = null;
                    delete creep.memory.deliveryTargetId;
                }
            }

            if (!creep.memory.loadedFromLink) {
                const availableLinks = myStructures.filter(
                    (s) =>
                        s.structureType === STRUCTURE_LINK &&
                        s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                );
                target = creep.pos.findClosestByRange(availableLinks) || target;
            }

            if (!target) {
                const primaryCandidates = new Array(0);
                const topoffCandidates = new Array(0);
                const towerThreshold = hostiles.length > 0 ? 1.0 : 0.9;

                if (!creep.memory.loadedFromLink) {
                    const availableLinks = myStructures.filter(
                        (s) =>
                            s.structureType === STRUCTURE_LINK &&
                            s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                    );
                    const nearestLink = creep.pos.findClosestByRange(availableLinks);
                    if (nearestLink) primaryCandidates.push(nearestLink);
                }

                for (const s of myStructures) {
                    const sFree = s.store ? s.store.getFreeCapacity(RESOURCE_ENERGY) : 0;
                    if (sFree <= 0) continue;

                    if (s.structureType === STRUCTURE_SPAWN || s.structureType === STRUCTURE_EXTENSION) {
                        primaryCandidates.push(s);
                    } else if (s.structureType === STRUCTURE_TOWER) {
                        if (getEnergyRatio(s) < towerThreshold) {
                            primaryCandidates.push(s);
                        } else {
                            topoffCandidates.push(s);
                        }
                    }
                }

                // @ts-ignore
                if (flows.upgrading !== false) {
                    for (const c of myCreeps) {
                        if (c.memory.role === 'upgrader' && c.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                            if (getEnergyRatio(c) < 0.85) {
                                primaryCandidates.push(c);
                            } else {
                                topoffCandidates.push(c);
                            }
                        }
                    }

                    if (room.controller) {
                        for (const s of allStructures) {
                            const isSourceStorage = s.structureType === STRUCTURE_CONTAINER &&
                                sources.some((source) => s.pos.inRangeTo(source, 2));
                            if (
                                ((s.structureType === STRUCTURE_CONTAINER &&
                                  (!creep.memory.loadedFromLink || !isSourceStorage)) ||
                                 (s.structureType === STRUCTURE_LINK && !creep.memory.loadedFromLink)) &&
                                s.pos.inRangeTo(room.controller, 3) &&
                                s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                            ) {
                                if (getEnergyRatio(s) < 0.85) {
                                    primaryCandidates.push(s);
                                } else {
                                    topoffCandidates.push(s);
                                }
                            }
                        }
                    }
                }

                // @ts-ignore
                if (flows.building !== false) {
                    for (const c of myCreeps) {
                        if (c.memory.role === 'builder' && c.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                            if (getEnergyRatio(c) < 0.85) {
                                primaryCandidates.push(c);
                            } else {
                                topoffCandidates.push(c);
                            }
                        }
                    }
                }

                for (const s of allStructures) {
                    if (
                        s.structureType === STRUCTURE_CONTAINER &&
                        s.store.getFreeCapacity(RESOURCE_ENERGY) > 0 &&
                        !sources.some((src) => s.pos.inRangeTo(src, 2))
                    ) {
                        if (getEnergyRatio(s) < 0.85) {
                            primaryCandidates.push(s);
                        } else {
                            topoffCandidates.push(s);
                        }
                    }
                }

                const pool = primaryCandidates.length > 0 ? primaryCandidates : topoffCandidates;
                if (pool.length > 0) {
                    pool.sort((a, b) => {
                        const ratioDiff = getEnergyRatio(a) - getEnergyRatio(b);
                        if (Math.abs(ratioDiff) > 0.02) {
                            return ratioDiff;
                        }
                        return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
                    });
                    target = pool.at(0);
                } else if (room.storage && room.storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                    target = room.storage;
                } else {
                    const harvesters = myCreeps.filter(
                        (c) => c.memory.role === 'harvester' && c.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                    );
                    if (harvesters.length > 0) {
                        harvesters.sort((a, b) => getEnergyRatio(a) - getEnergyRatio(b));
                        target = harvesters.at(0);
                    }
                }
            }

            if (target) {
                creep.memory.deliveryTargetId = target.id;
                // @ts-ignore
                const res = transferWithTrace(creep, target, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    smartMove(creep, target, '#00e676');
                } else if (res === OK) {
                    delete creep.memory.deliveryTargetId;
                } else {
                    delete creep.memory.deliveryTargetId;
                }
            } else if (freeCap > 0) {
                // Every consumer in the room is at 100%; switch back to gathering if we still have space
                creep.memory.delivering = false;
            }
            return;
        }

        // ============================================================
        // PHASE 2: PRIORITIZE THE FULLEST SOURCE STORAGE FIRST
        // ============================================================
        let pickup = creep.memory.pickupTargetId ? Game.getObjectById(creep.memory.pickupTargetId) : null;
        if (pickup && getAvailableEnergy(pickup) === 0) {
            pickup = null;
            delete creep.memory.pickupTargetId;
        }

        const availableLinks = allStructures.filter(
            (s) => s.structureType === STRUCTURE_LINK && (s.store[RESOURCE_ENERGY] || 0) > 0
        );
        const nearestLink = creep.pos.findClosestByRange(availableLinks);
        if (nearestLink) {
            pickup = nearestLink;
            creep.memory.loadedFromLink = true;
        } else if (!pickup) {
            const sourceStorages = allStructures.filter(
                (s) =>
                    (s.structureType === STRUCTURE_CONTAINER || s.structureType === STRUCTURE_LINK) &&
                    (s.store[RESOURCE_ENERGY] || 0) > 0 &&
                    sources.some((src) => s.pos.inRangeTo(src, 2))
            );

            if (sourceStorages.length > 0) {
                sourceStorages.sort((a, b) => {
                    const diff = (b.store[RESOURCE_ENERGY] || 0) - (a.store[RESOURCE_ENERGY] || 0);
                    if (diff !== 0) return diff;
                    return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
                });
                pickup = sourceStorages.at(0);
            }
        }

        if (!pickup) {
            const fallbackPool = new Array(0);

            for (const s of allStructures) {
                if (
                    s.structureType === STRUCTURE_CONTAINER &&
                    (s.store[RESOURCE_ENERGY] || 0) > 0 &&
                    (!room.controller || !s.pos.inRangeTo(room.controller, 3))
                ) {
                    fallbackPool.push(s);
                }
            }

            const drops = get(room, FIND_DROPPED_RESOURCES);
            for (const r of drops) {
                if (r.resourceType === RESOURCE_ENERGY && r.amount >= 15) {
                    fallbackPool.push(r);
                }
            }

            if (fallbackPool.length > 0) {
                fallbackPool.sort((a, b) => {
const diff = getAvailableEnergy(b) - getAvailableEnergy(a);
if (diff !== 0) return diff;
return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
});
pickup = fallbackPool.at(0);
}
}
if (!pickup && room.storage && (room.storage.store[RESOURCE_ENERGY] || 0) > 0) {
const consumerNeedsEnergy =
room.energyAvailable < room.energyCapacityAvailable ||
myCreeps.some(
(c) => (c.memory.role === 'upgrader' || c.memory.role === 'builder') && getEnergyRatio(c) < 0.85
) ||
myStructures.some(
(s) => s.structureType === STRUCTURE_TOWER && getEnergyRatio(s) < 0.85
);
if (consumerNeedsEnergy) {
pickup = room.storage;
}
}
if (pickup) {
creep.memory.pickupTargetId = pickup.id;
const res = pickup instanceof Resource
? creep.pickup(pickup)
: creep.withdraw(pickup, RESOURCE_ENERGY);
if (res === ERR_NOT_IN_RANGE) {
smartMove(creep, pickup, '#00e5ff');
} else if (res === OK) {
delete creep.memory.pickupTargetId;
} else {
delete creep.memory.pickupTargetId;
}
} else if (carried > 0) {
creep.memory.delivering = true;
}
}
};
export default roleCarrier;