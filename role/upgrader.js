const roomCache = require('room.cache');

const roleUpgrader = {
    run: function(creep) {
        const flows = Memory.flows || {};
        if (flows.upgrading === false) {
            return;
        }
        const assignedRoom = creep.memory.targetRoom || creep.memory.homeRoom;
if (assignedRoom && creep.room.name !== assignedRoom) {
    creep.moveTo(new RoomPosition(25, 25, assignedRoom), { range: 20, reusePath: 8 });
    return;
}
if (creep.memory.targetRoom && creep.room.name === creep.memory.targetRoom) {
    delete creep.memory.targetRoom;
}

        const room = creep.room;
        const controller = room.controller;
        if (!controller || !controller.my) {
            return;
        }

        // Toggle between gathering and upgrading
        if (creep.memory.upgrading && creep.store[RESOURCE_ENERGY] === 0) {
            creep.memory.upgrading = false;
        }
        if (!creep.memory.upgrading && creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0) {
            creep.memory.upgrading = true;
        }

        // Upgrade continuously whenever carrying any energy
        if (creep.store[RESOURCE_ENERGY] > 0) {
            if (creep.upgradeController(controller) === ERR_NOT_IN_RANGE) {
                creep.moveTo(controller, {
                    range: 3,
                    visualizePathStyle: { stroke: '#00e5ff' },
                    reusePath: 8,
                    ignoreCreeps: true,
                    maxRooms: 1
                });
            }
            return;
        }

        // Store is empty (0 energy): check for adjacent Controller Container/Link within range 3
        const allStructures = roomCache.get(room, FIND_STRUCTURES);
        const localStores = allStructures.filter(
            (s) =>
                (s.structureType === STRUCTURE_CONTAINER || s.structureType === STRUCTURE_LINK) &&
                (s.store[RESOURCE_ENERGY] || 0) > 0 &&
                s.pos.inRangeTo(controller, 3)
        );
        localStores.sort((a, b) => {
            if (a.structureType === STRUCTURE_LINK && b.structureType !== STRUCTURE_LINK) return -1;
            if (b.structureType === STRUCTURE_LINK && a.structureType !== STRUCTURE_LINK) return 1;
            return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
        });
        const localStore = localStores[0];

        if (localStore) {
            if (creep.withdraw(localStore, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                creep.moveTo(localStore, { reusePath: 6, ignoreCreeps: true, maxRooms: 1 });
            }
            return;
        }

        // Check for dropped energy within range 3 of the controller
        const drops = roomCache.get(room, FIND_DROPPED_RESOURCES);
        const localDrop = drops.find(
            (r) => r.resourceType === RESOURCE_ENERGY && r.amount > 0 && r.pos.inRangeTo(controller, 3)
        );

        if (localDrop) {
            if (creep.pickup(localDrop) === ERR_NOT_IN_RANGE) {
                creep.moveTo(localDrop, { reusePath: 6, ignoreCreeps: true, maxRooms: 1 });
            }
            return;
        }

        // If carriers are active in this room, stay stationed at the controller and wait for carrier handoff
        const activeCarriers = flows.carriers !== false
            ? roomCache.get(room, FIND_MY_CREEPS).filter((c) => c.memory.role === 'carrier').length
            : 0;

        if (activeCarriers > 0) {
            if (!creep.pos.inRangeTo(controller, 3)) {
                creep.moveTo(controller, {
                    range: 3,
                    visualizePathStyle: { stroke: '#00e5ff' },
                    reusePath: 8,
                    ignoreCreeps: true,
                    maxRooms: 1
                });
            }
            return;
        }

        // Failover (0 carriers): gather from Storage, Containers, or Active Sources
        if (room.storage && (room.storage.store[RESOURCE_ENERGY] || 0) > 100) {
            if (creep.withdraw(room.storage, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                creep.moveTo(room.storage, { reusePath: 8, ignoreCreeps: true, maxRooms: 1 });
            }
            return;
        }

        const containers = allStructures.filter(
            (s) => s.structureType === STRUCTURE_CONTAINER && (s.store[RESOURCE_ENERGY] || 0) > 50
        );
        if (containers.length > 0) {
            const closest = creep.pos.findClosestByRange(containers) || containers.at(0);
            if (creep.withdraw(closest, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                creep.moveTo(closest, { reusePath: 8, ignoreCreeps: true, maxRooms: 1 });
            }
            return;
        }

        const activeSources = roomCache.get(room, FIND_SOURCES_ACTIVE);
        const source = creep.pos.findClosestByRange(activeSources) || activeSources.at(0);
        if (source) {
            if (creep.harvest(source) === ERR_NOT_IN_RANGE) {
                creep.moveTo(source, { reusePath: 8, ignoreCreeps: true, maxRooms: 1 });
            }
        }
    }
};

module.exports = roleUpgrader;
