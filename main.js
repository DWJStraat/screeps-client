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
const structureManager = require('./room/structureManager');
const miningManager = require('./room/miningManager');
const linkManager = require('./room/linkManager');
const energyRelay = require('./action/relay');

const ENERGY_RELAY_TRACKED_ROLES = new Set(['harvester', 'remote_miner', 'static_miner']);

// Creep role dictionary mapping
const roles = {
    harvester: require('./role/harvester'),
    upgrader: require('./role/upgrader'),
    builder: require('./role/builder'),
    carrier: require('./role/carrier'),
    inter_hauler: require('./role/inter_hauler'),
    static_miner: require('./role/static_miner'),
    mineral_miner: require('./role/mineral_miner'),
    guard: require('./role/guard'),
    conquer: require('./role/conquer'),
    attacker: require('./role/attacker'),
    hunter: require('./role/hunter'),
    thief: require('./role/thief'),
    tank: require('./role/tank'),
    reserver: require('./role/reserver'),
    scout: require('./role/scout'),
    remote_miner: require('./role/remote_miner'),
    remote_carrier: require('./role/remote_carrier')
};

/**
 * Garbage collect memory entries for creeps that have died.
 */
function cleanupMemory() {
    for (const name in Memory.creeps) {
        if (!Game.creeps[name]) {
            delete Memory.creeps[name];
        }
    }
}

function pickUpEnergyUnderfoot(creep) {
    if (
        creep.getActiveBodyparts(CARRY) === 0 ||
        creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0
    ) {
        return false;
    }

    const drop = creep.pos.lookFor(LOOK_RESOURCES)
        .filter((resource) => resource.resourceType === RESOURCE_ENERGY && resource.amount > 0)
        .sort((a, b) => b.amount - a.amount)[0];

    return Boolean(drop && creep.pickup(drop) === OK);
}

function runCreep(creep, creepReassignments) {
    const name = creep.name;
    let roleName = creep.memory.role;

    try {
        if (creep.spawning) return;

        const targetRoom = creepReassignments[name];
        if (targetRoom &&
            (roleName === 'harvester' ||
             roleName === 'carrier' ||
             roleName === 'builder' ||
             roleName === 'upgrader' ||
             roleName === 'guard')) {
            if (!creep.memory.serverAssignedTarget) {
                creep.memory.serverOriginalHomeRoom = creep.memory.homeRoom || creep.room.name;
            }
            if (creep.memory.targetRoom !== targetRoom) {
                creep.memory.targetRoom = targetRoom;
            }
            creep.memory.serverAssignedTarget = targetRoom;
            creep.memory.homeRoom = targetRoom;
        } else if (creep.memory.serverAssignedTarget && !targetRoom) {
            creep.memory.homeRoom = creep.memory.serverOriginalHomeRoom || creep.memory.homeRoom;
            delete creep.memory.serverAssignedTarget;
            delete creep.memory.serverOriginalHomeRoom;
            delete creep.memory.targetRoom;
        }

        if (typeof roleName === 'undefined') {
            roleName = 'harvester';
            creep.memory.role = roleName;
        }

        const roleModule = roles[roleName];
        if (!roleModule || typeof roleModule.run !== 'function') {
            if (creep.memory.loggedUnknownRole !== roleName) {
                console.error(`[Error] Creep ${name} has unknown role "${roleName}"`);
                creep.memory.loggedUnknownRole = roleName;
            }
            return;
        }
        delete creep.memory.loggedUnknownRole;

        if (!pickUpEnergyUnderfoot(creep)) {
            roleModule.run(creep);
        }

        if (ENERGY_RELAY_TRACKED_ROLES.has(roleName)) {
            energyRelay.recordEnergy(creep);
        }

        if (roadManager && typeof roadManager.recordTraffic === 'function') {
            roadManager.recordTraffic(creep);
        }
    } catch (err) {
        console.error(`[Error] Creep ${name} (${roleName || 'unknown'}):`, err.stack || err.message);
    }
}

/**
 * Execute role logic for all active creeps and handle room traffic anti-deadlocks.
 */
function runCreeps() {
    // Apply server-calculated unit redistribution without per-creep server logic.
    const creepReassignments = Object.assign(
        {},
        Memory.creepReassignments || {},
        Memory.manualCreepReassignments || {}
    );
    for (const name in Game.creeps) {
        runCreep(Game.creeps[name], creepReassignments);
    }

    // Run corridor traffic deadlock resolution per room
    for (const roomName in Game.rooms) {
        const room = Game.rooms[roomName];
        if (trafficManager && typeof trafficManager.run === 'function') {
            trafficManager.run(room);
        }
    }
}

function runMiningManager(room) {
    const manager = miningManager && miningManager.default
        ? miningManager.default
        : miningManager;

    try {
        if (typeof manager === 'function') {
            manager(room);
        } else if (manager && typeof manager.run === 'function') {
            manager.run(room);
        } else if (!Memory.miningManagerExportErrorLogged) {
            console.error('[Mining Manager] Module export does not provide a run function');
            Memory.miningManagerExportErrorLogged = true;
        }
    } catch (err) {
        console.error('[Mining Manager Error]:', err.stack || err.message);
    }
}

/**
 * Execute room-level spawner production and staggered maintenance planners.
 */
function runRooms() {
    for (const roomName in Game.rooms) {
        const room = Game.rooms[roomName];
        if (!room.controller || !room.controller.my) continue;

        if (linkManager && typeof linkManager.run === 'function') {
            linkManager.run(room);
        }

        // Stagger periodic planning routines using a room name hash offset
        const roomHash = roomName.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);

        // Run spawner logic once per available Spawn, staggered by 2 ticks to reduce CPU.
        if (spawner && typeof spawner.run === 'function' && (Game.time + roomHash) % 2 === 0) {
            const spawns = room.find(FIND_MY_SPAWNS);
            for (const spawn of spawns) {
                if (spawn.spawning) continue;
                spawner.run(spawn);
            }
        }

        if (structureManager && typeof structureManager.run === 'function' &&
            (Game.time + roomHash) % 10 === 0) {
            structureManager.run(room);
        }

        if ((Game.time + roomHash) % 20 === 0) {
            runMiningManager(room);
        }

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