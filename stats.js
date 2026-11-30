/**
 * stats.js - In-Game Screeps Telemetry Collector
 * 
 * Strategy:
 * - Uses pure JS base64Encode() to prevent VM ReferenceErrors.
 * - Fast Frame (Game.time % 4 === 0): Collects CPU, bucket, energy, and creep metrics.
 * - Full Frame (Game.time % 20 === 0): Collects full creep body structures and room terrain.
 * - Terrain Caching: Emits room terrain ONLY ONCE per room into Memory.syncedTerrain.
 */

function base64Encode(str) {
    const b64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
    const utf8Str = unescape(encodeURIComponent(str));
    let output = '';
    let i = 0;
    while (i < utf8Str.length) {
        const chr1 = utf8Str.charCodeAt(i++);
        const chr2 = utf8Str.charCodeAt(i++);
        const chr3 = utf8Str.charCodeAt(i++);

        const enc1 = chr1 >> 2;
        const enc2 = ((chr1 & 3) << 4) | (chr2 >> 4);
        let enc3 = ((chr2 & 15) << 2) | (chr3 >> 6);
        let enc4 = chr3 & 63;

        if (isNaN(chr2)) {
            enc3 = enc4 = 64;
        } else if (isNaN(chr3)) {
            enc4 = 64;
        }

        output += b64.charAt(enc1) + b64.charAt(enc2) + b64.charAt(enc3) + b64.charAt(enc4);
    }
    return output;
}

class StatsCollector {
    constructor() {
        if (!Memory.syncedTerrain) {
            Memory.syncedTerrain = {};
        }
    }

    resetTerrainCache(roomName = null) {
        if (roomName) {
            delete Memory.syncedTerrain[roomName];
        } else {
            Memory.syncedTerrain = {};
        }
    }

    sendPayload(payload) {
        const jsonStr = JSON.stringify(payload);
        const b64Str = base64Encode(jsonStr);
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
                if (!Memory.syncedTerrain[roomName]) {
                    const rawTerrain = room.getTerrain();
                    let terrainStr = '';
                    for (let y = 0; y < 50; y++) {
                        for (let x = 0; x < 50; x++) {
                            terrainStr += rawTerrain.get(x, y);
                        }
                    }
                    roomData.terrain = terrainStr;
                    Memory.syncedTerrain[roomName] = Game.time;
                }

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
                roomData.creepCount = room.find(FIND_MY_CREEPS).length;
            }

            payload.rooms[roomName] = roomData;
        }

        this.sendPayload(payload);
    }
}

module.exports = new StatsCollector();