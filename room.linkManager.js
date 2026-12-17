const roomCache = require('room.cache');

const MIN_LINK_TRANSFER_ENERGY = 400;

const RoomLinkManager = {
    run(room) {
        if (!room || !room.controller || !room.controller.my || !room.storage) {
            return;
        }

        const links = roomCache.get(room, FIND_MY_STRUCTURES).filter(
            (structure) => structure.structureType === STRUCTURE_LINK
        );
        if (links.length === 0) return;

        const storageLinks = links.filter((link) => link.pos.inRangeTo(room.storage, 2));
        if (storageLinks.length === 0) return;

        storageLinks.sort(
            (a, b) =>
                b.store.getFreeCapacity(RESOURCE_ENERGY) -
                a.store.getFreeCapacity(RESOURCE_ENERGY)
        );

        const storageLinkIds = new Set(storageLinks.map((link) => link.id));
        const sources = roomCache.get(room, FIND_SOURCES);
        const sourceLinks = links.filter(
            (link) =>
                !storageLinkIds.has(link.id) &&
                link.cooldown === 0 &&
                (link.store[RESOURCE_ENERGY] || 0) >= MIN_LINK_TRANSFER_ENERGY &&
                sources.some((source) => link.pos.inRangeTo(source, 2))
        );
        sourceLinks.sort(
            (a, b) =>
                (b.store[RESOURCE_ENERGY] || 0) -
                (a.store[RESOURCE_ENERGY] || 0)
        );

        const storageLink = storageLinks.find(
            (link) =>
                link.store.getFreeCapacity(RESOURCE_ENERGY) >= MIN_LINK_TRANSFER_ENERGY
        );
        if (!storageLink) return;

        for (const sourceLink of sourceLinks) {
            if (sourceLink.transferEnergy(storageLink) === OK) {
                return;
            }
        }
    }
};

module.exports = RoomLinkManager;
