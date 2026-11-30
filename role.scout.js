const roleScout = {
    run: function(creep) {
        if (!creep.memory.scoutTarget) {
            if (Array.isArray(Memory.scoutQueue) && Memory.scoutQueue.length > 0) {
                const next = Memory.scoutQueue.shift();
                creep.memory.scoutTarget = typeof next === 'string'
                    ? { roomName: next, x: 25, y: 25 }
                    : { roomName: next.roomName, x: next.x || 25, y: next.y || 25 };
            } else {
                return;
            }
        }

        const dest = creep.memory.scoutTarget;
        if (!dest || !dest.roomName) {
            delete creep.memory.scoutTarget;
            return;
        }

        if (creep.room.name !== dest.roomName) {
            const exitDir = creep.room.findExitTo(dest.roomName);
            const exit = creep.pos.findClosestByRange(exitDir);
            if (exit) {
                creep.moveTo(exit, {
                    visualizePathStyle: { stroke: '#00e5ff' },
                    reusePath: 5
                });
            }
            return;
        }

        // Move to the exact requested coordinates inside the target room
        const targetX = Math.min(48, Math.max(1, Number(dest.x) || 25));
        const targetY = Math.min(48, Math.max(1, Number(dest.y) || 25));

        if (!creep.pos.inRangeTo(targetX, targetY, 1)) {
            creep.moveTo(targetX, targetY, {
                visualizePathStyle: { stroke: '#00e5ff' },
                reusePath: 3,
                maxRooms: 1
            });
            return;
        }

        // Record full room intel once on site
        const expansion = require('room.expansion');
        expansion.recordRoomIntel(creep.room);

        // If another waypoint is queued, advance to it; otherwise hold position at the scouted coordinates
        if (Array.isArray(Memory.scoutQueue) && Memory.scoutQueue.length > 0) {
            delete creep.memory.scoutTarget;
        }
    }
};

module.exports = roleScout;
