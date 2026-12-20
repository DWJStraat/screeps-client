import spawner_phases from './spawner_phases';
import spawner_numbers from './spawner_numbers';
import creepbuilder from '../../creepbuilder';
import Spawn_memory_handler from './spawn_memory_handler';
import { get } from '../../room/cache';
import { getRoleEnergyCap } from '../../roomBudget';

const TRAVEL_BUFFER_TICKS = 25;
const MAX_UNIT_ENERGY_SHARE = 0.8;

function hasActiveServerPlan() {
    if (Memory.serverPlanExpires && typeof Game !== 'undefined') {
        // @ts-ignore
        if (Game.time > Memory.serverPlanExpires) return false;
    }
    return true;
}

function isHealthyCreep(creep) {
    if (creep.spawning || creep.ticksToLive === undefined) {
        return true;
    }
    const spawnDuration = creep.body.length * CREEP_SPAWN_TIME;
    return creep.ticksToLive > (spawnDuration + TRAVEL_BUFFER_TICKS);
}

function getMaxUnitBudget(maxEnergy, isEmergency = false) {
    if (isEmergency) return maxEnergy;
    return Math.max(200, Math.floor(maxEnergy * MAX_UNIT_ENERGY_SHARE));
}

function getEffectiveEnergyTarget(role, defaultTarget, maxEnergy, isEmergency = false, roomName) {
    if (isEmergency) {
        return Math.min(maxEnergy, defaultTarget);
    }
    const hardCap = getMaxUnitBudget(maxEnergy, false);
    const customCap = getRoleEnergyCap(role, roomName);
    if (customCap && customCap > 0) {
        return Math.min(hardCap, customCap);
    }
    return Math.min(hardCap, defaultTarget);
}

function getRoleSpendBudget(role, energy, maxEnergy, isEmergency = false, roomName) {
    if (isEmergency) {
        return Math.min(energy, maxEnergy);
    }
    const hardCap = getMaxUnitBudget(maxEnergy, false);
    const customCap = getRoleEnergyCap(role, roomName);
    if (customCap && customCap > 0) {
        return Math.min(energy, hardCap, customCap);
    }
    return Math.min(energy, hardCap);
}

function countOpenMiningSlots(room, sources) {
    const cachedSlots = Memory.miningSlots && Memory.miningSlots[room.name];
    if (Array.isArray(cachedSlots) && cachedSlots.length > 0) {
        return cachedSlots.length;
    }

    const terrain = room.getTerrain();
    let count = 0;
    for (const source of sources) {
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                if (dx === 0 && dy === 0) continue;
                const x = source.pos.x + dx;
                const y = source.pos.y + dy;
                if (x <= 0 || x >= 49 || y <= 0 || y >= 49) continue;
                if (terrain.get(x, y) === TERRAIN_MASK_WALL) continue;

                const structures = room.lookForAt(LOOK_STRUCTURES, x, y);
                const blocked = structures.some((s) => OBSTACLE_OBJECT_TYPES.includes(s.structureType));
                if (!blocked) {
                    count += 1;
                }
            }
        }
    }
    return count;
}

const spawner = {
    run: function(spawn) {
        Spawn_memory_handler.run(spawn);
        const room = spawn.room;
        /** @type {{ mining?: any }} */
        const flows = Memory.flows || {};
        const hostiles = get(room, FIND_HOSTILE_CREEPS);
        // @ts-ignore
        if (hostiles.length > 0 && flows.towers === false) {
            // @ts-ignore
            Memory.flows.towers = true;
        }

        const energy = room.energyAvailable;
        const max_energy = room.energyCapacityAvailable;

        // 0. Process manual HMI Preset Spawn Queue first (capped at 80% max_energy)
        if (spawn.spawning === null && Array.isArray(Memory.spawnQueue) && Memory.spawnQueue.length > 0) {
            // @ts-ignore
            const nextOrder = Memory.spawnQueue.at(0);
            if (!nextOrder.roomName || nextOrder.roomName === room.name) {
                const maxAllowed = getMaxUnitBudget(max_energy, false);
                const budget = Math.min(energy, maxAllowed, nextOrder.energy || maxAllowed);
                if (creepbuilder.run(nextOrder.role, budget, spawn) === OK) {
                    // @ts-ignore
                    Memory.spawnQueue.shift();
                    return;
                }
            }
        }

        spawner_phases.run(spawn);
        spawner_numbers.run(spawn);

        if (spawn.spawning !== null) {
            return;
        }

        // 1. Count healthy local creeps in a single pass
        const localCounts = {
            guard: 0,
            harvester: 0,
            static_miner: 0,
            carrier: 0,
            upgrader: 0,
            builder: 0,
            mineral_miner: 0
        };
        for (const c of get(room, FIND_MY_CREEPS)) {
            if (!isHealthyCreep(c)) continue;
            const role = c.memory.role;
            if (role === 'static_miner') {
                if (c.getActiveBodyparts(WORK) > 0) {
                    localCounts.static_miner += 1;
                }
            } else if (localCounts[role] !== undefined) {
                localCounts[role] += 1;
            }
        }

        // 2. Resolve local room quotas
        const serverRoomQuota = hasActiveServerPlan()
            ? (Memory.serverQuotas && Memory.serverQuotas[room.name])
            : null;
        const sources = get(room, FIND_SOURCES);
        const sourceSlots = countOpenMiningSlots(room, sources);
        const minerals = get(room, FIND_MINERALS);
        const hasMineralExtractor = minerals.some((mineral) =>
            mineral.mineralAmount > 0 &&
            mineral.pos.lookFor(LOOK_STRUCTURES).some(
                (structure) => structure.structureType === STRUCTURE_EXTRACTOR
            )
        );

        // Scale carrier count down automatically when miner links + receiver link are active
        const links = get(room, FIND_MY_STRUCTURES).filter(
            (s) => s.structureType === STRUCTURE_LINK
        );
        const hasReceiverLink = links.some(
            (link) => !sources.some((src) => link.pos.inRangeTo(src, 2))
        );
        const unlinkedSources = hasReceiverLink
            ? sources.filter(
                (src) => !links.some((link) => link.pos.inRangeTo(src, 2))
            ).length
            : sources.length;
        const recommendedCarriers = Math.max(1, Math.min(2, unlinkedSources + 1));

        const defaultRoles = {
            guard: hostiles.length > 0 ? Math.min(5, hostiles.length + 1) : 0,
            harvester: (localCounts.carrier === 0 || localCounts.static_miner === 0) ? 2 : 0,
            // @ts-ignore
            static_miner: flows.mining !== false ? sourceSlots : 0,
            // @ts-ignore
            carrier: flows.carriers !== false && localCounts.static_miner > 0 ? recommendedCarriers : 0,
            // @ts-ignore
            upgrader: flows.upgrading !== false ? 1 : 0,
            // @ts-ignore
            builder: flows.building !== false && get(room, FIND_CONSTRUCTION_SITES).length > 0 ? 1 : 0,
            mineral_miner: hasMineralExtractor ? 1 : 0
        };
        const rolesQuota = Object.assign(
            {},
            defaultRoles,
            (serverRoomQuota && serverRoomQuota.roles) || {}
        );

        const isDefenseEmergency = hostiles.length > 0 && localCounts.guard === 0;
        const isEconomyWipeout =
            localCounts.harvester === 0 &&
            (localCounts.carrier === 0 || localCounts.static_miner === 0);

        // Safeguard: never allow serverQuotas to leave a wiped-out room with 0 bootstrap harvesters
        if (isEconomyWipeout && (Number(rolesQuota.harvester) || 0) < 2) {
            rolesQuota.harvester = 2;
        }

        const requestedMinerCount = Number(rolesQuota.static_miner);
        const minerTargetCount = Math.max(
            0,
            Math.min(
                sourceSlots,
                Number.isFinite(requestedMinerCount)
                    ? Math.floor(requestedMinerCount)
                    : sourceSlots
            )
        );
        const needStaticMiner =
            flows.mining !== false &&
            localCounts.static_miner < minerTargetCount;

        // 3. Local Room Priority Dispatch
        const localDispatchOrder = [
            {
                role: 'guard',
                need: localCounts.guard < rolesQuota.guard,
                minE: localCounts.guard === 0 ? 130 : Math.min(max_energy, 550),
                emergency: isDefenseEmergency
            },
            {
                role: 'harvester',
                need: localCounts.harvester < rolesQuota.harvester,
                minE: 200,
                emergency: isEconomyWipeout
            },
            {
                role: 'static_miner',
                need: needStaticMiner,
                minE: Math.min(max_energy, 550),
                emergency: false
            },
            {
                role: 'carrier',
                need: localCounts.carrier < rolesQuota.carrier,
                minE: Math.min(max_energy, 450),
                emergency: false
            },
            {
                role: 'mineral_miner',
                need: (localCounts.mineral_miner || 0) < (rolesQuota.mineral_miner || 0),
                minE: Math.min(max_energy, 650),
                emergency: false
            },
            {
                role: 'upgrader',
                need: localCounts.upgrader < rolesQuota.upgrader,
                minE: Math.min(max_energy, 550),
                emergency: false
            },
            {
                role: 'builder',
                need: localCounts.builder < rolesQuota.builder,
                minE: Math.min(max_energy, 550),
                emergency: false
            }
        ];

        for (const item of localDispatchOrder) {
            if (!item.need) continue;
            const threshold = getEffectiveEnergyTarget(item.role, item.minE, max_energy, item.emergency, room.name);
            const spendBudget = getRoleSpendBudget(item.role, energy, max_energy, item.emergency, room.name);
            if (energy >= threshold) {
                const res = creepbuilder.run(item.role, spendBudget, spawn);
                // If guard fails during an economy wipeout, fall through so harvester can still spawn
                if (res === OK || !(item.role === 'guard' && isEconomyWipeout)) {
                    return;
                }
            } else {
                return;
            }
        }

        // 4. Execute Outsourced Global Production Orders (capped at 80% max_energy)
        const globalOrders = hasActiveServerPlan() && Array.isArray(Memory.globalOrders)
            ? Memory.globalOrders
            : [];
        for (let i = 0; i < globalOrders.length; i++) {
            const order = globalOrders[i];
            if (!order || order.assignedRoom !== room.name) continue;

            if (order.role === 'harvester' && order.targetRoom) {
                let totalAssigned = 0;
                for (const name in Game.creeps) {
                    const c = Game.creeps[name];
                    if (
                        // @ts-ignore
                        c.memory.role === 'harvester' &&
                        // @ts-ignore
                        (c.room.name === order.targetRoom || c.memory.targetRoom === order.targetRoom)
                    ) {
                        totalAssigned += 1;
                    }
                }
                if (totalAssigned >= 3) {
                    // @ts-ignore
                    Memory.globalOrders.splice(i, 1);
                    i -= 1;
                    continue;
                }
            }

            const threshold = getEffectiveEnergyTarget(order.role, order.minEnergy || 550, max_energy, false, room.name);
            const spendBudget = getRoleSpendBudget(order.role, energy, max_energy, false, room.name);
            if (energy >= threshold) {
                const mem = { homeRoom: order.targetRoom || room.name };
                if (order.targetRoom) {
                    mem.targetRoom = order.targetRoom;
                }
                const res = creepbuilder.run(order.role, spendBudget, spawn, mem);
                if (res === OK) {
                    // @ts-ignore
                    Memory.globalOrders.splice(i, 1);
                }
            }
            return;
        }

        // 5. Execute Inter-Room Logistics & Defense Reinforcements (capped at 80% max_energy)
        const serverLogistics = hasActiveServerPlan()
            ? (Memory.serverLogistics && Memory.serverLogistics[room.name])
            : null;
        {
            const routeCounts = {};
            const serverRoutes = serverLogistics && Array.isArray(serverLogistics.haulRoutes)
                ? serverLogistics.haulRoutes
                : [];
            const manualRoutes = Memory.manualEnergyRoutes &&
                Array.isArray(Memory.manualEnergyRoutes[room.name])
                    ? Memory.manualEnergyRoutes[room.name]
                    : [];
            const manualTargets = new Set(
                manualRoutes.filter((route) => route && route.targetRoom).map((route) => route.targetRoom)
            );
            for (const route of serverRoutes.concat(manualRoutes)) {
                if (!route || !route.targetRoom || !Number.isFinite(Number(route.count))) continue;
                routeCounts[route.targetRoom] = Math.max(
                    routeCounts[route.targetRoom] || 0,
                    Math.max(0, Math.floor(Number(route.count)))
                );
            }

            for (const targetRoom of Object.keys(routeCounts)) {
                const count = routeCounts[targetRoom];
                let activeHaulers = 0;
                for (const name in Game.creeps) {
                    const c = Game.creeps[name];
                    if (
                        // @ts-ignore
                        c.memory.role === 'inter_hauler' &&
                        // @ts-ignore
                        c.memory.targetRoom === targetRoom &&
                        // @ts-ignore
                        c.memory.homeRoom === room.name &&
                        isHealthyCreep(c)
                    ) {
                        activeHaulers += 1;
                    }
                }
                const haulerCap = getEffectiveEnergyTarget('inter_hauler', Math.min(max_energy, 900), max_energy, false, room.name);
                const spendBudget = getRoleSpendBudget('inter_hauler', energy, max_energy, false, room.name);
                if (activeHaulers < count && energy >= haulerCap) {
                    creepbuilder.run('inter_hauler', spendBudget, spawn, {
                        targetRoom,
                        homeRoom: room.name,
                        manualEnergyRoute: manualTargets.has(targetRoom)
                    });
                    return;
                }
            }

            const defenseDispatches = serverLogistics && serverLogistics.defenseDispatches || [];
            for (const def of defenseDispatches) {
                let activeReinforcements = 0;
                for (const name in Game.creeps) {
                    const c = Game.creeps[name];
                    // @ts-ignore
                    if (c.memory.role === 'guard' && c.memory.targetRoom === def.targetRoom && isHealthyCreep(c)) {
                        activeReinforcements += 1;
                    }
                }
                const guardCap = getEffectiveEnergyTarget('guard', Math.min(max_energy, 750), max_energy, false, room.name);
                const spendBudget = getRoleSpendBudget('guard', energy, max_energy, false, room.name);
                if (activeReinforcements < def.count && energy >= guardCap) {
                    creepbuilder.run('guard', spendBudget, spawn, { targetRoom: def.targetRoom, homeRoom: room.name });
                    return;
                }
            }
        }
    }
};

export default spawner;
