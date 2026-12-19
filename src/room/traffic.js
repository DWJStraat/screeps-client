import { get } from '../room/cache.js';

const RoomTraffic = {
    /**
     * @param {Room} room
     */
    run(room) {
        if (!room || !room.controller || !room.controller.my) {
            return;
        }

        const myCreeps = get(room, FIND_MY_CREEPS);
        if (myCreeps.length <= 1) {
            return;
        }

        // Index creeps by "x,y" for O(1) neighbor lookups
        const posMap = {};
        for (const c of myCreeps) {
            // @ts-ignore
            posMap[`${c.pos.x},${c.pos.y}`] = c;
        }

        const swappedThisTick = {};

        const getNextDirection = (/** @type {{ memory: { _move: { path: string; }; }; pos: { x: number; y: number; isNearTo: (arg0: number, arg1: number) => any; getDirectionTo: (arg0: number, arg1: number) => any; }; }} */ creep) => {
            if (!creep.memory._move || !creep.memory._move.path) return null;
            const path = Room.deserializePath(creep.memory._move.path);
            const step = path.find((position) =>
                position.x !== creep.pos.x || position.y !== creep.pos.y
            );
            if (!step || !creep.pos.isNearTo(step.x, step.y)) return null;
            return creep.pos.getDirectionTo(step.x, step.y);
        };

        for (const creep of myCreeps) {
            if (creep.spawning || creep.fatigue > 0) continue;
            // @ts-ignore
            if (swappedThisTick[creep.name]) continue;

            // Never push anchored static miners or creeps actively harvesting/upgrading/building in place
            if (creep.memory.role === 'static_miner' || creep.memory.arrived) {
                continue;
            }

            // Detect if creep is stuck (has a cached path or stuckTicks >= 1 and hasn't moved)
            const isBlocked = (creep.memory.stuckTicks || 0) >= 1 || Boolean(creep.memory._move);
            if (!isBlocked) continue;

            const nextDir = getNextDirection(creep);
            if (!nextDir) continue;

            const offset = this.dirToOffset(nextDir);
            const nx = creep.pos.x + offset.dx;
            const ny = creep.pos.y + offset.dy;
            // @ts-ignore
            const blocker = posMap[`${nx},${ny}`];
            // @ts-ignore
            if (!blocker || blocker.spawning || swappedThisTick[blocker.name]) continue;

            // Never swap an anchored static miner off its source tile
            if (blocker.memory.role === 'static_miner' || blocker.memory.arrived) {
                continue;
            }

            const reverseDir = blocker.pos.getDirectionTo(creep.pos);
            const blockerNextDir = getNextDirection(blocker);
            if (blockerNextDir !== reverseDir) continue;

            // Only swap head-on movers to avoid forcing other creeps backward.
            creep.move(nextDir);
            blocker.move(reverseDir);

            delete creep.memory._move;
            delete blocker.memory._move;
            blocker.memory.stuckTicks = 0;
            creep.memory.stuckTicks = 0;

            // @ts-ignore
            swappedThisTick[creep.name] = true;
            // @ts-ignore
            swappedThisTick[blocker.name] = true;
        }
    },

    /**
     * @param {any} dir
     */
    dirToOffset(dir) {
        switch (dir) {
            case TOP: return { dx: 0, dy: -1 };
            case TOP_RIGHT: return { dx: 1, dy: -1 };
            case RIGHT: return { dx: 1, dy: 0 };
            case BOTTOM_RIGHT: return { dx: 1, dy: 1 };
            case BOTTOM: return { dx: 0, dy: 1 };
            case BOTTOM_LEFT: return { dx: -1, dy: 1 };
            case LEFT: return { dx: -1, dy: 0 };
            case TOP_LEFT: return { dx: -1, dy: -1 };
            default: return { dx: 0, dy: 0 };
        }
    }
};

export default RoomTraffic;
