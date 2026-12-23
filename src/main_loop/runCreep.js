import pickUpEnergyUnderfoot from './pickupUnderfoot';
import actionRelay from '../action/relay.js';
import road_manager from '../road_manager.js';
import roles from '../constants';

const ENERGY_RELAY_TRACKED_ROLES = new Set(['harvester', 'remote_miner', 'static_miner']);
const REASSIGNABLE_ROLES = new Set(['harvester', 'carrier', 'builder', 'upgrader', 'guard']);
const REASSIGNMENT_LOCK_TICKS = 100;

/**
 * @param {Creep} creep
 * @param {{ [x: string]: string }} creepReassignments
 */
function runCreep(creep, creepReassignments) {
    const name = creep.name;
    let roleName = creep.memory.role;

    try {
        if (creep.spawning) return;

        if (typeof roleName === 'undefined') {
            roleName = 'harvester';
            creep.memory.role = roleName;
        }

        const targetRoom = creepReassignments && creepReassignments[name];

        if (targetRoom && REASSIGNABLE_ROLES.has(roleName)) {
            if (!creep.memory.serverAssignedTarget) {
                creep.memory.serverOriginalHomeRoom = creep.memory.homeRoom || creep.room.name;
                creep.memory.reassignedAt = Game.time;
            }
            if (creep.memory.targetRoom !== targetRoom) {
                creep.memory.targetRoom = targetRoom;
                creep.memory.reassignedAt = Game.time;
            }
            creep.memory.serverAssignedTarget = targetRoom;
            creep.memory.homeRoom = targetRoom;
        }

        // Commit the transfer permanently once the creep arrives safely inside targetRoom
        if (
            creep.memory.serverAssignedTarget &&
            creep.room.name === creep.memory.serverAssignedTarget &&
            creep.pos.x >= 2 && creep.pos.x <= 47 &&
            creep.pos.y >= 2 && creep.pos.y <= 47
        ) {
            creep.memory.homeRoom = creep.memory.serverAssignedTarget;
            delete creep.memory.serverAssignedTarget;
            delete creep.memory.serverOriginalHomeRoom;
            delete creep.memory.targetRoom;
            delete creep.memory.reassignedAt;
        } else if (
            creep.memory.serverAssignedTarget &&
            !targetRoom &&
            Game.time - (creep.memory.reassignedAt || 0) > REASSIGNMENT_LOCK_TICKS
        ) {
            // Only recall if still en route after the 100-tick transit lock expires
            creep.memory.homeRoom = creep.memory.serverOriginalHomeRoom || creep.memory.homeRoom;
            delete creep.memory.serverAssignedTarget;
            delete creep.memory.serverOriginalHomeRoom;
            delete creep.memory.targetRoom;
            delete creep.memory.reassignedAt;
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
            actionRelay.recordEnergy(creep);
        }

        if (road_manager && typeof road_manager.recordTraffic === 'function') {
            road_manager.recordTraffic(creep);
        }
    } catch (err) {
        // @ts-ignore
        console.log(`[Error] Creep ${name} (${roleName || 'unknown'}):`, err.stack || err.message);
    }
}

export default runCreep;
