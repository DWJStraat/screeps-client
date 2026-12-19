// @ts-nocheck
const PART_ORDER = {
    [TOUGH]: 0,
    [WORK]: 1,
    [CARRY]: 2,
    [CLAIM]: 3,
    [MOVE]: 4,
    [ATTACK]: 5,
    [RANGED_ATTACK]: 6,
    [HEAL]: 7
};

// Sensible per-role maximums so rooms don't waste energy on oversized creeps
const ROLE_PROFILES = {
    static_miner: {
        pattern: [WORK, WORK, WORK, WORK, WORK, CARRY, MOVE],
        maxRepeats: 1, // 5 WORK, 1 CARRY, 1 MOVE = 600 energy (exact 10 e/t source cap)
        fallback: [WORK, WORK, CARRY, MOVE] // 300 energy RCL 1 fallback
    },
    carrier: {
        pattern: [CARRY, CARRY, MOVE], // 150 energy per segment (full speed on roads)
        maxRepeats: 8, // Caps at 16 CARRY (800 cap) + 8 MOVE = 1,200 energy
        fallback: [CARRY, MOVE]
    },
    harvester: {
        pattern: [WORK, CARRY, MOVE], // 200 energy per segment
        maxRepeats: 3, // Caps at 3 WORK, 3 CARRY, 3 MOVE = 600 energy
        fallback: [WORK, CARRY, MOVE]
    },
    upgrader: {
        pattern: [WORK, WORK, CARRY, MOVE], // 300 energy per segment
        maxRepeats: 4, // Caps at 8 WORK, 4 CARRY, 4 MOVE = 1,200 energy
        fallback: [WORK, CARRY, MOVE]
    },
    builder: {
        pattern: [WORK, CARRY, CARRY, MOVE, MOVE], // 300 energy per segment (extra carry for travel)
        maxRepeats: 3, // Caps at 3 WORK, 6 CARRY, 6 MOVE = 900 energy
        fallback: [WORK, CARRY, MOVE]
    }
};

const Bodybuilder = {
    /**
     * Builds a capped, energy-efficient body array in one call.
     * Supports both role presets: Bodybuilder.buildForRole('builder', room.energyAvailable)
     * and custom caps: Bodybuilder.run(workCap, carryCap, moveCap, attackCap, energyCap)
     */
    buildForRole(role, availableEnergy, maxEnergyOverride = null) {
        const budget = maxEnergyOverride !== null
            ? Math.min(availableEnergy, maxEnergyOverride)
            : availableEnergy;

        const profile = ROLE_PROFILES[role];
        if (!profile) {
            return this.run(3, 3, 3, 0, budget);
        }

        const body = [];
        let spent = 0;
        const segmentCost = this.getCost(profile.pattern);

        let repeats = 0;
        while (
            repeats < profile.maxRepeats &&
            spent + segmentCost <= budget &&
            body.length + profile.pattern.length <= MAX_CREEP_SIZE
        ) {
            body.push(...profile.pattern);
            spent += segmentCost;
            repeats++;
        }

        // Fallback for low RCL / emergency recovery when 1 full segment is too expensive
        if (body.length === 0 && profile.fallback) {
            const fallbackCost = this.getCost(profile.fallback);
            if (fallbackCost <= budget) {
                body.push(...profile.fallback);
            }
        }

        return this.sortParts(body);
    },

    /**
     * Backward-compatible signature with your existing Bodybuilder.run(...) calls,
     * fixed to run synchronously without polluting Memory.
     */
    run(workCap = 0, carryCap = 0, moveCap = 0, attackCap = 0, energyCap = 300) {
        const body = [];
        let usedEnergy = 0;

        const caps = [
            { part: WORK, count: workCap, cost: BODYPART_COST[WORK] },
            { part: CARRY, count: carryCap, cost: BODYPART_COST[CARRY] },
            { part: MOVE, count: moveCap, cost: BODYPART_COST[MOVE] },
            { part: ATTACK, count: attackCap, cost: BODYPART_COST[ATTACK] }
        ];

        let added = true;
        while (added && usedEnergy < energyCap && body.length < MAX_CREEP_SIZE) {
            added = false;
            for (const entry of caps) {
                if (entry.count > 0 && usedEnergy + entry.cost <= energyCap && body.length < MAX_CREEP_SIZE) {
                    body.push(entry.part);
                    usedEnergy += entry.cost;
                    entry.count -= 1;
                    added = true;
                }
            }
        }

        return this.sortParts(body);
    },

    getCost(parts) {
        let total = 0;
        for (const part of parts) {
            total += BODYPART_COST[part] || 0;
        }
        return total;
    },

    sortParts(parts) {
        return parts.slice().sort((a, b) => (PART_ORDER[a] ?? 99) - (PART_ORDER[b] ?? 99));
    }
};

module.exports = Bodybuilder;
