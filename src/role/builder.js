import { get } from '../room/cache';
import { withdrawResource } from '../action/withdraw'; // Update path if needed
import assistMining from '../action/assistMine';

const PRIORITY_TYPES = Array.of(
    STRUCTURE_SPAWN,
    STRUCTURE_EXTENSION,
    STRUCTURE_TOWER,
    STRUCTURE_LINK,
    STRUCTURE_CONTAINER,
    STRUCTURE_STORAGE,
    STRUCTURE_RAMPART
);

const roleBuilder = {
    run: function(creep) {
        const flows = Memory.flows || {};
        // @ts-ignore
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
            delete creep.memory.withdrawTargetId;
        }

        const room = creep.room;
        const allSites = get(room, FIND_CONSTRUCTION_SITES);
        const prioritizedSites = allSites.filter((s) => PRIORITY_TYPES.includes(s.structureType));

        let targetSite = creep.memory.buildTargetId ? Game.getObjectById(creep.memory.buildTargetId) : null;
        if (
            targetSite &&
            prioritizedSites.length > 0 &&
            // @ts-ignore
            !PRIORITY_TYPES.includes(targetSite.structureType)
        ) {
            targetSite = null;
            delete creep.memory.buildTargetId;
        }

        if (!targetSite) {
            const candidatePool = prioritizedSites.length > 0 ? prioritizedSites : allSites;
            if (candidatePool.length > 0) {
                targetSite = creep.pos.findClosestByRange(candidatePool) || candidatePool.at(0);
                if (targetSite) {
                    creep.memory.buildTargetId = targetSite.id;
                }
            }
        }

        // Build or repair when in building mode (or if already carrying energy while not assist-mining)
        if (creep.memory.building || (creep.store[RESOURCE_ENERGY] > 0 && !creep.memory.assistMiningSlot)) {
            delete creep.memory.withdrawTargetId;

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

            const allStructures = get(room, FIND_STRUCTURES);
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

        // Step in to mine open source slots whenever static_miners are short
        if (assistMining.run(creep)) {
            delete creep.memory.withdrawTargetId;
            return;
        }

        // Draw from the closest valid repository using the shared withdraw module
        const withdrawStatus = withdrawResource(creep, RESOURCE_ENERGY, {
            customMove: (c, t) => c.moveTo(t, { reusePath: 6, ignoreCreeps: true, maxRooms: 1 })
        });
        if (withdrawStatus !== false) {
            return;
        }

        // Fallback to nearby dropped energy
        const drops = get(room, FIND_DROPPED_RESOURCES);
        const nearDrop = drops.find(
            (r) => r.resourceType === RESOURCE_ENERGY && r.amount >= 20 && creep.pos.inRangeTo(r, 4)
        );
        if (nearDrop) {
            if (creep.pickup(nearDrop) === ERR_NOT_IN_RANGE) {
                creep.moveTo(nearDrop, { reusePath: 6, ignoreCreeps: true, maxRooms: 1 });
            }
            return;
        }

        // Stay stationed at build site if carriers are active
        // @ts-ignore
        const activeCarriers = flows.carriers !== false
            ? get(room, FIND_MY_CREEPS).filter((c) => c.memory.role === 'carrier').length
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

        const activeSources = get(room, FIND_SOURCES_ACTIVE);
        const source = creep.pos.findClosestByRange(activeSources);
        if (source) {
            if (creep.harvest(source) === ERR_NOT_IN_RANGE) {
                creep.moveTo(source, { reusePath: 8, ignoreCreeps: true, maxRooms: 1 });
            }
        }
    }
};

export default roleBuilder;
