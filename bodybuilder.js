var Bodybuilder = {
    run: function(Work_cap = 0, Carry_cap = 0, Move_cap= 0, Attack_cap = 0, Energy_cap
                  ){
        var body_values = {
            'WORK' : 100,
            'CARRY' : 50,
            'MOVE' : 50,
            'ATTACK' : 80
        }
        console.log('memory:' + Memory.used_energy)
        if (Memory.used_energy === 0){
            Memory.body_parts = [];
        }

        if (Memory.used_energy < Energy_cap) {
            if(Energy_cap - Memory.used_energy >= body_values['WORK'] && Memory.used_energy < Energy_cap && Work_cap > 0) {
                Memory.body.push(WORK);
                Memory.used_energy += body_values['WORK'];
                Work_cap -= 1;
            }
            if(Energy_cap - Memory.used_energy >= body_values['CARRY'] && Memory.used_energy < Energy_cap && Carry_cap > 0) {
                Memory.body.push(CARRY);
                Memory.used_energy += body_values['CARRY'];
                Carry_cap -= 1;
            }
            if(Energy_cap - Memory.used_energy >= body_values['MOVE'] && Memory.used_energy < Energy_cap && Move_cap > 0) {
                Memory.body.push(MOVE);
                Memory.used_energy += body_values['MOVE'];
                Move_cap -= 1;
            }
            if(Energy_cap - Memory.used_energy >= body_values['ATTACK'] && Memory.used_energy < Energy_cap && Attack_cap > 0) {
                Memory.body.push(ATTACK);
                Memory.used_energy += body_values['ATTACK'];
                Attack_cap -= 1;
            }
        }
    }
}
module.exports = Bodybuilder;