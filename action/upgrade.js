const path = require('action.laypath');

var actionUpgrade = {
    run: function(creep) {
        creep.say('⚡ upgrade')
        if(creep.upgradeController(creep.room.controller) === ERR_NOT_IN_RANGE) {
            creep.moveTo(creep.room.controller, {visualizePathStyle: {stroke: '#ffffff'}});
            path.run(creep, creep.room.controller);
        }
    }
};
module.exports = actionUpgrade;