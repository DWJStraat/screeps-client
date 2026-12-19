import { get } from './cache';

const RoomLinkManager = {
    run(room) {
        if (!room || !room.controller || !room.controller.my) {
            return;
        }

        const links = get(room, FIND_MY_STRUCTURES).filter(
            (structure) => structure.structureType === STRUCTURE_LINK
        );
        if (links.length < 2) return;

        const sources = get(room, FIND_SOURCES);
        const minerLinks = links.filter((link) =>
            sources.some((source) => link.pos.inRangeTo(source, 2))
        );
        const minerLinkIds = new Set(minerLinks.map((link) => link.id));

        const nearStorage = links.filter(
            (link) => room.storage && link.pos.inRangeTo(room.storage, 2)
        );
        const nearController = links.filter(
            (link) => link.pos.inRangeTo(room.controller, 4)
        );
        const otherReceivers = links.filter((link) => !minerLinkIds.has(link.id));

        const receiverGroups = [nearStorage, nearController, otherReceivers]
            .map((group) =>
                group
                    .filter(
                        (link) =>
                            !minerLinkIds.has(link.id) &&
                            link.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                    )
                    .sort(
                        (a, b) =>
                            b.store.getFreeCapacity(RESOURCE_ENERGY) -
                            a.store.getFreeCapacity(RESOURCE_ENERGY)
                    )
            )
            .filter((group) => group.length > 0);

        if (minerLinks.length === 0 || receiverGroups.length === 0) return;

        // Flatten prioritized non-miner receiver links without duplicates
        const seenReceivers = new Set();
        const receivers = [];
        for (const group of receiverGroups) {
            for (const link of group) {
                if (!seenReceivers.has(link.id)) {
                    seenReceivers.add(link.id);
                    receivers.push(link);
                }
            }
        }

        // Send all contents (> 0 energy) one-way from miner links to non-miner links
        const senders = minerLinks
            .filter(
                (link) =>
                    link.cooldown === 0 &&
                    (link.store[RESOURCE_ENERGY] || 0) > 0
            )
            .sort(
                (a, b) =>
                    (b.store[RESOURCE_ENERGY] || 0) -
                    (a.store[RESOURCE_ENERGY] || 0)
            );

        for (const sender of senders) {
            const receiverIdx = receivers.findIndex(
                (link) => link.id !== sender.id && link.store.getFreeCapacity(RESOURCE_ENERGY) > 0
            );
            if (receiverIdx === -1) break;

            const receiver = receivers[receiverIdx];
            if (sender.transferEnergy(receiver) === OK) {
                receivers.splice(receiverIdx, 1);
            }
        }
    }
};

export default RoomLinkManager;
