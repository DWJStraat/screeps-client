const path = require('action.laypath');
var actionGather = {
    run: function(creep, laypath = false, sources = creep.pos.findClosestByPath(FIND_SOURCES)) {
        creep.harvest(sources);
        if(creep.harvest(sources === ERR_NOT_IN_RANGE)){
            if(laypath === true) {
                path.run(creep, sources)
            }
            creep.moveTo(sources, {visualizePathStyle: {stroke: '#ffaa00'}});
        }

    }
};
module.exports = actionGather;