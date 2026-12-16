const relay = require('action.relay');
const roomCache = require('room.cache');

const roleInterHauler = {
    run: function(creep) {
        if (!creep.memory.homeRoom) {
            creep.memory.homeRoom = creep.room.name;
        }

        const homeRoom = creep.memory.homeRoom;
        const targetRoom = creep.memory.targetRoom;

        // If no longer assigned a route, convert into a regular local carrier in current room
        if (!targetRoom) {
            creep.memory.role = 'carrier';
            creep.memory.homeRoom = creep.room.name;
            return;
        }

        const carried = creep.store[RESOURCE_ENERGY] || 0;
        const freeCap = creep.store.getFreeCapacity(RESOURCE_ENERGY);

        if (carried === 0) {
            delete creep.memory.loadedFromLink;
        }
        if (creep.memory.delivering && carried === 0) {
            creep.memory.delivering = false;
        }
        if (!creep.memory.delivering && freeCap === 0) {
            creep.memory.delivering = true;
        }

        // ============================================================
        // PHASE 1: DELIVER ENERGY TO RECIPIENT COLONY
        // ============================================================
        if (creep.memory.delivering) {
            if (creep.room.name !== targetRoom) {
                creep.moveTo(new RoomPosition(25, 25, targetRoom), {
                    range: 20,
                    visualizePathStyle: { stroke: '#00e676' },
                    reusePath: 8
                });
                return;
            }

            if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
                creep.moveTo(25, 25, { reusePath: 2, maxRooms: 1 });
                return;
            }

            const room = creep.room;
            const myStructures = roomCache.get(room, FIND_MY_STRUCTURES);
            const sources = roomCache.get(room, FIND_SOURCES);

            // Avoid cycling energy directly from one link into another.
            const nearestLink = creep.memory.loadedFromLink
                ? null
                : creep.pos.findClosestByRange(myStructures.filter(
                    (structure) =>
                        structure.structureType === STRUCTURE_LINK &&
                        structure.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                ));
            let dropoff = nearestLink;
            if (!dropoff && room.storage &&
                room.storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                dropoff = room.storage;
            }
            if (!dropoff && room.terminal &&
                room.terminal.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                dropoff = room.terminal;
            }

            // 2. Otherwise fill Spawns, Extensions, or Towers
            if (!dropoff) {
                const primary = myStructures.filter(
                    (s) =>
                        (s.structureType === STRUCTURE_SPAWN ||
                         s.structureType === STRUCTURE_EXTENSION ||
                         s.structureType === STRUCTURE_TOWER) &&
                        s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                );
                if (primary.length > 0) {
                    dropoff = creep.pos.findClosestByRange(primary) || primary[0];
                }
            }

            // 3. Otherwise fill any Container or hand off directly to Pioneer Harvesters/Builders
            if (!dropoff) {
                const containers = roomCache.get(room, FIND_STRUCTURES).filter(
                    (s) =>
                        s.structureType === STRUCTURE_CONTAINER &&
                        s.store.getFreeCapacity(RESOURCE_ENERGY) > 0 &&
                        (!creep.memory.loadedFromLink ||
                            !sources.some((source) => s.pos.inRangeTo(source, 2)))
                );
                if (containers.length > 0) {
                    dropoff = creep.pos.findClosestByRange(containers) || containers[0];
                }
            }

            if (!dropoff) {
                const workers = roomCache.get(room, FIND_MY_CREEPS).filter(
                    (c) =>
                        (c.memory.role === 'harvester' || c.memory.role === 'builder' || c.memory.role === 'upgrader') &&
                        c.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                );
                if (workers.length > 0) {
                    dropoff = creep.pos.findClosestByRange(workers) || workers[0];
                }
            }

            if (dropoff) {
                const res = relay.transferWithTrace(creep, dropoff, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    creep.moveTo(dropoff, {
                        visualizePathStyle: { stroke: '#00e676' },
                        reusePath: 6,
                        ignoreCreeps: true,
                        maxRooms: 1
                    });
                }
            }
            return;
        }

        // ============================================================
        // PHASE 2: RETURN TO DONOR COLONY & LOAD FROM STORAGE
        // ============================================================
        if (creep.room.name !== homeRoom) {
            creep.moveTo(new RoomPosition(25, 25, homeRoom), {
                range: 20,
                visualizePathStyle: { stroke: '#00e5ff' },
                reusePath: 8
            });
            return;
        }

        if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
            creep.moveTo(25, 25, { reusePath: 2, maxRooms: 1 });
            return;
        }

        const home = creep.room;
        const availableLinks = roomCache.get(home, FIND_MY_STRUCTURES).filter(
            (structure) =>
                structure.structureType === STRUCTURE_LINK &&
                (structure.store[RESOURCE_ENERGY] || 0) > 0
        );
        const nearestLink = creep.pos.findClosestByRange(availableLinks);
        if (nearestLink) {
            creep.memory.loadedFromLink = true;
            if (creep.withdraw(nearestLink, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                creep.moveTo(nearestLink, {
                    visualizePathStyle: { stroke: '#00e5ff' },
                    reusePath: 6,
                    ignoreCreeps: true,
                    maxRooms: 1
                });
            }
        } else if (home.storage && (home.storage.store[RESOURCE_ENERGY] || 0) > 5000) {
            if (creep.withdraw(home.storage, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                creep.moveTo(home.storage, {
                    visualizePathStyle: { stroke: '#00e5ff' },
                    reusePath: 6,
                    ignoreCreeps: true,
                    maxRooms: 1
                });
            }
        } else if (home.terminal &&
                   (home.terminal.store[RESOURCE_ENERGY] || 0) > 5000) {
            if (creep.withdraw(home.terminal, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                creep.moveTo(home.terminal, {
                    visualizePathStyle: { stroke: '#00e5ff' },
                    reusePath: 6,
                    ignoreCreeps: true,
                    maxRooms: 1
                });
            }
        } else {
            const containers = roomCache.get(home, FIND_STRUCTURES).filter(
                (structure) =>
                    structure.structureType === STRUCTURE_CONTAINER &&
                    (structure.store[RESOURCE_ENERGY] || 0) > creep.store.getCapacity()
            ).sort((a, b) => creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b));

            if (containers.length > 0) {
                const container = containers[0];
                if (creep.withdraw(container, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                    creep.moveTo(container, {
                        visualizePathStyle: { stroke: '#00e5ff' },
                        reusePath: 6,
                        ignoreCreeps: true,
                        maxRooms: 1
                    });
                }
            }
        }
    }
};

module.exports = roleInterHauler;
