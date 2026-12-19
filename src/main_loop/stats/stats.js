import topologyCollector from './topology';
import queueBuilder from './spawnerQueue';
import transferTracker from './transfers';
import buildTerrainString from './buildTerrainString';
import collectShardRooms from './collectShardRooms';

const TELEMETRY_SEGMENT = 1;
const MAX_SEGMENT_CHARS = 100000; // Screeps hard limit is 100 KB (102,400 chars)

function ensureSegmentActive(segmentId) {
    const active = Object.keys(RawMemory.segments || {}).map(Number);
    if (!active.includes(segmentId)) {
        const nextActive = Array.from(new Set([...active, segmentId])).slice(0, 10);
        RawMemory.setActiveSegments(nextActive);
        return false;
    }
    return true;
}

const Stats = {
    run() {
        // Pre-activate Segment 1 one tick before publishing so RawMemory.segments[1] is ready on % 4 === 0
        if (Game.time % 4 === 3) {
            ensureSegmentActive(TELEMETRY_SEGMENT);
            return;
        }

        if (Game.time % 4 !== 0) {
            return;
        }

        // Ensure Segment 1 is active; if it wasn't loaded yet, wait until next tick
        if (!ensureSegmentActive(TELEMETRY_SEGMENT)) {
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
                // @ts-ignore
                roomEntry.terrain = buildTerrainString(room);
            }

            // @ts-ignore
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
            scoutQueue: Array.isArray(Memory.scoutQueue) ? Memory.scoutQueue : [],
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
            // @ts-ignore
            payload.shardRooms = collectShardRooms();
            // @ts-ignore
            payload.opsPriorities = Memory.opsPriorities || {
                attackerTargetMode: 'creeps_first',
                autoExpand: true,
                defensePosture: 'standard',
                economyFocus: 'balanced'
            };
            // @ts-ignore
            payload.roleEnergyCaps = Memory.roleEnergyCaps || {};
            // @ts-ignore
            payload.roomRoleEnergyCaps = Memory.roomRoleEnergyCaps || {};
            // @ts-ignore
            payload.goalPopulace = Memory.goalPopulace || {};
            // @ts-ignore
            payload.roomIntel = Memory.roomIntel || {};
        }

        transferTracker.reset();

        let serialized = JSON.stringify(payload);

        // Guard against exceeding the 100 KB segment limit on large fullSync snapshots
        if (serialized.length > MAX_SEGMENT_CHARS) {
            delete payload.roomIntel;
            for (const rName in payload.rooms) {
                delete payload.rooms[rName].terrain;
            }
            serialized = JSON.stringify(payload);
        }

        RawMemory.segments[TELEMETRY_SEGMENT] = serialized;
    }
};

export default Stats;
module.exports = Stats;
