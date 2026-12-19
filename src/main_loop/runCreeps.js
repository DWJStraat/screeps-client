/**
 * Execute role logic for all active creeps and handle room traffic anti-deadlocks.
 */
import runCreep from './runCreep.js';
import trafficManager from './../room/traffic.js';
import traffic from './../room/traffic.js';

function runCreeps() {
    // Apply server-calculated unit redistribution without per-creep server logic.
    const creepReassignments = Object.assign(
        {},
        Memory.creepReassignments || {},
        Memory.manualCreepReassignments || {}
    );
    for (const name in Game.creeps) {
        // @ts-ignore
        runCreep(Game.creeps[name], creepReassignments);
    }

    // Run corridor traffic deadlock resolution per room
    for (const roomName in Game.rooms) {
        const room = Game.rooms[roomName];
        if (trafficManager && typeof traffic.run === 'function') {
            traffic.run(room);
        }
    }
}
export default runCreeps;
module.exports=runCreeps