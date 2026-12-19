import { transferWithTrace } from '../action/relay';

function findNearestDropoffRoom(creep) {
    const ownedRooms = Object.values(Game.rooms).filter(
        (r) => r.controller && r.controller.my
    );

    if (ownedRooms.length === 0) {
        return creep.memory.homeRoom || null;
    }

    // 1. Prioritize owned rooms with a built Storage that has free energy capacity
    const roomsWithStorage = ownedRooms.filter(
        (r) => r.storage && r.storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0
    );

    const candidateRooms = roomsWithStorage.length > 0 ? roomsWithStorage : ownedRooms;

    candidateRooms.sort((a, b) => {
        const distA = Game.map.getRoomLinearDistance(creep.room.name, a.name);
        const distB = Game.map.getRoomLinearDistance(creep.room.name, b.name);
        if (distA !== distB) {
            return distA - distB;
        }
        // Tie-breaker: prefer assigned homeRoom if equidistant
        const home = creep.memory.homeRoom;
        if (a.name === home) return -1;
        if (b.name === home) return 1;
        return 0;
    });

    // @ts-ignore
    return candidateRooms.at(0).name;
}

const roleRemoteCarrier = {
    run: function(creep) {
        // Convert into a regular local carrier once targetRoom has a completed Spawn or is no longer a remote mine
        const targetRoomName = creep.memory.targetRoom;
        const targetRoomObj = targetRoomName ? Game.rooms[targetRoomName] : null;
        const targetHasSpawn = Boolean(
            targetRoomObj &&
            targetRoomObj.controller &&
            targetRoomObj.controller.my &&
            targetRoomObj.find(FIND_MY_SPAWNS).length > 0
        );
        const remoteRemoved = Boolean(
            targetRoomName &&
            Memory.remoteMines &&
            !Memory.remoteMines[targetRoomName]
        );

        if (targetHasSpawn || remoteRemoved) {
            creep.memory.role = 'carrier';
            creep.memory.homeRoom = targetHasSpawn ? targetRoomName : (creep.memory.homeRoom || creep.room.name);
            delete creep.memory.targetRoom;
            delete creep.memory.dropoffRoom;
            delete creep.memory.pickupId;
            delete creep.memory.dropoffId;
            return;
        }


        if (!creep.memory.homeRoom) {
            creep.memory.homeRoom = creep.room.name;
        }

        const homeRoom = creep.memory.homeRoom;

        // Auto-recover targetRoom from Memory.remoteMines if spawned manually or role-switched
        if (!creep.memory.targetRoom && Memory.remoteMines) {
            const assigned = Object.keys(Memory.remoteMines).find(
                (rName) => Memory.remoteMines[rName] && Memory.remoteMines[rName].homeRoom === homeRoom
            ) || Object.keys(Memory.remoteMines).at(0);
            if (assigned) {
                creep.memory.targetRoom = assigned;
            }
        }

        const targetRoom = creep.memory.targetRoom;

        // Toggle between collecting and hauling to the nearest claimed Storage
        if (creep.memory.hauling && creep.store[RESOURCE_ENERGY] === 0) {
            creep.memory.hauling = false;
            delete creep.memory.pickupId;
            delete creep.memory.dropoffId;
            delete creep.memory.dropoffRoom;
        }
        if (!creep.memory.hauling && creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0) {
            creep.memory.hauling = true;
            delete creep.memory.pickupId;
            delete creep.memory.dropoffId;
            creep.memory.dropoffRoom = findNearestDropoffRoom(creep);
        }

        // ============================================================
        // PHASE 1: DELIVER TO CLOSEST STORAGE IN NEAREST CLAIMED ROOM
        // ============================================================
        if (creep.memory.hauling) {
            let dropoffRoom = creep.memory.dropoffRoom;
            const cachedRoomObj = dropoffRoom ? Game.rooms[dropoffRoom] : null;

            // Re-evaluate if target room lost visibility or its Storage filled up
            if (!dropoffRoom || (cachedRoomObj && cachedRoomObj.storage && cachedRoomObj.storage.store.getFreeCapacity(RESOURCE_ENERGY) === 0)) {
                dropoffRoom = findNearestDropoffRoom(creep);
                creep.memory.dropoffRoom = dropoffRoom;
                delete creep.memory.dropoffId;
            }

            if (!dropoffRoom) {
                return;
            }

            if (creep.room.name !== dropoffRoom) {
                const targetPos = (cachedRoomObj && cachedRoomObj.storage)
                    ? cachedRoomObj.storage.pos
                    : new RoomPosition(25, 25, dropoffRoom);
                const range = (cachedRoomObj && cachedRoomObj.storage) ? 1 : 20;

                creep.moveTo(targetPos, {
                    range,
                    visualizePathStyle: { stroke: '#00e676' },
                    reusePath: 5
                });
                return;
            }

            if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
                creep.moveTo(25, 25, { reusePath: 2 });
                return;
            }

            let dropoff = creep.memory.dropoffId ? Game.getObjectById(creep.memory.dropoffId) : null;
            // @ts-ignore
            if (dropoff && (!dropoff.store || dropoff.store.getFreeCapacity(RESOURCE_ENERGY) === 0)) {
                dropoff = null;
                delete creep.memory.dropoffId;
            }

            // 1. Primary Priority: Storage structure in this nearest claimed room
            if (!dropoff && creep.room.storage && creep.room.storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                dropoff = creep.room.storage;
            }

            // 2. Fallback (if room has no Storage yet or Storage is full): Spawns, Extensions & Towers
            if (!dropoff) {
                const primary = creep.room.find(FIND_MY_STRUCTURES, {
                    filter: (s) =>
                        (s.structureType === STRUCTURE_SPAWN ||
                         s.structureType === STRUCTURE_EXTENSION ||
                         s.structureType === STRUCTURE_TOWER) &&
                        s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                });
                if (primary.length > 0) {
                    dropoff = creep.pos.findClosestByPath(primary) || primary.at(0);
                }
            }

            // 3. Fallback: Non-source Buffer Containers
            if (!dropoff) {
                const buffers = creep.room.find(FIND_STRUCTURES, {
                    filter: (s) =>
                        s.structureType === STRUCTURE_CONTAINER &&
                        s.store.getFreeCapacity(RESOURCE_ENERGY) > 0 &&
                        s.pos.findInRange(FIND_SOURCES, 2).length === 0
                });
                if (buffers.length > 0) {
                    dropoff = creep.pos.findClosestByPath(buffers) || buffers.at(0);
                }
            }

            // 4. Fallback: Hand off directly to Upgraders or Builders
            if (!dropoff) {
                const workers = creep.room.find(FIND_MY_CREEPS, {
                    filter: (c) =>
                        (c.memory.role === 'upgrader' || c.memory.role === 'builder') &&
                        c.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                });
                if (workers.length > 0) {
                    workers.sort((a, b) => a.store[RESOURCE_ENERGY] - b.store[RESOURCE_ENERGY]);
                    dropoff = workers.at(0);
                }
            }

            if (dropoff) {
                creep.memory.dropoffId = dropoff.id;
                // @ts-ignore
                const res = transferWithTrace(creep, dropoff, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    creep.moveTo(dropoff, {
                        visualizePathStyle: { stroke: '#00e676' },
                        reusePath: 3,
                        maxRooms: 1
                    });
                } else if (res === OK) {
                    delete creep.memory.dropoffId;
                }
            } else {
                const anchor = creep.room.storage || creep.room.controller || creep.room.find(FIND_MY_SPAWNS).at(0);
                if (anchor && !creep.pos.inRangeTo(anchor, 4)) {
                    creep.moveTo(anchor, { range: 4, reusePath: 4, maxRooms: 1 });
                }
            }
            return;
        }

        // ============================================================
        // PHASE 2: TRAVEL TO REMOTE ROOM & COLLECT ENERGY
        // ============================================================
        if (!targetRoom) {
            return;
        }

        if (creep.room.name !== targetRoom) {
            creep.moveTo(new RoomPosition(25, 25, targetRoom), {
                range: 20,
                visualizePathStyle: { stroke: '#00e5ff' },
                reusePath: 5
            });
            return;
        }

        if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
            creep.moveTo(25, 25, { reusePath: 2 });
            return;
        }

        let target = creep.memory.pickupId ? Game.getObjectById(creep.memory.pickupId) : null;
        if (target) {
            // @ts-ignore
            const amt = target instanceof Resource ? target.amount : (target.store ? target.store[RESOURCE_ENERGY] : 0);
            if (amt === 0) {
                target = null;
                delete creep.memory.pickupId;
            }
        }

        if (!target) {
            const containers = creep.room.find(FIND_STRUCTURES, {
                filter: (s) => s.structureType === STRUCTURE_CONTAINER && s.store[RESOURCE_ENERGY] >= 50
            });
            const drops = creep.room.find(FIND_DROPPED_RESOURCES, {
                filter: (r) => r.resourceType === RESOURCE_ENERGY && r.amount >= 25
            });
            const ruins = creep.room.find(FIND_RUINS, {
                filter: (r) => r.store[RESOURCE_ENERGY] > 0
            });
            const pool = containers.concat(drops, ruins);
            if (pool.length > 0) {
                pool.sort((a, b) => {
                    const amtA = a instanceof Resource ? a.amount : a.store[RESOURCE_ENERGY];
                    const amtB = b instanceof Resource ? b.amount : b.store[RESOURCE_ENERGY];
                    return amtB - amtA;
                });
                target = pool.at(0);
                // @ts-ignore
                creep.memory.pickupId = target.id;
            }
        }

        if (!target) {
            if (creep.store[RESOURCE_ENERGY] > 0) {
                creep.memory.hauling = true;
                creep.memory.dropoffRoom = findNearestDropoffRoom(creep);
            } else {
                const src = creep.room.find(FIND_SOURCES).at(0);
                if (src && !creep.pos.inRangeTo(src, 3)) {
                    creep.moveTo(src, { range: 3, reusePath: 4, maxRooms: 1 });
                }
            }
            return;
}
const res = target instanceof Resource
? creep.pickup(target)
: creep.withdraw(target, RESOURCE_ENERGY);
if (res === ERR_NOT_IN_RANGE) {
creep.moveTo(target, {
visualizePathStyle: { stroke: '#00e5ff' },
reusePath: 3,
maxRooms: 1
});
} else if (res === OK) {
delete creep.memory.pickupId;
}
}
};
export default roleRemoteCarrier;