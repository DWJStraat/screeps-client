const topologyCollector = require('stats.topology');
const queueBuilder = require('stats.spawnerQueue');
const transferTracker = require('stats.transfers');

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function toBase64(str) {
    const bytes = unescape(encodeURIComponent(str));
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const b1 = bytes.charCodeAt(i);
        const b2 = i + 1 < bytes.length ? bytes.charCodeAt(i + 1) : 0;
        const b3 = i + 2 < bytes.length ? bytes.charCodeAt(i + 2) : 0;

        const trip = (b1 << 16) | (b2 << 8) | b3;
        out += B64_CHARS.charAt((trip >> 18) & 0x3f);
        out += B64_CHARS.charAt((trip >> 12) & 0x3f);
        out += i + 1 < bytes.length ? B64_CHARS.charAt((trip >> 6) & 0x3f) : '=';
        out += i + 2 < bytes.length ? B64_CHARS.charAt(trip & 0x3f) : '=';
    }
    return out;
}

function buildTerrainString(room) {
    const terrain = room.getTerrain();
    const chars = new Array(2500);
    for (let y = 0; y < 50; y++) {
        for (let x = 0; x < 50; x++) {
            chars[y * 50 + x] = terrain.get(x, y);
        }
    }
    return chars.join('');
}

function collectShardRooms() {
    const rooms = {};

    for (const roomName in Game.rooms) {
        const room = Game.rooms[roomName];
        const controller = room.controller;
        const structures = room.find(FIND_STRUCTURES);
        const creeps = room.find(FIND_CREEPS);
        const hostiles = room.find(FIND_HOSTILE_CREEPS);
        const resources = {};
        const terminalResources = {};
        const structureCounts = {};
        let storageEnergy = 0;
        let terminalEnergy = 0;
        let linkEnergy = 0;

        for (const structure of structures) {
            structureCounts[structure.structureType] =
                (structureCounts[structure.structureType] || 0) + 1;
            if (!structure.store) continue;

            for (const resource of Object.keys(structure.store)) {
                const amount = structure.store[resource] || 0;
                resources[resource] = (resources[resource] || 0) + amount;
                if (structure.structureType === STRUCTURE_TERMINAL) {
                    terminalResources[resource] = (terminalResources[resource] || 0) + amount;
                }
                if (resource !== RESOURCE_ENERGY) continue;
                if (structure.structureType === STRUCTURE_STORAGE) storageEnergy += amount;
                if (structure.structureType === STRUCTURE_TERMINAL) terminalEnergy += amount;
                if (structure.structureType === STRUCTURE_LINK) linkEnergy += amount;
            }
        }

        const creepsByRole = {};
        const visibleCreeps = creeps.map((creep) => {
            const role = creep.memory && creep.memory.role;
            if (creep.my && role) creepsByRole[role] = (creepsByRole[role] || 0) + 1;
            return {
                name: creep.name,
                role: role || (creep.my ? 'unknown' : 'hostile'),
                owner: creep.owner && creep.owner.username,
                my: Boolean(creep.my),
                ttl: creep.ticksToLive || 0,
                energy: creep.store ? creep.store[RESOURCE_ENERGY] || 0 : 0,
                homeRoom: creep.memory && creep.memory.homeRoom,
                targetRoom: creep.memory && creep.memory.targetRoom
            };
        });

        const minerals = room.find(FIND_MINERALS).map((mineral) => ({
            resourceType: mineral.mineralType,
            amount: mineral.mineralAmount
        }));

        rooms[roomName] = {
            visible: true,
            lastSeen: Game.time,
            owned: Boolean(controller && controller.my),
            owner: controller && controller.owner ? controller.owner.username : null,
            reservation: controller && controller.reservation
                ? controller.reservation.username
                : null,
            rcl: controller ? controller.level : 0,
            ticksToDowngrade: controller && controller.my ? controller.ticksToDowngrade : null,
            energyAvailable: room.energyAvailable,
            energyCapacity: room.energyCapacityAvailable,
            storedEnergy: resources[RESOURCE_ENERGY] || 0,
            storageEnergy,
            terminalEnergy,
            linkEnergy,
            resources,
            terminalResources,
            structureCounts,
            creepsByRole,
            creeps: visibleCreeps,
            hostiles: hostiles.map((creep) => ({
                name: creep.name,
                owner: creep.owner && creep.owner.username,
                ttl: creep.ticksToLive || 0
            })),
            constructionSites: room.find(FIND_CONSTRUCTION_SITES).length,
            sources: room.find(FIND_SOURCES).length,
            minerals
        };
    }

    return rooms;
}

const Stats = {
    run() {
        if (Game.time % 4 !== 0) {
            return;
        }

        const isFullSync = Game.time % 20 === 0;

        if (!Memory.flows) {
            Memory.flows = {
                mining: true,
                carriers: true,
                upgrading: true,
                building: true,
                towers: true
            };
        }

        const roomStats = {};

        for (const roomName in Game.rooms) {
            const room = Game.rooms[roomName];
            if (!room.controller || !room.controller.my) continue;

            const { myCreeps, siteCount, summary } = topologyCollector.collect(room);
            const queues = queueBuilder.buildQueues(room, myCreeps, summary.topology.sources.length, siteCount);
            const liveTransfers = transferTracker.aggregate(roomName, myCreeps, siteCount);

            if (!isFullSync && summary.topology && Array.isArray(summary.topology.creeps)) {
                for (const c of summary.topology.creeps) {
                    delete c.bodyParts;
                }
            }

            const maxDowngrade = CONTROLLER_DOWNGRADE[room.controller.level] || 20000;
            const downgradeRisk = Boolean(
                room.controller.level > 0 &&
                room.controller.ticksToDowngrade < maxDowngrade * 0.5
            );

            const roomEntry = Object.assign({}, summary, {
                downgradeRisk,
                manualSpawnQueue: queues.manualSpawnQueue,
                autoSpawnQueue: queues.autoSpawnQueue,
                liveTransfers
            });

            if (isFullSync) {
                roomEntry.goalPopulace = (Memory.goalPopulace && Memory.goalPopulace[roomName]) || {};
                roomEntry.terrain = buildTerrainString(room);
            }

            roomStats[roomName] = roomEntry;
        }

        const payload = {
            tick: Game.time,
            fullSync: isFullSync,
            gcl: Game.gcl.level,
            gclProgress: Game.gcl.progress,
            gclProgressTotal: Game.gcl.progressTotal,
            cpuUsed: Number(Game.cpu.getUsed().toFixed(2)),
            cpuLimit: Game.cpu.limit,
            cpuBucket: Game.cpu.bucket,
            flows: Memory.flows,
            reserveEnergy: Memory.reserveEnergy !== false,
            conquerRoom: Memory.conquerRoom || '',
            attackRoom: Memory.attackRoom || '',
            drainRoom: Memory.drainRoom || '',
            stealRoom: Memory.stealRoom || '',
            scoutQueue: Array.isArray(Memory.scoutQueue) ? Memory.scoutQueue : new Array(0),
            rooms: roomStats,
            totalStolenEnergy: Memory.totalStolenEnergy || 0,
            remoteMines: Memory.remoteMines || {},
            serverLogistics: Memory.serverLogistics || {},
            creepReassignments: Memory.creepReassignments || {},
            manualCreepReassignments: Memory.manualCreepReassignments || {},
            manualEnergyRoutes: Memory.manualEnergyRoutes || {},
            manualTerminalOrders: Memory.manualTerminalOrders || []
        };

        if (isFullSync) {
            payload.shardRooms = collectShardRooms();
            payload.opsPriorities = Memory.opsPriorities || {
                attackerTargetMode: 'creeps_first',
                autoExpand: true,
                defensePosture: 'standard',
                economyFocus: 'balanced'
            };
            payload.roleEnergyCaps = Memory.roleEnergyCaps || {};
            payload.roomRoleEnergyCaps = Memory.roomRoleEnergyCaps || {};
            payload.goalPopulace = Memory.goalPopulace || {};
            payload.roomIntel = Memory.roomIntel || {};
        }

        transferTracker.reset();

        const b64 = toBase64(JSON.stringify(payload));
        const CHUNK_SIZE = 900;
        const totalParts = Math.ceil(b64.length / CHUNK_SIZE);

        for (let i = 0; i < totalParts; i++) {
            const slice = b64.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
            console.log(`__OT_B64_CHUNK__:${Game.time}:${i}:${totalParts}:${slice}`);
        }
    }
};

module.exports = Stats;
