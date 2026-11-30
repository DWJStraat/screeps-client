var actionClaim = {
    run: function(creep) {
        var targetflag = Game.flags.targetroom;
        var targetroom = targetflag.pos.roomName;
        var targetcontroller = Game.rooms[targetroom].controller;
        if(creep.claimController(targetcontroller) === ERR_NOT_IN_RANGE) {
            creep.moveTo(targetcontroller, {visualizePathStyle: {stroke: '#ffffff'}});
        }
    }
};
module.exports = actionClaim;
