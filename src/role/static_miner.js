import { transferWithTrace, run as _run } from '../action/relay';

const roleStaticMiner = {
    run: function(creep) {
        const flows = Memory.flows || {};
        // @ts-ignore
        if (flows.mining === false) {
            return;
        }

        // Assignment is handled centrally once per tick by room.miningManager.js
        const source = creep.memory.sourceId ? Game.getObjectById(creep.memory.sourceId) : null;
        const spot = creep.memory.miningSpot;
        if (!source || !spot) {
            return;
        }

        // Always enforce the exact assigned (x, y) slot so pushed miners step right back
        if (creep.pos.x !== spot.x || creep.pos.y !== spot.y) {
            creep.memory.arrived = false;
            creep.memory.hibernating = false;
            creep.moveTo(spot.x, spot.y, {
                visualizePathStyle: { stroke: '#ffab00' },
                reusePath: 8,
                maxRooms: 1
            });
            return;
        }
        creep.memory.arrived = true;

        const storedEnergy = creep.store[RESOURCE_ENERGY] || 0;

        // Fast-path hibernation: if source is dry and creep is already empty, exit immediately to save CPU
        if (source.energy === 0 && storedEnergy === 0) {
            creep.memory.hibernating = true;
            creep.memory.draining = false;
            return;
        }
        creep.memory.hibernating = false;

        const hasCapacity = creep.store.getCapacity(RESOURCE_ENERGY) > 0;
        const isFull = hasCapacity && creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0;

        // Check for adjacent Links, Containers, or Storage with available space
        const adjacentStores = hasCapacity
            ? creep.pos.findInRange(FIND_STRUCTURES, 1, {
                filter: (s) =>
                    (s.structureType === STRUCTURE_LINK ||
                        s.structureType === STRUCTURE_CONTAINER ||
                        s.structureType === STRUCTURE_STORAGE) &&
                    s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
            })
            : [];
        adjacentStores.sort((a, b) => {
            const priority = (structure) => {
                if (structure.structureType === STRUCTURE_LINK) return 0;
                if (structure.structureType === STRUCTURE_CONTAINER) return 1;
                return 2;
            };
            const priorityDiff = priority(a) - priority(b);
            if (priorityDiff !== 0) return priorityDiff;
            return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
        });
        const adjacentStore = adjacentStores[0] || null;

        // When source has dried up: flush all remaining energy into adjacent miner link (or store), then hibernate
        if (source.energy === 0) {
            creep.memory.draining = false;

            if (storedEnergy > 0) {
                if (adjacentStore) {
                    transferWithTrace(creep, adjacentStore, '#ffab00');
                    return;
                }
                if (_run(creep)) {
                    return;
                }
                // Drop any leftover energy if no link/container/creep can take it so the miner can hibernate cleanly
                creep.drop(RESOURCE_ENERGY);
            }

            creep.memory.hibernating = true;
            return;
        }

        // Break out of drain mode immediately if store is empty OR adjacent storage space opened up
        if (storedEnergy === 0 || adjacentStore) {
            creep.memory.draining = false;
        }

        // Offload into adjacent Link/Container whenever full and space is available
        if (isFull && adjacentStore) {
            transferWithTrace(creep, adjacentStore, '#ffab00');
            creep.harvest(source);
            return;
        }

        if (!adjacentStore && _run(creep)) {
            return;
        }

        // Enter or continue stationary drain cycle (repair / build / upgrade until empty)
        if ((isFull || creep.memory.draining) && storedEnergy > 0 && creep.getActiveBodyparts(WORK) > 0) {
            // 1. Repair standing/nearby container or damaged structures within range 3 and lock into drain mode
            const repairTargets = creep.pos.findInRange(FIND_STRUCTURES, 3, {
                filter: (s) =>
                    s.structureType !== STRUCTURE_WALL &&
                    s.structureType !== STRUCTURE_RAMPART &&
                    s.hits < s.hitsMax * 0.9
            });

            if (repairTargets.length > 0) {
                repairTargets.sort((a, b) => {
                    const aIsContainer = a.structureType === STRUCTURE_CONTAINER ? 0 : 1;
                    const bIsContainer = b.structureType === STRUCTURE_CONTAINER ? 0 : 1;
                    if (aIsContainer !== bIsContainer) return aIsContainer - bIsContainer;
                    return (a.hits / a.hitsMax) - (b.hits / b.hitsMax);
                });

                if (creep.repair(repairTargets.at(0)) === OK) {
                    creep.memory.draining = true;
                    return;
                }
            }

            // 2. Build any construction site within range 3 (non-roads first) and lock into drain mode
            // @ts-ignore
            if (flows.building !== false) {
                const sitesInRange = creep.pos.findInRange(FIND_CONSTRUCTION_SITES, 3);
                if (sitesInRange.length > 0) {
                    const nonRoads = sitesInRange.filter((s) => s.structureType !== STRUCTURE_ROAD);
                    const site = (nonRoads.length > 0 ? nonRoads : sitesInRange).at(0);
                    if (creep.build(site) === OK) {
                        creep.memory.draining = true;
                        return;
                    }
                }
            }

            // 3. Upgrade the room Controller if within range 3 and lock into drain mode
            if (
                // @ts-ignore
                flows.upgrading !== false &&
                creep.room.controller &&
                creep.room.controller.my &&
                creep.pos.inRangeTo(creep.room.controller, 3)
            ) {
                if (creep.upgradeController(creep.room.controller) === OK) {
                    creep.memory.draining = true;
                    return;
                }
            }

            // 4. No valid repair/build/upgrade target in range: clear drain flag and drop surplus energy if full
            creep.memory.draining = false;
            if (isFull) {
                creep.drop(RESOURCE_ENERGY);
            }
        }

        // Harvest the assigned source
        creep.harvest(source);
    }
};

export default roleStaticMiner;
