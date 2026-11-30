var Finder = {
    run: function(room) {
        room.memory.sources = room.find(FIND_SOURCES);
        room.memory.deposits = room.find(FIND_STRUCTURES, {
            filter: (structure) => {
                return (structure.structureType === STRUCTURE_EXTENSION ||
                        structure.structureType === STRUCTURE_SPAWN) &&
                    structure.energy < structure.energyCapacity;
            }
        });
        room.memory.construction_sites = room.find(FIND_CONSTRUCTION_SITES);
        room.memory.dropped_resources = room.find(FIND_DROPPED_RESOURCES);
        room.memory.containers = room.find(FIND_STRUCTURES, {
            filter: (structure) => {
                return (structure.structureType === STRUCTURE_CONTAINER) &&
                    structure.store.getFreeCapacity(RESOURCE_ENERGY) > 0;
            }
        });
        room.memory.towers = room.find(FIND_STRUCTURES, {
            filter: (structure) => {
                return (structure.structureType === STRUCTURE_TOWER) &&
                    structure.store.getFreeCapacity(RESOURCE_ENERGY) > 0;
            }
        });
    }
}
module.exports = Finder;