const roomCache = require('room.cache');
const miningManager = require('room.miningManager');
const source_find = require('source_find');
const towerController = require('structure.tower');
const defenseBlueprint = require('room.defenseBlueprint');
const roomExpansion = require('room.expansion');
const roadPruner = require('room.roadPruner');
const traffic = require('room.traffic');
const spawner = require('spawner');
const creepcount = require('creepcount');
const stats = require('stats');

// Creep Role Controllers
const roleHarvester = require('role.harvester');
const roleUpgrader = require('role.upgrader');
const roleBuilder = require('role.builder');
const roleStaticMiner = require('role.static_miner');
const roleCarrier = require('role.carrier');
const roleRemoteMiner = require('role.remote_miner');
const roleRemoteCarrier = require('role.remote_carrier');
const roleReserver = require('role.reserver');
const roleConquer = require('role.conquer');
const roleGuard = require('role.guard');
const roleTank = require('role.tank');
const roleAttacker = require('role.attacker');
const roleHunter = require('role.hunter');
const roleThief = require('role.thief');
const roleScout = require('role.scout');

const ROLE_MAP = {
    harvester: roleHarvester,
    upgrader: roleUpgrader,
    builder: roleBuilder,
    static_miner: roleStaticMiner,
    carrier: roleCarrier,
    remote_miner: roleRemoteMiner,
    remote_carrier: roleRemoteCarrier,
    reserver: roleReserver,
    conquer: roleConquer,
    guard: roleGuard,
    tank: roleTank,
    attacker: roleAttacker,
    hunter: roleHunter,
    thief: roleThief,
    scout: roleScout
};

module.exports.loop = function() {
    // 0. Reset per-tick RoomCache so all rooms & roles share cached room.find() results
    roomCache.reset();

    const profiling = Boolean(Memory.profileCpu);
    const cpuMarks = {};
    const mark = (label, startCpu) => {
        if (profiling) {
            cpuMarks[label] = Number((Game.cpu.getUsed() - startCpu).toFixed(2));
        }
    };

    // 1. Garbage-collect dead creep memory every 20 ticks
    if (Game.time % 20 === 0) {
        for (const name in Memory.creeps) {
            if (!Game.creeps[name]) {
                delete Memory.creeps[name];
            }
        }
    }

    // 2. Room-Level Managers (Throttled where possible)
    let t = Game.cpu.getUsed();
    for (const roomName in Game.rooms) {
        const room = Game.rooms[roomName];

        // Fast per-tick managers
        miningManager.run(room);
        towerController.run(room);

        // Staggered heavy planners (once every 25 ticks per room)
        if ((Game.time + roomName.charCodeAt(1)) % 25 === 0) {
            source_find.run(room);
            defenseBlueprint.run(room);
        }
    }
    mark('rooms', t);

    // 3. Global Expansion & Stale Road Cleanup (every 10 ticks)
    t = Game.cpu.getUsed();
    if (Game.time % 10 === 0) {
        creepcount.run();
        roomExpansion.run();
        roadPruner.run();
    }
    mark('global', t);

    // 4. Spawner Logic
    t = Game.cpu.getUsed();
    for (const spawnName in Game.spawns) {
        spawner.run(Game.spawns[spawnName]);
    }
    mark('spawns', t);

    // 5. Execute Creep Roles
    t = Game.cpu.getUsed();
    for (const creepName in Game.creeps) {
        const creep = Game.creeps[creepName];
        if (creep.spawning) continue;

        const handler = ROLE_MAP[creep.memory.role];
        if (handler) {
            handler.run(creep);
        }
    }
    mark('creeps', t);

    // 6. Traffic Resolution (if active in your colony)
    t = Game.cpu.getUsed();
    if (traffic && typeof traffic.run === 'function') {
        for (const roomName in Game.rooms) {
            traffic.run(Game.rooms[roomName]);
        }
    }
    mark('traffic', t);

    // 7. Dashboard Telemetry Export (every 4 ticks instead of every 2)
    t = Game.cpu.getUsed();
    if (Game.time % 4 === 0) {
        stats.run();
    }
    mark('stats', t);

    // 8. Print single-tick CPU breakdown if Memory.profileCpu = 1 was triggered
    if (profiling) {
        cpuMarks.total = Number(Game.cpu.getUsed().toFixed(2));
        console.log(`[CPU PROFILE t=${Game.time}] ${JSON.stringify(cpuMarks)}`);
        Memory.profileCpu = 0;
    }
};
