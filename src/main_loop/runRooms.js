
/**
 * Execute room-level spawner production and staggered maintenance planners.
 */
import towerManager from './../structure/tower.js';
import tower from './../structure/tower.js';
import linkManager from './../room/linkManager.js';
import spawner from '../structure/spawner/spawner.js';
import road_manager from './../road_manager.js';
import miningManager from './../room/miningManager.js';
import buildExecutor from './../room/buildExecutor.js';
import structureManager from './../room/structureManager.js';
import roadManager from './../road_manager.js';

function runRooms() {
    for (const roomName in Game.rooms) {
        const room = Game.rooms[roomName];
        if (!room.controller || !room.controller.my) continue;
        
        if (towerManager && typeof tower.run === 'function') {
            tower.run(room);
        }

        if (linkManager && typeof linkManager.run === 'function') {
            linkManager.run(room);
        }

        // Stagger periodic planning routines using a room name hash offset
        const roomHash = roomName.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);

        // Run spawner logic once per available Spawn, staggered by 2 ticks to reduce CPU.
        if (spawner && typeof spawner.run === 'function' && (Game.time + roomHash) % 2 === 0) {
            const spawns = room.find(FIND_MY_SPAWNS);
            for (const spawn of spawns) {
                if (spawn.spawning) continue;
                spawner.run(spawn);
            }
        }

        if (structureManager && typeof structureManager.run === 'function' &&
            (Game.time + roomHash) % 10 === 0) {
            structureManager.run(room);
        }

        if ((Game.time + roomHash) % 20 === 0) {
            miningManager.run(room);
        }

        // Execute blueprint / construction planner (every 15 ticks offset)
        if ((Game.time + roomHash) % 15 === 0) {
            if (buildExecutor && typeof buildExecutor.run === 'function') {
                buildExecutor.run(room);
            }
        }

        // Execute road pruner & manager (every 10 ticks offset)
        if ((Game.time + roomHash + 3) % 10 === 0) {
            if (roadManager && typeof road_manager.run === 'function') {
                road_manager.run(room);
            }
        }
    }
}
export default runRooms;
module.exports=runRooms