import { transferWithTrace, drawTransferLine } from '../action/relay';
import carrier from '../role/carrier';

const roleThief = {
    run: function(creep) {
        if (!creep.memory.homeRoom) {
            creep.memory.homeRoom = creep.room.name;
        }
        if (typeof Memory.totalStolenEnergy !== 'number') {
            Memory.totalStolenEnergy = 0;
        }

        const homeRoom = creep.memory.homeRoom;
        const targetRoom = Memory.stealRoom || Memory.attackRoom || Memory.conquerRoom;
        const ops = Memory.opsPriorities || {};
        const doctrine = ops.theftDoctrine || 'hit_and_run';

        // Peacetime fallback: if no raid target is active and we aren't mid-haul from an enemy room,
        // return to homeRoom (if away) and function as a standard home carrier
        if (!targetRoom && !creep.memory.hauling) {
            if (creep.room.name !== homeRoom) {
                creep.moveTo(new RoomPosition(25, 25, homeRoom), {
                    range: 20,
                    visualizePathStyle: { stroke: '#00e676' },
                    reusePath: 5
                });
                return;
            }
            carrier.run(creep);
            return;
        }

        // Toggle between raiding and returning home
        if (creep.memory.hauling && creep.store[RESOURCE_ENERGY] === 0) {
            creep.memory.hauling = false;
            delete creep.memory.stealTargetId;
        }
        if (!creep.memory.hauling && creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0) {
            creep.memory.hauling = true;
            delete creep.memory.stealTargetId;
        }

        // ============================================================
        // PHASE 1: HAUL STOLEN ENERGY BACK TO HOME COLONY
        // ============================================================
        if (creep.memory.hauling) {
            if (creep.room.name !== homeRoom) {
                const exitDir = creep.room.findExitTo(homeRoom);
                const exit = creep.pos.findClosestByRange(exitDir);
                if (exit) {
                    creep.moveTo(exit, {
                        visualizePathStyle: { stroke: '#e040fb' },
                        reusePath: 5
                    });
                }
                return;
            }

            if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
                creep.moveTo(25, 25, { reusePath: 2 });
                return;
            }

            // Deposit priority: Storage -> Spawns/Extensions -> Towers -> Buffer Containers
            let dropoff = null;
            if (creep.room.storage && creep.room.storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                dropoff = creep.room.storage;
            }

            if (!dropoff) {
                const primary = creep.room.find(FIND_MY_STRUCTURES, {
                    filter: (s) =>
                        (s.structureType === STRUCTURE_SPAWN ||
                         s.structureType === STRUCTURE_EXTENSION ||
                         s.structureType === STRUCTURE_TOWER) &&
                        s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                });
                if (primary.length > 0) {
                    dropoff = creep.pos.findClosestByPath(primary);
                }
            }

            if (!dropoff) {
                const buffers = creep.room.find(FIND_STRUCTURES, {
                    filter: (s) =>
                        s.structureType === STRUCTURE_CONTAINER &&
                        s.store.getFreeCapacity(RESOURCE_ENERGY) > 0 &&
                        s.pos.findInRange(FIND_SOURCES, 2).length === 0
                });
                if (buffers.length > 0) {
                    dropoff = creep.pos.findClosestByPath(buffers);
                }
            }

            if (dropoff) {
                const carriedBefore = creep.store[RESOURCE_ENERGY];
                const freeBefore = dropoff.store.getFreeCapacity(RESOURCE_ENERGY);
                const res = transferWithTrace(creep, dropoff, '#e040fb');

                if (res === OK) {
                    const deposited = Math.min(carriedBefore, freeBefore);
                    Memory.totalStolenEnergy = (Memory.totalStolenEnergy || 0) + deposited;
                } else if (res === ERR_NOT_IN_RANGE) {
                    creep.moveTo(dropoff, {
                        visualizePathStyle: { stroke: '#e040fb' },
                        reusePath: 3
                    });
                }
            }
            return;
        }

        // ============================================================
        // PHASE 2: INFILTRATE TARGET ROOM & SIPHON STRUCTURES / CREEPS
        // ============================================================
        if (!targetRoom) {
            if (creep.store[RESOURCE_ENERGY] > 0) {
                creep.memory.hauling = true;
            }
            return;
        }

        if (creep.room.name !== targetRoom) {
            const exitDir = creep.room.findExitTo(targetRoom);
            const exit = creep.pos.findClosestByRange(exitDir);
            if (exit) {
                creep.moveTo(exit, {
                    visualizePathStyle: { stroke: '#ffab00' },
                    reusePath: 5
                });
            }
            return;
        }

        if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
            creep.moveTo(25, 25, { reusePath: 2 });
            return;
        }

        // Opportunistic grab: scoop any adjacent dropped energy on the tile next to us
        const adjacentDrop = creep.pos.findInRange(FIND_DROPPED_RESOURCES, 1, {
            filter: (r) => r.resourceType === RESOURCE_ENERGY && r.amount > 0
        }).at(0);
        if (adjacentDrop) {
            creep.pickup(adjacentDrop);
        }

        // Hit & Run Doctrine: Immediately retreat home if armed defenders or fueled towers appear
        if (doctrine === 'hit_and_run') {
            const armedDefenders = creep.room.find(FIND_HOSTILE_CREEPS, {
                filter: (c) => c.getActiveBodyparts(ATTACK) > 0 || c.getActiveBodyparts(RANGED_ATTACK) > 0
            });
            const activeTowers = creep.room.find(FIND_HOSTILE_STRUCTURES, {
                filter: (s) => s.structureType === STRUCTURE_TOWER && s.store[RESOURCE_ENERGY] >= 10
            });

            if (armedDefenders.length > 0 || activeTowers.length > 0) {
                if (creep.store[RESOURCE_ENERGY] > 0) {
                    creep.memory.hauling = true;
                } else {
                    const exitDir = creep.room.findExitTo(homeRoom);
                    const exit = creep.pos.findClosestByRange(exitDir);
                    if (exit) creep.moveTo(exit, { reusePath: 3 });
                }
                return;
            }
        }

        // Opportunistic Doctrine: Evade if an armed hostile creep gets within 4 tiles
        if (doctrine === 'opportunistic') {
            const nearbyThreat = creep.pos.findInRange(FIND_HOSTILE_CREEPS, 4, {
                filter: (c) => c.getActiveBodyparts(ATTACK) > 0 || c.getActiveBodyparts(RANGED_ATTACK) > 0
            }).at(0);

            if (nearbyThreat) {
                if (creep.store[RESOURCE_ENERGY] > 0) {
                    creep.memory.hauling = true;
                } else {
                    const fleePath = PathFinder.search(
                        creep.pos,
                        { pos: nearbyThreat.pos, range: 6 },
                        { flee: true, maxRooms: 1 }
                    );
                    if (fleePath.path.length > 0) {
                        creep.moveByPath(fleePath.path);
                    }
                }
                return;
            }
        }

        // Resolve loot target (Structures, Drops, Tombstones, or Loaded Enemy Creeps)
        let target = creep.memory.stealTargetId ? Game.getObjectById(creep.memory.stealTargetId) : null;
        if (target && !this.hasEnergy(target)) {
            target = null;
            delete creep.memory.stealTargetId;
        }

        if (!target) {
            target = this.findBestLootTarget(creep, doctrine);
            if (target) {
                creep.memory.stealTargetId = target.id;
            }
        }

        if (!target) {
            if (creep.store[RESOURCE_ENERGY] > 0) {
                creep.memory.hauling = true;
            } else if (!creep.pos.inRangeTo(25, 25, 5)) {
                creep.moveTo(25, 25, { reusePath: 5 });
            }
            return;
        }

        // Special handling when target is a loaded enemy Creep
        if (target instanceof Creep) {
            const range = creep.pos.getRangeTo(target);
            if (range > 1) {
                creep.moveTo(target, {
                    visualizePathStyle: { stroke: '#e040fb' },
                    reusePath: 2,
                    maxRooms: 1
                });
            } else {
                const targetIsUnarmed = target.getActiveBodyparts(ATTACK) === 0 && target.getActiveBodyparts(RANGED_ATTACK) === 0;
                if (creep.getActiveBodyparts(ATTACK) > 0 && targetIsUnarmed) {
                    creep.attack(target);
                }
                const nearDrop = target.pos.findInRange(FIND_DROPPED_RESOURCES, 1, {
                    filter: (r) => r.resourceType === RESOURCE_ENERGY && r.amount > 0
                }).at(0);
                if (nearDrop) {
                    creep.pickup(nearDrop);
                }
            }
            return;
        }

        // Standard structure / drop / tombstone / ruin loot
        const actionRes = target instanceof Resource
            ? creep.pickup(target)
            : creep.withdraw(target, RESOURCE_ENERGY);

        if (actionRes === ERR_NOT_IN_RANGE) {
            creep.moveTo(target, {

visualizePathStyle: { stroke: '#ffab00' },
reusePath: 3,
maxRooms: 1
});
} else if (actionRes === OK) {
            drawTransferLine(target.pos, creep.pos, '#e040fb', target, creep);
delete creep.memory.stealTargetId;
} else if (actionRes !== ERR_BUSY) {
delete creep.memory.stealTargetId;
}
},
hasEnergy(obj) {
if (!obj) return false;
if (obj instanceof Resource) {
return obj.resourceType === RESOURCE_ENERGY && obj.amount > 0;
}
return obj.store && (obj.store[RESOURCE_ENERGY] || 0) > 0;
},
isCoveredByHostileRampart(obj) {
return obj.pos.lookFor(LOOK_STRUCTURES).some(
(s) => s.structureType === STRUCTURE_RAMPART && !s.my
);
},
findBestLootTarget(creep, doctrine) {
const room = creep.room;
if (doctrine === 'scorched_earth') {
const defenseStores = room.find(FIND_STRUCTURES, {
filter: (s) =>
(s.structureType === STRUCTURE_TOWER ||
s.structureType === STRUCTURE_SPAWN ||
s.structureType === STRUCTURE_EXTENSION) &&
s.store[RESOURCE_ENERGY] > 0 &&
!this.isCoveredByHostileRampart(s)
});
if (defenseStores.length > 0) {
defenseStores.sort((a, b) => b.store[RESOURCE_ENERGY] - a.store[RESOURCE_ENERGY]);
return defenseStores.at(0);
}
}
const majorStores = room.find(FIND_STRUCTURES, {
filter: (s) =>
(s.structureType === STRUCTURE_STORAGE || s.structureType === STRUCTURE_TERMINAL) &&
s.store[RESOURCE_ENERGY] > 0 &&
!this.isCoveredByHostileRampart(s)
});
if (majorStores.length > 0) {
majorStores.sort((a, b) => b.store[RESOURCE_ENERGY] - a.store[RESOURCE_ENERGY]);
return majorStores.at(0);
}
const minDrop = doctrine === 'hit_and_run' ? 50 : 15;
const drops = room.find(FIND_DROPPED_RESOURCES, {
filter: (r) => r.resourceType === RESOURCE_ENERGY && r.amount >= minDrop
});
const tombstones = room.find(FIND_TOMBSTONES, {
filter: (t) => t.store[RESOURCE_ENERGY] > 0
});
const ruins = room.find(FIND_RUINS, {
filter: (r) => r.store[RESOURCE_ENERGY] > 0
});
const loosePool = drops.concat(tombstones, ruins);
if (loosePool.length > 0) {
loosePool.sort((a, b) => {
const amtA = a instanceof Resource ? a.amount : a.store[RESOURCE_ENERGY];
const amtB = b instanceof Resource ? b.amount : b.store[RESOURCE_ENERGY];
return amtB - amtA;
});
return loosePool.at(0);
}
if (doctrine !== 'hit_and_run') {
const otherStores = room.find(FIND_STRUCTURES, {
filter: (s) =>
(s.structureType === STRUCTURE_CONTAINER ||
s.structureType === STRUCTURE_EXTENSION ||
s.structureType === STRUCTURE_SPAWN ||
s.structureType === STRUCTURE_LINK ||
s.structureType === STRUCTURE_TOWER) &&
s.store[RESOURCE_ENERGY] > 0 &&
!this.isCoveredByHostileRampart(s)
});
if (otherStores.length > 0) {
otherStores.sort((a, b) => b.store[RESOURCE_ENERGY] - a.store[RESOURCE_ENERGY]);
return otherStores.at(0);
}
}
const loadedEnemyCreeps = room.find(FIND_HOSTILE_CREEPS, {
filter: (c) =>
(c.store[RESOURCE_ENERGY] || 0) > 0 &&
c.getActiveBodyparts(ATTACK) === 0 &&
c.getActiveBodyparts(RANGED_ATTACK) === 0 &&
!this.isCoveredByHostileRampart(c)
});
if (loadedEnemyCreeps.length > 0) {
loadedEnemyCreeps.sort((a, b) => b.store[RESOURCE_ENERGY] - a.store[RESOURCE_ENERGY]);
return loadedEnemyCreeps.at(0);
}
return null;
}
};
export default roleThief;