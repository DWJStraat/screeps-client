function getRoleEnergyCap(role, roomName) {
    const roomCaps = Memory.roomRoleEnergyCaps && Memory.roomRoleEnergyCaps[roomName];
    if (roomCaps && Object.prototype.hasOwnProperty.call(roomCaps, role)) {
        const roomCap = Number(roomCaps[role]);
        return Number.isFinite(roomCap) && roomCap > 0 ? roomCap : 0;
    }

    const sharedCap = Number((Memory.roleEnergyCaps || {})[role]);
    return Number.isFinite(sharedCap) && sharedCap > 0 ? sharedCap : 0;
}

module.exports = { getRoleEnergyCap };
