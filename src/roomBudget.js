// @ts-nocheck
const RCL_BASE_CAPS = {
    1: { harvester: 300, static_miner: 300, carrier: 300, builder: 300, upgrader: 300 },
    2: { harvester: 400, static_miner: 550, carrier: 300, builder: 450, upgrader: 450 },
    3: { harvester: 600, static_miner: 600, carrier: 450, builder: 600, upgrader: 600 },
    4: { harvester: 600, static_miner: 600, carrier: 450, builder: 750, upgrader: 900 },
    5: { harvester: 600, static_miner: 600, carrier: 600, builder: 900, upgrader: 1200 },
    6: { harvester: 600, static_miner: 600, carrier: 600, builder: 900, upgrader: 1200 },
    7: { harvester: 600, static_miner: 600, carrier: 600, builder: 1200, upgrader: 1500 },
    8: { harvester: 600, static_miner: 600, carrier: 600, builder: 1200, upgrader: 1800 }
};

function getDynamicRoleCap(role, roomName) {
    const room = roomName && Game.rooms ? Game.rooms[roomName] : null;
    if (!room || !room.controller) {
        return 0;
    }

    const rcl = Math.max(1, Math.min(8, room.controller.level || 1));
    const rclCaps = RCL_BASE_CAPS[rcl] || {};
    let cap = rclCaps[role] || 0;

    if (!cap) {
        return 0;
    }

    // Scale upgrader/builder budgets dynamically based on Storage energy reserves
    const storageEnergy = room.storage ? (room.storage.store[RESOURCE_ENERGY] || 0) : 0;

    if (role === 'upgrader') {
        if (rcl === 8) {
            // RCL 8 hard-caps controller upgrades at 15 energy/tick (15 WORK = 1,500e + CARRY/MOVE)
            return storageEnergy >= 50000 ? 1800 : 600;
        }
        if (room.storage) {
            if (storageEnergy < 20000) {
                cap = Math.min(cap, 600);   // Lean upgrader while building reserves
            } else if (storageEnergy > 150000) {
                cap = Math.min(2400, cap + 600); // Burn surplus energy faster
            }
        }
    }

    if (role === 'builder') {
        const sites = room.find(FIND_CONSTRUCTION_SITES);
        if (sites.length === 0) {
            cap = Math.min(cap, 450);
        } else if (room.storage && storageEnergy < 15000) {
            cap = Math.min(cap, 600);
        }
    }

    return cap;
}

function getRoleEnergyCap(role, roomName) {
    // 1. Highest priority: per-room manual override in Memory.roomRoleEnergyCaps
    const roomCaps = Memory.roomRoleEnergyCaps && Memory.roomRoleEnergyCaps[roomName];
    if (roomCaps && Object.prototype.hasOwnProperty.call(roomCaps, role)) {
        const roomCap = Number(roomCaps[role]);
        return Number.isFinite(roomCap) && roomCap > 0 ? roomCap : 0;
    }

    // 2. Second priority: global manual override in Memory.roleEnergyCaps
    const sharedCap = Number((Memory.roleEnergyCaps || {})[role]);
    if (Number.isFinite(sharedCap) && sharedCap > 0) {
        return sharedCap;
    }

    // 3. Automatic RCL & storage-aware cap
    return getDynamicRoleCap(role, roomName);
}

module.exports = { getRoleEnergyCap };
