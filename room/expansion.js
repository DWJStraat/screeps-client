const RoomExpansion = {
    run() {
        if (!Memory.roomIntel) {
            Memory.roomIntel = {};
        }
        if (!Array.isArray(Memory.scoutQueue)) {
            Memory.scoutQueue = new Array(0);
        }

        // Record intel for all currently visible rooms
        for (const roomName in Game.rooms) {
            this.recordRoomIntel(Game.rooms[roomName]);
        }

        if (Game.time % 20 !== 0) {
            return;
        }

        const myRooms = Object.values(Game.rooms).filter((r) => r.controller && r.controller.my);
        const canExpand = myRooms.length < Game.gcl.level;

        // Clear Memory.conquerRoom once the claimed room has an operational Spawn
        if (Memory.conquerRoom) {
            const targetRoom = Game.rooms[Memory.conquerRoom];
            if (targetRoom && targetRoom.controller && targetRoom.controller.my && targetRoom.find(FIND_MY_SPAWNS).length > 0) {
                console.log(`[EXPANSION] Colony established in ${Memory.conquerRoom}! Clearing conquer target.`);
                delete Memory.conquerRoom;
            } else {
                return;
            }
        }

        if (!canExpand) {
            return;
        }

        // Require at least one RCL 4+ anchor colony before launching automated expansion
        const anchorRooms = myRooms.filter((r) => r.controller.level >= 4 && r.energyCapacityAvailable >= 1000);
        if (anchorRooms.length === 0) {
            return;
        }

        // Queue neighboring exits for scouting if intel is missing or older than 2000 ticks
        for (const anchor of anchorRooms) {
            const exits = Game.map.describeExits(anchor.name);
            if (!exits) continue;

            for (const dir in exits) {
                const neighborName = exits[dir];
                const status = Game.map.getRoomStatus ? Game.map.getRoomStatus(neighborName) : { status: 'normal' };
                if (status && status.status !== 'normal') continue;

                const intel = Memory.roomIntel[neighborName];
                const isStale = !intel || (Game.time - intel.scannedAt) > 2000;
                if (isStale && !Memory.scoutQueue.includes(neighborName)) {
                    Memory.scoutQueue.push(neighborName);
                }
            }
        }

        // Score all scouted rooms and pick the best unowned 2-source expansion target
        let bestRoom = null;
        let bestScore = -Infinity;

        for (const roomName in Memory.roomIntel) {
            const intel = Memory.roomIntel[roomName];
            if (!intel || !intel.hasController) continue;
            if (intel.owner || intel.reservation) continue;
            if (intel.sources < 2) continue;
            if (intel.hostiles > 0) continue;

            const minDistance = Math.min(...anchorRooms.map((a) => Game.map.getRoomLinearDistance(a.name, roomName)));
            if (minDistance > 3) continue;

            const score = (intel.sources * 100) - (minDistance * 25) - (intel.swampTiles * 0.05);
            if (score > bestScore) {
                bestScore = score;
                bestRoom = roomName;
            }
        }

        if (bestRoom) {
            Memory.conquerRoom = bestRoom;
            console.log(`[EXPANSION] Auto-engaging expansion target: ${bestRoom} (Score: ${bestScore.toFixed(1)})`);
        }
    },

    recordRoomIntel(room) {
        if (!room) return;
        if (!Memory.roomIntel) Memory.roomIntel = {};

        const sources = room.find(FIND_SOURCES);
        const hostiles = room.find(FIND_HOSTILE_CREEPS);
        const ctrl = room.controller;
        const terrain = room.getTerrain();

        let swampTiles = 0;
        for (let x = 5; x < 45; x += 2) {
            for (let y = 5; y < 45; y += 2) {
                if (terrain.get(x, y) === TERRAIN_MASK_SWAMP) {
                    swampTiles += 1;
                }
            }
        }

        Memory.roomIntel[room.name] = {
            scannedAt: Game.time,
            hasController: Boolean(ctrl),
            owner: ctrl && ctrl.owner ? ctrl.owner.username : null,
            reservation: ctrl && ctrl.reservation ? ctrl.reservation.username : null,
            safeMode: ctrl && ctrl.safeMode ? ctrl.safeMode : 0,
            safeModeCooldown: ctrl && ctrl.safeModeCooldown ? ctrl.safeModeCooldown : 0,
            sources: sources.length,
            hostiles: hostiles.length,
            swampTiles
        };
    },

};

module.exports = RoomExpansion;
