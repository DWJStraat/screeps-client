const ScavengeQuery = {
    getAvailableEnergy(target) {
        if (!target) return 0;
        if (target.amount !== undefined) return target.amount;
        if (target.store) return target.store[RESOURCE_ENERGY] || 0;
        return 0;
    },

    getReservedIds(excludeCreepId, reserve) {
        const reservedIds = new Set();
        if (!reserve) return reservedIds;

        for (const name in Game.creeps) {
            const other = Game.creeps[name];
            // @ts-ignore
            if (other.id !== excludeCreepId && other.memory.scavengeId) {
                // @ts-ignore
                reservedIds.add(other.memory.scavengeId);
            }
        }
        return reservedIds;
    },

    isSourceContainer(structure) {
        return structure &&
            structure.structureType === STRUCTURE_CONTAINER &&
            structure.pos.findInRange(FIND_SOURCES, 2).length > 0;
    },

    isBufferContainer(structure) {
        return structure &&
            structure.structureType === STRUCTURE_CONTAINER &&
            structure.pos.findInRange(FIND_SOURCES, 2).length === 0;
    },

    isBlockedByHostileRampart(target) {
        return target.pos.lookFor(LOOK_STRUCTURES).some(
            (s) => s.structureType === STRUCTURE_RAMPART && !s.my && !s.isPublic
        );
    },

    getLooseCandidates(room, minAmount) {
        return [
            ...room.find(FIND_DROPPED_RESOURCES, {
                filter: (r) => r.resourceType === RESOURCE_ENERGY && r.amount >= minAmount
            }),
            ...room.find(FIND_TOMBSTONES, {
                filter: (t) => t.store[RESOURCE_ENERGY] >= minAmount
            }),
            ...room.find(FIND_RUINS, {
                filter: (r) => r.store[RESOURCE_ENERGY] >= minAmount
            })
        ];
    },

    getContainers(room, minAmount) {
        const all = room.find(FIND_STRUCTURES, {
            filter: (s) => s.structureType === STRUCTURE_CONTAINER && s.store[RESOURCE_ENERGY] >= minAmount
        });
        return {
            sourceContainers: all.filter((c) => this.isSourceContainer(c)),
            bufferContainers: all.filter((c) => this.isBufferContainer(c))
        };
    },

    getLoadedMiners(room, minAmount) {
        return room.find(FIND_MY_CREEPS, {
            filter: (c) => c.memory.role === 'static_miner' && c.store[RESOURCE_ENERGY] >= minAmount
        });
    },

    needsPrimaryEnergy(room) {
        return room.find(FIND_STRUCTURES, {
            filter: (s) =>
                (s.structureType === STRUCTURE_EXTENSION ||
                 s.structureType === STRUCTURE_SPAWN ||
                 s.structureType === STRUCTURE_TOWER) &&
                s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
        }).length > 0;
    },

    hasNeedyWorkers(room) {
        return room.find(FIND_MY_CREEPS, {
            filter: (c) =>
                (c.memory.role === 'upgrader' || c.memory.role === 'builder') &&
                c.store.getCapacity(RESOURCE_ENERGY) > 0 &&
                c.store[RESOURCE_ENERGY] < c.store.getCapacity(RESOURCE_ENERGY) * 0.75
        }).length > 0;
    }
};

module.exports = ScavengeQuery;
