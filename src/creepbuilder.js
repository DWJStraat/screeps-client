const PART_COSTS = {
    move: 50,
    work: 100,
    carry: 50,
    attack: 80,
    ranged_attack: 150,
    heal: 250,
    claim: 600,
    tough: 10
};

import { getRoleEnergyCap } from './roomBudget';

const PART_ORDER = {
    tough: 0,
    work: 1,
    carry: 2,
    claim: 3,
    move: 4,
    attack: 5,
    ranged_attack: 6,
    heal: 7
};

// Default hard caps when roomBudget does not specify a custom cap
const DEFAULT_ROLE_CAPS = {
    harvester: { maxEnergy: 600, maxParts: 9 },       // Up to 3W, 3C, 3M
    builder: { maxEnergy: 900, maxParts: 15 },        // Up to 3W, 6C, 6M
    upgrader: { maxEnergy: 1200, maxParts: 15 },      // Up to 8W, 3C, 3M (or 6W, 6C, 6M)
    carrier: { maxEnergy: 1050, maxParts: 21 },       // Up to 14C, 7M (700 carry capacity)
    inter_hauler: { maxEnergy: 1500, maxParts: 30 },  // Up to 20C, 10M (1,000 carry capacity)
    remote_carrier: { maxEnergy: 1200, maxParts: 24 },
    mineral_miner: { maxEnergy: 1200, maxParts: 16 },
    thief: { maxEnergy: 600, maxParts: 12 }
};

function buildScaledBody(pattern, maxEnergy, maxParts = 50) {
    const body = [];
    let spent = 0;
    let idx = 0;

    while (body.length < maxParts) {
        const part = pattern[idx % pattern.length];
        const cost = PART_COSTS[part];
        if (!cost || spent + cost > maxEnergy) {
            break;
        }
        body.push(part);
        spent += cost;
        idx += 1;
    }

    body.sort((a, b) => (PART_ORDER[a] ?? 4) - (PART_ORDER[b] ?? 4));
    return body;
}

function buildMiningBody(energyBudget, maxWorkParts, moveParts) {
    const fixedEnergy = PART_COSTS.carry + (PART_COSTS.move * moveParts);
    const workParts = Math.min(
        maxWorkParts,
        Math.floor((energyBudget - fixedEnergy) / PART_COSTS.work)
    );
    if (workParts < 1) return [];

    return [
        ...new Array(workParts).fill(WORK),
        CARRY,
        ...new Array(moveParts).fill(MOVE)
    ];
}

const CreepBuilder = {
    run(role, energyBudget, spawn, extraMemory) {
        const customCap = getRoleEnergyCap(role, spawn.room.name);
        const defaultCap = DEFAULT_ROLE_CAPS[role];

        // Respect custom roomBudget cap first, otherwise enforce sensible role default cap
        let effectiveBudget = energyBudget;
        if (customCap && customCap > 0) {
            effectiveBudget = Math.min(energyBudget, customCap);
        } else if (defaultCap && defaultCap.maxEnergy) {
            effectiveBudget = Math.min(energyBudget, defaultCap.maxEnergy);
        }

        const maxParts = defaultCap && defaultCap.maxParts ? defaultCap.maxParts : 50;

        const patterns = {
            harvester: [WORK, CARRY, MOVE],                  // 200e: balanced emergency/pioneer worker
            builder: [WORK, CARRY, CARRY, MOVE, MOVE],       // 300e: extra carry for hauling to sites
            upgrader: [WORK, WORK, CARRY, MOVE],             // 300e: 2x upgrade speed per segment
            static_miner: [WORK, WORK, CARRY, MOVE],
            carrier: [CARRY, CARRY, MOVE],                   // 150e: full speed on roads
            inter_hauler: [CARRY, CARRY, MOVE],
            remote_miner: [WORK, WORK, CARRY, MOVE, MOVE],
            mineral_miner: [WORK, WORK, CARRY, MOVE],
            remote_carrier: [CARRY, CARRY, MOVE],
            reserver: [CLAIM, MOVE],
            thief: [CARRY, MOVE],
            scout: [MOVE],
            hunter: [RANGED_ATTACK, MOVE],
            guard: [TOUGH, ATTACK, MOVE, MOVE, RANGED_ATTACK, MOVE, HEAL, MOVE],
            attacker: [TOUGH, ATTACK, MOVE, MOVE, ATTACK, MOVE, HEAL, MOVE],
            conquer: [CLAIM, WORK, CARRY, MOVE, MOVE],
            tank: [TOUGH, TOUGH, MOVE, MOVE, HEAL, MOVE],
            healer: [HEAL, MOVE, MOVE]
        };

        let body;

        if (role === 'scout') {
            body = [MOVE];
        } else if (role === 'static_miner') {
            body = buildMiningBody(Math.min(effectiveBudget, 600), 5, 1);
        } else if (role === 'remote_miner') {
            body = buildMiningBody(Math.min(effectiveBudget, 750), 5, 2);
        } else if (role === 'reserver') {
            body = buildScaledBody(patterns.reserver, Math.min(effectiveBudget, 1300), 4);
        } else if (role === 'mineral_miner') {
            body = buildScaledBody(patterns.mineral_miner, effectiveBudget, maxParts);
        } else if (role === 'guard' && effectiveBudget < 260) {
            body = [ATTACK, MOVE];
        } else if (role === 'conquer') {
            if (effectiveBudget >= 850) {
                body = [CLAIM, WORK, CARRY, MOVE, MOVE, MOVE];
            } else if (effectiveBudget >= 650) {
                body = [CLAIM, MOVE];
            } else {
                body = buildScaledBody(patterns.harvester, effectiveBudget, 9);
            }
        } else {
            const pattern = patterns[role] || patterns.harvester;
            body = buildScaledBody(pattern, effectiveBudget, maxParts);
            // Low-energy RCL 1 fallback if 300e builder/upgrader segment is slightly over budget
            if (body.length === 0 && effectiveBudget >= 200) {
                body = [WORK, CARRY, MOVE];
            }
        }

        if (!body || body.length === 0) {
            return ERR_NOT_ENOUGH_ENERGY;
        }

        const name = `${role}_${Game.time}`;
        const mem = Object.assign({ role: role, homeRoom: spawn.room.name }, extraMemory || {});
        return spawn.spawnCreep(body, name, { memory: mem });
    }
};

export default CreepBuilder;
