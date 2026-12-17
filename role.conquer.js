const RoleConquer = {
    run: function(creep) {
        const targetRoom = creep.memory.targetRoom || Memory.conquerRoom;

        // 1. Travel to the target room if not there yet
        if (targetRoom && creep.room.name !== targetRoom) {
            const exitDir = creep.room.findExitTo(targetRoom);
            if (exitDir !== ERR_NO_PATH && exitDir !== ERR_INVALID_ARGS) {
                const exit = creep.pos.findClosestByRange(exitDir);
                creep.moveTo(exit, { visualizePathStyle: { stroke: '#ff0000' }, reusePath: 10 });
            }
            return;
        }

        // 2. Engage hostile creeps first if this unit has ATTACK parts
        if (creep.getActiveBodyparts(ATTACK) > 0) {
            const hostileCreep = creep.pos.findClosestByPath(FIND_HOSTILE_CREEPS);
            if (hostileCreep) {
                if (creep.attack(hostileCreep) === ERR_NOT_IN_RANGE) {
                    creep.moveTo(hostileCreep, { visualizePathStyle: { stroke: '#ff0000' } });
                }
                return;
            }

            // Destroy hostile spawns, towers, or extensions blocking the room
            const hostileStructure = creep.pos.findClosestByPath(FIND_HOSTILE_STRUCTURES, {
                filter: (s) =>
                    s.structureType === STRUCTURE_SPAWN ||
                    s.structureType === STRUCTURE_TOWER ||
                    s.structureType === STRUCTURE_EXTENSION
            });
            if (hostileStructure) {
                if (creep.attack(hostileStructure) === ERR_NOT_IN_RANGE) {
                    creep.moveTo(hostileStructure, { visualizePathStyle: { stroke: '#ff0000' } });
                }
                return;
            }
        }

        // 3. Claim, attack, or reserve the room controller if we have a CLAIM part and don't own it yet
        const controller = creep.room.controller;
        if (controller && !controller.my && creep.getActiveBodyparts(CLAIM) > 0) {
            const isHostileControlled =
                controller.owner ||
                (controller.reservation && controller.reservation.username !== creep.owner.username);

            let controllerResult;
            if (isHostileControlled) {
                controllerResult = creep.attackController(controller);
            } else {
                controllerResult = creep.claimController(controller);
                // Fall back to reserving the controller if GCL isn't high enough to claim another room
                if (controllerResult === ERR_GCL_NOT_ENOUGH) {
                    controllerResult = creep.reserveController(controller);
                }
            }

            if (controllerResult === ERR_NOT_IN_RANGE) {
                creep.moveTo(controller, { visualizePathStyle: { stroke: '#ff00ff' } });
                return;
            }

            // If reserving (rather than claiming) and we also have WORK/CARRY parts, keep reserving
            // while maintaining local roads/containers or let dedicated CLAIM-only ticks run
            if (controllerResult === OK) {
                return;
            }
        }

        // 4. Bootstrap the newly claimed room (harvest -> build first spawn -> upgrade controller)
        if (creep.getActiveBodyparts(WORK) > 0 && creep.getActiveBodyparts(CARRY) > 0) {
            if (creep.store[RESOURCE_ENERGY] === 0) {
                creep.memory.working = false;
            } else if (creep.store.getFreeCapacity() === 0) {
                creep.memory.working = true;
            }

            if (creep.memory.working) {
                const site = creep.pos.findClosestByPath(FIND_CONSTRUCTION_SITES);
                if (site) {
                    if (creep.build(site) === ERR_NOT_IN_RANGE) {
                        creep.moveTo(site, { visualizePathStyle: { stroke: '#00ff00' } });
                    }
                    return;
                }

                if (controller && controller.my) {
                    if (creep.upgradeController(controller) === ERR_NOT_IN_RANGE) {
                        creep.moveTo(controller, { visualizePathStyle: { stroke: '#00ff00' } });
                    }
                }
            } else {
                const dropped = creep.pos.findClosestByPath(FIND_DROPPED_RESOURCES, {
                    filter: (r) => r.resourceType === RESOURCE_ENERGY && r.amount >= 50
                });
                if (dropped) {
                    if (creep.pickup(dropped) === ERR_NOT_IN_RANGE) {
                        creep.moveTo(dropped, { visualizePathStyle: { stroke: '#ffaa00' } });
                    }
                    return;
                }

                const source = creep.pos.findClosestByPath(FIND_SOURCES_ACTIVE);
                if (source) {
                    if (creep.harvest(source) === ERR_NOT_IN_RANGE) {
                        creep.moveTo(source, { visualizePathStyle: { stroke: '#ffaa00' } });
                    }
                }
            }
        }
    }
};

module.exports = RoleConquer;
