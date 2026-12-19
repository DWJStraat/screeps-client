const { default: _ } = require("lodash");

var creepcount = {
    run: function() {
        /** @type {{ harvesters?: any, upgraders?: any, builders?: any, static_miner?: any, carriers?: any }} */
        Memory.creep_count = {};
        // @ts-ignore
        Memory.creep_count.harvesters = _.filter(Game.creeps, (creep) => creep.memory.role === 'harvester');
        // @ts-ignore
        Memory.creep_count.upgraders = _.filter(Game.creeps, (creep) => creep.memory.role === 'upgrader');
        // @ts-ignore
        Memory.creep_count.builders = _.filter(Game.creeps, (creep) => creep.memory.role === 'builder');
        // @ts-ignore
        Memory.creep_count.static_miner = _.filter(Game.creeps, (creep) => creep.memory.role === 'static_miner');
        // @ts-ignore
        Memory.creep_count.carriers = _.filter(Game.creeps, (creep) => creep.memory.role === 'carrier');
    }
};
module.exports = creepcount;