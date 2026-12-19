var Spawn_memory_handler = {
    run: function(spawn) {
        spawn.memory.max_energy = spawn.room.energyCapacityAvailable;
        spawn.memory.energy = spawn.room.energyAvailable;
    }
}
export default Spawn_memory_handler;
module.exports = Spawn_memory_handler;