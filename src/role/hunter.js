import actionRally from '../action/rally';


const roleHunter = {
    run: function(creep) {
        const targetRoom = Memory.attackRoom || Memory.conquerRoom;

        // 1. Always fire ranged weapons if any valid hostile is within 3 tiles (works simultaneously with movement/fleeing)
        this.fireAtWill(creep);

        // 2. Hard Kiting Reflex: Immediately flee to range 4 from any enemy creep with ATTACK parts
        const meleeThreats = creep.pos.findInRange(FIND_HOSTILE_CREEPS, 3, {
            filter: (c) => c.getActiveBodyparts(ATTACK) > 0
        });

        if (meleeThreats.length > 0) {
            const goals = meleeThreats.map((m) => ({ pos: m.pos, range: 4 }));
            const fleeResult = PathFinder.search(creep.pos, goals, {
                flee: true,
                maxRooms: 1,
                plainCost: 1,
                swampCost: 5
            });
            if (fleeResult.path.length > 0) {
                creep.moveByPath(fleeResult.path);
            }
            return;
        }

        // 3. Home defense fallback or stage at the Rally point when no attack is active
        if (!targetRoom) {
            const localTarget = this.findBestLogisticsTarget(creep);
            if (localTarget) {
                this.kiteToOptimalRange(creep, localTarget);
            } else {
                actionRally.moveToRallyPoint(creep, '#00e5ff');
            }
            return;
        }

        // 4. Travel to target room
        if (creep.room.name !== targetRoom) {
            const exitDir = creep.room.findExitTo(targetRoom);
            const exit = creep.pos.findClosestByRange(exitDir);
            if (exit) {
                creep.moveTo(exit, {
                    visualizePathStyle: { stroke: '#00e5ff' },
                    reusePath: 5
                });
            }
            return;
        }

        // 5. Step off exit border tiles immediately so we don't bounce back to the previous room
        if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
            creep.moveTo(25, 25, { reusePath: 2 });
            return;
        }

        // 6. Hunt enemy logistics creeps (CARRY/WORK/CLAIM), skipping MOVE-only scouts and avoiding armed soldiers
        let target = this.findBestLogisticsTarget(creep);

        // Secondary fallback: snipe exposed enemy structures/construction sites from range 3 if no logistics remain
        if (!target) {
            const exposedStructures = creep.room.find(FIND_HOSTILE_STRUCTURES, {
                filter: (s) =>
                    s.structureType !== STRUCTURE_CONTROLLER &&
                    s.structureType !== STRUCTURE_WALL &&
                    s.structureType !== STRUCTURE_RAMPART &&
                    !this.isNearMeleeDefender(s.pos, 3)
            });
            if (exposedStructures.length > 0) {
                target = creep.pos.findClosestByRange(exposedStructures);
            }
        }

        if (target) {
            this.kiteToOptimalRange(creep, target);
            return;
        }

        // 7. Stomp unguarded hostile construction sites
        const safeSites = creep.room.find(FIND_HOSTILE_CONSTRUCTION_SITES, {
            filter: (s) => !this.isNearMeleeDefender(s.pos, 3)
        });
        if (safeSites.length > 0) {
            const site = creep.pos.findClosestByRange(safeSites);
            creep.moveTo(site, { visualizePathStyle: { stroke: '#ffab00' }, reusePath: 3, maxRooms: 1 });
            return;
        }

        // 8. Sector clear: hold safe central patrol position away from any melee threats
        if (!creep.pos.inRangeTo(25, 25, 5) && !this.isNearMeleeDefender(new RoomPosition(25, 25, creep.room.name), 4)) {
            creep.moveTo(25, 25, { visualizePathStyle: { stroke: '#00e5ff' }, reusePath: 5 });
        }
    },

    isWorthAttacking(hostileCreep) {
        if (!hostileCreep || !Array.isArray(hostileCreep.body)) return false;
        // Skip MOVE-only scouts
        return hostileCreep.body.some((p) => p.type !== MOVE);
    },

    isArmedCombatant(hostileCreep) {
        return (
            hostileCreep.getActiveBodyparts(ATTACK) > 0 ||
            hostileCreep.getActiveBodyparts(RANGED_ATTACK) > 0
        );
    },

    isNearMeleeDefender(pos, range) {
        return pos.findInRange(FIND_HOSTILE_CREEPS, range, {
            filter: (c) => c.getActiveBodyparts(ATTACK) > 0
        }).length > 0;
    },

    fireAtWill(creep) {
        if (creep.getActiveBodyparts(RANGED_ATTACK) === 0) return;

        const inRange = creep.pos.findInRange(FIND_HOSTILE_CREEPS, 3, {
            filter: (c) => this.isWorthAttacking(c)
        });

        if (inRange.length > 0) {
            // Use rangedMassAttack if multiple targets are close or one is at range 1
            const adjacentCount = inRange.filter((c) => creep.pos.getRangeTo(c) === 1).length;
            if (adjacentCount > 0 || inRange.length >= 3) {
                creep.rangedMassAttack();
                return;
            }

            // Prioritize logistics creeps -> healers -> lowest HP
            inRange.sort((a, b) => {
                const logA = (a.getActiveBodyparts(CARRY) + a.getActiveBodyparts(WORK)) > 0 ? 0 : 1;
                const logB = (b.getActiveBodyparts(CARRY) + b.getActiveBodyparts(WORK)) > 0 ? 0 : 1;
                if (logA !== logB) return logA - logB;
                return a.hits - b.hits;
            });
            creep.rangedAttack(inRange.at(0));
            return;
        }

        // Fire at hostile structures in range 3 if no enemy creeps are in range
        const structInRange = creep.pos.findInRange(FIND_HOSTILE_STRUCTURES, 3, {
            filter: (s) => s.structureType !== STRUCTURE_CONTROLLER && s.structureType !== STRUCTURE_WALL
        }).at(0);
        if (structInRange) {
            creep.rangedAttack(structInRange);
        }
    },

    findBestLogisticsTarget(creep) {
        const hostiles = creep.room.find(FIND_HOSTILE_CREEPS, {
            filter: (c) => this.isWorthAttacking(c)
        });
        if (hostiles.length === 0) return null;

        // Filter out armed melee/ranged soldiers so hunters stay focused on enemy logistics/support
        const nonSoldiers = hostiles.filter((c) => !this.isArmedCombatant(c));
        const candidatePool = nonSoldiers.length > 0 ? nonSoldiers : hostiles.filter((c) => c.getActiveBodyparts(ATTACK) === 0);
        if (candidatePool.length === 0) return null;

        const isUnderHostileRampart = (target) => {
            return target.pos.lookFor(LOOK_STRUCTURES).some(
                (s) => s.structureType === STRUCTURE_RAMPART && !s.my
            );
        };

        candidatePool.sort((a, b) => {
            const rangeA = creep.pos.getRangeTo(a);
            const rangeB = creep.pos.getRangeTo(b);

            // 1. Prefer targets NOT guarded within 3 tiles of a melee defender
            const guardedA = this.isNearMeleeDefender(a.pos, 3) ? 1 : 0;
            const guardedB = this.isNearMeleeDefender(b.pos, 3) ? 1 : 0;
            if (guardedA !== guardedB) return guardedA - guardedB;

            // 2. Prefer exposed targets over creeps under hostile ramparts
            const shieldedA = isUnderHostileRampart(a) ? 1 : 0;
            const shieldedB = isUnderHostileRampart(b) ? 1 : 0;
            if (shieldedA !== shieldedB) return shieldedA - shieldedB;

            // 3. Prioritize carriers/miners/claimers first
            const logA = (a.getActiveBodyparts(CARRY) + a.getActiveBodyparts(WORK) + a.getActiveBodyparts(CLAIM)) > 0 ? 0 : 1;
            const logB = (b.getActiveBodyparts(CARRY) + b.getActiveBodyparts(WORK) + b.getActiveBodyparts(CLAIM)) > 0 ? 0 : 1;
            if (logA !== logB) return logA - logB;

            return rangeA - rangeB;
        });

        return candidatePool.at(0);
    },

    kiteToOptimalRange(creep, target) {
        const range = creep.pos.getRangeTo(target);

        // Stand off at range 3 (maximum RANGED_ATTACK range)
        if (range > 3) {
            creep.moveTo(target, {
                range: 3,
                visualizePathStyle: { stroke: '#00e5ff' },
                reusePath: 2,
                maxRooms: 1,
                costCallback: (roomName, costMatrix) => {
                    const room = Game.rooms[roomName];
                    if (!room) return;
                    // Penalize tiles within 3 range of any melee hostile
                    const meleeUnits = room.find(FIND_HOSTILE_CREEPS, {
                        filter: (c) => c.getActiveBodyparts(ATTACK) > 0
                    });
                    for (const m of meleeUnits) {
                        for (let dx = -3; dx <= 3; dx++) {
                            for (let dy = -3; dy <= 3; dy++) {
                                const nx = m.pos.x + dx;
                                const ny = m.pos.y + dy;
                                if (nx > 0 && nx < 49 && ny > 0 && ny < 49) {
                                    costMatrix.set(nx, ny, 255);
                                }
                            }
                        }
                    }
                }
            });
        } else if (range < 3 && target instanceof Creep) {
            // Backpedal to maintain 3-tile spacing
            const fleePath = PathFinder.search(
                creep.pos,
                { pos: target.pos, range: 3 },
                { flee: true, maxRooms: 1 }
            );
            if (fleePath.path.length > 0) {
                creep.moveByPath(fleePath.path);
            }
        }
    }
};

export default roleHunter;
