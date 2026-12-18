const StatsTopology = {
    collect(room) {
        const sources = room.find(FIND_SOURCES).map((s) => ({
            id: s.id,
            x: s.pos.x,
            y: s.pos.y,
            energy: s.energy,
            energyCapacity: s.energyCapacity,
            ticksToRegeneration: s.ticksToRegeneration || 0
        }));

        const containers = room.find(FIND_STRUCTURES, {
            filter: (s) => s.structureType === STRUCTURE_CONTAINER
        }).map((c) => ({
            id: c.id,
            x: c.pos.x,
            y: c.pos.y,
            energy: c.store[RESOURCE_ENERGY],
            capacity: c.store.getCapacity(RESOURCE_ENERGY),
            isSourceBuffer: c.pos.findInRange(FIND_SOURCES, 2).length > 0,
            hitsPct: Math.round((c.hits / c.hitsMax) * 100)
        }));

        const spawns = room.find(FIND_MY_SPAWNS).map((sp) => {
            let spawningInfo = null;
            if (sp.spawning) {
                const spawningCreep = Game.creeps[sp.spawning.name];
                spawningInfo = {
                    name: sp.spawning.name,
                    role: spawningCreep ? spawningCreep.memory.role : 'creep',
                    remaining: sp.spawning.remainingTime,
                    total: sp.spawning.needTime,
                    bodyParts: spawningCreep ? spawningCreep.body.map((p) => p.type) : new Array(0)
                };
            }
            return {
                name: sp.name,
                x: sp.pos.x,
                y: sp.pos.y,
                energy: sp.store[RESOURCE_ENERGY],
                capacity: sp.store.getCapacity(RESOURCE_ENERGY),
                spawning: spawningInfo
            };
        });

        const towers = room.find(FIND_MY_STRUCTURES, {
            filter: (s) => s.structureType === STRUCTURE_TOWER
        }).map((t) => ({
            id: t.id,
            x: t.pos.x,
            y: t.pos.y,
            energy: t.store[RESOURCE_ENERGY],
            capacity: t.store.getCapacity(RESOURCE_ENERGY),
            hitsPct: Math.round((t.hits / t.hitsMax) * 100)
        }));

        const links = room.find(FIND_MY_STRUCTURES, {
            filter: (s) => s.structureType === STRUCTURE_LINK
        }).map((link) => ({
            id: link.id,
            x: link.pos.x,
            y: link.pos.y,
            energy: link.store[RESOURCE_ENERGY],
            capacity: link.store.getCapacity(RESOURCE_ENERGY),
            cooldown: link.cooldown
        }));

        const terminal = room.terminal ? {
            x: room.terminal.pos.x,
            y: room.terminal.pos.y,
            energy: room.terminal.store[RESOURCE_ENERGY],
            capacity: room.terminal.store.getCapacity(),
            cooldown: room.terminal.cooldown,
            mineralTotal: _.sum(
                Object.keys(room.terminal.store).filter((resource) => resource !== RESOURCE_ENERGY),
                (resource) => room.terminal.store[resource]
            )
        } : null;

        const extractors = room.find(FIND_MY_STRUCTURES, {
            filter: (s) => s.structureType === STRUCTURE_EXTRACTOR
        }).map((extractor) => ({
            id: extractor.id,
            x: extractor.pos.x,
            y: extractor.pos.y
        }));

        const minerals = room.find(FIND_MINERALS).map((mineral) => ({
            id: mineral.id,
            resourceType: mineral.mineralType,
            x: mineral.pos.x,
            y: mineral.pos.y,
            amount: mineral.mineralAmount,
            density: mineral.density
        }));

        const drops = room.find(FIND_DROPPED_RESOURCES, {
            filter: (r) => r.resourceType === RESOURCE_ENERGY
        }).map((d) => ({
            x: d.pos.x,
            y: d.pos.y,
            amount: d.amount
        }));

        const myCreeps = room.find(FIND_MY_CREEPS);
        const creeps = myCreeps.map((c) => ({
            name: c.name,
            role: c.memory.role,
            flag: c.memory.flag || 'idle',
            x: c.pos.x,
            y: c.pos.y,
            energy: c.store[RESOURCE_ENERGY],
            capacity: c.store.getCapacity(RESOURCE_ENERGY),
            workParts: c.getActiveBodyparts(WORK),
            bodyParts: c.body.map((p) => p.type),
            ttl: c.ticksToLive || 1500,
            homeRoom: c.memory.homeRoom || '',
            targetRoom: c.memory.targetRoom || ''
        }));

        const upgraderWorkParts = _.sum(
            myCreeps.filter((c) => c.memory.role === 'upgrader'),
            (c) => c.getActiveBodyparts(WORK)
        );
        const builderWorkParts = _.sum(
            myCreeps.filter((c) => c.memory.role === 'builder'),
            (c) => c.getActiveBodyparts(WORK)
        );

        const siteObjs = room.find(FIND_CONSTRUCTION_SITES);
        const buildProgressRemaining = _.sum(siteObjs, (s) => s.progressTotal - s.progress);
        const buildProgressTotal = _.sum(siteObjs, (s) => s.progressTotal);
        const buildProgress = _.sum(siteObjs, (s) => s.progress);

        return {
            myCreeps,
            siteCount: siteObjs.length,
            summary: {
                rcl: room.controller.level,
                rclProgress: room.controller.progress,
                rclProgressTotal: room.controller.progressTotal,
                controllerPos: { x: room.controller.pos.x, y: room.controller.pos.y },
                energyAvailable: room.energyAvailable,
                energyCapacity: room.energyCapacityAvailable,
                storage: room.storage ? {
                    x: room.storage.pos.x,
                    y: room.storage.pos.y,
                    energy: room.storage.store[RESOURCE_ENERGY],
                    capacity: room.storage.store.getCapacity(RESOURCE_ENERGY),
                    hitsPct: Math.round((room.storage.hits / room.storage.hitsMax) * 100)
                } : null,
                terminal,
                droppedEnergy: _.sum(drops, 'amount'),
                hostiles: room.find(FIND_HOSTILE_CREEPS).length,
                constructionSites: siteObjs.length,
                buildProgress,
                buildProgressTotal,
                buildProgressRemaining,
                upgraderWorkParts,
                builderWorkParts,
                creepsCount: _.countBy(creeps, 'role'),
                goalPopulace: (Memory.goalPopulace && Memory.goalPopulace[room.name]) || null,
                topology: {
                    sources,
                    containers,
                    spawns,
                    towers,
                    links,
                    extractors,
                    minerals,
                    drops,
                    creeps
                }
            }
        };
    }
};

module.exports = StatsTopology;
