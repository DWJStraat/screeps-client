import { get } from '../room/cache';

function getOpenSourceSlots(room) {
    if (!Memory.miningSlots) {
        Memory.miningSlots = {};
    }
    const cached = Memory.miningSlots[room.name];
    if (Array.isArray(cached) && cached.length > 0) {
        return cached;
    }

    const sources = get(room, FIND_SOURCES);
    const terrain = room.getTerrain();
    const slots = [];

    for (const source of sources) {
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                if (dx === 0 && dy === 0) continue;
                const x = source.pos.x + dx;
                const y = source.pos.y + dy;
                if (x <= 0 || x >= 49 || y <= 0 || y >= 49) continue;
                if (terrain.get(x, y) === TERRAIN_MASK_WALL) continue;

                const structures = room.lookForAt(LOOK_STRUCTURES, x, y);
                const sites = room.lookForAt(LOOK_CONSTRUCTION_SITES, x, y);
                const blocked =
                    structures.some((s) => OBSTACLE_OBJECT_TYPES.includes(s.structureType)) ||
                    sites.some((s) => OBSTACLE_OBJECT_TYPES.includes(s.structureType));

                if (!blocked) {
                    slots.push({ sourceId: source.id, x, y });
                }
            }
        }
    }

    Memory.miningSlots[room.name] = slots;
    return slots;
}

function clearAssistState(creep) {
    delete creep.memory.assistMining;
    delete creep.memory.assistMiningSlot;
    delete creep.memory.assistStuckTicks;
    delete creep.memory.assistLastPos;
}

const AssistMining = {
    /**
     * Returns true while the creep is actively assist-mining until its store is completely full.
     * @param {Creep} creep
     * @param {(creep: Creep, target: any, range: number, color: string) => void} [moveFn]
     * @returns {boolean}
     */
    run(creep, moveFn = null) {
        const flows = Memory.flows || {};
        // @ts-ignore
        if (flows.mining === false || creep.getActiveBodyparts(WORK) === 0) {
            clearAssistState(creep);
            return false;
        }

        // Stop only when carry capacity is completely full
        if (creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0) {
            clearAssistState(creep);
            return false;
        }

        const room = creep.room;
        const slots = getOpenSourceSlots(room);
        if (slots.length === 0) {
            clearAssistState(creep);
            return false;
        }

        const myCreeps = get(room, FIND_MY_CREEPS);
        const activeMiners = myCreeps.filter(
            (c) => c.memory.role === 'static_miner' && c.getActiveBodyparts(WORK) > 0
        );

        // Only abort for miner saturation if this creep hasn't already committed to a fill cycle
        if (!creep.memory.assistMining && activeMiners.length >= slots.length) {
            clearAssistState(creep);
            return false;
        }

        // Build set of slots currently claimed by static_miners or other assisting workers
        const claimedKeys = new Set();
        for (const miner of activeMiners) {
            const spot = miner.memory.miningSpot;
            if (spot) {
                claimedKeys.add(`${spot.x},${spot.y}`);
            } else {
                claimedKeys.add(`${miner.pos.x},${miner.pos.y}`);
            }
        }

        for (const other of myCreeps) {
            if (other.id === creep.id) continue;
            const slot = other.memory.assistMiningSlot;
            if (slot) {
                claimedKeys.add(`${slot.x},${slot.y}`);
            }
        }

        // Validate existing slot reservation
        let assigned = creep.memory.assistMiningSlot;
        if (assigned) {
            const key = `${assigned.x},${assigned.y}`;
            const source = Game.getObjectById(assigned.sourceId);
            const stillValid =
                source &&
                source.energy > 0 &&
                !claimedKeys.has(key) &&
                slots.some((s) => s.x === assigned.x && s.y === assigned.y);

            if (!stillValid) {
                assigned = null;
                delete creep.memory.assistMiningSlot;
            }
        }

        // Pick nearest unclaimed slot on an active source
        if (!assigned) {
            let bestSlot = null;
            let bestDist = Infinity;

            for (const slot of slots) {
                const key = `${slot.x},${slot.y}`;
                if (claimedKeys.has(key)) continue;

                const source = Game.getObjectById(slot.sourceId);
                if (!source || source.energy === 0) continue;

                const dist = creep.pos.getRangeTo(slot.x, slot.y);
                if (dist < bestDist) {
                    bestDist = dist;
                    bestSlot = slot;
                }
            }

            if (!bestSlot) {
                clearAssistState(creep);
                return false;
            }

            assigned = { sourceId: bestSlot.sourceId, x: bestSlot.x, y: bestSlot.y };
            creep.memory.assistMiningSlot = assigned;
        }

        const source = Game.getObjectById(assigned.sourceId);
        if (!source || source.energy === 0) {
            clearAssistState(creep);
            return false;
        }

        // Lock the creep into assistMining until getFreeCapacity(RESOURCE_ENERGY) === 0
        creep.memory.assistMining = true;

        // Move onto the exact reserved slot so other miners/workers aren't blocked
        if (creep.pos.x !== assigned.x || creep.pos.y !== assigned.y) {
            const targetPos = new RoomPosition(assigned.x, assigned.y, room.name);
            if (typeof moveFn === 'function') {
                moveFn(creep, targetPos, 0, '#ffab00');
            } else {
                const posKey = `${creep.pos.x},${creep.pos.y}`;
                if (creep.memory.assistLastPos === posKey && creep.fatigue === 0) {
                    creep.memory.assistStuckTicks = (creep.memory.assistStuckTicks || 0) + 1;
                } else {
                    creep.memory.assistStuckTicks = 0;
                }
                creep.memory.assistLastPos = posKey;

                const isStuck = (creep.memory.assistStuckTicks || 0) >= 3;
                creep.moveTo(targetPos, {
                    visualizePathStyle: { stroke: '#ffab00' },
                    reusePath: isStuck ? 0 : 5,
                    ignoreCreeps: !isStuck,
                    maxRooms: 1
                });
            }
            return true;
        }

        creep.harvest(source);
        return true;
    }
};

export default AssistMining;
