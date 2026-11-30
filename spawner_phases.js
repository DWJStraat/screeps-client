var Spawner_phases = {
    run: function(spawn) {
        // Phase 1
        // 2 harvester
        // 2 upgrader
        // 1 builder
        if(spawn.room.controller.level === 1) {
            Memory.phase = 1;
        }
        // Phase 2
        // 2 harvester
        // 1 static_harvester
        // 2 carrier
        if (spawn.room.controller.level === 2 && spawn.store.getCapacity() === 300) {
            Memory.phase = 2
            spawn.room.memory.phase = 2;
        }


    }
};
module.exports = Spawner_phases;