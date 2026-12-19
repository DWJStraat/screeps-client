// @ts-nocheck
const RoomMiningManager = {
    /**
     * @param {Room} room
     */
    run(room) {
        if (!room || !room.controller || !room.controller.my) {
            return;
        }

        if (!Memory.miningSlots) {
            Memory.miningSlots = {};
        }

        // 1. Compute and cache walkable source tiles once per room (re-verify container flags every 100 ticks)
        let slots = Memory.miningSlots[room.name];
        if (!Array.isArray(slots) || Game.time % 100 === 0) {
            slots = this.scanRoomMiningSlots(room);
            Memory.miningSlots[room.name] = slots;
        }

        if (slots.length === 0) {
            return;
        }

        // 2. Gather all active static_miners in this room
        const miners = room.find(FIND_MY_CREEPS, {
            filter: (c) => c.memory.role === 'static_miner'
        });

        if (miners.length === 0) {
            return;
        }

        // 3. Track occupied slot keys ("x,y") and WORK-part load per sourceId
        const occupiedSlots = {};
        const workPerSource = {};
        const minersPerSource = {};
        const unassignedMiners = new Array(0);

        for (const slot of slots) {
            // @ts-ignore
            workPerSource[slot.sourceId] = 0;
            // @ts-ignore
            minersPerSource[slot.sourceId] = 0;
        }

        for (const miner of miners) {
            const spot = miner.memory.miningSpot;
            const srcId = miner.memory.sourceId;
            const slotKey = spot ? `${spot.x},${spot.y}` : null;

            // Validate existing assignment still matches a valid cached slot and isn't double-booked
            const validSlot = slotKey
                ? slots.find((/** @type {{ sourceId: any; x: any; y: any; }} */ s) => s.sourceId === srcId && `${s.x},${s.y}` === slotKey)
                : null;
        
            try {
                // @ts-ignore
                if (validSlot && !occupiedSlots[slotKey]) {
                    // @ts-ignore
                    occupiedSlots[slotKey] = miner.name;
                    // @ts-ignore
                    workPerSource[srcId] = (workPerSource[srcId] || 0) + miner.getActiveBodyparts(WORK);
                    // @ts-ignore
                    minersPerSource[srcId] = (minersPerSource[srcId] || 0) + 1;
                } else {
                    // Clear invalid/duplicate assignment so it gets cleanly reassigned below
                    delete miner.memory.sourceId;
                    delete miner.memory.miningSpot;
                    delete miner.memory.arrived;
                    unassignedMiners.push(miner);
                }
            } catch (e) {
                console.log(`Error processing miner ${miner.name} in room ${room.name}:`, e);
                delete miner.memory.sourceId;
            }
            // @ts-ignore
            if (validSlot && !occupiedSlots[slotKey]) {
                // @ts-ignore
                occupiedSlots[slotKey] = miner.name;
                // @ts-ignore
                workPerSource[srcId] = (workPerSource[srcId] || 0) + miner.getActiveBodyparts(WORK);
                // @ts-ignore
                minersPerSource[srcId] = (minersPerSource[srcId] || 0) + 1;
            } else {
                // Clear invalid/duplicate assignment so it gets cleanly reassigned below
                delete miner.memory.sourceId;
                delete miner.memory.miningSpot;
                delete miner.memory.arrived;
                unassignedMiners.push(miner);
            }
        }

        if (unassignedMiners.length === 0) {
            return;
        }

        // 4. Assign each unassigned miner to the highest-priority open slot
        for (const miner of unassignedMiners) {
            let bestSlot = null;
            let bestScore = -Infinity;

            for (const slot of slots) {
                const key = `${slot.x},${slot.y}`;
                // @ts-ignore
                if (occupiedSlots[key]) {
                    continue;
                }

                // @ts-ignore
                const currentWork = workPerSource[slot.sourceId] || 0;
                const currentCount = minersPerSource[slot.sourceId] || 0;
                const dist = Math.abs(miner.pos.x - slot.x) + Math.abs(miner.pos.y - slot.y);

                // Strongly favor sources below 5 WORK parts, fewer assigned miners, container tiles, and shorter travel
                const unsaturatedBonus = currentWork < 5 ? 500 : 0;
                const containerBonus = slot.hasContainer ? 120 : 0;
                const score = unsaturatedBonus + containerBonus - (currentWork * 40) - (currentCount * 80) - dist;

                if (score > bestScore) {
                    bestScore = score;
                    bestSlot = slot;
                }
            }

            if (bestSlot) {
                const key = `${bestSlot.x},${bestSlot.y}`;
                occupiedSlots[key] = miner.name;
                workPerSource[bestSlot.sourceId] = (workPerSource[bestSlot.sourceId] || 0) + miner.getActiveBodyparts(WORK);
                minersPerSource[bestSlot.sourceId] = (minersPerSource[bestSlot.sourceId] || 0) + 1;

                miner.memory.sourceId = bestSlot.sourceId;
                miner.memory.miningSpot = { x: bestSlot.x, y: bestSlot.y };
                miner.memory.arrived = (miner.pos.x === bestSlot.x && miner.pos.y === bestSlot.y);
            }
        }
    },

    scanRoomMiningSlots(room) {
        const sources = room.find(FIND_SOURCES);
        const terrain = room.getTerrain();
        const result = new Array(0);

        for (const source of sources) {
            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    if (dx === 0 && dy === 0) continue;
                    const x = source.pos.x + dx;
                    const y = source.pos.y + dy;
                    if (x <= 0 || x >= 49 || y <= 0 || y >= 49) continue;
                    if (terrain.get(x, y) === TERRAIN_MASK_WALL) continue;

                    const structures = room.lookForAt(LOOK_STRUCTURES, x, y);
                    const blocked = structures.some((s) => OBSTACLE_OBJECT_TYPES.includes(s.structureType));
                    if (blocked) continue;

                    const hasContainer = structures.some((s) => s.structureType === STRUCTURE_CONTAINER);
                    result.push({
                        sourceId: source.id,
                        x,
                        y,
                        hasContainer
                    });
                }
            }
        }

        result.sort((a, b) => (b.hasContainer ? 1 : 0) - (a.hasContainer ? 1 : 0));
        return result;
    }
};

module.exports = RoomMiningManager;
