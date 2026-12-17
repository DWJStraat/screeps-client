const ActionRelay = {
    getNodeTag(obj) {
        if (!obj) return 'unknown';
        if (obj instanceof Creep) {
            return obj.memory && obj.memory.role ? obj.memory.role : 'creep';
        }
        if (obj.structureType) {
            if (obj.structureType === STRUCTURE_CONTAINER) {
                const isSource = obj.pos && obj.pos.findInRange(FIND_SOURCES, 2).length > 0;
                return isSource ? 'source_container' : 'buffer_container';
            }
            return obj.structureType; // spawn, extension, tower, storage, link, etc.
        }
        if (obj instanceof Source) return 'source';
        return 'drop';
    },

    recordTransferEvent(roomName, fromTag, toTag, amount = 0) {
        if (!Memory._tickTransfers) {
            Memory._tickTransfers = {};
        }
        if (!Memory._tickTransfers[roomName]) {
            Memory._tickTransfers[roomName] = [];
        }
        Memory._tickTransfers[roomName].push({
            from: fromTag,
            to: toTag,
            amount: amount
        });
    },

    run(creep, options = {}) {
        const {
            excludeRoles = new Set(['static_miner', 'carrier']),
            onlyOnReceiveOrGather = true,
            gatherFlag = 'harvest',
            prioritizeWorkers = true,
            lineColor = '#00ffff'
        } = options;

        const currentEnergy = creep.store[RESOURCE_ENERGY];
        const lastEnergy = creep.memory.lastEnergy !== undefined ? creep.memory.lastEnergy : currentEnergy;
        const receivedEnergy = currentEnergy > lastEnergy;

        if (currentEnergy === 0) {
            return false;
        }

        if (onlyOnReceiveOrGather && !receivedEnergy && creep.memory.flag !== gatherFlag) {
            return false;
        }

        const candidates = creep.pos.findInRange(FIND_MY_CREEPS, 1, {
            filter: (other) =>
                other.id !== creep.id &&
                !excludeRoles.has(other.memory.role) &&
                other.store.getCapacity(RESOURCE_ENERGY) > 0 &&
                other.store.getFreeCapacity(RESOURCE_ENERGY) > 0
        });

        if (candidates.length === 0) {
            return false;
        }

        const getRolePriority = (role) => {
            if (role === 'upgrader') return 0;
            if (role === 'builder') return 1;
            return 2;
        };

        candidates.sort((a, b) => {
            if (prioritizeWorkers) {
                const prioA = getRolePriority(a.memory.role);
                const prioB = getRolePriority(b.memory.role);
                if (prioA !== prioB) {
                    return prioA - prioB;
                }
            }

            const pctA = a.store[RESOURCE_ENERGY] / a.store.getCapacity(RESOURCE_ENERGY);
            const pctB = b.store[RESOURCE_ENERGY] / b.store.getCapacity(RESOURCE_ENERGY);
            return pctA - pctB;
        });

        const recipient = candidates.at(0);
        const transferred = Math.min(
            creep.store[RESOURCE_ENERGY],
            recipient.store.getFreeCapacity(RESOURCE_ENERGY)
        );
        const result = creep.transfer(recipient, RESOURCE_ENERGY);

        if (result === OK) {
            this.drawTransferLine(creep.pos, recipient.pos, lineColor);
            this.recordTransferEvent(
                creep.room.name,
                this.getNodeTag(creep),
                this.getNodeTag(recipient),
                transferred
            );
            return true;
        }

        return false;
    },

    transferWithTrace(creep, target, lineColor = '#00ff88') {
        if (!target) return ERR_INVALID_TARGET;
        const freeCap = target.store ? target.store.getFreeCapacity(RESOURCE_ENERGY) : 0;
        const transferred = Math.min(creep.store[RESOURCE_ENERGY], freeCap);
        const result = creep.transfer(target, RESOURCE_ENERGY);

        if (result === OK) {
            this.drawTransferLine(creep.pos, target.pos, lineColor);
            this.recordTransferEvent(
                creep.room.name,
                this.getNodeTag(creep),
                this.getNodeTag(target),
                transferred
            );
        }
        return result;
    },

    drawTransferLine(fromPos, toPos, color = '#00ffff', fromObj = null, toObj = null) {
        if (!fromPos || !toPos) return;

        // If called from withdraw/pickup (e.g. action.scavenge), log the P&ID transfer route too
        if (fromObj || toObj) {
            this.recordTransferEvent(
                fromPos.roomName,
                this.getNodeTag(fromObj),
                this.getNodeTag(toObj),
                0
            );
        }

        const visual = new RoomVisual(fromPos.roomName);

        if (fromPos.x === toPos.x && fromPos.y === toPos.y) {
            visual.poly([
                [fromPos.x - 0.18, fromPos.y - 0.1],
                [fromPos.x + 0.18, fromPos.y - 0.1],
                [fromPos.x, fromPos.y + 0.25]
            ], {
                fill: color,
                stroke: color,
                opacity: 0.9
            });
            return;
        }

        const dx = toPos.x - fromPos.x;
        const dy = toPos.y - fromPos.y;
        const length = Math.hypot(dx, dy);
        if (length === 0) return;

        const ux = dx / length;
        const uy = dy / length;
        const px = -uy;
        const py = ux;

        const tipX = toPos.x - ux * 0.22;
        const tipY = toPos.y - uy * 0.22;

        const headLength = 0.28;
        const headHalfWidth = 0.16;

        const baseX = tipX - ux * headLength;
        const baseY = tipY - uy * headLength;

        visual.line(fromPos.x, fromPos.y, baseX, baseY, {
            color: color,
            width: 0.14,
            opacity: 0.9
        });

        visual.poly([
            [tipX, tipY],
            [baseX + px * headHalfWidth, baseY + py * headHalfWidth],
            [baseX - px * headHalfWidth, baseY - py * headHalfWidth]
        ], {
            fill: color,
            stroke: color,
            opacity: 0.95
        });
    },

    recordEnergy(creep) {
        creep.memory.lastEnergy = creep.store[RESOURCE_ENERGY];
    }
};

module.exports = ActionRelay;
