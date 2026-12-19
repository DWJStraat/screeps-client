import roomCache from './../room/cache';

const REPOSITORY_PRIORITY = [
    STRUCTURE_LINK,
    STRUCTURE_STORAGE,
    STRUCTURE_CONTAINER
];

const EnergyRepository = {
    findNearest(creep) {
        const structures = roomCache.get(creep.room, FIND_STRUCTURES);

        for (const structureType of REPOSITORY_PRIORITY) {
            const repositories = structures.filter(
                (structure) =>
                    structure.structureType === structureType &&
                    (structureType === STRUCTURE_CONTAINER || structure.my) &&
                    (structure.store[RESOURCE_ENERGY] || 0) > 0
            );
            const repository = creep.pos.findClosestByRange(repositories);
            if (repository) return repository;
        }

        return null;
    }
};
export default EnergyRepository;
module.exports = EnergyRepository;
