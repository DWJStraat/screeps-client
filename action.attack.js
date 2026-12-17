var ActionAttack = {
    // This action will attack a target. If the target is not in range, it will move towards the target.
    // This is a melee attack, so the creep must be adjacent to the target to attack it.
    run(creep, target) {
        // Attack the target if it is in range, otherwise move towards the target.
        if(creep.attack(target) === ERR_NOT_IN_RANGE) {
            creep.moveTo(target, {visualizePathStyle: {stroke: '#ff0000'}});
        }
    }
}
module.exports = ActionAttack;