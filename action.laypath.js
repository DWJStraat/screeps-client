var ActionLaypath = {
    run: function(creep) {
        // creep.say('Laypath')
        var place = creep.pos
        var room = creep.room
        var structure_at_place = room.lookForAt(LOOK_STRUCTURES, place)
        var construction_site_at_place = room.lookForAt(LOOK_CONSTRUCTION_SITES, place)
        if (structure_at_place.length === 0 && construction_site_at_place.length === 0) {
            // Create a construction site for a road if there is no structure or construction site at the creep's current position
            if (creep.room.createConstructionSite(place, STRUCTURE_ROAD) === OK) {
                console.log('Creep ' + creep.name + ' created a construction site for a road at ' + place);
            }
            // Add a check to see if the construction site was created successfully. If it was not, then log an error message.
            if (creep.room.createConstructionSite(place, STRUCTURE_ROAD) === ERR_INVALID_TARGET) {
                console.log('Error: Could not create construction site at ' + place + ' for creep ' + creep.name);
            }
        }
    }
}
module.exports = ActionLaypath;