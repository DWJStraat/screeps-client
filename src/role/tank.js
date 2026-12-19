import { moveToRallyPoint } from '../action/rally';

const MIN_BAIT_RANGE = 8;
const INITIAL_BAIT_RANGE = 22;

const roleTank = {
    run: function(creep) {
        if (!creep.memory.homeRoom) {
            creep.memory.homeRoom = creep.room.name;
        }

        const targetRoom = Memory.drainRoom || Memory.attackRoom || Memory.conquerRoom;
        const hasHeal = creep.getActiveBodyparts(HEAL) > 0;

        // Detect whether the tank actually took damage since last tick
        const prevHits = creep.memory.prevHits !== undefined ? creep.memory.prevHits : creep.hitsMax;
        const isUnderFire = creep.hits < prevHits;
        creep.memory.prevHits = creep.hits;

        // 1. Heal Logic: Always heal the most injured unit in range (self or nearby tank/ally)
        if (hasHeal) {
            this.performBestHeal(creep);
        }

        // 2. Peacetime: heal damaged allies or stage tightly at the Rally point away from Spawn
        if (!targetRoom) {
            delete creep.memory.recovering;
            const injured = creep.pos.findClosestByRange(FIND_MY_CREEPS, {
                filter: (c) => c.hits < c.hitsMax
            });
            if (injured && !creep.pos.isNearTo(injured)) {
                creep.moveTo(injured, { reusePath: 3, maxRooms: 1 });
                return;
            }
            moveToRallyPoint(creep, '#90caf9');
            return;
        }

        const inTargetRoom = creep.room.name === targetRoom;

        // 3. Recovery Mode: Triggered when HP < 70% while taking fire; clears at >= 95% HP
        if (creep.hits < creep.hitsMax * 0.7 && isUnderFire) {
            creep.memory.recovering = true;
        } else if (creep.hits >= creep.hitsMax * 0.95) {
            creep.memory.recovering = false;
        }

        if (creep.memory.recovering) {
            // Only actively retreat toward the exit while still taking incoming fire inside targetRoom
            if (inTargetRoom && isUnderFire) {
                const nearestExit = creep.pos.findClosestByRange(FIND_EXIT);
                if (nearestExit) {
                    creep.moveTo(nearestExit, {
                        visualizePathStyle: { stroke: '#ffab00' },
                        reusePath: 2,
                        maxRooms: 1
                    });
                }
                return;
            }

            // No longer being fired at: stop retreating, step 1 tile off border if on an edge, and heal in place
            if (creep.pos.x === 0) {
                creep.move(RIGHT);
                return;
            }
            if (creep.pos.x === 49) {
                creep.move(LEFT);
                return;
            }
            if (creep.pos.y === 0) {
                creep.move(BOTTOM);
                return;
            }
            if (creep.pos.y === 49) {
                creep.move(TOP);
                return;
            }

            this.clusterWithNearbyTanks(creep);
            return;
        }

        // 4. Travel to the target room if not already inside
        if (!inTargetRoom) {
            creep.moveTo(new RoomPosition(25, 25, targetRoom), {
                range: 23,
                visualizePathStyle: { stroke: '#90caf9' },
                reusePath: 5
            });
            return;
        }

        // 5. Inside targetRoom: check active fueled towers & track tower fire activity
        const fueledTowers = creep.room.find(FIND_HOSTILE_STRUCTURES, {
            filter: (s) => s.structureType === STRUCTURE_TOWER && s.store[RESOURCE_ENERGY] >= 10
        });

        this.updateTowerFireTelemetry(creep, targetRoom, fueledTowers, isUnderFire);

        // 6. While towers still have energy: step off border, bait tower if idle > 20 ticks, and cluster tanks
        if (fueledTowers.length > 0) {
            if (creep.pos.x === 0) {
                creep.move(RIGHT);
                return;
            }
            if (creep.pos.x === 49) {
                creep.move(LEFT);
                return;
            }
            if (creep.pos.y === 0) {
                creep.move(BOTTOM);
                return;
            }
            if (creep.pos.y === 49) {
                creep.move(TOP);
                return;
            }

            const armedHostiles = creep.room.find(FIND_HOSTILE_CREEPS, {
                filter: (c) => c.getActiveBodyparts(ATTACK) > 0 || c.getActiveBodyparts(RANGED_ATTACK) > 0
            });

            const state = Memory.towerDrainState && Memory.towerDrainState[targetRoom];
            const ticksSinceLastShot = state ? (Game.time - state.lastShotTick) : 0;
            const closestTower = creep.pos.findClosestByRange(fueledTowers);

            // If tower hasn't fired in > 20 ticks and no armed enemy creeps are in the room, step closer to bait fire
            if (closestTower && ticksSinceLastShot > 20 && armedHostiles.length === 0) {
                const stepsIn = Math.floor((ticksSinceLastShot - 20) / 10) + 1;
                const desiredRange = Math.max(MIN_BAIT_RANGE, INITIAL_BAIT_RANGE - (stepsIn * 2));
                const currentRange = creep.pos.getRangeTo(closestTower);

                if (currentRange > desiredRange) {
                    creep.moveTo(closestTower, {
                        range: desiredRange,
                        visualizePathStyle: { stroke: '#ffab00' },
                        reusePath: 2,
                        maxRooms: 1
                    });
                    return;
                }
            }

            this.clusterWithNearbyTanks(creep);
            return;
        }

        // 7. Towers are completely drained: step off border and support/cluster with friendly assault units
        if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
            creep.moveTo(25, 25, { reusePath: 2, maxRooms: 1 });
            return;
        }

        const injuredSquadmate = creep.pos.findClosestByRange(FIND_MY_CREEPS, {
            filter: (c) => c.id !== creep.id && c.hits < c.hitsMax
        });
        if (injuredSquadmate) {
            if (!creep.pos.isNearTo(injuredSquadmate)) {
                creep.moveTo(injuredSquadmate, {
                    visualizePathStyle: { stroke: '#90caf9' },
                    reusePath: 2,
                    maxRooms: 1
                });
            }
            return;
        }

        const vanguard = creep.pos.findClosestByRange(FIND_MY_CREEPS, {
            filter: (c) => c.memory.role === 'attacker' || c.memory.role === 'hunter'
        });
        if (vanguard) {
            if (!creep.pos.isNearTo(vanguard)) {
                creep.moveTo(vanguard, { range: 1, reusePath: 3, maxRooms: 1 });
            }
            return;
        }

        this.clusterWithNearbyTanks(creep);
    },

    updateTowerFireTelemetry(creep, targetRoom, fueledTowers, isUnderFire) {
        if (!Memory.towerDrainState) {
            Memory.towerDrainState = {};
        }
        if (!Memory.towerDrainState[targetRoom]) {
            Memory.towerDrainState[targetRoom] = {
                lastShotTick: Game.time,
                lastCheckTick: 0
            };
        }

        const state = Memory.towerDrainState[targetRoom];
        if (isUnderFire) {
            state.lastShotTick = Game.time;
        }

        if (state.lastCheckTick === Game.time) {
            return;
        }
        state.lastCheckTick = Game.time;

        if (fueledTowers.length === 0) {
            state.lastShotTick = Game.time;
            return;
        }

        const towerIds = fueledTowers.map((t) => t.id);
        const events = creep.room.getEventLog();
        const towerFired = events.some(
            (e) => e.event === EVENT_ATTACK && towerIds.includes(e.objectId)
        );

        if (towerFired) {
            state.lastShotTick = Game.time;
        }
    },

    performBestHeal(creep) {
        const adjacentInjured = creep.pos.findInRange(FIND_MY_CREEPS, 1, {
            filter: (c) => c.hits < c.hitsMax
        });

        if (adjacentInjured.length > 0) {
            adjacentInjured.sort((a, b) => {
                const pctDiff = (a.hits / a.hitsMax) - (b.hits / b.hitsMax);
                if (Math.abs(pctDiff) > 0.02) return pctDiff;
                const aTank = a.memory.role === 'tank' ? 0 : 1;
                const bTank = b.memory.role === 'tank' ? 0 : 1;
                return aTank - bTank;
            });
            creep.heal(adjacentInjured.at(0));
            return;
        }

        const rangedInjured = creep.pos.findInRange(FIND_MY_CREEPS, 3, {
            filter: (c) => c.id !== creep.id && c.hits < c.hitsMax
        });

        if (rangedInjured.length > 0) {
            rangedInjured.sort((a, b) => (a.hits / a.hitsMax) - (b.hits / b.hitsMax));
            creep.rangedHeal(rangedInjured.at(0));
        }
    },

    clusterWithNearbyTanks(creep) {
        const alliedTanks = creep.room.find(FIND_MY_CREEPS, {
            filter: (c) =>
                c.memory.role === 'tank' &&
                c.pos.x > 0 && c.pos.x < 49 &&
                c.pos.y > 0 && c.pos.y < 49
        });

        if (alliedTanks.length <= 1) {
            return;
        }

        alliedTanks.sort((a, b) => a.name.localeCompare(b.name));
        const anchorTank = alliedTanks.at(0);

        if (anchorTank && anchorTank.id !== creep.id && !creep.pos.isNearTo(anchorTank)) {
            creep.moveTo(anchorTank, {
                range: 1,
                visualizePathStyle: { stroke: '#90caf9' },
                reusePath: 2,
                maxRooms: 1
            });
        }
    }
};

export default roleTank;
