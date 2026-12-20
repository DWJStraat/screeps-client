import { transferWithTrace, run as _run } from '../action/relay';
import { get } from '../room/cache';
import energyRepository from '../action/energyRepository';
import assistMining from '../action/assistMine';

const TERMINAL_MIN_ENERGY = 2000;
const DEFAULT_TERMINAL_ENERGY_TARGET = 50000;

function isSourceLink(structure, sources) {
    return Boolean(
        structure &&
        structure.structureType === STRUCTURE_LINK &&
        sources.some((src) => structure.pos.inRangeTo(src, 2))
    );
}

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
        ignoreCreeps: isStuck,
        maxRooms: 1
    });
}

function shouldRecycleExcess(creep) {
    if (creep.memory.targetRoom) return false;
    const room = creep.room;
    if (!room.controller || !room.controller.my) return false;

    const spawns = get(room, FIND_MY_SPAWNS);
    if (spawns.length === 0) return false;

    const maxDowngrade = CONTROLLER_DOWNGRADE[room.controller.level] || 20000;
    if (room.controller.level > 0 && room.controller.ticksToDowngrade < maxDowngrade * 0.5) {
        return false;
    }

    const myCreeps = get(room, FIND_MY_CREEPS);
    const carriers = myCreeps.filter((c) => c.memory.role === 'carrier');
    const miners = myCreeps.filter((c) => c.memory.role === 'static_miner');
    if (carriers.length < 1 || miners.length < 1) return false;

    const harvesters = myCreeps
        .filter((c) => c.memory.role === 'harvester' && !c.memory.targetRoom)
        .sort((a, b) => (b.ticksToLive || 1500) - (a.ticksToLive || 1500));

    if (harvesters.length <= 1) return false;
    return harvesters.at(0).id !== creep.id;
}

const roleHarvester = {
    run: function(creep) {
        // 1. Room transit & anti-ping-pong border guard
        const destRoom = creep.memory.targetRoom || creep.memory.homeRoom;
        if (destRoom && creep.room.name !== destRoom) {
            creep.moveTo(new RoomPosition(25, 25, destRoom), {
                range: 15,
                visualizePathStyle: { stroke: '#00e5ff' },
                reusePath: 10
            });
            return;
        }

        // Step off room exit tiles immediately so Screeps doesn't bounce the creep back across the border
        if (creep.pos.x <= 1 || creep.pos.x >= 48 || creep.pos.y <= 1 || creep.pos.y >= 48) {
            creep.moveTo(25, 25, { range: 15, reusePath: 2, maxRooms: 1 });
            return;
        }

        // Once safely inside targetRoom, transition cleanly to homeRoom when Spawn + initial sites are ready
        if (creep.memory.targetRoom && creep.room.name === creep.memory.targetRoom) {
            const hasSpawn = get(creep.room, FIND_MY_SPAWNS).length > 0;
            const hasSites = get(creep.room, FIND_CONSTRUCTION_SITES).length > 0;
            if (hasSpawn && !hasSites) {
                creep.memory.homeRoom = creep.room.name;
                delete creep.memory.targetRoom;
                delete creep.memory.serverAssignedTarget;
                delete creep.memory.serverOriginalHomeRoom;
            }
        }

        const room = creep.room;
        const carried = creep.store[RESOURCE_ENERGY] || 0;
        const freeCap = creep.store.getFreeCapacity(RESOURCE_ENERGY);

        // 2. Auto-recycle excess harvesters at nearest Spawn
        if (shouldRecycleExcess(creep)) {
            const spawns = get(room, FIND_MY_SPAWNS);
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

        // Toggle between gathering and working (finish assistMining fill cycle first)
        if (creep.memory.working && carried === 0) {
            creep.memory.working = false;
        }
        if (!creep.memory.working && freeCap === 0) {
            creep.memory.working = true;
            delete creep.memory.assistMining;
            delete creep.memory.assistMiningSlot;
        }

        const flows = Memory.flows || {};
        const isPioneer = Boolean(creep.memory.targetRoom);
        const sources = get(room, FIND_SOURCES);
        const myStructures = get(room, FIND_MY_STRUCTURES);
        const hostiles = get(room, FIND_HOSTILE_CREEPS);

        // @ts-ignore
        const allowTowers = flows.towers !== false || hostiles.length > 0;
        const towerThreshold = hostiles.length > 0 ? 1.0 : 0.95;
        const needyTowers = allowTowers
            ? myStructures.filter(
                (s) =>
                    s.structureType === STRUCTURE_TOWER &&
                    s.store.getFreeCapacity(RESOURCE_ENERGY) > 0 &&
                    (s.store[RESOURCE_ENERGY] / s.store.getCapacity(RESOURCE_ENERGY)) < towerThreshold
            )
            : [];

        // Interrupt gathering for urgent refills only if not mid-assist-mining (or if under attack)
        const needSpawnEnergy = room.energyAvailable < room.energyCapacityAvailable;
        if (
            !creep.memory.working &&
            carried > 0 &&
            (needSpawnEnergy || needyTowers.length > 0) &&
            (!creep.memory.assistMining || hostiles.length > 0)
        ) {
            if (hostiles.length > 0) {
                delete creep.memory.assistMining;
                delete creep.memory.assistMiningSlot;
            }
            creep.memory.working = true;
        }

        // ============================================================
        // PHASE 1: DELIVER / BUILD / UPGRADE (SPAWNS & EXTENSIONS FIRST)
        // ============================================================
        if (creep.memory.working) {
            const allSites = get(room, FIND_CONSTRUCTION_SITES);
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

            // During active combat, keep towers topped off first so defense never stalls
            if (hostiles.length > 0 && needyTowers.length > 0) {
                needyTowers.sort((a, b) => a.store[RESOURCE_ENERGY] - b.store[RESOURCE_ENERGY]);
                const target = needyTowers.at(0);
                const res = transferWithTrace(creep, target, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    smartMove(creep, target, 1, '#00e676');
                }
                return;
            }

            // 1. Spawns & Extensions (Highest peacetime priority)
            const spawnAndExtensions = myStructures.filter(
                (s) =>
                    (s.structureType === STRUCTURE_SPAWN || s.structureType === STRUCTURE_EXTENSION) &&
                    s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
            );
            if (spawnAndExtensions.length > 0) {
                const target = creep.pos.findClosestByRange(spawnAndExtensions) || spawnAndExtensions.at(0);
                const res = transferWithTrace(creep, target, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    smartMove(creep, target, 1, '#00e676');
                }
                return;
            }

            // 2. Towers below 95%
            if (needyTowers.length > 0) {
                needyTowers.sort((a, b) => a.store[RESOURCE_ENERGY] - b.store[RESOURCE_ENERGY]);
                const target = needyTowers.at(0);
                const res = transferWithTrace(creep, target, '#00e676');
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

            // 3. High-priority Terminal minimum reserve (< 2,000 energy)
            // @ts-ignore
            const allowTerminal = flows.terminal !== false;
            // @ts-ignore
            const terminalMin = typeof flows.terminalMinEnergy === 'number'
                ? flows.terminalMinEnergy
                : TERMINAL_MIN_ENERGY;
            // @ts-ignore
            const terminalTarget = typeof flows.terminalEnergyTarget === 'number'
                ? flows.terminalEnergyTarget
                : DEFAULT_TERMINAL_ENERGY_TARGET;
            const terminal = room.terminal;
            const canUseTerminal = Boolean(
                allowTerminal &&
                terminal &&
                terminal.my &&
                terminal.store.getFreeCapacity(RESOURCE_ENERGY) > 0
            );
            const terminalEnergy = canUseTerminal ? (terminal.store[RESOURCE_ENERGY] || 0) : 0;

            if (canUseTerminal && terminalEnergy < terminalMin) {
                const res = transferWithTrace(creep, terminal, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    smartMove(creep, terminal, 1, '#00e676');
                }
                return;
            }

            // @ts-ignore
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
                const res = transferWithTrace(creep, room.storage, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    smartMove(creep, room.storage, 1, '#00e676');
                }
                return;
            }

            // Low-priority Terminal top-off (up to 50,000) once Storage is full/missing
            if (canUseTerminal && terminalEnergy < terminalTarget) {
                const res = transferWithTrace(creep, terminal, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    smartMove(creep, terminal, 1, '#00e676');
                }
                return;
            }

            // @ts-ignore
            if ((isPioneer || flows.upgrading !== false) && ctrl && ctrl.my) {
                if (creep.upgradeController(ctrl) === ERR_NOT_IN_RANGE) {
                    smartMove(creep, ctrl, 3, '#00e5ff');
                }
                return;
            }

            if (_run(creep)) {
                return;
            }

            const needyCreeps = get(room, FIND_MY_CREEPS).filter(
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
        // PHASE 2: GATHER ENERGY
        // ============================================================
        if (creep.memory.assistMining && assistMining.run(creep, smartMove)) {
            return;
        }

        const allLinks = myStructures.filter((s) => s.structureType === STRUCTURE_LINK);
        const anyLinkHasEnergy = allLinks.some((s) => (s.store[RESOURCE_ENERGY] || 0) > 0);

        const receiverLinks = allLinks.filter(
            (s) => (s.store[RESOURCE_ENERGY] || 0) > 0 && !isSourceLink(s, sources)
        );
        if (receiverLinks.length > 0) {
            const receiverLink = creep.pos.findClosestByRange(receiverLinks);
            if (creep.withdraw(receiverLink, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                smartMove(creep, receiverLink, 1, '#00e5ff');
            }
            return;
        }

        // Fast hub pull from Storage when Spawns, Extensions, or Towers need energy
        if ((needSpawnEnergy || needyTowers.length > 0) && room.storage && (room.storage.store[RESOURCE_ENERGY] || 0) > 0) {
            if (creep.withdraw(room.storage, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                smartMove(creep, room.storage, 1, '#00e5ff');
            }
            return;
        }

        if (assistMining.run(creep, smartMove)) {
            return;
        }

        const repository = energyRepository.findNearest(creep);
        if (
            repository &&
            !isSourceLink(repository, sources) &&
            (!anyLinkHasEnergy || !sources.some((src) => repository.pos.inRangeTo(src, 2)))
        ) {
            if (creep.withdraw(repository, RESOURCE_ENERGY) === ERR_NOT_IN_RANGE) {
                smartMove(creep, repository, 1, '#00e5ff');
            }
            return;
        }

        const drops = get(room, FIND_DROPPED_RESOURCES).filter(
            (resource) =>
                resource.resourceType === RESOURCE_ENERGY &&
                resource.amount >= 25 &&
                (!anyLinkHasEnergy || !sources.some((src) => resource.pos.inRangeTo(src, 2)))
        );
        if (drops.length > 0) {
            const drop = creep.pos.findClosestByRange(drops);
            if (creep.pickup(drop) === ERR_NOT_IN_RANGE) {
                smartMove(creep, drop, 1, '#00e5ff');
            }
            return;
        }

        if (!anyLinkHasEnergy) {
            const activeSources = get(room, FIND_SOURCES_ACTIVE);
            const source = creep.pos.findClosestByRange(activeSources) || activeSources.at(0);
            if (source) {
                if (creep.harvest(source) === ERR_NOT_IN_RANGE) {
                    smartMove(creep, source, 1, '#ffab00');
                }
                return;
            }
        }

        if (carried > 0) {
            creep.memory.working = true;
        }
    }
};

export default roleHarvester;
