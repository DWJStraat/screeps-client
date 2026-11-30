var Spawner_numbers = {
    run: function(spawn) {
        if (spawn.room.memory.phase === 1) {
            spawn.room.memory.harvesters = 2;
            spawn.room.memory.upgraders = 2;
            spawn.room.memory.builders = 1;
        }
        console.log(spawn.room.memory.harvesters)
        console.log(spawn.room.memory)
    }

};
module.exports = Spawner_numbers;