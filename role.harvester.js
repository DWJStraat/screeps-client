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

function shouldRecycleExcess(creep) {
    if (creep.memory.targetRoom) return false;
    const room = creep.room;
    if (!room.controller || !room.controller.my) return false;

    const spawns = roomCache.get(room, FIND_MY_SPAWNS);
    if (spawns.length === 0) return false;

    // Never recycle if controller downgrade is below 50%
    const maxDowngrade = CONTROLLER_DOWNGRADE[room.controller.level] || 20000;
    if (room.controller.level > 0 && room.controller.ticksToDowngrade < maxDowngrade * 0.5) {
        return false;
    }

    const myCreeps = roomCache.get(room, FIND_MY_CREEPS);
    const carriers = myCreeps.filter((c) => c.memory.role === 'carrier');
    const miners = myCreeps.filter((c) => c.memory.role === 'static_miner');
    if (carriers.length < 2 || miners.length < 1) return false;

    // Keep at most 1 freshest harvester as a safety reserve; recycle older extras
    const harvesters = myCreeps
        .filter((c) => c.memory.role === 'harvester' && !c.memory.targetRoom)
        .sort((a, b) => (b.ticksToLive || 1500) - (a.ticksToLive || 1500));

    if (harvesters.length <= 1) return false;
    return harvesters.at(0).id !== creep.id;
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

        if (creep.memory.homeRoom && creep.room.name !== creep.memory.homeRoom) {
            creep.moveTo(new RoomPosition(25, 25, creep.memory.homeRoom), {
                range: 20,
                visualizePathStyle: { stroke: '#00e5ff' },
                reusePath: 8
            });
            return;
        }

        const room = creep.room;
        const carried = creep.store[RESOURCE_ENERGY] || 0;
        const freeCap = creep.store.getFreeCapacity(RESOURCE_ENERGY);

        // 2. Auto-recycle excess harvesters at nearest Spawn to reclaim energy & eliminate idle CPU
        if (shouldRecycleExcess(creep)) {
            const spawns = roomCache.get(room, FIND_MY_SPAWNS);
            const spawn = creep.pos.findClosestByRange(spawns) || spawns.at(0);
            if (spawn) {
                if (carried > 0 && spawn.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                    if (creep.transfer(spawn, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                        smartMove(creep, spawn, 1, '#ffab00');
                    }
                    return;
                }
                if (spawn.recycleCreep(creep) === ERR_NOT_IN_RANGE) {
                    smartMove(creep, spawn, 1, '#ffab00');
                }
                return;
            }
        }

        // Toggle between harvesting/gathering and working
        if (creep.memory.working && carried === 0) {
            creep.memory.working = false;
        }
        if (!creep.memory.working && freeCap === 0) {
            creep.memory.working = true;
        }

        const flows = Memory.flows || {};
        const isPioneer = Boolean(creep.memory.targetRoom);

        // ============================================================
        // PHASE 1: DELIVER / BUILD / UPGRADE (NEVER FREEZE WITH ENERGY)
        // ============================================================
        if (creep.memory.working) {
            const allSites = roomCache.get(room, FIND_CONSTRUCTION_SITES);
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

            const myStructures = roomCache.get(room, FIND_MY_STRUCTURES);
            const extensions = myStructures.filter(
                (s) =>
                    s.structureType === STRUCTURE_EXTENSION &&
                    s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
            );
            if (extensions.length > 0) {
                const target = creep.pos.findClosestByRange(extensions) || extensions.at(0);
                const res = relay.transferWithTrace(creep, target, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    smartMove(creep, target, 1, '#00e676');
                }
                return;
            }

            const spawns = myStructures.filter(
                (s) =>
                    s.structureType === STRUCTURE_SPAWN &&
                    s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
            );
            if (spawns.length > 0) {
                const target = creep.pos.findClosestByRange(spawns) || spawns.at(0);
                const res = relay.transferWithTrace(creep, target, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    smartMove(creep, target, 1, '#00e676');
                }
                return;
            }

            const spawnSite = allSites.find((s) => s.structureType === STRUCTURE_SPAWN);
            if (spawnSite) {
                if (creep.build(spawnSite) === ERR_NOT_IN_RANGE) {
                    smartMove(creep, spawnSite, 3, '#00e5ff');
                }
                return;
            }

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

            if (room.storage && room.storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                const res = relay.transferWithTrace(creep, room.storage, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    smartMove(creep, room.storage, 1, '#00e676');
                }
                return;
            }

            if ((isPioneer || flows.upgrading !== false) && ctrl && ctrl.my) {
                if (creep.upgradeController(ctrl) === ERR_NOT_IN_RANGE) {
                    smartMove(creep, ctrl, 3, '#00e5ff');
                }
                return;
            }

            if (relay.run(creep)) {
                return;
            }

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
        // PHASE 2: GATHER ENERGY (Containers / Storage / Links -> Drops -> Sources)
        // ============================================================
        const allStructures = roomCache.get(room, FIND_STRUCTURES);
        const energyStores = allStructures.filter((structure) => {
            const type = structure.structureType;
            const isEnergyStore =
                type === STRUCTURE_CONTAINER ||
                type === STRUCTURE_STORAGE ||
                type === STRUCTURE_LINK;
            return isEnergyStore &&
                (type === STRUCTURE_CONTAINER || structure.my) &&
                (structure.store[RESOURCE_ENERGY] || 0) > 0;
        });
        if (energyStores.length > 0) {
            const source = creep.pos.findClosestByRange(energyStores);
            if (creep.withdraw(source, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                smartMove(creep, source, 1, '#00e5ff');
            }
            return;
        }

        const drops = roomCache.get(room, FIND_DROPPED_RESOURCES).filter(
            (resource) => resource.resourceType === RESOURCE_ENERGY && resource.amount >= 25
        );
        if (drops.length > 0) {
            const drop = creep.pos.findClosestByRange(drops);
            if (creep.pickup(drop) === ERR_NOT_IN_RANGE) {
                smartMove(creep, drop, 1, '#00e5ff');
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
            creep.memory.working = true;
        }
    }
};
module.exports = roleHarvester;
