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
    const leadTime = spawnDuration + TRAVEL_BUFFER_TICKS;
    return creep.ticksToLive > leadTime;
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
        const customGoals = (Memory.goalPopulace && Memory.goalPopulace[room.name]) || {};
        const serverDir = (Memory.serverDirectives && Memory.serverDirectives[room.name]) || {};

        const hostiles = roomCache.get(room, FIND_HOSTILE_CREEPS);
        if (hostiles.length > 0 && flows.towers === false) {
            Memory.flows.towers = true;
        }

        // 0. Process manual HMI Preset Spawn Queue first
        if (spawn.spawning === null && Array.isArray(Memory.spawnQueue) && Memory.spawnQueue.length > 0) {
            const nextOrder = Memory.spawnQueue.at(0);
            if (!nextOrder.roomName || nextOrder.roomName === room.name) {
                const budget = Math.min(room.energyAvailable, nextOrder.energy || room.energyAvailable);
                const result = creepbuilder.run(nextOrder.role, budget, spawn);
                if (result === OK) {
                    Memory.spawnQueue.shift();
                    return;
                }
            }
        }

        // 1. Read cached walkable mining slot count from Memory.miningSlots
        const sources = roomCache.get(room, FIND_SOURCES);
        const cachedSlots = Memory.miningSlots && Memory.miningSlots[room.name];
        const source_slots = Array.isArray(cachedSlots) ? cachedSlots.length : (sources.length * 2);

        phases.run(spawn);
        numbers.run(spawn);

        // 2. Partition healthy creeps per role in a single pass
        const myRoomCreeps = roomCache.get(room, FIND_MY_CREEPS);
        const guards = new Array(0);
        const harvesters = new Array(0);
        const upgraders = new Array(0);
        const builders = new Array(0);
        const static_miners = new Array(0);
        const carriers = new Array(0);
        let currentMinerWorkParts = 0;

        for (const c of myRoomCreeps) {
            if (!isHealthyCreep(c)) continue;
            const role = c.memory.role;
            if (role === 'guard') guards.push(c);
            else if (role === 'harvester') harvesters.push(c);
            else if (role === 'upgrader') upgraders.push(c);
            else if (role === 'builder') builders.push(c);
            else if (role === 'carrier') carriers.push(c);
            else if (role === 'static_miner') {
                static_miners.push(c);
                currentMinerWorkParts += c.getActiveBodyparts(WORK);
            }
        }

        const attackers = new Array(0);
        const hunters = new Array(0);
        const tanks = new Array(0);
        const thieves = new Array(0);
        const scouts = new Array(0);
        const conquerors = new Array(0);

        for (const name in Game.creeps) {
            const c = Game.creeps[name];
            const role = c.memory.role;
            if (role === 'scout') {
                scouts.push(c);
                continue;
            }
            if (!isHealthyCreep(c)) continue;
            if (role === 'attacker') attackers.push(c);
            else if (role === 'hunter') hunters.push(c);
            else if (role === 'tank') tanks.push(c);
            else if (role === 'conquer') conquerors.push(c);
            else if (role === 'thief' && c.memory.homeRoom === room.name) thieves.push(c);
        }

        // 3. Resolve Target Populace (incorporating webserver downgrade & pioneer directives)
        const targetGuards = customGoals.guard !== undefined
            ? customGoals.guard
            : (hostiles.length > 0 ? Math.min(5, hostiles.length + 1) : 0);

        const targetTanks = customGoals.tank !== undefined ? customGoals.tank : 0;
        const targetAttackers = customGoals.attacker !== undefined
            ? customGoals.attacker
            : (Memory.attackRoom ? 3 : 0);
        const targetHunters = customGoals.hunter !== undefined ? customGoals.hunter : 0;
        const targetThieves = customGoals.thief !== undefined ? customGoals.thief : 0;

        const hasCustomMiners = customGoals.static_miner !== undefined;
        const targetMinerCount = hasCustomMiners ? customGoals.static_miner : sources.length;
        const targetMinerWorkParts = sources.length * 5;

        const needMoreStaticMiners = flows.mining !== false && static_miners.length < source_slots && (
            hasCustomMiners
                ? static_miners.length < targetMinerCount
                : (currentMinerWorkParts < targetMinerWorkParts && static_miners.length < targetMinerCount)
        );

        const downgradeRisk = Boolean(
            serverDir.emergencyHarvester ||
            (room.controller && room.controller.my && room.controller.level > 0 &&
             room.controller.ticksToDowngrade < (CONTROLLER_DOWNGRADE[room.controller.level] || 20000) * 0.5)
        );

        const targetHarvesters = customGoals.harvester !== undefined
            ? customGoals.harvester
            : (downgradeRisk ? Math.max(1, carriers.length === 0 ? 2 : 1) : (carriers.length === 0 ? 2 : 0));

        const needHarvesters = customGoals.harvester !== undefined
            ? harvesters.length < targetHarvesters
            : ((carriers.length === 0 || downgradeRisk) && harvesters.length < targetHarvesters);

        const targetCarriers = flows.carriers === false
            ? 0
            : (customGoals.carrier !== undefined
                ? customGoals.carrier
                : (static_miners.length > 0 ? sources.length * 2 : 0));

        const targetUpgraders = flows.upgrading === false
            ? 0
            : (customGoals.upgrader !== undefined ? customGoals.upgrader : 1);

        const siteCount = roomCache.get(room, FIND_CONSTRUCTION_SITES).length;
        const targetBuilders = flows.building === false
            ? 0
            : (customGoals.builder !== undefined
                ? customGoals.builder
                : (siteCount > 0 ? (carriers.length > 0 ? 1 : 2) : 0));

        const targetRoomObj = Memory.conquerRoom ? Game.rooms[Memory.conquerRoom] : null;
        const targetHasSpawn = targetRoomObj && roomCache.get(targetRoomObj, FIND_MY_SPAWNS).length > 0;
        const targetConquerors = customGoals.conquer !== undefined
            ? customGoals.conquer
            : (Memory.conquerRoom && !targetHasSpawn ? 2 : 0);

        const energy = room.energyAvailable;
        const max_energy = room.energyCapacityAvailable;

        // 4. Resolve per-role energy thresholds
        const guardThreshold = getEffectiveEnergyTarget('guard', guards.length === 0 ? 130 : Math.min(max_energy, 550), max_energy);
        const harvesterThreshold = getEffectiveEnergyTarget('harvester', 200, max_energy);
        const minerThreshold = getEffectiveEnergyTarget('static_miner', Math.min(max_energy, 550), max_energy);
        const carrierThreshold = getEffectiveEnergyTarget('carrier', Math.min(max_energy, 600), max_energy);
        const upgraderThreshold = getEffectiveEnergyTarget('upgrader', max_energy, max_energy);
        const builderThreshold = getEffectiveEnergyTarget('builder', max_energy, max_energy);
        const thiefThreshold = getEffectiveEnergyTarget('thief', Math.min(max_energy, 400), max_energy);
        const tankThreshold = getEffectiveEnergyTarget('tank', Math.min(max_energy, 750), max_energy);
        const attackerThreshold = getEffectiveEnergyTarget('attacker', Math.min(max_energy, 550), max_energy);
        const hunterThreshold = getEffectiveEnergyTarget('hunter', Math.min(max_energy, 400), max_energy);
        const conquerThreshold = getEffectiveEnergyTarget('conquer', max_energy, max_energy);

        // 5. Spawning priority logic
        if (spawn.spawning === null) {
            if (guards.length < targetGuards && energy >= guardThreshold) {
                creepbuilder.run('guard', energy, spawn);
            } else if (needHarvesters && energy >= harvesterThreshold) {
                creepbuilder.run('harvester', energy, spawn);
            } else if (needMoreStaticMiners && energy >= minerThreshold) {
                creepbuilder.run('static_miner', energy, spawn);
            } else if (carriers.length < targetCarriers && energy >= carrierThreshold) {
                creepbuilder.run('carrier', energy, spawn);
            } else if (upgraders.length < targetUpgraders && energy >= upgraderThreshold) {
                creepbuilder.run('upgrader', energy, spawn);
            } else if (builders.length < targetBuilders && (customGoals.builder !== undefined || siteCount > 0) && energy >= builderThreshold) {
                creepbuilder.run('builder', energy, spawn);
            } else if (thieves.length < targetThieves && energy >= thiefThreshold) {
                creepbuilder.run('thief', energy, spawn);
            } else if (tanks.length < targetTanks && energy >= tankThreshold) {
                creepbuilder.run('tank', energy, spawn);
            } else if (attackers.length < targetAttackers && energy >= attackerThreshold) {
                creepbuilder.run('attacker', energy, spawn);
} else if (hunters.length < targetHunters && energy >= hunterThreshold) {
creepbuilder.run('hunter', energy, spawn);
} else if (
Memory.conquerRoom &&
!targetHasSpawn &&
conquerors.length < targetConquerors &&
max_energy >= 650 &&
energy >= conquerThreshold
) {
creepbuilder.run('conquer', energy, spawn);
} else if (
Array.isArray(Memory.scoutQueue) &&
Memory.scoutQueue.length > 0 &&
scouts.length === 0 &&
energy >= 50
) {
creepbuilder.run('scout', 50, spawn);
}
}
// 6. Remote Mining Workforce
if (spawn.spawning === null && Memory.remoteMines) {
for (const remoteRoom in Memory.remoteMines) {
const cfg = Memory.remoteMines[remoteRoom];
if (!cfg || cfg.homeRoom !== room.name) continue;
const remoteRoomObj = Game.rooms[remoteRoom];
if (remoteRoomObj) {
const hasSpawnOrSite =
roomCache.get(remoteRoomObj, FIND_MY_SPAWNS).length > 0 ||
roomCache.get(remoteRoomObj, FIND_CONSTRUCTION_SITES).some((s) => s.structureType === STRUCTURE_SPAWN);
if (hasSpawnOrSite) {
delete Memory.remoteMines[remoteRoom];
continue;
}
}
const intel = Memory.roomIntel && Memory.roomIntel[remoteRoom];
const remoteSources = (intel && intel.sources) || 2;
let rMiners = 0;
let rCarriers = 0;
let rReservers = 0;
for (const name in Game.creeps) {
const c = Game.creeps[name];
if (c.memory.targetRoom !== remoteRoom || !isHealthyCreep(c)) continue;
if (c.memory.role === 'remote_miner') rMiners += 1;
else if (c.memory.role === 'remote_carrier') rCarriers += 1;
else if (c.memory.role === 'reserver') rReservers += 1;
}
const minerCap = getEffectiveEnergyTarget('remote_miner', Math.min(max_energy, 700), max_energy);
const carrierCap = getEffectiveEnergyTarget('remote_carrier', Math.min(max_energy, 800), max_energy);
const reserverCap = getEffectiveEnergyTarget('reserver', Math.min(max_energy, 650), max_energy);
if (rMiners < remoteSources && energy >= minerCap) {
creepbuilder.run('remote_miner', energy, spawn, { targetRoom: remoteRoom, homeRoom: room.name });
break;
}
if (rCarriers < remoteSources * 2 && energy >= carrierCap) {
creepbuilder.run('remote_carrier', energy, spawn, { targetRoom: remoteRoom, homeRoom: room.name });
break;
}
if (cfg.reserve !== false && max_energy >= 650 && rReservers < 1 && energy >= reserverCap) {
creepbuilder.run('reserver', energy, spawn, { targetRoom: remoteRoom, homeRoom: room.name });
break;
}
}
}
// 7. Dispatch Pioneer Harvesters from Webserver Directives (4 for unspawned rooms, 2 for RCL 1-2)
if (spawn.spawning === null && Array.isArray(serverDir.pioneerDispatches)) {
for (const order of serverDir.pioneerDispatches) {
if (!order || !order.targetRoom) continue;
let activePioneers = 0;
for (const name in Game.creeps) {
const c = Game.creeps[name];
if (c.memory.role === 'harvester' && c.memory.targetRoom === order.targetRoom && isHealthyCreep(c)) {
activePioneers += 1;
}
}
const pioneerCap = getEffectiveEnergyTarget('harvester', Math.min(max_energy, 650), max_energy);
if (activePioneers < (order.count || 4) && energy >= pioneerCap) {
creepbuilder.run('harvester', energy, spawn, {
targetRoom: order.targetRoom,
homeRoom: room.name
});
break;
}
}
}
}
};
module.exports = spawner;