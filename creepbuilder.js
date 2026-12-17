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

const roomBudget = require('roomBudget');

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

function buildScaledBody(pattern, maxEnergy, maxParts = 50) {
    const body = new Array(0);
    let spent = 0;
    let idx = 0;

    while (body.length < maxParts) {
        const part = pattern.at(idx % pattern.length);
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
        const customCap = roomBudget.getRoleEnergyCap(role, spawn.room.name);
        const effectiveBudget = (customCap && customCap > 0)
            ? Math.min(energyBudget, customCap)
            : energyBudget;

        const patterns = {
            harvester: Array.of(WORK, CARRY, MOVE),
            builder: Array.of(WORK, CARRY, MOVE),
            upgrader: Array.of(WORK, CARRY, MOVE),
            static_miner: Array.of(WORK, WORK, CARRY, MOVE),
            carrier: Array.of(CARRY, CARRY, MOVE),
            inter_hauler: Array.of(CARRY, CARRY, MOVE),
            remote_miner: Array.of(WORK, WORK, CARRY, MOVE, MOVE),
            mineral_miner: Array.of(WORK, WORK, CARRY, MOVE),
            remote_carrier: Array.of(CARRY, CARRY, MOVE),
            reserver: Array.of(CLAIM, MOVE),
            thief: Array.of(CARRY, MOVE),
            scout: Array.of(MOVE),
            hunter: Array.of(RANGED_ATTACK, MOVE),
            guard: Array.of(TOUGH, ATTACK, MOVE, MOVE, RANGED_ATTACK, MOVE, HEAL, MOVE),
            attacker: Array.of(TOUGH, ATTACK, MOVE, MOVE, ATTACK, MOVE, HEAL, MOVE),
            conquer: Array.of(CLAIM, WORK, CARRY, MOVE, MOVE),
            tank: Array.of(TOUGH, TOUGH, MOVE, MOVE, HEAL, MOVE),
            healer: Array.of(HEAL, MOVE, MOVE)
        };

        let body;

        if (role === 'scout') {
            body = Array.of(MOVE);
        } else if (role === 'static_miner') {
            body = buildMiningBody(Math.min(effectiveBudget, 600), 5, 1);
        } else if (role === 'remote_miner') {
            body = buildMiningBody(Math.min(effectiveBudget, 750), 5, 2);
        } else if (role === 'reserver') {
            body = buildScaledBody(patterns.reserver, Math.min(effectiveBudget, 1300), 4);
        } else if (role === 'mineral_miner') {
            body = buildScaledBody(patterns.mineral_miner, effectiveBudget, 16);
        } else if (role === 'guard' && effectiveBudget < 260) {
            body = Array.of(ATTACK, MOVE);
        } else if (role === 'conquer') {
            if (effectiveBudget >= 850) {
                body = Array.of(CLAIM, WORK, CARRY, MOVE, MOVE, MOVE);
            } else if (effectiveBudget >= 650) {
                body = Array.of(CLAIM, MOVE);
            } else {
                body = buildScaledBody(patterns.harvester, effectiveBudget);
            }
        } else {
            const pattern = patterns[role] || patterns.harvester;
            body = buildScaledBody(pattern, effectiveBudget);
        }

        if (!body || body.length === 0) {
            return ERR_NOT_ENOUGH_ENERGY;
        }

        const name = `${role}_${Game.time}`;
        const mem = Object.assign({ role: role, homeRoom: spawn.room.name }, extraMemory || {});
        return spawn.spawnCreep(body, name, { memory: mem });
    }
};

module.exports = CreepBuilder;
