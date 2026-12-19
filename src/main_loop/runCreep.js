import pickUpEnergyUnderfoot from './pickupUnderfoot'
import recordEnergy from '../action/relay.js'
import road_manager from '../road_manager.js'
import roadManager from '../road_manager.js'
import roles from '../constants'


const ENERGY_RELAY_TRACKED_ROLES = new Set(['harvester', 'remote_miner', 'static_miner']);

/**
 * @param {{ name: any; memory: { role: any; serverAssignedTarget: any; serverOriginalHomeRoom: any; homeRoom: any; targetRoom: any; loggedUnknownRole: any; }; spawning: any; room: { name: any; }; }} creep
 * @param {{ [x: string]: any; }} creepReassignments
 */
function runCreep(creep, creepReassignments) {
    const name = creep.name;
    let roleName = creep.memory.role;

    try {
        if (creep.spawning) return;

        const targetRoom = creepReassignments[name];
        if (targetRoom &&
            (roleName === 'harvester' ||
             roleName === 'carrier' ||
             roleName === 'builder' ||
             roleName === 'upgrader' ||
             roleName === 'guard')) {
            if (!creep.memory.serverAssignedTarget) {
                creep.memory.serverOriginalHomeRoom = creep.memory.homeRoom || creep.room.name;
            }
            if (creep.memory.targetRoom !== targetRoom) {
                creep.memory.targetRoom = targetRoom;
            }
            creep.memory.serverAssignedTarget = targetRoom;
            creep.memory.homeRoom = targetRoom;
        } else if (creep.memory.serverAssignedTarget && !targetRoom) {
            creep.memory.homeRoom = creep.memory.serverOriginalHomeRoom || creep.memory.homeRoom;
            delete creep.memory.serverAssignedTarget;
            delete creep.memory.serverOriginalHomeRoom;
            delete creep.memory.targetRoom;
        }

        if (typeof roleName === 'undefined') {
            roleName = 'harvester';
            creep.memory.role = roleName;
        }

        // @ts-ignore
        const roleModule = roles[roleName];
        if (!roleModule || typeof roleModule.run !== 'function') {
            if (creep.memory.loggedUnknownRole !== roleName) {
                console.log(`[Error] Creep ${name} has unknown role "${roleName}"`);
                creep.memory.loggedUnknownRole = roleName;
            }
            return;
        }
        delete creep.memory.loggedUnknownRole;

        if (!pickUpEnergyUnderfoot(creep)) {
            roleModule.run(creep);
        }

        if (ENERGY_RELAY_TRACKED_ROLES.has(roleName)) {
            // @ts-ignore
            recordEnergy(creep);
        }

        if (roadManager && typeof road_manager.recordTraffic === 'function') {
            road_manager.recordTraffic(creep);
        }
    } catch (err) {
        // @ts-ignore
        console.log(`[Error] Creep ${name} (${roleName || 'unknown'}):`, err.stack || err.message);
    }
}
export default runCreep;
module.exports = runCreep;