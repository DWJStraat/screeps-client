const relay = require('action.relay');
const roomCache = require('room.cache');

function smartMove(creep, target, range, strokeColor) {
    const posKey = `${creep.pos.x},${creep.pos.y}`;
    if (creep.memory.lastPos === posKey && creep.fatigue === 0) {
        creep.memory.stuckTicks = (creep.memory.stuckTicks || 0) + 1;
    } else {
        creep.memory.stuckTicks = 0;
    }
    creep.memory.lastPos = posKey;

    const isStuck = (creep.memory.stuckTicks || 0) >= 3;
    creep.moveTo(target, {
        range,
        visualizePathStyle: { stroke: strokeColor },
        reusePath: isStuck ? 0 : 6,
        ignoreCreeps: !isStuck,
        maxRooms: 1
    });
}

const roleHarvester = {
    run: function(creep) {
        // 1. Pioneer transit: travel to targetRoom and stay until Spawn + initial sites are built
        if (creep.memory.targetRoom) {
            if (creep.room.name !== creep.memory.targetRoom) {
                creep.moveTo(new RoomPosition(25, 25, creep.memory.targetRoom), {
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
            const hasSpawn = roomCache.get(creep.room, FIND_MY_SPAWNS).length > 0;
            const hasSites = roomCache.get(creep.room, FIND_CONSTRUCTION_SITES).length > 0;
            if (hasSpawn && !hasSites) {
                creep.memory.homeRoom = creep.room.name;
                delete creep.memory.targetRoom;
            }
        }

        const carried = creep.store[RESOURCE_ENERGY] || 0;
        const freeCap = creep.store.getFreeCapacity(RESOURCE_ENERGY);

        // Toggle between harvesting/gathering and working
        if (creep.memory.working && carried === 0) {
            creep.memory.working = false;
        }
        if (!creep.memory.working && freeCap === 0) {
            creep.memory.working = true;
        }

        const room = creep.room;
        const flows = Memory.flows || {};
        const isPioneer = Boolean(creep.memory.targetRoom);

        // ============================================================
        // PHASE 1: DELIVER / BUILD / UPGRADE (NEVER FREEZE WITH ENERGY)
        // ============================================================
        if (creep.memory.working) {
            // Priority 1 (Highest): Build any Spawn construction site first of all
            const allSites = roomCache.get(room, FIND_CONSTRUCTION_SITES);
            const spawnSite = allSites.find((s) => s.structureType === STRUCTURE_SPAWN);
            if (spawnSite) {
                if (creep.build(spawnSite) === ERR_NOT_IN_RANGE) {
                    smartMove(creep, spawnSite, 3, '#00e5ff');
                }
                return;
            }

            // Priority 2: Emergency Controller Upgrade if ticksToDowngrade is below 50% of max for current RCL
            const ctrl = room.controller;
            if (ctrl && ctrl.my && ctrl.level > 0) {
                const maxDowngrade = CONTROLLER_DOWNGRADE[ctrl.level] || 20000;
                if (ctrl.ticksToDowngrade < maxDowngrade * 0.5) {
                    if (creep.upgradeController(ctrl) === ERR_NOT_IN_RANGE) {
                        smartMove(creep, ctrl, 3, '#00e5ff');
                    }
                    return;
                }
            }

            // Priority 3: Refill Spawns & Extensions
            const myStructures = roomCache.get(room, FIND_MY_STRUCTURES);
            const spawnExts = myStructures.filter(
                (s) =>
                    (s.structureType === STRUCTURE_SPAWN || s.structureType === STRUCTURE_EXTENSION) &&
                    s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
            );
            if (spawnExts.length > 0) {
                const target = creep.pos.findClosestByRange(spawnExts) || spawnExts.at(0);
                const res = relay.transferWithTrace(creep, target, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    smartMove(creep, target, 1, '#00e676');
                }
                return;
            }

            // Priority 4: Refill Towers below 80%
            if (flows.towers !== false) {
                const towers = myStructures.filter(
                    (s) =>
                        s.structureType === STRUCTURE_TOWER &&
                        s.store[RESOURCE_ENERGY] < s.store.getCapacity(RESOURCE_ENERGY) * 0.8
                );
                if (towers.length > 0) {
                    const target = creep.pos.findClosestByRange(towers) || towers.at(0);
                    const res = relay.transferWithTrace(creep, target, '#00e676');
                    if (res === ERR_NOT_IN_RANGE) {
                        smartMove(creep, target, 1, '#00e676');
                    }
                    return;
                }
            }

            // Priority 5: Build remaining construction sites (always active for pioneers, or when flows.building !== false)
            if ((isPioneer || flows.building !== false) && allSites.length > 0) {
                const nonRoads = allSites.filter((s) => s.structureType !== STRUCTURE_ROAD);
                const pool = nonRoads.length > 0 ? nonRoads : allSites;
                const site = creep.pos.findClosestByRange(pool) || pool.at(0);
                if (site) {
                    if (creep.build(site) === ERR_NOT_IN_RANGE) {
                        smartMove(creep, site, 3, '#ffab00');
                    }
                    return;
                }
            }

            // Priority 6: Deposit into Storage or non-source Buffer Containers
            if (room.storage && room.storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                const res = relay.transferWithTrace(creep, room.storage, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    smartMove(creep, room.storage, 1, '#00e676');
                }
                return;
            }

            // Priority 7: Routine Controller Upgrade (always active for pioneers, or when flows.upgrading !== false)
            if ((isPioneer || flows.upgrading !== false) && ctrl && ctrl.my) {
                if (creep.upgradeController(ctrl) === ERR_NOT_IN_RANGE) {
                    smartMove(creep, ctrl, 3, '#00e5ff');
                }
                return;
            }

            // Priority 8 (Anti-Freeze Fallback): Hand off energy to any builder/upgrader or switch back to gathering
            const needyCreeps = roomCache.get(room, FIND_MY_CREEPS).filter(
                (c) =>
                    (c.memory.role === 'builder' || c.memory.role === 'upgrader') &&
                    c.store.getFreeCapacity(RESOURCE_ENERGY) > 0
            );
            if (needyCreeps.length > 0) {
                const target = creep.pos.findClosestByRange(needyCreeps) || needyCreeps.at(0);
                if (creep.transfer(target, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                    smartMove(creep, target, 1, '#00e676');
                }
                return;
            }

            if (freeCap > 0) {
                creep.memory.working = false;
            }
            return;
        }

        // ============================================================
        // PHASE 2: GATHER ENERGY (Drops -> Containers -> Storage -> Active Sources)
        // ============================================================
        const drops = roomCache.get(room, FIND_DROPPED_RESOURCES).filter(
            (r) => r.resourceType === RESOURCE_ENERGY && r.amount >= 25
        );
        if (drops.length > 0) {
            drops.sort((a, b) => b.amount - a.amount);
            const drop = drops.at(0);
            if (creep.pickup(drop) === ERR_NOT_IN_RANGE) {
                smartMove(creep, drop, 1, '#00e5ff');
            }
            return;
        }

        const allStructures = roomCache.get(room, FIND_STRUCTURES);
        const containers = allStructures.filter(
            (s) => s.structureType === STRUCTURE_CONTAINER && (s.store[RESOURCE_ENERGY] || 0) >= 25
        );
        if (containers.length > 0) {
            containers.sort((a, b) => (b.store[RESOURCE_ENERGY] || 0) - (a.store[RESOURCE_ENERGY] || 0));
            const cont = containers.at(0);
            if (creep.withdraw(cont, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                smartMove(creep, cont, 1, '#00e5ff');
            }
            return;
        }

        if (room.storage && (room.storage.store[RESOURCE_ENERGY] || 0) > 100) {
            if (creep.withdraw(room.storage, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                smartMove(creep, room.storage, 1, '#00e5ff');
            }
            return;
        }

        const activeSources = roomCache.get(room, FIND_SOURCES_ACTIVE);
        const source = creep.pos.findClosestByRange(activeSources) || activeSources.at(0);
        if (source) {
            if (creep.harvest(source) === ERR_NOT_IN_RANGE) {
                smartMove(creep, source, 1, '#ffab00');
            }
        } else if (carried > 0) {
            // If all sources are temporarily regenerating and we carry partial energy, put it to work
            creep.memory.working = true;
        }
    }
};

module.exports = roleHarvester;
