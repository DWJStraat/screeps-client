const roomCache = require('room.cache');

const MINERAL_RESOURCES = [
    RESOURCE_HYDROGEN,
    RESOURCE_OXYGEN,
    RESOURCE_UTRIUM,
    RESOURCE_LEMERGIUM,
    RESOURCE_KEANIUM,
    RESOURCE_ZYNTHIUM,
    RESOURCE_CATALYST
];

function getStoreAmount(store, resource) {
    return store && store[resource] ? store[resource] : 0;
}

function runLinks(room) {
    const links = roomCache.get(room, FIND_MY_STRUCTURES).filter(
        (structure) => structure.structureType === STRUCTURE_LINK
    );
    if (links.length < 2) return;

    const controller = room.controller;
    const controllerLink = controller
        ? links.find((link) => link.pos.inRangeTo(controller, 3))
        : null;
    const storageLink = room.storage
        ? links.find((link) => link.pos.inRangeTo(room.storage, 2))
        : null;

    for (const link of links) {
        if (link.cooldown > 0) continue;
        if (link === controllerLink) continue;

        const preferred = controllerLink &&
            (controllerLink.store[RESOURCE_ENERGY] || 0) < 400 &&
            link.pos.inRangeTo(controllerLink, 50)
                ? controllerLink
                : storageLink;

        const target = preferred && preferred !== link &&
            preferred.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                ? preferred
                : null;

        if (!target) continue;
        const available = link.store[RESOURCE_ENERGY] || 0;
        const amount = Math.min(available, target.store.getFreeCapacity(RESOURCE_ENERGY), 800);
        if (amount >= 100) {
            link.transferEnergy(target, amount);
        }
    }
}

function getCombinedRoomEnergy(roomName) {
    const room = Game.rooms[roomName];
    if (!room) return null;
    const terminal = room.terminal;
    const storage = room.storage;
    return {
        terminal,
        storage,
        energy: getStoreAmount(storage && storage.store, RESOURCE_ENERGY) +
            getStoreAmount(terminal && terminal.store, RESOURCE_ENERGY)
    };
}

function runTerminal(room) {
    const terminal = room.terminal;
    if (!terminal || terminal.cooldown > 0) return;

    const ownedRooms = Object.values(Game.rooms).filter(
        (candidate) => candidate.controller && candidate.controller.my
    );
    const senderEnergy = getStoreAmount(terminal.store, RESOURCE_ENERGY);

    if (senderEnergy >= 12000) {
        let targetName = null;
        let targetEnergy = Infinity;
        for (const candidate of ownedRooms) {
            if (candidate.name === room.name) continue;
            const state = getCombinedRoomEnergy(candidate.name);
            if (!state || state.energy >= 5000) continue;
            if (state.energy < targetEnergy) {
                targetEnergy = state.energy;
                targetName = candidate.name;
            }
        }

        if (targetName) {
            const amount = Math.min(1000, senderEnergy - 10000);
            if (amount > 0) {
                terminal.send(RESOURCE_ENERGY, amount, targetName);
                return;
            }
        }
    }

    for (const resource of MINERAL_RESOURCES) {
        const amount = getStoreAmount(terminal.store, resource);
        if (amount < 5000) continue;

        let targetName = null;
        let targetAmount = Infinity;
        for (const candidate of ownedRooms) {
            if (candidate.name === room.name || !candidate.terminal) continue;
            const candidateAmount = getStoreAmount(candidate.terminal.store, resource);
            if (candidateAmount >= 1000) continue;
            if (candidateAmount < targetAmount) {
                targetAmount = candidateAmount;
                targetName = candidate.name;
            }
        }

        if (targetName) {
            const sendAmount = Math.min(1000, amount - 4000);
            if (sendAmount > 0) {
                terminal.send(resource, sendAmount, targetName);
                return;
            }
        }
    }
}

const RoomStructureManager = {
    run(room) {
        if (!room || !room.controller || !room.controller.my) return;
        runLinks(room);
        runTerminal(room);
    }
};

module.exports = RoomStructureManager;
