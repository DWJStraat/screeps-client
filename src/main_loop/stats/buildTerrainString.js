/**
 * @param {Room} room
 */
function buildTerrainString(room) {
    const terrain = room.getTerrain();
    const chars = new Array(2500);
    for (let y = 0; y < 50; y++) {
        for (let x = 0; x < 50; x++) {
            chars[y * 50 + x] = terrain.get(x, y);
        }
    }
    return chars.join('');
}
module.exports = buildTerrainString
