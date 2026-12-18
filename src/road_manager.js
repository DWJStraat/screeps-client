const TRAFFIC_THRESHOLD = 3;
const MAX_SITES_PER_ROOM = 6;
const MAX_SITES_PER_RUN = 2;
const MAX_GLOBAL_SITES = 90;
const MAX_CANDIDATES_PER_RUN = 30;
const TRAFFIC_TTL = 5000;

const RoadManager = {
    recordTraffic(creep) {
        if (
            !creep ||
            creep.spawning ||
            !creep.room.controller ||
            !creep.room.controller.my ||
            creep.memory.role === 'static_miner' ||
            creep.memory.arrived
        ) {
            return;
        }

        const roomName = creep.room.name;
        const positionKey = `${roomName}:${creep.pos.x},${creep.pos.y}`;
        const previousPosition = creep.memory.roadTrafficPosition;
        if (previousPosition === positionKey) return;
        creep.memory.roadTrafficPosition = positionKey;
        if (!previousPosition) return;

        if (!Memory.roadTraffic) Memory.roadTraffic = {};
        if (!Memory.roadTraffic[roomName]) Memory.roadTraffic[roomName] = {};
        const tileKey = `${creep.pos.x},${creep.pos.y}`;
        const record = Memory.roadTraffic[roomName][tileKey] || {
            visits: 0,
            lastSeen: Game.time
        };
        record.visits = Math.min(TRAFFIC_THRESHOLD, (Number(record.visits) || 0) + 1);
        record.lastSeen = Game.time;
        Memory.roadTraffic[roomName][tileKey] = record;
    },

    run(room) {
        if (!room || !room.controller || !room.controller.my) return;
        const roomTraffic = Memory.roadTraffic && Memory.roadTraffic[room.name];
        if (!roomTraffic) return;

        if (Game.time % 500 === 0) {
            for (const tileKey in roomTraffic) {
                if (Game.time - (Number(roomTraffic[tileKey].lastSeen) || 0) > TRAFFIC_TTL) {
                    delete roomTraffic[tileKey];
                }
            }
        }

        const sites = room.find(FIND_CONSTRUCTION_SITES);
        let globalSiteCount = Object.keys(Game.constructionSites).length;
        if (
            sites.length >= MAX_SITES_PER_ROOM ||
            globalSiteCount >= MAX_GLOBAL_SITES
        ) {
            return;
        }

        const candidates = Object.entries(roomTraffic)
            .filter(([, record]) => Number(record.visits) >= TRAFFIC_THRESHOLD)
            .sort((a, b) => {
                const visitDifference = Number(b[1].visits) - Number(a[1].visits);
                return visitDifference || Number(b[1].lastSeen) - Number(a[1].lastSeen);
            })
            .slice(0, MAX_CANDIDATES_PER_RUN);
        const terrain = room.getTerrain();
        let placed = 0;

        for (const [tileKey] of candidates) {
            if (
                placed >= MAX_SITES_PER_RUN ||
                sites.length + placed >= MAX_SITES_PER_ROOM ||
                globalSiteCount + placed >= MAX_GLOBAL_SITES
            ) {
                break;
            }

            const [x, y] = tileKey.split(',').map(Number);
            if (!Number.isInteger(x) || !Number.isInteger(y) || x <= 0 || x >= 49 || y <= 0 || y >= 49) {
                delete roomTraffic[tileKey];
                continue;
            }

            if (
                terrain.get(x, y) === TERRAIN_MASK_WALL ||
                (room.controller.pos.x === x && room.controller.pos.y === y)
            ) {
                delete roomTraffic[tileKey];
                continue;
            }

            const structures = room.lookForAt(LOOK_STRUCTURES, x, y);
            const constructionSites = room.lookForAt(LOOK_CONSTRUCTION_SITES, x, y);
            const sources = room.lookForAt(LOOK_SOURCES, x, y);
            const minerals = room.lookForAt(LOOK_MINERALS, x, y);
            if (structures.length > 0 || constructionSites.length > 0 || sources.length > 0 || minerals.length > 0) {
                delete roomTraffic[tileKey];
                continue;
            }

            const result = room.createConstructionSite(x, y, STRUCTURE_ROAD);
            if (result === OK) {
                placed += 1;
                globalSiteCount += 1;
                delete roomTraffic[tileKey];
            } else if (result === ERR_FULL) {
                break;
            } else {
                console.error(`[Road Manager] Could not place road in ${room.name} at ${x},${y}: ${result}`);
                delete roomTraffic[tileKey];
            }
        }
    }
};

module.exports = RoadManager;