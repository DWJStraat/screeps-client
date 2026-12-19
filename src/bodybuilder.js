const body_values = {
            'WORK' : 100,
            'CARRY' : 50,
            'MOVE' : 50,
            'ATTACK' : 80
        }

var Bodybuilder = {
    run: function(Work_cap = 0, Carry_cap = 0, Move_cap= 0, Attack_cap = 0, Energy_cap
                  ){
        if (!Memory.used_energy) {
            Memory.used_energy = 0;
        }
        if (!Memory.body) {
            Memory.body = [];
        }
        if (Memory.used_energy === 0){
            Memory.body_parts = [];
        }



        if (Memory.used_energy < Energy_cap) {
            // @ts-ignore
            if(Energy_cap - Memory.used_energy >= body_values['WORK'] && Memory.used_energy < Energy_cap && Work_cap > 0) {
                // @ts-ignore
                Memory.body.push(WORK);
                // @ts-ignore
                Memory.used_energy += body_values['WORK'];
                Work_cap -= 1;
            }
            // @ts-ignore
            if(Energy_cap - Memory.used_energy >= body_values['CARRY'] && Memory.used_energy < Energy_cap && Carry_cap > 0) {
                // @ts-ignore
                Memory.body.push(CARRY);
                // @ts-ignore
                Memory.used_energy += parseInt(body_values['CARRY']);
                Carry_cap -= 1;
            }
            // @ts-ignore
            if(Energy_cap - Memory.used_energy >= body_values['MOVE'] && Memory.used_energy < Energy_cap && Move_cap > 0) {
                // @ts-ignore   
                Memory.body.push(MOVE);
                // @ts-ignore
                Memory.used_energy += body_values['MOVE'];
                Move_cap -= 1;
            }
            // @ts-ignore
            if(Energy_cap - Memory.used_energy >= body_values['ATTACK'] && Memory.used_energy < Energy_cap && Attack_cap > 0) {
                // @ts-ignore
                Memory.body.push(ATTACK);
                // @ts-ignore
                Memory.used_energy += body_values['ATTACK'];
                Attack_cap -= 1;
            }
        }
    }
}
module.exports = Bodybuilder;