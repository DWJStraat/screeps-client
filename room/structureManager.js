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

function processManualTerminalOrders(room) {
    const orders = Array.isArray(Memory.manualTerminalOrders)
        ? Memory.manualTerminalOrders
        : [];
    const orderIndex = orders.findIndex((order) => order && order.fromRoom === room.name);
    if (orderIndex < 0) return false;

    const order = orders[orderIndex];
    const terminal = room.terminal;
    if (!terminal || terminal.cooldown > 0) return true;

    if (
        typeof order.toRoom !== 'string' ||
        typeof order.resourceType !== 'string' ||
        !Number.isInteger(order.amount) ||
        order.amount <= 0 ||
        order.toRoom === room.name
    ) {
        console.log(`[TERMINAL] Discarded invalid manual transfer from ${room.name}`);
        orders.splice(orderIndex, 1);
        return true;
    }

    const result = terminal.send(order.resourceType, order.amount, order.toRoom);
    if (result === OK) {
        console.log(
            `[TERMINAL] Sent ${order.amount} ${order.resourceType} from ${room.name} to ${order.toRoom}`
        );
        orders.splice(orderIndex, 1);
    } else if (
        result !== ERR_TIRED &&
        result !== ERR_NOT_ENOUGH_RESOURCES &&
        result !== ERR_FULL
    ) {
        console.log(
            `[TERMINAL] Manual transfer failed (${result}): ${room.name} to ${order.toRoom}`
        );
        orders.splice(orderIndex, 1);
    }

    return true;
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
        if (!processManualTerminalOrders(room)) {
            runTerminal(room);
        }
    }
};

module.exports = RoomStructureManager;
