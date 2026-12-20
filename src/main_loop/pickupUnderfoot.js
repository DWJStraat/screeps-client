function pickUpEnergyUnderfoot(creep) {
    if (
        creep.getActiveBodyparts(CARRY) === 0 ||
        creep.store.getFreeCapacity() === 0
    ) {
        return false;
    }

    // 1. Pick up dropped energy directly underfoot
    const drop = creep.pos.lookFor(LOOK_RESOURCES)
        .filter((resource) => resource.resourceType === RESOURCE_ENERGY && resource.amount > 0)
        .sort((a, b) => b.amount - a.amount)[0];

    if (drop && creep.pickup(drop) === OK) {
        return true;
    }

    // 2. Loot adjacent Tombstones & Ruins within range 1 as the creep walks past
    const graves = [
        ...creep.pos.findInRange(FIND_TOMBSTONES, 1, { filter: (t) => t.store.getUsedCapacity() > 0 }),
        ...creep.pos.findInRange(FIND_RUINS, 1, { filter: (r) => r.store.getUsedCapacity() > 0 })
    ];

    if (graves.length > 0) {
        const grave = graves[0];
        // Carriers can grab minerals too; workers/other roles only pull energy so they don't clog their store
        const resourceType = (grave.store[RESOURCE_ENERGY] || 0) > 0
            ? RESOURCE_ENERGY
            : creep.memory.role === 'carrier'
            ? Object.keys(grave.store).find((k) => grave.store[k] > 0)
            : null;

        if (resourceType && creep.withdraw(grave, resourceType) === OK) {
            return true;
        }
    }

    return false;
}

export default pickUpEnergyUnderfoot;
