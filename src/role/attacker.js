import rally from "../action/rally"

const roleAttacker = {
    run: function(creep) {
        // @ts-ignore
        const targetRoom = Memory.attackRoom || Memory.conquerRoom;
        // @ts-ignore
        const ops = Memory.opsPriorities || {};

        // Self-heal if damaged
        if (creep.hits < creep.hitsMax && creep.getActiveBodyparts(HEAL) > 0) {
            creep.heal(creep);
        }

        // If no offensive target is set, defend home room or stage at the Rally point away from Spawn
        if (!targetRoom) {
            const localTarget = this.findBestHostileCreep(creep, ops);
            if (localTarget) {
                this.engageTarget(creep, localTarget, true);
            } else {
                rally.moveToRallyPoint(creep, '#ff3d57');
            }
            return;
        }


        // 1. Travel to target room
        if (creep.room.name !== targetRoom) {
            const transitTarget = this.findBestHostileCreep(creep, ops);
            if (transitTarget && this.isCreepInAttackRange(creep, transitTarget)) {
                this.engageTarget(creep, transitTarget, true);
                return;
            }

            const exitDir = creep.room.findExitTo(targetRoom);
            const exit = creep.pos.findClosestByRange(exitDir);
            if (exit) {
                creep.moveTo(exit, {
                    visualizePathStyle: { stroke: '#ff3d57' },
                    reusePath: 5
                });
            }
            return;
        }

        // 2. Step off exit border tiles immediately so we don't bounce back to the previous room
        if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
            const borderCreep = this.findBestHostileCreep(creep, ops);
            if (borderCreep && this.isCreepInAttackRange(creep, borderCreep)) {
                this.fireWeaponsAtCreep(creep, borderCreep);
            }
            creep.moveTo(25, 25, { reusePath: 2 });
            return;
        }

        // 3. Resolve Target Selection based on Operations Priority Mode
        // @ts-ignore
        const primaryMode = ops.attackerTargetMode || 'creeps_first';
        let target = null;

        if (primaryMode === 'spawns_towers_first') {
            target = this.findCombatStructure(creep) || this.findBestHostileCreep(creep, ops);
        } else if (primaryMode === 'economy_cripple') {
            target = this.findBestHostileCreep(creep, Object.assign({}, ops, { huntWorkersFirst: true }))
                || this.findCombatStructure(creep);
        } else if (primaryMode === 'armed_creeps_first') {
            target = this.findBestHostileCreep(creep, Object.assign({}, ops, { huntArmedFirst: true }))
                || this.findCombatStructure(creep);
        } else {
            target = this.findBestHostileCreep(creep, ops) || this.findCombatStructure(creep);
        }

        if (!target) {
            const otherHostileStructures = creep.room.find(FIND_HOSTILE_STRUCTURES, {
                filter: (s) =>
                    s.structureType !== STRUCTURE_CONTROLLER &&
                    s.structureType !== STRUCTURE_RAMPART &&
                    s.structureType !== STRUCTURE_WALL
            });
            if (otherHostileStructures.length > 0) {
                target = creep.pos.findClosestByRange(otherHostileStructures);
            }
        }

        if (!target) {
            const hostileRamparts = creep.room.find(FIND_HOSTILE_STRUCTURES, {
                filter: (s) => s.structureType === STRUCTURE_RAMPART
            });
            if (hostileRamparts.length > 0) {
                target = creep.pos.findClosestByRange(hostileRamparts);
            }
        }

        if (target) {
            const isCreep = target instanceof Creep;
            this.engageTarget(creep, target, isCreep);
            return;
        }

        // 4. Stomp hostile construction sites if no live structures/creeps remain
        const hostileSites = creep.room.find(FIND_HOSTILE_CONSTRUCTION_SITES);
        if (hostileSites.length > 0) {
            const site = creep.pos.findClosestByRange(hostileSites);
            creep.moveTo(site, { visualizePathStyle: { stroke: '#ffab00' }, reusePath: 3 });
            return;
        }

        // 5. Sector clear: rally near center of target room
        if (!creep.pos.inRangeTo(25, 25, 4)) {
            creep.moveTo(25, 25, { visualizePathStyle: { stroke: '#00e5ff' }, reusePath: 5 });
        }
    },

    isWorthAttacking(hostileCreep) {
        if (!hostileCreep || !Array.isArray(hostileCreep.body)) return false;
        // Skip creeps that consist exclusively of MOVE parts
        return hostileCreep.body.some((p) => p.type !== MOVE);
    },

    isArmedThreat(hostileCreep) {
        return (
            hostileCreep.getActiveBodyparts(ATTACK) > 0 ||
            hostileCreep.getActiveBodyparts(RANGED_ATTACK) > 0 ||
            hostileCreep.getActiveBodyparts(HEAL) > 0
        );
    },

    findCombatStructure(creep) {
        const coreCombatStructures = creep.room.find(FIND_HOSTILE_STRUCTURES, {
            filter: (s) =>
                s.structureType === STRUCTURE_TOWER ||
                s.structureType === STRUCTURE_SPAWN ||
                s.structureType === STRUCTURE_INVADER_CORE
        });
        return coreCombatStructures.length > 0 ? creep.pos.findClosestByRange(coreCombatStructures) : null;
    },

    getMaxWeaponRange(creep) {
        if (creep.getActiveBodyparts(RANGED_ATTACK) > 0) return 3;
        if (creep.getActiveBodyparts(ATTACK) > 0) return 1;
        return 0;
    },

    isCreepInAttackRange(creep, target) {
        const maxRange = this.getMaxWeaponRange(creep);
        return maxRange > 0 && creep.pos.getRangeTo(target) <= maxRange;
    },

    findBestHostileCreep(creep, ops = {}) {
        const maxWeaponRange = this.getMaxWeaponRange(creep);
        if (maxWeaponRange === 0) {
            return null;
        }

        const hostiles = creep.room.find(FIND_HOSTILE_CREEPS, {
            filter: (c) => this.isWorthAttacking(c)
        });
        if (hostiles.length === 0) {
            return null;
        }

        const isUnderHostileRampart = (target) => {
            return target.pos.lookFor(LOOK_STRUCTURES).some(
                (s) => s.structureType === STRUCTURE_RAMPART && !s.my
            );
        };

        hostiles.sort((a, b) => {
            const rangeA = creep.pos.getRangeTo(a);
            const rangeB = creep.pos.getRangeTo(b);

            // 1. Any valid hostile creep already inside weapon range comes first
            const inRangeA = rangeA <= maxWeaponRange ? 0 : 1;
            const inRangeB = rangeB <= maxWeaponRange ? 0 : 1;
            if (inRangeA !== inRangeB) {
                return inRangeA - inRangeB;
            }

            // 2. Exposed creeps come before creeps hiding under hostile ramparts
            const shieldedA = isUnderHostileRampart(a) ? 1 : 0;
            const shieldedB = isUnderHostileRampart(b) ? 1 : 0;
            if (shieldedA !== shieldedB) {
                return shieldedA - shieldedB;
            }

            // 3. Doctrine-specific priority: Armed Soldiers vs Economy Workers
            if (ops.huntArmedFirst) {
                const armedA = this.isArmedThreat(a) ? 0 : 1;
                const armedB = this.isArmedThreat(b) ? 0 : 1;
                if (armedA !== armedB) return armedA - armedB;
            } else if (ops.huntWorkersFirst) {
                const isWorkerA = (a.getActiveBodyparts(WORK) + a.getActiveBodyparts(CARRY) + a.getActiveBodyparts(CLAIM)) > 0 ? 0 : 1;
                const isWorkerB = (b.getActiveBodyparts(WORK) + b.getActiveBodyparts(CARRY) + b.getActiveBodyparts(CLAIM)) > 0 ? 0 : 1;
                if (isWorkerA !== isWorkerB) return isWorkerA - isWorkerB;
            }

            // 4. Prioritize healers, then closest nearby creep
            const healDiff = b.getActiveBodyparts(HEAL) - a.getActiveBodyparts(HEAL);
            if (healDiff !== 0) return healDiff;

            return rangeA - rangeB;
        });

        return hostiles.at(0);
    },

    fireWeaponsAtCreep(creep, target) {
        const range = creep.pos.getRangeTo(target);
        const hasMelee = creep.getActiveBodyparts(ATTACK) > 0;
        const hasRanged = creep.getActiveBodyparts(RANGED_ATTACK) > 0;

        if (hasRanged) {
            if (range === 1) {
                creep.rangedMassAttack();
            } else if (range <= 3) {
                creep.rangedAttack(target);
            }
        }

        if (hasMelee && range <= 1) {
            creep.attack(target);
        }
    },

    engageTarget(creep, target, isCreep) {
        const range = creep.pos.getRangeTo(target);
        const hasMelee = creep.getActiveBodyparts(ATTACK) > 0;
        const hasRanged = creep.getActiveBodyparts(RANGED_ATTACK) > 0;

        if (isCreep) {
            this.fireWeaponsAtCreep(creep, target);

            // Hold position only if a valid (non-MOVE-only) hostile creep is within attack range
            const maxRange = this.getMaxWeaponRange(creep);
            const anyCreepInRange = creep.room.find(FIND_HOSTILE_CREEPS).some(
                (c) => this.isWorthAttacking(c) && creep.pos.getRangeTo(c) <= maxRange
            );
            if (anyCreepInRange) {
                return;
            }
        } else {
            if (hasRanged && range <= 3) {
                creep.rangedAttack(target);
            }
            if (hasMelee && range <= 1) {
                creep.attack(target);
            }
        }

        const desiredRange = (!hasMelee && hasRanged) ? 3 : 1;
        if (range > desiredRange) {
            const moveRes = creep.moveTo(target, {
                visualizePathStyle: { stroke: '#ff3d57' },
                reusePath: 2,
                maxRooms: 1
            });

            if (moveRes === ERR_NO_PATH) {
                const pathSteps = creep.pos.findPathTo(target, { ignoreDestructibleStructures: true, maxRooms: 1 });
                if (pathSteps.length > 0) {
                    const nextStep = pathSteps.at(0);
const blockers = creep.room.lookForAt(LOOK_STRUCTURES, nextStep.x, nextStep.y).filter(
(s) => s.structureType === STRUCTURE_WALL || (s.structureType === STRUCTURE_RAMPART && !s.my)
);
if (blockers.length > 0) {
const blocker = blockers.at(0);
if (creep.pos.isNearTo(blocker)) {
if (hasMelee) creep.attack(blocker);
if (hasRanged) creep.rangedAttack(blocker);
} else {
creep.moveTo(blocker, { ignoreDestructibleStructures: true, maxRooms: 1 });
}
}
}
}
}
}
};
export default roleAttacker
module.exports = roleAttacker