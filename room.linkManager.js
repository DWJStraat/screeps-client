const roomCache = require('room.cache');

const MIN_LINK_TRANSFER_ENERGY = 400;

const RoomLinkManager = {
    run(room) {
        if (!room || !room.controller || !room.controller.my) {
            return;
        }

        const links = roomCache.get(room, FIND_MY_STRUCTURES).filter(
            (structure) => structure.structureType === STRUCTURE_LINK
        );
        if (links.length < 2) return;

        const sources = roomCache.get(room, FIND_SOURCES);
        const sourceLinks = links.filter((link) =>
            sources.some((source) => link.pos.inRangeTo(source, 2))
        );
        const sourceLinkIds = new Set(sourceLinks.map((link) => link.id));
        const nearStorage = links.filter(
            (link) => room.storage && link.pos.inRangeTo(room.storage, 2)
        );
        const nearController = links.filter(
            (link) => link.pos.inRangeTo(room.controller, 2)
        );
        const otherReceivers = links.filter((link) => !sourceLinkIds.has(link.id));

        const receiverGroups = [nearStorage, nearController, otherReceivers]
            .map((group) => group.filter(
                (link) =>
                    !sourceLinkIds.has(link.id) &&
                    link.store.getFreeCapacity(RESOURCE_ENERGY) >= MIN_LINK_TRANSFER_ENERGY
            ))
            .filter((group) => group.length > 0);
        const receivers = receiverGroups[0] || links.filter(
            (link) => link.store.getFreeCapacity(RESOURCE_ENERGY) >= MIN_LINK_TRANSFER_ENERGY
        );
        receivers.sort(
            (a, b) =>
                b.store.getFreeCapacity(RESOURCE_ENERGY) -
                a.store.getFreeCapacity(RESOURCE_ENERGY)
        );

        const senders = (sourceLinks.length > 0 ? sourceLinks : links)
            .filter(
                (link) =>
                    link.cooldown === 0 &&
                    (link.store[RESOURCE_ENERGY] || 0) >= MIN_LINK_TRANSFER_ENERGY
            )
            .sort(
                (a, b) =>
                    (b.store[RESOURCE_ENERGY] || 0) -
                    (a.store[RESOURCE_ENERGY] || 0)
            );

        for (const sender of senders) {
            const receiver = receivers.find((link) => link.id !== sender.id);
            if (receiver && sender.transferEnergy(receiver) === OK) {
                return;
            }
        }
    }
};

module.exports = RoomLinkManager;
