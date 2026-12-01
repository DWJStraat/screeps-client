const phases = require('spawner_phases');
const numbers = require('spawner_numbers');
const creepbuilder = require('creepbuilder');
const memory = require('spawn_memory_handler');
const roomCache = require('room.cache');

const TRAVEL_BUFFER_TICKS = 25;

function isHealthyCreep(creep) {
    if (creep.spawning || creep.ticksToLive === undefined) {
        return true;
    }
    const spawnDuration = creep.body.length * CREEP_SPAWN_TIME;
    return creep.ticksToLive > (spawnDuration + TRAVEL_BUFFER_TICKS);
}

function getEffectiveEnergyTarget(role, defaultTarget, maxEnergy) {
    const caps = Memory.roleEnergyCaps || {};
    const customCap = Number(caps[role]);
    if (customCap && customCap > 0) {
        return Math.min(maxEnergy, customCap);
    }
    return defaultTarget;
}

const spawner = {
    run: function(spawn) {
        memory.run(spawn);

        const room = spawn.room;
        const flows = Memory.flows || {};
        const hostiles = roomCache.get(room, FIND_HOSTILE_CREEPS);
        if (hostiles.length > 0 && flows.towers === false) {
            Memory.flows.towers = true;
        }

        // 0. Process manual HMI Preset Spawn Queue first
        if (spawn.spawning === null && Array.isArray(Memory.spawnQueue) && Memory.spawnQueue.length > 0) {
            const nextOrder = Memory.spawnQueue.at(0);
            if (!nextOrder.roomName || nextOrder.roomName === room.name) {
                const budget = Math.min(room.energyAvailable, nextOrder.energy || room.energyAvailable);
                if (creepbuilder.run(nextOrder.role, budget, spawn) === OK) {
                    Memory.spawnQueue.shift();
                    return;
                }
            }
        }

        phases.run(spawn);
        numbers.run(spawn);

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
            builder: 0
        };
        let currentMinerWorkParts = 0;

        for (const c of roomCache.get(room, FIND_MY_CREEPS)) {
            if (!isHealthyCreep(c)) continue;
            const role = c.memory.role;
            if (localCounts[role] !== undefined) {
                localCounts[role] += 1;
            }
            if (role === 'static_miner') {
                currentMinerWorkParts += c.getActiveBodyparts(WORK);
            }
        }

        // 2. Resolve local room quotas (from serverQuotas or lightweight safe fallback)
        const serverRoomQuota = Memory.serverQuotas && Memory.serverQuotas[room.name];
        const sources = roomCache.get(room, FIND_SOURCES);
        const cachedSlots = Memory.miningSlots && Memory.miningSlots[room.name];
        const sourceSlots = Array.isArray(cachedSlots) ? cachedSlots.length : (sources.length * 2);

        const rolesQuota = (serverRoomQuota && serverRoomQuota.roles) || {
            guard: hostiles.length > 0 ? Math.min(5, hostiles.length + 1) : 0,
            harvester: localCounts.carrier === 0 ? 2 : 0,
            static_miner: flows.mining !== false ? sources.length : 0,
            carrier: flows.carriers !== false && localCounts.static_miner > 0 ? sources.length * 2 : 0,
            upgrader: flows.upgrading !== false ? 1 : 0,
            builder: flows.building !== false && roomCache.get(room, FIND_CONSTRUCTION_SITES).length > 0 ? 1 : 0
        };

        const energy = room.energyAvailable;
        const max_energy = room.energyCapacityAvailable;

        const needStaticMiner =
            localCounts.static_miner < sourceSlots &&
            localCounts.static_miner < rolesQuota.static_miner &&
            currentMinerWorkParts < sources.length * 5;

        // 3. Local Room Priority Dispatch (O(1) comparisons)
        const localDispatchOrder = [
            { role: 'guard', need: localCounts.guard < rolesQuota.guard, minE: localCounts.guard === 0 ? 130 : Math.min(max_energy, 550) },
            { role: 'harvester', need: localCounts.harvester < rolesQuota.harvester, minE: 200 },
            { role: 'static_miner', need: needStaticMiner, minE: Math.min(max_energy, 550) },
            { role: 'carrier', need: localCounts.carrier < rolesQuota.carrier, minE: Math.min(max_energy, 600) },
            { role: 'upgrader', need: localCounts.upgrader < rolesQuota.upgrader, minE: Math.min(max_energy, 550) },
            { role: 'builder', need: localCounts.builder < rolesQuota.builder, minE: Math.min(max_energy, 550) }
        ];

        for (const item of localDispatchOrder) {
            if (!item.need) continue;
            const threshold = getEffectiveEnergyTarget(item.role, item.minE, max_energy);
            if (energy >= threshold) {
                creepbuilder.run(item.role, energy, spawn);
            }
            return;
        }

        // 4. Execute Outsourced Global Production Orders assigned to this colony by productionBroker.js
        const globalOrders = Array.isArray(Memory.globalOrders) ? Memory.globalOrders : [];
        for (let i = 0; i < globalOrders.length; i++) {
            const order = globalOrders[i];
            if (!order || order.assignedRoom !== room.name) continue;

            // Prevent pioneer pile-ups: never exceed 3 total harvesters inside or en route to targetRoom
            if (order.role === 'harvester' && order.targetRoom) {
                let totalAssigned = 0;
                for (const name in Game.creeps) {
                    const c = Game.creeps[name];
                    if (
                        c.memory.role === 'harvester' &&
                        (c.room.name === order.targetRoom || c.memory.targetRoom === order.targetRoom)
                    ) {
                        totalAssigned += 1;
                    }
                }
                if (totalAssigned >= 3) {
                    Memory.globalOrders.splice(i, 1);
                    i -= 1;
                    continue;
                }
            }

            const threshold = getEffectiveEnergyTarget(order.role, order.minEnergy || 550, max_energy);
            if (energy >= threshold) {
                const mem = { homeRoom: order.targetRoom || room.name };
                if (order.targetRoom) {
                    mem.targetRoom = order.targetRoom;
                }
                const res = creepbuilder.run(order.role, energy, spawn, mem);
                if (res === OK) {
                    Memory.globalOrders.splice(i, 1);
                }
            }
            return;
        }

        // 5. Execute Inter-Room Logistics & Defense Reinforcements from logisticsEngine.js
        const serverLogistics = Memory.serverLogistics && Memory.serverLogistics[room.name];
        if (serverLogistics) {
            const haulRoutes = serverLogistics.haulRoutes || [];
            for (const route of haulRoutes) {
                let activeHaulers = 0;
                for (const name in Game.creeps) {
                    const c = Game.creeps[name];
                    if (c.memory.role === 'inter_hauler' && c.memory.targetRoom === route.targetRoom && isHealthyCreep(c)) {
                        activeHaulers += 1;
                    }
                }
                const haulerCap = getEffectiveEnergyTarget('inter_hauler', Math.min(max_energy, 900), max_energy);
                if (activeHaulers < route.count && energy >= haulerCap) {
                    creepbuilder.run('inter_hauler', energy, spawn, { targetRoom: route.targetRoom, homeRoom: room.name });
                    return;
                }
            }

            const defenseDispatches = serverLogistics.defenseDispatches || [];
            for (const def of defenseDispatches) {
                let activeReinforcements = 0;
                for (const name in Game.creeps) {
                    const c = Game.creeps[name];
                    if (c.memory.role === 'guard' && c.memory.targetRoom === def.targetRoom && isHealthyCreep(c)) {
                        activeReinforcements += 1;
                    }
                }
                const guardCap = getEffectiveEnergyTarget('guard', Math.min(max_energy, 750), max_energy);
                if (activeReinforcements < def.count && energy >= guardCap) {
                    creepbuilder.run('guard', energy, spawn, { targetRoom: def.targetRoom, homeRoom: room.name });
                    return;
                }
            }
        }
    }
};

module.exports = spawner;
