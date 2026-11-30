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
            const nextOrder = Memory.spawnQueue[0];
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

        // 1. Count healthy creeps in a single pass
        const localCounts = {
            guard: 0, harvester: 0, static_miner: 0, carrier: 0, upgrader: 0, builder: 0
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

        const globalCounts = {
            attacker: 0, hunter: 0, tank: 0, thief: 0, conquer: 0, scout: 0
        };
        const remoteCounts = {};
        const pioneerCounts = {};

        for (const name in Game.creeps) {
            const c = Game.creeps[name];
            const role = c.memory.role;
            if (role === 'scout') {
                globalCounts.scout += 1;
                continue;
            }
            if (!isHealthyCreep(c)) continue;

            if (role === 'thief' && c.memory.homeRoom === room.name) {
                globalCounts.thief += 1;
            } else if (globalCounts[role] !== undefined) {
                globalCounts[role] += 1;
            }

            if (c.memory.targetRoom) {
                const tr = c.memory.targetRoom;
                if (role === 'harvester') {
                    pioneerCounts[tr] = (pioneerCounts[tr] || 0) + 1;
                } else if (role === 'remote_miner' || role === 'remote_carrier' || role === 'reserver') {
                    if (!remoteCounts[tr]) remoteCounts[tr] = { miner: 0, carrier: 0, reserver: 0 };
                    if (role === 'remote_miner') remoteCounts[tr].miner += 1;
                    else if (role === 'remote_carrier') remoteCounts[tr].carrier += 1;
                    else if (role === 'reserver') remoteCounts[tr].reserver += 1;
                }
            }
        }

        // 2. Read server-computed quotas (with minimal safe fallback if server hasn't synced yet)
        const serverRoomQuota = Memory.serverQuotas && Memory.serverQuotas[room.name];
        const sources = roomCache.get(room, FIND_SOURCES);
        const cachedSlots = Memory.miningSlots && Memory.miningSlots[room.name];
        const sourceSlots = Array.isArray(cachedSlots) ? cachedSlots.length : (sources.length * 2);

        const rolesQuota = (serverRoomQuota && serverRoomQuota.roles) || {
            guard: hostiles.length > 0 ? 2 : 0,
            harvester: localCounts.carrier === 0 ? 2 : 0,
            static_miner: flows.mining !== false ? sources.length : 0,
            carrier: flows.carriers !== false && localCounts.static_miner > 0 ? sources.length * 2 : 0,
            upgrader: flows.upgrading !== false ? 1 : 0,
            builder: flows.building !== false && roomCache.get(room, FIND_CONSTRUCTION_SITES).length > 0 ? 1 : 0,
            thief: 0,
            tank: 0,
            attacker: Memory.attackRoom ? 3 : 0,
            hunter: 0,
            conquer: Memory.conquerRoom ? 2 : 0
        };

        const energy = room.energyAvailable;
        const max_energy = room.energyCapacityAvailable;

        const needStaticMiner =
            localCounts.static_miner < sourceSlots &&
            localCounts.static_miner < rolesQuota.static_miner &&
            currentMinerWorkParts < sources.length * 5;

        // 3. Priority Spawn Dispatch (O(1) comparisons)
        const dispatchOrder = [
            { role: 'guard', need: localCounts.guard < rolesQuota.guard, minE: localCounts.guard === 0 ? 130 : Math.min(max_energy, 550) },
            { role: 'harvester', need: localCounts.harvester < rolesQuota.harvester, minE: 200 },
            { role: 'static_miner', need: needStaticMiner, minE: Math.min(max_energy, 550) },
            { role: 'carrier', need: localCounts.carrier < rolesQuota.carrier, minE: Math.min(max_energy, 600) },
            { role: 'upgrader', need: localCounts.upgrader < rolesQuota.upgrader, minE: max_energy },
            { role: 'builder', need: localCounts.builder < rolesQuota.builder, minE: max_energy },
            { role: 'thief', need: globalCounts.thief < rolesQuota.thief, minE: Math.min(max_energy, 400) },
            { role: 'tank', need: globalCounts.tank < rolesQuota.tank, minE: Math.min(max_energy, 750) },
            { role: 'attacker', need: globalCounts.attacker < rolesQuota.attacker, minE: Math.min(max_energy, 550) },
            { role: 'hunter', need: globalCounts.hunter < rolesQuota.hunter, minE: Math.min(max_energy, 400) },
            { role: 'conquer', need: max_energy >= 650 && globalCounts.conquer < rolesQuota.conquer, minE: max_energy }
        ];

        for (const item of dispatchOrder) {
            if (!item.need) continue;
            const threshold = getEffectiveEnergyTarget(item.role, item.minE, max_energy);
            if (energy >= threshold) {
                creepbuilder.run(item.role, energy, spawn);
            }
            return;
        }

        // 4. Scouts
        if (Array.isArray(Memory.scoutQueue) && Memory.scoutQueue.length > 0 && globalCounts.scout === 0 && energy >= 50) {
            creepbuilder.run('scout', 50, spawn);
            return;
        }

        // 5. Server-Scheduled Remote Mining Workforce
        const remoteOrders = (serverRoomQuota && serverRoomQuota.remotes) || [];
        for (const rem of remoteOrders) {
            const counts = remoteCounts[rem.targetRoom] || { miner: 0, carrier: 0, reserver: 0 };
            const minerCap = getEffectiveEnergyTarget('remote_miner', Math.min(max_energy, 700), max_energy);
            const carrierCap = getEffectiveEnergyTarget('remote_carrier', Math.min(max_energy, 800), max_energy);
            const reserverCap = getEffectiveEnergyTarget('reserver', Math.min(max_energy, 650), max_energy);

            if (counts.miner < rem.miners && energy >= minerCap) {
                creepbuilder.run('remote_miner', energy, spawn, { targetRoom: rem.targetRoom, homeRoom: room.name });
                return;
            }
            if (counts.carrier < rem.carriers && energy >= carrierCap) {
                creepbuilder.run('remote_carrier', energy, spawn, { targetRoom: rem.targetRoom, homeRoom: room.name });
                return;
            }
            if (counts.reserver < rem.reservers && energy >= reserverCap) {
                creepbuilder.run('reserver', energy, spawn, { targetRoom: rem.targetRoom, homeRoom: room.name });
                return;
            }
        }

        // 6. Server-Scheduled Pioneer Harvesters
        const pioneerOrders = (serverRoomQuota && serverRoomQuota.pioneers) || [];
        for (const pio of pioneerOrders) {
            const active = pioneerCounts[pio.targetRoom] || 0;
            const pioneerCap = getEffectiveEnergyTarget('harvester', Math.min(max_energy, 650), max_energy);
            if (active < pio.count && energy >= pioneerCap) {
                creepbuilder.run('harvester', energy, spawn, { targetRoom: pio.targetRoom, homeRoom: room.name });
                return;
            }
        }
                // 7. Server-Scheduled Inter-Room Energy Haulers & Defense Reinforcements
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
