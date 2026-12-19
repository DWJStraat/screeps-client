import { get } from '../room/cache';
import energyRepository from '../action/energyRepository';
import assistMining from '../action/assistMine';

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

        // Upgrade continuously whenever carrying energy (unless actively assist-mining to full capacity)
        if (creep.memory.upgrading || (creep.store[RESOURCE_ENERGY] > 0 && !creep.memory.assistMiningSlot)) {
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
            return;
        }

        const repository = energyRepository.findNearest(creep);
        if (repository) {
            if (creep.withdraw(repository, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                creep.moveTo(repository, { reusePath: 6, ignoreCreeps: true, maxRooms: 1 });
            }
            return;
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
        const activeCarriers = flows.carriers !== false
            ? get(room, FIND_MY_CREEPS).filter((c) => c.memory.role === 'carrier').length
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
