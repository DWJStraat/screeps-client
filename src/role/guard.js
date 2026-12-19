import { moveToRallyPoint } from '../action/rally';
import { get } from '../room/cache';

const roleGuard = {
    run: function(creep) {
        if (!creep.memory.homeRoom) {
            creep.memory.homeRoom = creep.room.name;
        }

        if (creep.hits < creep.hitsMax && creep.getActiveBodyparts(HEAL) > 0) {
            creep.heal(creep);
        }

        // 1. Check for local hostiles first in current room
        const localHostiles = get(creep.room, FIND_HOSTILE_CREEPS);
        if (localHostiles.length > 0) {
            if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
                creep.moveTo(25, 25, { reusePath: 2, maxRooms: 1 });
                return;
            }
            const target = this.pickPriorityHostile(creep, localHostiles);
            this.engageHostile(creep, target);
            return;
        }

        // 2. Travel to assigned defense targetRoom if scrambled/dispatched
        const targetRoom = creep.memory.targetRoom;
        if (targetRoom) {
            // Check if server defenseAlert confirms threat is over
            /** @type {{ active: boolean, threats: { roomName: string }[] }} */
            // @ts-ignore
            const alert = Memory.defenseAlert;
            const stillThreatened = Boolean(
                alert && alert.active && Array.isArray(alert.threats) &&
                alert.threats.some((t) => t.roomName === targetRoom)
            );

            if (creep.room.name !== targetRoom) {
                if (alert && !stillThreatened) {
                    delete creep.memory.targetRoom;
                } else {
                    creep.moveTo(new RoomPosition(25, 25, targetRoom), {
                        range: 18,
                        visualizePathStyle: { stroke: '#ff3d57' },
                        reusePath: 6
                    });
                    return;
                }
            } else {
                // Inside targetRoom and 0 local hostiles remain -> stand down and return home
                delete creep.memory.targetRoom;
            }
        }

        // 3. Return to homeRoom if currently away in another sector
        if (creep.room.name !== creep.memory.homeRoom) {
            creep.moveTo(new RoomPosition(25, 25, creep.memory.homeRoom), {
                range: 18,
                visualizePathStyle: { stroke: '#ffab00' },
                reusePath: 8
            });
            return;
        }

        // 4. Peacetime staging at home rally point
        moveToRallyPoint(creep, '#ffab00');
    },

    pickPriorityHostile(creep, hostiles) {
        const sorted = hostiles.slice().sort((a, b) => {
            const aHeal = a.getActiveBodyparts(HEAL) > 0 ? 0 : 1;
            const bHeal = b.getActiveBodyparts(HEAL) > 0 ? 0 : 1;
            if (aHeal !== bHeal) return aHeal - bHeal;

            const aArmed = (a.getActiveBodyparts(ATTACK) > 0 || a.getActiveBodyparts(RANGED_ATTACK) > 0) ? 0 : 1;
            const bArmed = (b.getActiveBodyparts(ATTACK) > 0 || b.getActiveBodyparts(RANGED_ATTACK) > 0) ? 0 : 1;
            if (aArmed !== bArmed) return aArmed - bArmed;

            return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
        });
        return sorted.at(0);
    },

    engageHostile(creep, target) {
        if (!target) return;
        const range = creep.pos.getRangeTo(target);
        const hasAttack = creep.getActiveBodyparts(ATTACK) > 0;
        const hasRanged = creep.getActiveBodyparts(RANGED_ATTACK) > 0;

        if (hasAttack && range <= 1) {
            creep.attack(target);
        }
        if (hasRanged && range <= 3) {
            if (range === 1) {
                creep.rangedMassAttack();
            } else {
                creep.rangedAttack(target);
            }
        }

        const desiredRange = hasAttack ? 1 : 3;
        if (range > desiredRange) {
            creep.moveTo(target, {
                range: desiredRange,
                visualizePathStyle: { stroke: '#ff3d57' },
                reusePath: 2,
                maxRooms: 1
            });
        }
    }
};

export default roleGuard;
