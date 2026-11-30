const rally = require('action.rally');


const roleGuard = {
    run: function(creep) {
        const room = creep.room;
        const hostiles = room.find(FIND_HOSTILE_CREEPS);
        const assignedRoom = creep.memory.targetRoom || creep.memory.homeRoom;
if (assignedRoom && creep.room.name !== assignedRoom) {
    creep.moveTo(new RoomPosition(25, 25, assignedRoom), { range: 20, reusePath: 8 });
    return;
}
if (creep.memory.targetRoom && creep.room.name === creep.memory.targetRoom) {
    delete creep.memory.targetRoom;
}

        // Self-heal if damaged
        if (creep.hits < creep.hitsMax && creep.getActiveBodyparts(HEAL) > 0) {
            creep.heal(creep);
        }

        if (hostiles.length > 0) {
            hostiles.sort((a, b) => {
                const healDiff = b.getActiveBodyparts(HEAL) - a.getActiveBodyparts(HEAL);
                if (healDiff !== 0) return healDiff;
                const dpsA = a.getActiveBodyparts(RANGED_ATTACK) * 2 + a.getActiveBodyparts(ATTACK);
                const dpsB = b.getActiveBodyparts(RANGED_ATTACK) * 2 + b.getActiveBodyparts(ATTACK);
                if (dpsB !== dpsA) return dpsB - dpsA;
                return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
            });

            const target = hostiles.at(0);
            const range = creep.pos.getRangeTo(target);
            const hasMelee = creep.getActiveBodyparts(ATTACK) > 0;
            const hasRanged = creep.getActiveBodyparts(RANGED_ATTACK) > 0;

            if (hasRanged) {
                if (range === 1) {
                    creep.rangedMassAttack();
                } else if (range <= 3) {
                    creep.rangedAttack(target);
                } else {
                    const opportunistic = creep.pos.findInRange(FIND_HOSTILE_CREEPS, 3).at(0);
                    if (opportunistic) creep.rangedAttack(opportunistic);
                }
            }

            if (hasMelee) {
                if (range <= 1) {
                    creep.attack(target);
                } else {
                    const adjacent = creep.pos.findInRange(FIND_HOSTILE_CREEPS, 1).at(0);
                    if (adjacent) creep.attack(adjacent);
                }
            }

            // Hold position if ANY hostile creep is already inside weapon range
            const maxRange = hasRanged ? 3 : 1;
            const anyInRange = hostiles.some((h) => creep.pos.getRangeTo(h) <= maxRange);
            if (anyInRange) {
                return;
            }

            // Prefer standing inside a friendly rampart near the enemy if one is available
            const defensiveRamparts = room.find(FIND_MY_STRUCTURES, {
                filter: (s) =>
                    s.structureType === STRUCTURE_RAMPART &&
                    s.pos.inRangeTo(target, maxRange + 1) &&
                    s.pos.lookFor(LOOK_CREEPS).length === 0
            });

            if (defensiveRamparts.length > 0) {
                defensiveRamparts.sort((a, b) => a.pos.getRangeTo(target) - b.pos.getRangeTo(target));
                creep.moveTo(defensiveRamparts.at(0), {
                    visualizePathStyle: { stroke: '#ff3d57' },
                    reusePath: 2
                });
                return;
            }

            const desiredRange = (!hasMelee && hasRanged) ? 3 : 1;
            if (range > desiredRange) {
                creep.moveTo(target, {
                    visualizePathStyle: { stroke: '#ff3d57' },
                    reusePath: 2
                });
            }
            return;
        }

        // Peacetime: heal damaged allies or patrol near Spawn / Rampart perimeter
        if (creep.getActiveBodyparts(HEAL) > 0) {
            const injured = creep.pos.findClosestByRange(FIND_MY_CREEPS, {
                filter: (c) => c.hits < c.hitsMax
            });
            if (injured) {
                if (creep.heal(injured) === ERR_NOT_IN_RANGE) {
                    creep.moveTo(injured, { reusePath: 3 });
                }
                return;
            }
        }

                rally.moveToRallyPoint(creep, '#64748b');

    }
};

module.exports = roleGuard;
