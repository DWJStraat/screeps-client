/**
 * main.js - Screeps Client Main Loop
 * 
 * Strategy:
 * - Uses Screeps module names to load scripts across the client module tree.
 * - Memory Cleanup: Clears deceased creep memory every 20 ticks.
 * - Staggered Planners: Uses room-name hash offsets to prevent periodic planners from triggering on the exact same tick.
 * - Telemetry & Profiling: Invokes stats.run() at tick end and offers optional CPU profiling via Memory.profileCpu.
 */

import * as stats from './main_loop/stats/stats.js';
import spawner, * as spawner_1 from './spawner.js';
import road_manager from './road_manager.js';
import buildExecutor, * as buildExecutor_1 from './room/buildExecutor.js';
import trafficManager, * as traffic from './room/traffic.js';
import structureManager, * as structureManager_1 from './room/structureManager.js';
import miningManager from './room/miningManager.js';
import linkManager, * as linkManager_1 from './room/linkManager.js';
import { recordEnergy } from './action/relay.js';





// Creep role dictionary mapping










