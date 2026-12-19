const RCL_FORTIFY_TARGETS = {
    1: 10000,
    2: 25000,
    3: 75000,
    4: 250000,
    5: 500000,
    6: 1200000,
    7: 3000000,
    8: 5000000
};

import Alliance from '../screeps-communication/alliance.manager';

const tower = {
    run(room) {
        const towers = room.find(FIND_MY_STRUCTURES, {
            filter: (s) => s.structureType === STRUCTURE_TOWER
        });

        const hostiles = room.find(FIND_HOSTILE_CREEPS, {
            filter: c => !Alliance.isAlly(c.owner.username)
          });

        // 0. Last-Ditch Safe Mode Trigger (even if towers are drained)
        if (hostiles.length > 0 && room.controller && room.controller.my) {
            const spawns = room.find(FIND_MY_SPAWNS);
            const criticalBreach = spawns.some(
                (sp) => sp.hits < sp.hitsMax * 0.6 || sp.pos.findInRange(hostiles, 2).length > 0
            );
            if (criticalBreach && !room.controller.safeMode && room.controller.safeModeAvailable > 0 && !room.controller.safeModeCooldown) {
                room.controller.activateSafeMode();
                console.log(`[DEFENSE] EMERGENCY SAFE MODE ACTIVATED IN ${room.name}!`);
            }
        }

        if (towers.length === 0) return;

        // 1. Coordinated Focus-Fire on Hostile Creeps
        if (hostiles.length > 0) {
            hostiles.sort((a, b) => {
                // Prioritize enemy healers first so they can't sustain the squad
                const healDiff = b.getActiveBodyparts(HEAL) - a.getActiveBodyparts(HEAL);
                if (healDiff !== 0) return healDiff;

                // Next prioritize ranged & melee threats
                const dpsA = a.getActiveBodyparts(RANGED_ATTACK) * 2 + a.getActiveBodyparts(ATTACK);
                const dpsB = b.getActiveBodyparts(RANGED_ATTACK) * 2 + b.getActiveBodyparts(ATTACK);
                if (dpsB !== dpsA) return dpsB - dpsA;

                // Break ties by lowest HP to secure fast kills
                return a.hits - b.hits;
            });

            const focusTarget = hostiles.at(0);
            for (const tower of towers) {
                tower.attack(focusTarget);
            }
            return;
        }

        // 2. Heal Injured Friendly Creeps
        const injuredCreeps = room.find(FIND_MY_CREEPS, {
            filter: (c) => c.hits < c.hitsMax
        });
        if (injuredCreeps.length > 0) {
            injuredCreeps.sort((a, b) => (a.hits / a.hitsMax) - (b.hits / b.hitsMax));
            const patient = injuredCreeps.at(0);
            for (const tower of towers) {
                tower.heal(patient);
            }
            return;
        }

        // 3. Fortify Ramparts, Walls & Critical Infrastructure (when tower valve is open)
        const flows = Memory.flows || {};
        if (flows.towers === false) {
            return;
        }

        const rcl = room.controller ? room.controller.level : 1;
        const fortifyCap = RCL_FORTIFY_TARGETS[rcl] || 50000;

        const repairTargets = room.find(FIND_STRUCTURES, {
            filter: (s) => {
                if (s.structureType === STRUCTURE_ROAD) {
                    return false;
                }
                if (s.structureType === STRUCTURE_RAMPART || s.structureType === STRUCTURE_WALL) {
                    return s.hits < fortifyCap;
                }
                if (
                    s.structureType === STRUCTURE_TOWER ||
                    s.structureType === STRUCTURE_STORAGE ||
                    s.structureType === STRUCTURE_CONTAINER ||
                    s.structureType === STRUCTURE_SPAWN
                ) {
                    return s.hits < s.hitsMax * 0.85;
                }
                return false;
            }
        });

        if (repairTargets.length > 0) {
            repairTargets.sort((a, b) => a.hits - b.hits);
            const target = repairTargets.at(0);

            for (const tower of towers) {
                // Keep at least 500 energy reserve in every tower for sudden attacks
                if (tower.store[RESOURCE_ENERGY] > 500) {
                    tower.repair(target);
                }
            }
        }
    }
};
export default tower;
