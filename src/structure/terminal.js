const TERMINAL_INTERVAL = 10;

// Energy thresholds (Storage + Terminal combined)
const ENERGY_LOW_THRESHOLD = 40000;      // Room requests energy below this
const ENERGY_DONOR_THRESHOLD = 120000;   // Room can send energy above this
const ENERGY_BUY_THRESHOLD = 20000;      // Buy from market if no donor room has surplus
const ENERGY_SELL_THRESHOLD = 350000;    // Sell surplus energy above this

// Mineral & market safeguards
const MINERAL_SURPLUS_THRESHOLD = 10000; // Keep 10k buffer, sell anything above
const MIN_TERMINAL_ENERGY = 5000;        // Always keep 5k energy in terminal for transfer fees
const MIN_CREDITS_TO_BUY = 50000;        // Never buy energy if total credits drop below 50k
const MAX_ENERGY_BUY_PRICE = 3.0;        // Max credits per unit willing to pay for energy
const MIN_BATCH_AMOUNT = 1000;           // Avoid tiny, high-overhead market deals

function getTotalResource(room, resourceType) {
    const storageAmt = (room.storage && room.storage.store[resourceType]) || 0;
    const terminalAmt = (room.terminal && room.terminal.store[resourceType]) || 0;
    return storageAmt + terminalAmt;
}

function executeManualOrders() {
    if (!Array.isArray(Memory.manualTerminalOrders) || Memory.manualTerminalOrders.length === 0) {
        return;
    }

    for (let i = 0; i < Memory.manualTerminalOrders.length; i++) {
        const order = Memory.manualTerminalOrders[i];
        if (!order || !order.fromRoom || !order.toRoom || !order.resourceType) {
            Memory.manualTerminalOrders.splice(i, 1);
            i -= 1;
            continue;
        }

        const room = Game.rooms[order.fromRoom];
        const terminal = room && room.terminal;
        if (!terminal || !terminal.my || terminal.cooldown > 0) continue;

        const available = terminal.store[order.resourceType] || 0;
        const amount = Math.min(available, Number(order.amount) || 0);
        if (amount <= 0) continue;

        const res = terminal.send(order.resourceType, amount, order.toRoom, order.description || 'Manual transfer');
        if (res === OK) {
            order.amount -= amount;
            if (order.amount <= 0) {
                Memory.manualTerminalOrders.splice(i, 1);
                i -= 1;
            }
        }
    }
}

function balanceEnergyBetweenRooms(ownedRooms) {
    // Find rooms with surplus energy that have a ready terminal
    const donors = ownedRooms
        .filter(
            (r) =>
                r.terminal &&
                r.terminal.cooldown === 0 &&
                (r.terminal.store[RESOURCE_ENERGY] || 0) >= MIN_TERMINAL_ENERGY + MIN_BATCH_AMOUNT &&
                getTotalResource(r, RESOURCE_ENERGY) > ENERGY_DONOR_THRESHOLD
        )
        .sort((a, b) => getTotalResource(b, RESOURCE_ENERGY) - getTotalResource(a, RESOURCE_ENERGY));

    // Find rooms starving for energy
    const receivers = ownedRooms
        .filter(
            (r) =>
                r.terminal &&
                r.terminal.store.getFreeCapacity() >= MIN_BATCH_AMOUNT &&
                getTotalResource(r, RESOURCE_ENERGY) < ENERGY_LOW_THRESHOLD
        )
        .sort((a, b) => getTotalResource(a, RESOURCE_ENERGY) - getTotalResource(b, RESOURCE_ENERGY));

    if (donors.length === 0 || receivers.length === 0) return false;

    const donor = donors[0];
    const receiver = receivers[0];
    const termEnergy = donor.terminal.store[RESOURCE_ENERGY] || 0;
    const sendAmount = Math.min(10000, Math.floor((termEnergy - MIN_TERMINAL_ENERGY) * 0.7));

    if (sendAmount >= MIN_BATCH_AMOUNT) {
        const res = donor.terminal.send(RESOURCE_ENERGY, sendAmount, receiver.name, 'Energy balance');
        return res === OK;
    }

    return false;
}

function buyEmergencyEnergy(room) {
    const terminal = room.terminal;
    if (!terminal || terminal.cooldown > 0) return false;
    if (Game.market.credits < MIN_CREDITS_TO_BUY) return false;
    if (terminal.store.getFreeCapacity() < MIN_BATCH_AMOUNT) return false;

    const orders = Game.market.getAllOrders({ type: ORDER_SELL, resourceType: RESOURCE_ENERGY });
    let bestOrder = null;
    let bestEffectivePrice = Infinity;

    for (const order of orders) {
        if (order.amount < MIN_BATCH_AMOUNT || order.price > MAX_ENERGY_BUY_PRICE) continue;
        const txCost = Game.market.calcTransactionCost(1000, room.name, order.roomName);
        // Penalize distant orders that burn high transfer energy
        const effectivePrice = order.price * (1 + txCost / 1000);
        if (effectivePrice < bestEffectivePrice) {
            bestEffectivePrice = effectivePrice;
            bestOrder = order;
        }
    }

    if (!bestOrder) return false;

    const maxAffordable = Math.floor(Game.market.credits / bestOrder.price);
    const amount = Math.min(5000, bestOrder.amount, maxAffordable, terminal.store.getFreeCapacity());
    if (amount >= MIN_BATCH_AMOUNT) {
        return Game.market.deal(bestOrder.id, amount, room.name) === OK;
    }

    return false;
}

function sellSurplusResources(room) {
    const terminal = room.terminal;
    if (!terminal || terminal.cooldown > 0) return false;

    const termEnergy = terminal.store[RESOURCE_ENERGY] || 0;
    if (termEnergy < MIN_TERMINAL_ENERGY) return false;

    // 1. Check non-energy minerals/commodities in terminal
    for (const resourceType in terminal.store) {
        if (resourceType === RESOURCE_ENERGY) continue;

        const totalInRoom = getTotalResource(room, resourceType);
        const surplus = totalInRoom - MINERAL_SURPLUS_THRESHOLD;
        const sellable = Math.min(terminal.store[resourceType] || 0, surplus);

        if (sellable < MIN_BATCH_AMOUNT) continue;

        const buyOrders = Game.market.getAllOrders({ type: ORDER_BUY, resourceType });
        let bestOrder = null;
        let bestNetValue = 0;

        for (const order of buyOrders) {
            if (order.amount < MIN_BATCH_AMOUNT) continue;
            const txCost = Game.market.calcTransactionCost(1000, room.name, order.roomName);
            const netValue = order.price / (1 + txCost / 1000);
            if (netValue > bestNetValue) {
                bestNetValue = netValue;
                bestOrder = order;
            }
        }

        if (bestOrder) {
            const maxByFee = Math.floor(((termEnergy - MIN_TERMINAL_ENERGY) / Game.market.calcTransactionCost(1000, room.name, bestOrder.roomName)) * 1000);
            const dealAmount = Math.min(sellable, bestOrder.amount, maxByFee);
            if (dealAmount >= MIN_BATCH_AMOUNT) {
                return Game.market.deal(bestOrder.id, dealAmount, room.name) === OK;
            }
        }
    }

    // 2. Sell excess energy if storage + terminal exceed ENERGY_SELL_THRESHOLD
    const totalEnergy = getTotalResource(room, RESOURCE_ENERGY);
    if (totalEnergy > ENERGY_SELL_THRESHOLD && termEnergy > MIN_TERMINAL_ENERGY + MIN_BATCH_AMOUNT) {
        const buyOrders = Game.market.getAllOrders({ type: ORDER_BUY, resourceType: RESOURCE_ENERGY });
        let bestOrder = null;
        let bestNetValue = 0;

        for (const order of buyOrders) {
            if (order.amount < MIN_BATCH_AMOUNT) continue;
            const txCost = Game.market.calcTransactionCost(1000, room.name, order.roomName);
            const netValue = order.price / (1 + txCost / 1000);
            if (netValue > bestNetValue) {
                bestNetValue = netValue;
                bestOrder = order;
            }
        }

        if (bestOrder) {
            const dealAmount = Math.min(5000, bestOrder.amount, Math.floor((termEnergy - MIN_TERMINAL_ENERGY) * 0.5));
            if (dealAmount >= MIN_BATCH_AMOUNT) {
                return Game.market.deal(bestOrder.id, dealAmount, room.name) === OK;
            }
        }
    }

    return false;
}

const terminalManager = {
    run() {
        if (Game.time % TERMINAL_INTERVAL !== 0) return;

        const ownedRooms = [];
        for (const roomName in Game.rooms) {
            const room = Game.rooms[roomName];
            if (room.controller && room.controller.my && room.terminal && room.terminal.my) {
                ownedRooms.push(room);
            }
        }

        if (ownedRooms.length === 0) return;

        // 1. Fulfill any manual dashboard terminal transfers first
        executeManualOrders();

        // 2. Balance energy between your own rooms before touching the market
        const balanced = balanceEnergyBetweenRooms(ownedRooms);

        // 3. Buy emergency energy or sell surplus resources per room
        for (const room of ownedRooms) {
            if (room.terminal.cooldown > 0) continue;

            const totalEnergy = getTotalResource(room, RESOURCE_ENERGY);
            if (!balanced && totalEnergy < ENERGY_BUY_THRESHOLD) {
                if (buyEmergencyEnergy(room)) continue;
            }

            sellSurplusResources(room);
        }
    }
};

export default terminalManager;
