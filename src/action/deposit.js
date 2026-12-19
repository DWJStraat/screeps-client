import path from './laypath';
import traffic from './../room/traffic';
import relay from './relay';

const TERMINAL_MIN_ENERGY = 2000;
const DEFAULT_TERMINAL_ENERGY_TARGET = 50000;

const ActionDeposit = {
    run(creep, makepath = true) {
        if (creep == null) {
            return false;
        }
        // @ts-ignore
        if (creep.store.getUsedCapacity() === 0) {
            return false;
        }

        const flows = Memory.flows || {};
        // @ts-ignore
        const allowTowers = flows.towers !== false;
        // @ts-ignore
        const allowTerminal = flows.terminal !== false;
        // @ts-ignore
        const terminalMin = typeof flows.terminalMinEnergy === 'number'
            ? flows.terminalMinEnergy
            : TERMINAL_MIN_ENERGY;
        // @ts-ignore
        const terminalTarget = typeof flows.terminalEnergyTarget === 'number'
            ? flows.terminalEnergyTarget
            : DEFAULT_TERMINAL_ENERGY_TARGET;

        // Pick the first non-energy resource if carrying any, otherwise RESOURCE_ENERGY
        // @ts-ignore
        const resourceType = Object.keys(creep.store).find((r) => r !== RESOURCE_ENERGY) || RESOURCE_ENERGY;

        // @ts-ignore
        const terminal = creep.room.terminal;
        // @ts-ignore
        const storage = creep.room.storage;

        let target = null;

        if (resourceType !== RESOURCE_ENERGY) {
            // Non-energy materials: deposit unlimited amounts into Terminal first, fallback to Storage
            if (
                allowTerminal &&
                terminal &&
                terminal.my &&
                terminal.store.getFreeCapacity(resourceType) > 0
            ) {
                target = terminal;
            } else if (storage && storage.store.getFreeCapacity(resourceType) > 0) {
                target = storage;
            }
        } else {
            const canUseTerminal = Boolean(
                allowTerminal &&
                terminal &&
                terminal.my &&
                terminal.store.getFreeCapacity(RESOURCE_ENERGY) > 0
            );
            const terminalEnergy = canUseTerminal ? (terminal.store[RESOURCE_ENERGY] || 0) : 0;

            // 1. High Priority: Spawns, Extensions, Towers
            // @ts-ignore
            target = creep.pos.findClosestByPath(FIND_STRUCTURES, {
                filter: (/** @type {{ structureType: string; store: { getFreeCapacity: (arg0: string) => number; }; }} */ s) =>
                    (s.structureType === STRUCTURE_EXTENSION ||
                     s.structureType === STRUCTURE_SPAWN ||
                     (allowTowers && s.structureType === STRUCTURE_TOWER)) &&
                    s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
            });

            // 2. High Priority: Terminal minimum reserve (< 2,000 energy)
            if (!target && canUseTerminal && terminalEnergy < terminalMin) {
                target = terminal;
            }

            // 3. Normal Priority: Room Storage
            if (!target && storage && storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                target = storage;
            }

            // 4. Low Priority: Top off Terminal up to target reserve (50,000) once Storage is full/missing
            if (!target && canUseTerminal && terminalEnergy < terminalTarget) {
                target = terminal;
            }
        }

        if (!target) {
            return false;
        }

        if (makepath) {
            // @ts-ignore
            path.run(creep, target);
        }

        const result = this.transferResource(creep, target, resourceType, '#ffff00');
        if (result === ERR_NOT_IN_RANGE) {
            creep.moveTo(target, {
                visualizePathStyle: { stroke: '#ffffff' },
                reusePath: 3,
                costCallback: traffic.avoidMiningSpotsCostCallback
            });
        }

        return true;
    },

    /**
     * Transfers any resource type while preserving ActionRelay trace visuals & P&ID logs.
     * @param {Creep} creep
     * @param {Structure} target
     * @param {ResourceConstant} resourceType
     * @param {string} lineColor
     */
    transferResource(creep, target, resourceType, lineColor = '#ffff00') {
        if (resourceType === RESOURCE_ENERGY) {
            return relay.transferWithTrace(creep, target, lineColor);
        }

        // @ts-ignore
        const freeCap = target.store ? target.store.getFreeCapacity(resourceType) : 0;
        // @ts-ignore
        const transferred = Math.min(creep.store[resourceType] || 0, freeCap);
        const result = creep.transfer(target, resourceType);

        if (result === OK) {
            relay.drawTransferLine(creep.pos, target.pos, lineColor);
            relay.recordTransferEvent(
                creep.room.name,
                relay.getNodeTag(creep),
                relay.getNodeTag(target),
                transferred
            );
        }
        return result;
    }
};
export default ActionDeposit;
module.exports = ActionDeposit;
