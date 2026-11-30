const STALE_ROAD_TICKS = 200;

const RoomRoadPruner = {
    run() {
        if (!Memory.roadSiteUsage) {
            Memory.roadSiteUsage = {};
        }

        const activeRoadSiteIds = {};

        for (const siteId in Game.constructionSites) {
            const site = Game.constructionSites[siteId];
            if (site.structureType !== STRUCTURE_ROAD) {
                continue;
            }

            activeRoadSiteIds[siteId] = true;

            if (!Memory.roadSiteUsage[siteId]) {
                Memory.roadSiteUsage[siteId] = {
                    lastUsedTick: Game.time,
                    lastProgress: site.progress
                };
                continue;
            }

            const record = Memory.roadSiteUsage[siteId];
            let wasUsedThisTick = false;

            // 1. Check if build progress increased since last tick
            if (site.progress > (record.lastProgress || 0)) {
                record.lastProgress = site.progress;
                wasUsedThisTick = true;
            }

            // 2. Check if any friendly creep is currently standing on / traversing the road site
            if (!wasUsedThisTick && site.room) {
                const creepsOnTile = site.room.lookForAt(LOOK_CREEPS, site.pos.x, site.pos.y);
                if (creepsOnTile.length > 0) {
                    wasUsedThisTick = true;
                }
            }

            if (wasUsedThisTick) {
                record.lastUsedTick = Game.time;
            } else if ((Game.time - record.lastUsedTick) >= STALE_ROAD_TICKS) {
                console.log(`[CLEANUP] Removing unused road site ${siteId} in ${site.pos.roomName} [${site.pos.x},${site.pos.y}] (idle ${Game.time - record.lastUsedTick}t)`);
                site.remove();
                delete Memory.roadSiteUsage[siteId];
            }
        }

        // Garbage-collect entries for road sites that finished building or were manually removed
        if (Game.time % 50 === 0) {
            for (const trackedId in Memory.roadSiteUsage) {
                if (!activeRoadSiteIds[trackedId]) {
                    delete Memory.roadSiteUsage[trackedId];
                }
            }
        }
    }
};

module.exports = RoomRoadPruner;
