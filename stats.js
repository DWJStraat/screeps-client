/**
 * stats.js - In-Game Screeps Telemetry Collector
 * 
 * Strategy:
 * - Fast Frame (every 4 ticks): Sends volatile metrics (CPU, bucket, room energy, creep counts).
 * - Full Frame (every 20 ticks): Sends structural metrics and body configurations.
 * - Terrain Caching: Static room terrain (2,500 chars) is sent ONLY ONCE per room. 
 *   After initial sync, Memory.syncedTerrain[roomName] marks it synced, omitting static terrain 
 *   from subsequent 20-tick full syncs to eliminate CPU and network overhead.
 * - Transport: Base64 stringification & chunking (_OT_B64_CHUNK_) to prevent Screeps console log truncation.
 */

class StatsCollector {
    constructor() {
        if (!Memory.syncedTerrain) {
            Memory.syncedTerrain = {};
        }
    }

    /**
     * Resets terrain sync state for a given room (or all rooms) if a resync is ever required.
     * Can be invoked via console: Memory.syncedTerrain = {}
     */
    resetTerrainCache(roomName = null) {
        if (roomName) {
            delete Memory.syncedTerrain[roomName];
        } else {
            Memory.syncedTerrain = {};
        }
    }

    /**
     * Encodes and outputs a payload over console chunking.
     */
    sendPayload(payload) {
        const jsonStr = JSON.stringify(payload);
        const b64Str = Buffer.from(jsonStr).toString('base64');
        const chunkSize = 900;

        if (b64Str.length <= chunkSize) {
            console.log(`_OT_B64_CHUNK_:${Game.time}:0:1:${b64Str}`);
            return;
        }

        const totalChunks = Math.ceil(b64Str.length / chunkSize);
        for (let i = 0; i < totalChunks; i++) {
            const slice = b64Str.slice(i * chunkSize, (i + 1) * chunkSize);
            console.log(`_OT_B64_CHUNK_:${Game.time}:${i}:${totalChunks}:${slice}`);
        }
    }

    /**
     * Main telemetry tick handler called from main.js.
     */
    run() {
        const isFastFrame = (Game.time % 4 === 0);
        const isFullFrame = (Game.time % 20 === 0);

        if (!isFastFrame && !isFullFrame) {
            return;
        }

        const payload = {
            tick: Game.time,
            type: isFullFrame ? 'full' : 'fast',
            system: {
                cpuUsed: Game.cpu.getUsed(),
                cpuLimit: Game.cpu.limit,
                bucket: Game.cpu.bucket,
                gcl: Game.gcl.level,
                gclProgress: Game.gcl.progress,
                gclProgressTotal: Game.gcl.progressTotal
            },
            rooms: {}
        };

        for (const roomName in Game.rooms) {
            const room = Game.rooms[roomName];
            if (!room.controller || !room.controller.my) continue;

            const roomData = {
                energyAvailable: room.energyAvailable,
                energyCapacityAvailable: room.energyCapacityAvailable,
                controllerLevel: room.controller.level,
                controllerProgress: room.controller.progress,
                controllerProgressTotal: room.controller.progressTotal,
                storageEnergy: room.storage ? room.storage.store[RESOURCE_ENERGY] : 0,
                terminalEnergy: room.terminal ? room.terminal.store[RESOURCE_ENERGY] : 0
            };

            if (isFullFrame) {
                // Include static room terrain ONLY if not yet synced to the dashboard server
                if (!Memory.syncedTerrain[roomName]) {
                    const rawTerrain = room.getTerrain();
                    let terrainStr = '';
                    for (let y = 0; y < 50; y++) {
                        for (let x = 0; x < 50; x++) {
                            terrainStr += rawTerrain.get(x, y); // 0: plain, 1: wall, 2: swamp
                        }
                    }
                    roomData.terrain = terrainStr;
                    Memory.syncedTerrain[roomName] = Game.time;
                }

                // Creep body array summary per room
                roomData.creeps = room.find(FIND_MY_CREEPS).map(creep => ({
                    id: creep.id,
                    name: creep.name,
                    role: creep.memory.role || 'unassigned',
                    hits: creep.hits,
                    hitsMax: creep.hitsMax,
                    ticksToLive: creep.ticksToLive,
                    pos: { x: creep.pos.x, y: creep.pos.y }
                }));
            } else {
                // Lightweight fast-frame creep count
                roomData.creepCount = room.find(FIND_MY_CREEPS).length;
            }

            payload.rooms[roomName] = roomData;
        }

        this.sendPayload(payload);
    }
}

module.exports = new StatsCollector();