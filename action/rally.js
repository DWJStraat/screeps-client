const ActionRally = {
    moveToRallyPoint(creep, strokeColor = '#00e5ff') {
        const room = creep.room;

        // 1. Check for an explicit "Rally_<roomName>" or "Rally" flag in this room
        const roomFlag = Game.flags[`Rally_${room.name}`];
        const globalFlag = Game.flags['Rally'];
        const chosenFlag = (roomFlag && roomFlag.pos.roomName === room.name)
            ? roomFlag
            : ((globalFlag && globalFlag.pos.roomName === room.name) ? globalFlag : null);

        if (chosenFlag) {
            if (!creep.pos.inRangeTo(chosenFlag.pos, 3)) {
                creep.moveTo(chosenFlag.pos, {
                    range: 3,
                    visualizePathStyle: { stroke: strokeColor },
                    reusePath: 5,
                    maxRooms: 1
                });
            }
            return;
        }

        // 2. Otherwise compute & cache a walkable staging point 9 tiles away from Spawn
        if (!Memory.rallyPoints) {
            Memory.rallyPoints = {};
        }

        let rallyPos = Memory.rallyPoints[room.name];
        if (!rallyPos || Game.time % 500 === 0) {
            rallyPos = this.computeStagingPoint(room);
            if (rallyPos) {
                Memory.rallyPoints[room.name] = rallyPos;
            }
        }

        if (rallyPos) {
            const targetPos = new RoomPosition(rallyPos.x, rallyPos.y, room.name);
            if (!creep.pos.inRangeTo(targetPos, 3)) {
                creep.moveTo(targetPos, {
                    range: 3,
                    visualizePathStyle: { stroke: strokeColor },
                    reusePath: 5,
                    maxRooms: 1
                });
            }
        }
    },

    computeStagingPoint(room) {
        const spawns = room.find(FIND_MY_SPAWNS);
        const anchor = spawns.at(0) || room.controller;
        if (!anchor) {
            return { x: 25, y: 25 };
        }

        const terrain = room.getTerrain();
        const sources = room.find(FIND_SOURCES);
        let bestTile = null;
        let bestScore = -Infinity;

        // Search a ring 8..12 tiles away from the primary Spawn
        for (let x = 5; x <= 44; x++) {
            for (let y = 5; y <= 44; y++) {
                const distFromSpawn = Math.max(Math.abs(x - anchor.pos.x), Math.abs(y - anchor.pos.y));
                if (distFromSpawn < 8 || distFromSpawn > 12) continue;

                const t = terrain.get(x, y);
                if (t === TERRAIN_MASK_WALL) continue;

                // Avoid blocking sources or the room controller
                const nearSource = sources.some((s) => Math.max(Math.abs(x - s.pos.x), Math.abs(y - s.pos.y)) <= 3);
                if (nearSource) continue;

                if (room.controller && Math.max(Math.abs(x - room.controller.pos.x), Math.abs(y - room.controller.pos.y)) <= 4) {
                    continue;
                }

                // Prefer plains over swamps and tiles closer to room center (away from exit borders)
                const distFromCenter = Math.abs(x - 25) + Math.abs(y - 25);
                const swampPenalty = t === TERRAIN_MASK_SWAMP ? 15 : 0;
                const score = 100 - distFromCenter - swampPenalty;

                if (score > bestScore) {
                    bestScore = score;
                    bestTile = { x, y };
                }
            }
        }

        return bestTile || { x: 25, y: 25 };
    }
};

module.exports = ActionRally;
