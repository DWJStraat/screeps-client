import _ from 'lodash';
import isHealthyCreep from './isHealthyCreep.js';



const StatsSpawnerQueue = {
    /**
     * @param {{ name: any; find: (arg0: number) => any; energyCapacityAvailable: any; }} room
     * @param {any[]} myCreeps
     * @param {number} sourceCount
     * @param {number} siteCount
     */
    buildQueues(room, myCreeps, sourceCount, siteCount) {
        const roomName = room.name;
        const flows = Memory.flows || {};
        const goals = (Memory.goalPopulace && Memory.goalPopulace[roomName]) || {};
        const hostiles = room.find(FIND_HOSTILE_CREEPS);

        const healthyCreeps = myCreeps.filter((c) => isHealthyCreep(c));
        const healthyByRole = _.countBy(healthyCreeps, (c) => c.memory.role);

        const productiveMiners = healthyCreeps.filter(
            (c) => c.memory.role === 'static_miner' && c.getActiveBodyparts(WORK) > 0
        ).length;

        const targetGuards = goals.guard !== undefined
            ? goals.guard
            : (hostiles.length > 0 ? Math.min(5, hostiles.length + 1) : 0);

        const targetHarvesters = goals.harvester !== undefined
            ? goals.harvester
            : ((healthyByRole.carrier || 0) === 0 ? 2 : 0);

        const sourceLimit = Math.max(0, Math.floor(Number(sourceCount) || 0));
        const requestedMinerCount = goals.static_miner === undefined
            ? sourceLimit
            : Number(goals.static_miner);
        const targetMinerCount = Math.max(
            0,
            Math.min(
                sourceLimit,
                Number.isFinite(requestedMinerCount)
                    ? Math.floor(requestedMinerCount)
                    : sourceLimit
            )
        );

        // @ts-ignore
        const targetCarriers = flows.carriers === false
            ? 0
            : (goals.carrier !== undefined
                ? goals.carrier
                : (productiveMiners > 0 ? sourceCount * 2 : 0));

        // @ts-ignore
        const targetUpgraders = flows.upgrading === false
            ? 0
            : (goals.upgrader !== undefined ? goals.upgrader : 1);

        // @ts-ignore
        const targetBuilders = flows.building === false
            ? 0
            : (goals.builder !== undefined
                ? goals.builder
                : (siteCount > 0 ? ((healthyByRole.carrier || 0) > 0 ? 1 : 2) : 0));

        // @ts-ignore
        const healthyAttackers = _.filter(Game.creeps, (c) => c.memory.role === 'attacker' && isHealthyCreep(c)).length;
        const targetAttackers = goals.attacker !== undefined
            ? goals.attacker
            : (Memory.attackRoom ? 3 : 0);

        // @ts-ignore
        const healthyConquerors = _.filter(Game.creeps, (c) => c.memory.role === 'conquer' && isHealthyCreep(c)).length;
        // @ts-ignore
        const targetRoomObj = Memory.conquerRoom ? Game.rooms[Memory.conquerRoom] : null;
        const targetHasSpawn = targetRoomObj && targetRoomObj.find(FIND_MY_SPAWNS).length > 0;
        const targetConquerors = goals.conquer !== undefined
            ? goals.conquer
            : (Memory.conquerRoom && !targetHasSpawn ? 2 : 0);

        const autoSpawnQueue = new Array(0);
        const maxCap = room.energyCapacityAvailable;

        if ((healthyByRole.guard || 0) < targetGuards) {
            const deficit = targetGuards - (healthyByRole.guard || 0);
            for (let i = 0; i < deficit; i++) {
                autoSpawnQueue.push({
                    priority: 1,
                    role: 'guard',
                    reason: hostiles.length > 0 ? `Hostile Intrusion (${hostiles.length})` : 'Defense Quota',
                    minEnergy: (healthyByRole.guard || 0) === 0 ? 130 : Math.min(maxCap, 550)
                });
            }
        }

        const needHarvesters = goals.harvester !== undefined
            ? (healthyByRole.harvester || 0) < targetHarvesters
            : ((healthyByRole.carrier || 0) === 0 && (healthyByRole.harvester || 0) < targetHarvesters);

        if (needHarvesters) {
            const deficit = targetHarvesters - (healthyByRole.harvester || 0);
            for (let i = 0; i < deficit; i++) {
                autoSpawnQueue.push({
                    priority: 2,
                    role: 'harvester',
                    reason: 'Backup Logistics / Carrier Failover',
                    minEnergy: 200
                });
            }
        }

        const needMoreMiners =
            // @ts-ignore
            flows.mining !== false &&
            productiveMiners < targetMinerCount;

        if (needMoreMiners) {
            const deficit = targetMinerCount - productiveMiners;
            for (let i = 0; i < deficit; i++) {
                autoSpawnQueue.push({
                    priority: 3,
                    role: 'static_miner',
                    reason: 'Source Extraction Deficit / Renewal',
                    minEnergy: Math.min(maxCap, 550)
                });
            }
        }

        if ((healthyByRole.carrier || 0) < targetCarriers) {
            const deficit = targetCarriers - (healthyByRole.carrier || 0);
            for (let i = 0; i < deficit; i++) {
                autoSpawnQueue.push({
                    priority: 4,
                    role: 'carrier',
                    reason: 'Logistics Bus Deficit / Renewal',
                    minEnergy: Math.min(maxCap, 600)
                });
            }
        }

        if ((healthyByRole.upgrader || 0) < targetUpgraders) {
            const deficit = targetUpgraders - (healthyByRole.upgrader || 0);
            for (let i = 0; i < deficit; i++) {
                autoSpawnQueue.push({
                    priority: 5,
                    role: 'upgrader',
                    reason: 'Controller RCL Demand',
                    minEnergy: maxCap
                });
            }
        }

        if ((healthyByRole.builder || 0) < targetBuilders && (goals.builder !== undefined || siteCount > 0)) {
            const deficit = targetBuilders - (healthyByRole.builder || 0);
            for (let i = 0; i < deficit; i++) {
                autoSpawnQueue.push({
                    priority: 6,
                    role: 'builder',
                    reason: siteCount > 0 ? `Construction (${siteCount} sites)` : 'Fortification / Repair',
                    minEnergy: maxCap
                });
            }
        }

        if (healthyAttackers < targetAttackers) {
            const deficit = targetAttackers - healthyAttackers;
            for (let i = 0; i < deficit; i++) {
                autoSpawnQueue.push({
                    priority: 7,
                    role: 'attacker',
                    reason: Memory.attackRoom ? `Offensive Strike (${Memory.attackRoom})` : 'Strike Squad Quota',
                    minEnergy: Math.min(maxCap, 550)
                });
            }
        }

        if (Memory.conquerRoom && !targetHasSpawn && healthyConquerors < targetConquerors && maxCap >= 850) {
            const deficit = targetConquerors - healthyConquerors;
            for (let i = 0; i < deficit; i++) {
                autoSpawnQueue.push({
                    priority: 8,
                    role: 'conquer',
                    reason: `Sector Expansion (${Memory.conquerRoom})`,
                    minEnergy: maxCap
                });
            }
        }

                // @ts-ignore
                const activeScouts = _.filter(Game.creeps, (c) => c.memory.role === 'scout').length;
        if (Array.isArray(Memory.scoutQueue) && Memory.scoutQueue.length > 0 && activeScouts === 0) {
            // @ts-ignore
            const nextScout = Memory.scoutQueue.at(0);
        const scoutLabel = typeof nextScout === 'string'
                ? nextScout
                : (nextScout && nextScout.roomName ? `${nextScout.roomName} (${nextScout.x || 25},${nextScout.y || 25})` : 'Sector');
            autoSpawnQueue.push({
                priority: 9,
                role: 'scout',
                reason: `Scout Neighbor (${scoutLabel})`,
                minEnergy: 50
            });
        }


        const manualSpawnQueue = Array.isArray(Memory.spawnQueue)
            ? Memory.spawnQueue
                .map((item, idx) => Object.assign({}, item, { queueIndex: idx }))
                .filter((item) => !item.roomName || item.roomName === roomName)
            : new Array(0);

        return {
            manualSpawnQueue,
            autoSpawnQueue
        };
    }
};
export default StatsSpawnerQueue;
module.exports = StatsSpawnerQueue;
