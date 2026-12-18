var Spawn_memory_handler = {
    run: function(spawn) {
        spawn.memory.max_energy = spawn.room.energyCapacityAvailable;
        spawn.memory.energy = spawn.room.energyAvailable;
    }
}
module.exports = Spawn_memory_handler;