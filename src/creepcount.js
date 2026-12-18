var creepcount = {
    run: function() {
        Memory.creep_count = {};
        Memory.creep_count.harvesters = _.filter(Game.creeps, (creep) => creep.memory.role === 'harvester');
        Memory.creep_count.upgraders = _.filter(Game.creeps, (creep) => creep.memory.role === 'upgrader');
        Memory.creep_count.builders = _.filter(Game.creeps, (creep) => creep.memory.role === 'builder');
        Memory.creep_count.static_miner = _.filter(Game.creeps, (creep) => creep.memory.role === 'static_miner');
        Memory.creep_count.carriers = _.filter(Game.creeps, (creep) => creep.memory.role === 'carrier');
    }
};
module.exports = creepcount;