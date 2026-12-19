function pickUpEnergyUnderfoot(creep) {
    if (
        creep.getActiveBodyparts(CARRY) === 0 ||
        creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0
    ) {
        return false;
    }

    const drop = creep.pos.lookFor(LOOK_RESOURCES)
        .filter((resource) => resource.resourceType === RESOURCE_ENERGY && resource.amount > 0)
        .sort((a, b) => b.amount - a.amount)[0];

    return Boolean(drop && creep.pickup(drop) === OK);
}
module.exports = pickUpEnergyUnderfoot