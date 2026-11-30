var ActionRepair = {
    run: function(creep) {
        creep.say('Repairing')
        var targets = creep.pos.findClosestByPath(FIND_STRUCTURES, {
            filter: object => object.hits < object.hitsMax
        });
        if(targets) {
            creep.say('Repairing')
            if(creep.repair(targets) === ERR_NOT_IN_RANGE) {
                creep.moveTo(targets, {visualizePathStyle: {stroke: '#ffffff'}});
            }
        }
    }
};
module.exports = ActionRepair;