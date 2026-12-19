/**
 * main.js - Screeps Client Main Loop
 * 
 * Strategy:
 * - Uses Screeps module names to load scripts across the client module tree.
 * - Memory Cleanup: Clears deceased creep memory every 20 ticks.
 * - Staggered Planners: Uses room-name hash offsets to prevent periodic planners from triggering on the exact same tick.
 * - Telemetry & Profiling: Invokes stats.run() at tick end and offers optional CPU profiling via Memory.profileCpu.
 */

import mainLoop from './main_loop/mainLoop'
module.exports.loop = mainLoop



// Creep role dictionary mapping










