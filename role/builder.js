const roomCache = require('room.cache');

const PRIORITY_TYPES = Array.of(
    STRUCTURE_SPAWN,
    STRUCTURE_EXTENSION,
    STRUCTURE_TOWER,
    STRUCTURE_CONTAINER,
    STRUCTURE_STORAGE,
    STRUCTURE_RAMPART
);

const roleBuilder = {
    run: function(creep) {
        const flows = Memory.flows || {};
        if (flows.building === false) {
            return;
        }

        const targetRoom = creep.memory.targetRoom || creep.memory.homeRoom;
        if (targetRoom && creep.room.name !== targetRoom) {
            creep.moveTo(new RoomPosition(25, 25, targetRoom), {
                range: 20,
                visualizePathStyle: { stroke: '#ffab00' },
                reusePath: 8
            });
            return;
        }

        if (creep.memory.building && creep.store[RESOURCE_ENERGY] === 0) {
            creep.memory.building = false;
        }
        if (!creep.memory.building && creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0) {
            creep.memory.building = true;
        }

        const room = creep.room;
        const allSites = roomCache.get(room, FIND_CONSTRUCTION_SITES);
        const nonRoadSites = allSites.filter((s) => s.structureType !== STRUCTURE_ROAD);

        let targetSite = creep.memory.buildTargetId ? Game.getObjectById(creep.memory.buildTargetId) : null;
        if (targetSite && targetSite.structureType === STRUCTURE_ROAD && nonRoadSites.length > 0) {
            targetSite = null;
            delete creep.memory.buildTargetId;
        }

        if (!targetSite) {
            const candidatePool = nonRoadSites.length > 0 ? nonRoadSites : allSites;
            if (candidatePool.length > 0) {
                const highPriority = candidatePool.filter((s) => PRIORITY_TYPES.includes(s.structureType));
                const pool = highPriority.length > 0 ? highPriority : candidatePool;

                targetSite = creep.pos.findClosestByRange(pool) || pool.at(0);
                if (targetSite) {
                    creep.memory.buildTargetId = targetSite.id;
                }
            }
        }

        // Build or repair whenever carrying energy
        if (creep.store[RESOURCE_ENERGY] > 0) {
            if (targetSite) {
                if (creep.build(targetSite) === ERR_NOT_IN_RANGE) {
                    creep.moveTo(targetSite, {
                        range: 3,
                        visualizePathStyle: { stroke: '#ffab00' },
                        reusePath: 8,
                        ignoreCreeps: true,
                        maxRooms: 1
                    });
                }
                return;
            }

            const allStructures = roomCache.get(room, FIND_STRUCTURES);
            const damaged = allStructures.filter(
                (s) =>
                    s.structureType !== STRUCTURE_WALL &&
                    s.structureType !== STRUCTURE_RAMPART &&
                    s.hits < s.hitsMax * 0.85
            );
            if (damaged.length > 0) {
                damaged.sort((a, b) => (a.hits / a.hitsMax) - (b.hits / b.hitsMax));
                const repairTarget = damaged.at(0);
                if (creep.repair(repairTarget) === ERR_NOT_IN_RANGE) {
                    creep.moveTo(repairTarget, {
                        range: 3,
                        reusePath: 8,
                        ignoreCreeps: true,
                        maxRooms: 1
                    });
                }
            }
            return;
        }

        // Empty store: check nearby drops or stores within 4 tiles
        const drops = roomCache.get(room, FIND_DROPPED_RESOURCES);
        const nearDrop = drops.find(
            (r) => r.resourceType === RESOURCE_ENERGY && r.amount >= 20 && creep.pos.inRangeTo(r, 4)
        );
        if (nearDrop) {
            if (creep.pickup(nearDrop) === ERR_NOT_IN_RANGE) {
                creep.moveTo(nearDrop, { reusePath: 6, ignoreCreeps: true, maxRooms: 1 });
            }
            return;
        }

        const allStructures = roomCache.get(room, FIND_STRUCTURES);
        const availableLinks = allStructures.filter(
            (s) => s.structureType === STRUCTURE_LINK && (s.store[RESOURCE_ENERGY] || 0) > 0
        );
        const nearestLink = creep.pos.findClosestByRange(availableLinks);
        if (nearestLink) {
            if (creep.withdraw(nearestLink, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                creep.moveTo(nearestLink, { reusePath: 6, ignoreCreeps: true, maxRooms: 1 });
            }
            return;
        }
        const nearStore = allStructures.find(
            (s) =>
                (s.structureType === STRUCTURE_CONTAINER || s.structureType === STRUCTURE_STORAGE) &&
                s.store[RESOURCE_ENERGY] >= 50 &&
                creep.pos.inRangeTo(s, 4)
        );
        if (nearStore) {
            if (creep.withdraw(nearStore, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                creep.moveTo(nearStore, { reusePath: 6, ignoreCreeps: true, maxRooms: 1 });
            }
            return;
        }

        // Stay stationed at build site if carriers are active
        const activeCarriers = flows.carriers !== false
            ? roomCache.get(room, FIND_MY_CREEPS).filter((c) => c.memory.role === 'carrier').length
            : 0;

        if (activeCarriers > 0) {
            if (targetSite && !creep.pos.inRangeTo(targetSite, 3)) {
                creep.moveTo(targetSite, {
                    range: 3,
                    visualizePathStyle: { stroke: '#ffab00' },
                    reusePath: 8,
                    ignoreCreeps: true,
                    maxRooms: 1
                });
            }
            return;
        }

        // Failover (0 carriers): gather from Storage, Containers, or Sources
        if (room.storage && room.storage.store[RESOURCE_ENERGY] > 200) {
            if (creep.withdraw(room.storage, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                creep.moveTo(room.storage, { reusePath: 8, ignoreCreeps: true, maxRooms: 1 });
            }
            return;
        }

        const containers = allStructures.filter(
            (s) => s.structureType === STRUCTURE_CONTAINER && s.store[RESOURCE_ENERGY] > 100
        );
        if (containers.length > 0) {
            const closest = creep.pos.findClosestByRange(containers) || containers.at(0);
            if (creep.withdraw(closest, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                creep.moveTo(closest, { reusePath: 8, ignoreCreeps: true, maxRooms: 1 });
            }
            return;
        }

        const activeSources = roomCache.get(room, FIND_SOURCES_ACTIVE);
        const source = creep.pos.findClosestByRange(activeSources);
        if (source) {
            if (creep.harvest(source) === ERR_NOT_IN_RANGE) {
                creep.moveTo(source, { reusePath: 8, ignoreCreeps: true, maxRooms: 1 });
            }
        }
    }
};

module.exports = roleBuilder;
