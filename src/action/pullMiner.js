const ActionPullMiner = {
    /**
     * Finds a static_miner that isn't adjacent to a source and pulls it to the nearest valid spot.
     * Ensures only one tugboat creep (carrier or harvester) in the room performs towing at a time.
     * @param {Creep} creep - The carrier or harvester doing the pulling
     * @returns {boolean} True if actively escorting a miner, false if none need moving or another creep is already towing
     */
    run(creep) {
        // Need MOVE parts to pull another creep
        if (creep.getActiveBodyparts(MOVE) === 0) {
            delete creep.memory.pullMinerId;
            return false;
        }

        // 1. Validate existing miner assignment
        let miner = creep.memory.pullMinerId ? Game.getObjectById(creep.memory.pullMinerId) : null;
        if (!miner || this.isAdjacentToSource(miner)) {
            miner = null;
            delete creep.memory.pullMinerId;
        }

        // 2. If we don't have an active assignment, check if ANY other creep in this room is already towing
        if (!miner) {
            for (const name in Game.creeps) {
                const other = Game.creeps[name];
                if (
                    other.id !== creep.id &&
                    other.room.name === creep.room.name &&
                    other.memory.pullMinerId
                ) {
                    const otherTarget = Game.getObjectById(other.memory.pullMinerId);
                    if (otherTarget && !this.isAdjacentToSource(otherTarget)) {
                        // Another carrier or harvester is already handling towing
                        return false;
                    }
                }
            }

            // 3. Claim an unplaced static_miner in the room
            // @ts-ignore
            miner = creep.pos.findClosestByPath(FIND_MY_CREEPS, {
                filter: (c) =>
                    c.memory.role === 'static_miner' &&
                    !c.spawning &&
                    !this.isAdjacentToSource(c)
            });

            if (miner) {
                creep.memory.pullMinerId = miner.id;
            }
        }

        if (!miner) {
            return false;
        }

        // 4. Find the nearest unoccupied walkable tile adjacent to any source
        const targetPos = this.findNearestSourceSpot(creep, miner);
        if (!targetPos) {
            delete creep.memory.pullMinerId;
            return false;
        }

        // 5. Approach the miner first if not adjacent
        // @ts-ignore
        if (!creep.pos.isNearTo(miner)) {
            // @ts-ignore
            creep.moveTo(miner, { visualizePathStyle: { stroke: '#00ffff' }, reusePath: 3 });
            return true;
        }

        // 6. Pull the miner toward the target spot
        // @ts-ignore
        creep.pull(miner);
        // @ts-ignore
        miner.move(creep);

        if (creep.pos.isEqualTo(targetPos)) {
            // Tugboat is standing on the destination tile: swap positions with the miner
            // @ts-ignore
            creep.move(creep.pos.getDirectionTo(miner));
        } else {
            // @ts-ignore
            creep.moveTo(targetPos, { visualizePathStyle: { stroke: '#00ffff' }, reusePath: 3 });
        }

        return true;
    },

    isAdjacentToSource(creep) {
        return creep.pos.findInRange(FIND_SOURCES, 1).length > 0;
    },

    findNearestSourceSpot(tugboat, miner) {
        const room = tugboat.room;
        const terrain = room.getTerrain();
        const sources = room.find(FIND_SOURCES);
        const validSpots = [];

        for (const source of sources) {
            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    if (dx === 0 && dy === 0) continue;
                    const x = source.pos.x + dx;
                    const y = source.pos.y + dy;
                    if (x <= 0 || x >= 49 || y <= 0 || y >= 49) continue;

                    if (terrain.get(x, y) === TERRAIN_MASK_WALL) continue;

                    const structures = room.lookForAt(LOOK_STRUCTURES, x, y);
                    const isBlocked = structures.some(
                        (s) => OBSTACLE_OBJECT_TYPES.includes(s.structureType) ||
                               (s.structureType === STRUCTURE_RAMPART && !s.my && !s.isPublic)
                    );
                    if (isBlocked) continue;

                    const creepsAtSpot = room.lookForAt(LOOK_CREEPS, x, y);
                    if (creepsAtSpot.some((c) => c.id !== tugboat.id && c.id !== miner.id)) {
                        continue;
                    }

                    validSpots.push(new RoomPosition(x, y, room.name));
                }
            }
        }

        if (validSpots.length === 0) return null;
        return tugboat.pos.findClosestByPath(validSpots);
    }
};

module.exports = ActionPullMiner;
