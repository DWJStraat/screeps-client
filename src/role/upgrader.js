import { get } from '../room/cache';
import { withdrawResource } from '../action/withdraw'; // Update path if needed
import assistMining from '../action/assistMine';

const roleUpgrader = {
    run: function(creep) {
        const flows = Memory.flows || {};
        // @ts-ignore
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
            delete creep.memory.withdrawTargetId;
        }

        // Upgrade continuously whenever carrying energy (unless actively assist-mining to full capacity)
        if (creep.memory.upgrading || (creep.store[RESOURCE_ENERGY] > 0 && !creep.memory.assistMiningSlot)) {
            delete creep.memory.withdrawTargetId;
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

        // Step in to mine open source slots whenever static_miners are short
        if (assistMining.run(creep)) {
            delete creep.memory.withdrawTargetId;
            return;
        }

        // @ts-ignore
        const activeCarriers = flows.carriers !== false
            ? get(room, FIND_MY_CREEPS).filter((c) => c.memory.role === 'carrier').length
            : 0;

        // Check if this controller already has a dedicated link or container nearby
        const hasControllerBuffer = get(room, FIND_STRUCTURES).some(
            (s) =>
                (s.structureType === STRUCTURE_LINK || s.structureType === STRUCTURE_CONTAINER) &&
                s.pos.inRangeTo(controller, 3)
        );

        // If carriers + a controller buffer exist, stay stationed at the controller instead of walking across the room
        if (activeCarriers > 0 && hasControllerBuffer) {
            const localBuffer = get(room, FIND_STRUCTURES).find(
                (s) =>
                    (s.structureType === STRUCTURE_LINK || s.structureType === STRUCTURE_CONTAINER) &&
                    s.pos.inRangeTo(controller, 3) &&
                    (s.store[RESOURCE_ENERGY] || 0) > 0
            );
            if (localBuffer) {
                if (creep.withdraw(localBuffer, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                    creep.moveTo(localBuffer, { reusePath: 6, ignoreCreeps: true, maxRooms: 1 });
                }
                return;
            }
        } else {
            // Draw from closest valid repository (Link -> Storage -> Container -> Terminal)
            const withdrawStatus = withdrawResource(creep, RESOURCE_ENERGY, {
                usePriorityOrder: true,
                customMove: (c, t) => c.moveTo(t, { reusePath: 6, ignoreCreeps: true, maxRooms: 1 })
            });
            if (withdrawStatus !== false) {
                return;
            }
        }

        // Check for dropped energy within range 3 of the controller
        const drops = get(room, FIND_DROPPED_RESOURCES);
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

        const activeSources = get(room, FIND_SOURCES_ACTIVE);
        const source = creep.pos.findClosestByRange(activeSources) || activeSources.at(0);
        if (source) {
            if (creep.harvest(source) === ERR_NOT_IN_RANGE) {
                creep.moveTo(source, { reusePath: 8, ignoreCreeps: true, maxRooms: 1 });
            }
        }
    }
};

export default roleUpgrader;
