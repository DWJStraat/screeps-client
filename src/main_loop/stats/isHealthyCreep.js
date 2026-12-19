const TRAVEL_BUFFER_TICKS = 25;

/**
 * @param {Creep} creep
 */
function isHealthyCreep(creep) {
    if (creep.spawning || creep.ticksToLive === undefined) {
        return true;
    }
    const leadTime = (creep.body.length * CREEP_SPAWN_TIME) + TRAVEL_BUFFER_TICKS;
    return creep.ticksToLive > leadTime;
}
module.exports = isHealthyCreep;