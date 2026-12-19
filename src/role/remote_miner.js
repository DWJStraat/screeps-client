import _ from 'lodash';
import relay from '../action/relay';

const roleRemoteMiner = {
    run: function(creep) {
        // Transform into a local static_miner immediately if a Spawn construction site exists in this room
        const spawnSite = creep.room.find(FIND_CONSTRUCTION_SITES, {
            filter: (s) => s.structureType === STRUCTURE_SPAWN
        }).at(0);

        if (spawnSite) {
            creep.memory.role = 'static_miner';
            creep.memory.homeRoom = creep.room.name;
            delete creep.memory.targetRoom;
            delete creep.memory.sourceId;
            delete creep.memory.arrived;
            return;
        }

        // Auto-recover targetRoom from Memory.remoteMines if spawned manually
        if (!creep.memory.targetRoom && Memory.remoteMines) {
            const homeRoom = creep.memory.homeRoom || creep.room.name;
            const assigned = Object.keys(Memory.remoteMines).find(
                (rName) => Memory.remoteMines[rName] && Memory.remoteMines[rName].homeRoom === homeRoom
            ) || Object.keys(Memory.remoteMines).at(0);
            if (assigned) {
                creep.memory.targetRoom = assigned;
            }
        }

        const targetRoom = creep.memory.targetRoom;
        if (!targetRoom) return;

        // 1. Travel to the target remote room
        if (creep.room.name !== targetRoom) {
            creep.moveTo(new RoomPosition(25, 25, targetRoom), {
                range: 20,
                visualizePathStyle: { stroke: '#ffab00' },
                reusePath: 5
            });
            return;
        }

        if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
            creep.moveTo(25, 25, { reusePath: 2 });
            return;
        }

        // 2. Assign an unoccupied source in the remote room if none is bound
        let source = creep.memory.sourceId ? Game.getObjectById(creep.memory.sourceId) : null;
        if (!source) {
            const sources = creep.room.find(FIND_SOURCES);
            const assignedIds = _.filter(
                Game.creeps,
                // @ts-ignore
                (c) => c.id !== creep.id && c.memory.role === 'remote_miner' && c.memory.targetRoom === targetRoom
            // @ts-ignore
            ).map((c) => c.memory.sourceId);

            source = sources.find((s) => !assignedIds.includes(s.id)) || sources.at(0);
            if (source) {
                creep.memory.sourceId = source.id;
            }
        }

        if (!source) return;

        // 3. Move onto an existing container next to the source (or any adjacent tile) and lock position
        if (creep.pos.isNearTo(source)) {
            creep.memory.arrived = true;
        }

        if (!creep.memory.arrived) {
            // @ts-ignore
            const container = source.pos.findInRange(FIND_STRUCTURES, 1, {
                filter: (s) => s.structureType === STRUCTURE_CONTAINER
            }).at(0);

            creep.moveTo(container || source, {
                visualizePathStyle: { stroke: '#ffab00' },
                reusePath: 3,
                maxRooms: 1
            });
            return;
        }

        // 4. Maintain, repair, or build a drop container within range 1 (standing tile first)
        const nearbyContainers = creep.pos.findInRange(FIND_STRUCTURES, 1, {
            filter: (s) => s.structureType === STRUCTURE_CONTAINER
        });
        nearbyContainers.sort((a, b) => {
            const aStanding = (a.pos.x === creep.pos.x && a.pos.y === creep.pos.y) ? 0 : 1;
            const bStanding = (b.pos.x === creep.pos.x && b.pos.y === creep.pos.y) ? 0 : 1;
            if (aStanding !== bStanding) return aStanding - bStanding;
            return (a.hits / a.hitsMax) - (b.hits / b.hitsMax);
        });

        const container = nearbyContainers.at(0);

        if (container) {
            // Repair whenever container drops below 90% HP (remote containers decay 5,000 HP every 100 ticks)
            if (container.hits < container.hitsMax * 0.9 && creep.getActiveBodyparts(WORK) > 0) {
                if (creep.store[RESOURCE_ENERGY] === 0 && container.store[RESOURCE_ENERGY] > 0) {
                    creep.withdraw(container, RESOURCE_ENERGY);
                    return;
                }
                if (creep.store[RESOURCE_ENERGY] > 0) {
                    creep.repair(container);
                    return;
                }
            }
        }

        const storedEnergy = creep.store[RESOURCE_ENERGY] || 0;
        const hasEnergyCapacity = creep.store.getCapacity(RESOURCE_ENERGY) > 0;
        const isFull = hasEnergyCapacity && creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0;
        const adjacentStores = hasEnergyCapacity
            ? creep.pos.findInRange(FIND_STRUCTURES, 1, {
                filter: (s) =>
                    (s.structureType === STRUCTURE_LINK ||
                        s.structureType === STRUCTURE_CONTAINER ||
                        s.structureType === STRUCTURE_STORAGE) &&
                    s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
            })
            : [];
        adjacentStores.sort((a, b) => {
            if (a.structureType === STRUCTURE_LINK && b.structureType !== STRUCTURE_LINK) return -1;
            if (b.structureType === STRUCTURE_LINK && a.structureType !== STRUCTURE_LINK) return 1;
            return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
        });
        const adjacentStore = adjacentStores[0] || null;

        if (isFull && adjacentStore) {
            if (creep.transfer(adjacentStore, RESOURCE_ENERGY) === OK) {
                creep.harvest(source);
                return;
            }
        }

        if (!adjacentStore && relay.run(creep)) {
            return;
        }

        if (!container && storedEnergy >= 20 && creep.getActiveBodyparts(WORK) > 0) {
            // Build or place a container directly under the miner's feet if none exists nearby
            const site = creep.pos.findInRange(FIND_CONSTRUCTION_SITES, 1, {
                filter: (s) => s.structureType === STRUCTURE_CONTAINER
            }).at(0);

            if (site) {
                creep.build(site);
                return;
            }
            if (creep.room.find(FIND_CONSTRUCTION_SITES).length < 5) {
                creep.pos.createConstructionSite(STRUCTURE_CONTAINER);
            }
        }

        if (isFull && !adjacentStore && storedEnergy > 0 && creep.getActiveBodyparts(WORK) > 0) {
            const flows = Memory.flows || {};

            // @ts-ignore
            if (flows.building !== false) {
                const sitesInRange = creep.pos.findInRange(FIND_CONSTRUCTION_SITES, 3);
                const nonRoadSites = sitesInRange.filter((s) => s.structureType !== STRUCTURE_ROAD);
                const site = (nonRoadSites.length > 0 ? nonRoadSites : sitesInRange).at(0);
                if (site && creep.build(site) === OK) {
                    return;
                }
            }

            const controller = creep.room.controller;
            if (
                // @ts-ignore
                flows.upgrading !== false &&
                controller &&
                controller.my &&
                creep.pos.inRangeTo(controller, 3) &&
                creep.upgradeController(controller) === OK
            ) {
                return;
            }
        }

        // 5. Harvest the source
        creep.harvest(source);
    }
};

export default roleRemoteMiner;
