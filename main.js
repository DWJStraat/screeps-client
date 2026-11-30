/**
 * main.js - Screeps Client Main Loop
 * 
 * Strategy:
 * - Explicit Telemetry Import: Requires './stats.js' directly to prevent directory module collision with ./stats/.
 * - Memory Cleanup: Clears deceased creep memory every 20 ticks.
 * - Staggered Planners: Uses room-name hash offsets to prevent periodic planners from triggering on the exact same tick.
 * - Telemetry & Profiling: Invokes stats.run() at tick end and offers optional CPU profiling via Memory.profileCpu.
 */

// Import telemetry collector explicitly with .js extension to avoid directory resolution collision with ./stats/
const stats = require('./stats.js');

// Import modular game managers
const spawner = require('./spawner');
const roadManager = require('./road_manager');
const buildExecutor = require('./room/buildExecutor');
const trafficManager = require('./room/traffic');

// Creep role dictionary mapping
const roles = {
    harvester: require('./role/harvester'),
    upgrader: require('./role/upgrader'),
    builder: require('./role/builder'),
    hauler: require('./role/hauler'),
    repairer: require('./role/repairer'),
    scavenger: require('./scavenge/scavenger')
};

/**
 * Garbage collect memory entries for creeps that have died.
 */
function cleanupMemory() {
    for (const name in Memory.creeps) {
        if (!Game.creeps[name]) {
            delete Memory.creeps[name];
            console.log(`[Memory Cleanup] Cleared memory for deceased creep: ${name}`);
        }
    }
}

/**
 * Execute role logic for all active creeps and handle room traffic anti-deadlocks.
 */
function runCreeps() {
    for (const name in Game.creeps) {
        const creep = Game.creeps[name];
        if (creep.spawning) continue;

        const roleName = creep.memory.role;
        const roleModule = roles[roleName];

        if (roleModule && typeof roleModule.run === 'function') {
            try {
                roleModule.run(creep);
            } catch (err) {
                console.error(`[Error] Creep ${name} (${roleName}):`, err.stack || err.message);
            }
        } else if (typeof creep.memory.role === 'undefined') {
            creep.memory.role = 'harvester';
        }
    }

    // Run corridor traffic deadlock resolution per room
    for (const roomName in Game.rooms) {
        const room = Game.rooms[roomName];
        if (trafficManager && typeof trafficManager.run === 'function') {
            trafficManager.run(room);
        }
    }
}

/**
 * Execute room-level spawner production and staggered maintenance planners.
 */
function runRooms() {
    for (const roomName in Game.rooms) {
        const room = Game.rooms[roomName];
        if (!room.controller || !room.controller.my) continue;

        // Run room spawner logic
        if (spawner && typeof spawner.run === 'function') {
            spawner.run(room);
        }

        // Stagger periodic planning routines using a room name hash offset
        const roomHash = roomName.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);

        // Execute blueprint / construction planner (every 15 ticks offset)
        if ((Game.time + roomHash) % 15 === 0) {
            if (buildExecutor && typeof buildExecutor.run === 'function') {
                buildExecutor.run(room);
            }
        }

        // Execute road pruner & manager (every 10 ticks offset)
        if ((Game.time + roomHash + 3) % 10 === 0) {
            if (roadManager && typeof roadManager.run === 'function') {
                roadManager.run(room);
            }
        }
    }
}

/**
 * Primary Screeps execution loop called on every game tick.
 */
module.exports.loop = function () {
    const startCpu = Game.cpu.getUsed();

    // 1. Memory Garbage Collection (every 20 ticks)
    if (Game.time % 20 === 0) {
        cleanupMemory();
    }

    // 2. Creep Execution & Traffic Resolution
    runCreeps();

    // 3. Room Management, Spawners, & Staggered Planners
    runRooms();

    // 4. Telemetry Stream Collection & Terrain Caching Output
    try {
        stats.run();
    } catch (err) {
        console.error('[Telemetry Error]:', err.stack || err.message);
    }

    // 5. Optional Single-Tick CPU Profiler
    if (Memory.profileCpu) {
        const usedCpu = Game.cpu.getUsed() - startCpu;
        console.log(`[CPU Profiler] Tick ${Game.time}: Total CPU used: ${usedCpu.toFixed(2)} / ${Game.cpu.limit} (Bucket: ${Game.cpu.bucket})`);
    }
};