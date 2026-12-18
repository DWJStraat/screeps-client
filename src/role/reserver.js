const roleReserver = {
    run: function(creep) {
        // Auto-recover targetRoom if assigned to conquerRoom
        const targetRoom = creep.memory.targetRoom || Memory.conquerRoom;
        if (!targetRoom) return;

        // 1. Once the room is owned by us and has a Spawn, recycle the reserver to refund its energy
        if (creep.room.controller && creep.room.controller.my) {
            const spawn = creep.room.find(FIND_MY_SPAWNS).at(0);
            if (spawn) {
                if (spawn.recycleCreep(creep) === ERR_NOT_IN_RANGE) {
                    creep.moveTo(spawn, { reusePath: 5, maxRooms: 1 });
                }
                return;
            }
            // Owned by us, waiting for pioneers to finish building the Spawn
            return;
        }

        // 2. Travel to targetRoom
        if (creep.room.name !== targetRoom) {
            creep.moveTo(new RoomPosition(25, 25, targetRoom), {
                range: 20,
                visualizePathStyle: { stroke: '#e040fb' },
                reusePath: 5
            });
            return;
        }

        if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) {
            creep.moveTo(25, 25, { reusePath: 2 });
            return;
        }

        const controller = creep.room.controller;
        if (!controller) return;

        // 3. If reserved or owned by a hostile player, strip their control first
        if (
            (controller.owner && !controller.my) ||
            (controller.reservation && controller.reservation.username !== creep.owner.username)
        ) {
            if (creep.attackController(controller) === ERR_NOT_IN_RANGE) {
                creep.moveTo(controller, {
                    visualizePathStyle: { stroke: '#ff3d57' },
                    reusePath: 3,
                    maxRooms: 1
                });
            }
            return;
        }

        // 4. Claim the controller if this room is our active conquer target and we have a free GCL slot
        const ownedCount = Object.values(Game.rooms).filter((r) => r.controller && r.controller.my).length;
        const canClaim = ownedCount < Game.gcl.level;
        const shouldClaim = Memory.conquerRoom === creep.room.name && canClaim;

        if (shouldClaim) {
            const res = creep.claimController(controller);
            if (res === ERR_NOT_IN_RANGE) {
                creep.moveTo(controller, {
                    visualizePathStyle: { stroke: '#00e5ff' },
                    reusePath: 3,
                    maxRooms: 1
                });
            } else if (res === OK) {
                console.log(`[CONQUEST] Reserver ${creep.name} claimed controller in ${creep.room.name}!`);
            }
            return;
        }

        // 5. Otherwise reserve the neutral controller for 2x source energy capacity
        if (creep.reserveController(controller) === ERR_NOT_IN_RANGE) {
            creep.moveTo(controller, {
                visualizePathStyle: { stroke: '#e040fb' },
                reusePath: 3,
                maxRooms: 1
            });
        }
    }
};

module.exports = roleReserver;
