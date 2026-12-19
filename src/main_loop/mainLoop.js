import cleanupMemory from './cleanupMemory'
import runCreeps from './runCreeps'
import runRooms from './runRooms'
import stats from './stats'
import allianceManager from '../screeps-communication/alliance.manager'
import terminalManager from '../structure/terminal'

/**
 * Primary Screeps execution loop called on every game tick.
 */
function loop () {
    const startCpu = Game.cpu.getUsed();
    allianceManager.sync();
    // 1. Memory Garbage Collection (every 20 ticks)
    if (Game.time % 20 === 0) {
        cleanupMemory();
    }

    // 2. Creep Execution & Traffic Resolution
    runCreeps();

    // 3. Room Management, Spawners, & Staggered Planners
    runRooms();
    terminalManager.run();

    // 4. Telemetry Stream Collection & Terrain Caching Output
    try {
        stats.run();
    } catch (err) {
        // @ts-ignore
        console.log('[Telemetry Error]:', err.stack || err.message);
    }

    // 5. Optional Single-Tick CPU Profiler
    // @ts-ignore
    if (Memory.profileCpu) {
        const usedCpu = Game.cpu.getUsed() - startCpu;
        console.log(`[CPU Profiler] Tick ${Game.time}: Total CPU used: ${usedCpu.toFixed(2)} / ${Game.cpu.limit} (Bucket: ${Game.cpu.bucket})`);
    }
    allianceManager.saveMyData();
}
export default loop
module.exports = loop