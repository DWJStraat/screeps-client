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

            // Strip heavy static bodyParts arrays on fast ticks; send full bodyParts every 20 ticks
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

        };

        if (isFullSync) {
            payload.opsPriorities = Memory.opsPriorities || {
                attackerTargetMode: 'creeps_first',
                autoExpand: true,
                defensePosture: 'standard',
                economyFocus: 'balanced'
            };
            payload.roleEnergyCaps = Memory.roleEnergyCaps || {};
            payload.goalPopulace = Memory.goalPopulace || {};
            payload.roomIntel = Memory.roomIntel || {};
        }

        transferTracker.reset();

        const b64 = toBase64(JSON.stringify(payload));
        const CHUNK_SIZE = 900;
        const totalParts = Math.ceil(b64.length / CHUNK_SIZE);

        if (totalParts <= 1) {
            console.log('__OT_B64__:' + b64);
        } else {
            for (let i = 0; i < totalParts; i++) {
                const slice = b64.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
                console.log(`__OT_B64_CHUNK__:${Game.time}:${i}:${totalParts}:${slice}`);
            }
        }
    }
};

module.exports = Stats;
