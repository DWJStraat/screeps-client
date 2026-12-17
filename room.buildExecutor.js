const roomCache = require('room.cache');

const STRUCTURE_MAP = {
    container: STRUCTURE_CONTAINER,
    road: STRUCTURE_ROAD,
    extension: STRUCTURE_EXTENSION,
    tower: STRUCTURE_TOWER,
    storage: STRUCTURE_STORAGE,
    rampart: STRUCTURE_RAMPART,
    terminal: STRUCTURE_TERMINAL,
    link: STRUCTURE_LINK,
    extractor: STRUCTURE_EXTRACTOR
};

const RoomBuildExecutor = {
    run(room) {
        if (!room || !room.controller || !room.controller.my) return;
        const queue = Memory.buildQueue && Memory.buildQueue[room.name];
        if (!Array.isArray(queue) || queue.length === 0) return;

        const existingSites = roomCache.get(room, FIND_CONSTRUCTION_SITES);
        if (existingSites.length >= 6) return;

        let sitesPlaced = 0;

        for (let i = 0; i < queue.length && sitesPlaced < 3; i++) {
            const item = queue[i];
            const sType = STRUCTURE_MAP[item.type];
            if (!sType) continue;

            // Skip if already built at this coordinate
            const alreadyBuilt = room.lookForAt(LOOK_STRUCTURES, item.x, item.y).some(
                (s) => s.structureType === sType
            );
            if (alreadyBuilt) continue;

            // Skip if construction site already exists here
            const alreadyQueued = existingSites.some(
                (s) => s.pos.x === item.x && s.pos.y === item.y && s.structureType === sType
            );
            if (alreadyQueued) continue;

            const res = room.createConstructionSite(item.x, item.y, sType);
            if (res === OK) {
                sitesPlaced += 1;
            } else if (res === ERR_FULL || res === ERR_RCL_NOT_ENOUGH) {
                break;
            }
        }
    }
};

module.exports = RoomBuildExecutor;
