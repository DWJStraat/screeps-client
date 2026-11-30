const StatsTransfers = {
    aggregate(roomName, myCreeps, siteCount) {
        const tickTransfers = Memory._tickTransfers || {};
        const rawTransfers = tickTransfers[roomName] || new Array(0);

        for (const c of myCreeps) {
            if (c.memory.role === 'static_miner' && c.getActiveBodyparts(WORK) > 0) {
                rawTransfers.push({ from: 'source', to: 'static_miner', amount: c.getActiveBodyparts(WORK) * 2 });
            } else if (c.memory.role === 'harvester' && c.memory.flag === 'harvest') {
                rawTransfers.push({ from: 'source', to: 'harvester', amount: c.getActiveBodyparts(WORK) * 2 });
            } else if (c.memory.role === 'upgrader' && c.store[RESOURCE_ENERGY] > 0) {
                rawTransfers.push({ from: 'upgrader', to: 'controller', amount: c.getActiveBodyparts(WORK) });
            } else if (c.memory.role === 'builder' && c.store[RESOURCE_ENERGY] > 0 && siteCount > 0) {
                rawTransfers.push({ from: 'builder', to: 'construction', amount: c.getActiveBodyparts(WORK) * 5 });
            }
        }

        const routeMap = {};
        for (const tr of rawTransfers) {
            const key = tr.from + '->' + tr.to;
            if (!routeMap[key]) {
                routeMap[key] = { from: tr.from, to: tr.to, count: 0, amount: 0 };
            }
            routeMap[key].count += 1;
            routeMap[key].amount += (tr.amount || 0);
        }

        return Object.values(routeMap);
    },

    reset() {
        Memory._tickTransfers = {};
    }
};

module.exports = StatsTransfers;
