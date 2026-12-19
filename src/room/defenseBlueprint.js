const RoomDefenseBlueprint = {
    run(room) {
        if (!room.controller || !room.controller.my) return;
        if (Game.time % 100 !== 0) return;

        const rcl = room.controller.level;
        if (rcl < 2) return;

        const existingSites = room.find(FIND_CONSTRUCTION_SITES).length;
        if (existingSites >= 6) return;

        const spawns = room.find(FIND_MY_SPAWNS);
        if (spawns.length === 0) return;

        const anchor = spawns.at(0);
        const terrain = room.getTerrain();
        let sitesPlaced = existingSites;

        // 1. Place Towers up to RCL allowance (RCL 3: 1, RCL 5: 2, RCL 7: 3, RCL 8: 6)
        const maxTowers = CONTROLLER_STRUCTURES[STRUCTURE_TOWER][rcl] || 0;
        const currentTowers = room.find(FIND_MY_STRUCTURES, {
            filter: (s) => s.structureType === STRUCTURE_TOWER
        }).length;
        const queuedTowers = room.find(FIND_CONSTRUCTION_SITES, {
            filter: (s) => s.structureType === STRUCTURE_TOWER
        }).length;

        if (currentTowers + queuedTowers < maxTowers && sitesPlaced < 6) {
            const offsets = Array.of(
                { dx: 2, dy: 0 }, { dx: -2, dy: 0 },
                { dx: 0, dy: 2 }, { dx: 0, dy: -2 },
                { dx: 2, dy: 2 }, { dx: -2, dy: -2 }
            );
            for (const off of offsets) {
                const tx = anchor.pos.x + off.dx;
                const ty = anchor.pos.y + off.dy;
                if (tx <= 2 || tx >= 47 || ty <= 2 || ty >= 47) continue;
                if (terrain.get(tx, ty) === TERRAIN_MASK_WALL) continue;

                const hasStruct = room.lookForAt(LOOK_STRUCTURES, tx, ty).some(
                    (s) => s.structureType !== STRUCTURE_ROAD && s.structureType !== STRUCTURE_RAMPART
                );
                const hasSite = room.lookForAt(LOOK_CONSTRUCTION_SITES, tx, ty).length > 0;
                if (!hasStruct && !hasSite) {
                    if (room.createConstructionSite(tx, ty, STRUCTURE_TOWER) === OK) {
                        sitesPlaced += 1;
                        break;
                    }
                }
            }
        }

        // 2. Wrap Spawns, Storage, and Towers in protective Ramparts
        const criticalStructures = room.find(FIND_MY_STRUCTURES, {
            filter: (s) =>
                s.structureType === STRUCTURE_SPAWN ||
                s.structureType === STRUCTURE_STORAGE ||
                s.structureType === STRUCTURE_TOWER
        });

        for (const struct of criticalStructures) {
            if (sitesPlaced >= 6) break;
            const hasRampart = struct.pos.lookFor(LOOK_STRUCTURES).some(
                (s) => s.structureType === STRUCTURE_RAMPART
            );
            const hasSite = struct.pos.lookFor(LOOK_CONSTRUCTION_SITES).some(
                (s) => s.structureType === STRUCTURE_RAMPART
            );
            if (!hasRampart && !hasSite) {
                if (room.createConstructionSite(struct.pos.x, struct.pos.y, STRUCTURE_RAMPART) === OK) {
                    sitesPlaced += 1;
                }
            }
        }

        // 3. Build a 3x3 Rampart Bunker Ring around the primary Spawn (RCL >= 3)
        if (rcl >= 3 && sitesPlaced < 6) {
            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    if (sitesPlaced >= 6) break;
                    const rx = anchor.pos.x + dx;
                    const ry = anchor.pos.y + dy;
                    if (rx <= 1 || rx >= 48 || ry <= 1 || ry >= 48) continue;
                    if (terrain.get(rx, ry) === TERRAIN_MASK_WALL) continue;

                    const hasRampart = room.lookForAt(LOOK_STRUCTURES, rx, ry).some(
                        (s) => s.structureType === STRUCTURE_RAMPART
                    );
                    const hasSite = room.lookForAt(LOOK_CONSTRUCTION_SITES, rx, ry).some(
                        (s) => s.structureType === STRUCTURE_RAMPART
                    );
                    if (!hasRampart && !hasSite) {
                        if (room.createConstructionSite(rx, ry, STRUCTURE_RAMPART) === OK) {
                            sitesPlaced += 1;
                        }
                    }
                }
            }
        }
    }
};

module.exports = RoomDefenseBlueprint;
