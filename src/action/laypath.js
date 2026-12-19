var ActionLaypath = {
    run: function(creep, target) {
        // creep.say('Laypath')
        var place = creep.pos
        var room = creep.room
        // @ts-ignore
        var structure_at_place = room.lookForAt(LOOK_STRUCTURES, place)
        // @ts-ignore
        var construction_site_at_place = room.lookForAt(LOOK_CONSTRUCTION_SITES, place)
        if (structure_at_place.length === 0 && construction_site_at_place.length === 0) {
            // Create a construction site for a road if there is no structure or construction site at the creep's current position
            var result = creep.room.createConstructionSite(place, STRUCTURE_ROAD);
            if (result !== OK) {
                console.error('Could not create road construction site for creep ' + creep.name + ': ' + result);
            }
        }
    }
}
module.exports = ActionLaypath;