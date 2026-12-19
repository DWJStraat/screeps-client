/**
 * This function removes the memory from all destroyed creeps, preventing storage overflow
 */
function cleanupMemory() {
    for (const name in Memory.creeps) {
        if (!Game.creeps[name]) {
            delete Memory.creeps[name];
        }
    }
}
module.exports = cleanupMemory;