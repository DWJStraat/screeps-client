
function collectShardRooms() {
    const rooms = {};

    for (const roomName in Game.rooms) {
        const room = Game.rooms[roomName];
        const controller = room.controller;
        const structures = room.find(FIND_STRUCTURES);
        const creeps = room.find(FIND_CREEPS);
        const hostiles = room.find(FIND_HOSTILE_CREEPS);
        const resources = {};
        const terminalResources = {};
        const structureCounts = {};
        let storageEnergy = 0;
        let terminalEnergy = 0;
        let linkEnergy = 0;

        for (const structure of structures) {
            // @ts-ignore
            structureCounts[structure.structureType] =
                // @ts-ignore
                (structureCounts[structure.structureType] || 0) + 1;
            // @ts-ignore
            if (!structure.store) continue;

            // @ts-ignore
            for (const resource of Object.keys(structure.store)) {
                // @ts-ignore
                const amount = structure.store[resource] || 0;
                // @ts-ignore
                resources[resource] = (resources[resource] || 0) + amount;
                if (structure.structureType === STRUCTURE_TERMINAL) {
                    // @ts-ignore
                    terminalResources[resource] = (terminalResources[resource] || 0) + amount;
                }
                if (resource !== RESOURCE_ENERGY) continue;
                if (structure.structureType === STRUCTURE_STORAGE) storageEnergy += amount;
                if (structure.structureType === STRUCTURE_TERMINAL) terminalEnergy += amount;
                if (structure.structureType === STRUCTURE_LINK) linkEnergy += amount;
            }
        }

        const creepsByRole = {};
        const visibleCreeps = creeps.map((creep) => {
            // @ts-ignore
            const role = creep.memory && creep.memory.role;
            // @ts-ignore
            if (creep.my && role) creepsByRole[role] = (creepsByRole[role] || 0) + 1;
            return {
                name: creep.name,
                role: role || (creep.my ? 'unknown' : 'hostile'),
                owner: creep.owner && creep.owner.username,
                my: Boolean(creep.my),
                ttl: creep.ticksToLive || 0,
                energy: creep.store ? creep.store[RESOURCE_ENERGY] || 0 : 0,
                // @ts-ignore
                homeRoom: creep.memory && creep.memory.homeRoom,
                // @ts-ignore
                targetRoom: creep.memory && creep.memory.targetRoom
            };
        });

        const minerals = room.find(FIND_MINERALS).map((mineral) => ({
            resourceType: mineral.mineralType,
            amount: mineral.mineralAmount
        }));

        // @ts-ignore
        rooms[roomName] = {
            visible: true,
            lastSeen: Game.time,
            owned: Boolean(controller && controller.my),
            owner: controller && controller.owner ? controller.owner.username : null,
            reservation: controller && controller.reservation
                ? controller.reservation.username
                : null,
            rcl: controller ? controller.level : 0,
            ticksToDowngrade: controller && controller.my ? controller.ticksToDowngrade : null,
            energyAvailable: room.energyAvailable,
            energyCapacity: room.energyCapacityAvailable,
            // @ts-ignore
            storedEnergy: resources[RESOURCE_ENERGY] || 0,
            storageEnergy,
            terminalEnergy,
            linkEnergy,
            resources,
            terminalResources,
            structureCounts,
            creepsByRole,
            creeps: visibleCreeps,
            hostiles: hostiles.map((creep) => ({
                name: creep.name,
                owner: creep.owner && creep.owner.username,
                ttl: creep.ticksToLive || 0
            })),
            constructionSites: room.find(FIND_CONSTRUCTION_SITES).length,
            sources: room.find(FIND_SOURCES).length,
            minerals
        };
    }

    return rooms;
}
module.exports = collectShardRooms