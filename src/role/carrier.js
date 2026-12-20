import { transferWithTrace } from '../action/relay';
import { get } from '../room/cache';

const TERMINAL_MIN_ENERGY = 2000;
const DEFAULT_TERMINAL_ENERGY_TARGET = 50000;

function getEnergyRatio(obj) {
    if (!obj || !obj.store) return 1;
    const cap = obj.store.getCapacity(RESOURCE_ENERGY);
    if (!cap || cap <= 0) return 1;
    return (obj.store[RESOURCE_ENERGY] || 0) / cap;
}

function getAvailableResources(obj) {
    if (!obj) return 0;
    if (obj instanceof Resource) {
        return obj.amount || 0;
    }
    return obj.store ? obj.store.getUsedCapacity() : 0;
}

function isSourceLink(structure, sources) {
    return (
        structure.structureType === STRUCTURE_LINK &&
        sources.some((src) => structure.pos.inRangeTo(src, 2))
    );
}

function smartMove(creep, target, strokeColor) {
    const posKey = `${creep.pos.x},${creep.pos.y}`;
    if (creep.memory.lastPos === posKey && creep.fatigue === 0) {
        creep.memory.stuckTicks = (creep.memory.stuckTicks || 0) + 1;
    } else {
        creep.memory.stuckTicks = 0;
    }
    creep.memory.lastPos = posKey;

    const isStuck = (creep.memory.stuckTicks || 0) >= 3;
    if (isStuck) {
        delete creep.memory.deliveryTargetId;
        delete creep.memory.pickupTargetId;
    }

    creep.moveTo(target, {
        visualizePathStyle: { stroke: strokeColor },
        reusePath: isStuck ? 0 : 6,
        ignoreCreeps: !isStuck,
        maxRooms: 1
    });
}

const roleCarrier = {
    run: function(creep) {
        const assignedRoom = creep.memory.targetRoom || creep.memory.homeRoom;
        if (assignedRoom && creep.room.name !== assignedRoom) {
            creep.moveTo(new RoomPosition(25, 25, assignedRoom), { range: 20, reusePath: 8 });
            return;
        }
        if (creep.memory.targetRoom && creep.room.name === creep.memory.targetRoom) {
            delete creep.memory.targetRoom;
        }

        const flows = Memory.flows || {};
        // @ts-ignore
        if (flows.carriers === false) {
            return;
        }

        const totalCarried = creep.store.getUsedCapacity();
        const carriedEnergy = creep.store[RESOURCE_ENERGY] || 0;
        const carriedNonEnergy = Object.keys(creep.store).find((r) => r !== RESOURCE_ENERGY && creep.store[r] > 0);
        const freeCap = creep.store.getFreeCapacity();

        if (totalCarried === 0) {
            delete creep.memory.loadedFromLink;
        }
        if (creep.memory.delivering && totalCarried === 0) {
            creep.memory.delivering = false;
            delete creep.memory.deliveryTargetId;
        }
        if (!creep.memory.delivering && freeCap === 0) {
            creep.memory.delivering = true;
            delete creep.memory.pickupTargetId;
        }

        const room = creep.room;
        const myStructures = get(room, FIND_MY_STRUCTURES);
        const allStructures = get(room, FIND_STRUCTURES);
        const myCreeps = get(room, FIND_MY_CREEPS);
        const hostiles = get(room, FIND_HOSTILE_CREEPS);
        const sources = get(room, FIND_SOURCES);

        // Alliance requirement: Terminal must always hold at least 2,000 energy
        // @ts-ignore
        const terminalMin = typeof flows.terminalMinEnergy === 'number'
            ? flows.terminalMinEnergy
            : TERMINAL_MIN_ENERGY;
        // @ts-ignore
        const terminalTarget = typeof flows.terminalEnergyTarget === 'number'
            ? flows.terminalEnergyTarget
            : DEFAULT_TERMINAL_ENERGY_TARGET;
        const terminal = room.terminal;
        const terminalNeedsMinEnergy = Boolean(
            terminal &&
            terminal.my &&
            (terminal.store[RESOURCE_ENERGY] || 0) < terminalMin &&
            terminal.store.getFreeCapacity(RESOURCE_ENERGY) > 0
        );

        // @ts-ignore
        const allowTowers = flows.towers !== false || hostiles.length > 0;
        const towerUrgentThreshold = hostiles.length > 0 ? 1.0 : 0.95;

        const needyTowers = allowTowers
            ? myStructures.filter(
                (s) =>
                    s.structureType === STRUCTURE_TOWER &&
                    s.store.getFreeCapacity(RESOURCE_ENERGY) > 0 &&
                    getEnergyRatio(s) < towerUrgentThreshold
            )
            : [];

        // Immediately switch to delivery if carrying energy and a tower or Terminal minimum needs refill
        if (!creep.memory.delivering && carriedEnergy > 0 && (needyTowers.length > 0 || terminalNeedsMinEnergy)) {
            creep.memory.delivering = true;
            delete creep.memory.pickupTargetId;
        }

        // ============================================================
        // PHASE 1: DELIVER IN STRICT PRIORITY TIERS
        // ============================================================
        if (creep.memory.delivering) {
            // Deposit any looted minerals/compounds from graves into Storage or Terminal first
            if (carriedNonEnergy) {
                const hub = (room.storage && room.storage.store.getFreeCapacity() > 0)
                    ? room.storage
                    : (terminal && terminal.my && terminal.store.getFreeCapacity() > 0)
                    ? terminal
                    : null;

                if (hub) {
                    if (creep.transfer(hub, carriedNonEnergy) === ERR_NOT_IN_RANGE) {
                        smartMove(creep, hub, '#00e676');
                    }
                } else {
                    creep.drop(carriedNonEnergy);
                }
                return;
            }

            let target = creep.memory.deliveryTargetId ? Game.getObjectById(creep.memory.deliveryTargetId) : null;
            if (target) {
                // @ts-ignore
                const targetFree = target.store ? target.store.getFreeCapacity(RESOURCE_ENERGY) : 0;
                // @ts-ignore
                const isSourceStorage = target.structureType === STRUCTURE_CONTAINER &&
                    // @ts-ignore
                    sources.some((source) => target.pos.inRangeTo(source, 2));
                if (
                    targetFree === 0 ||
                    // @ts-ignore
                    target.structureType === STRUCTURE_LINK ||
                    (creep.memory.loadedFromLink && isSourceStorage) ||
                    (needyTowers.length > 0 && target.structureType !== STRUCTURE_TOWER)
                ) {
                    target = null;
                    delete creep.memory.deliveryTargetId;
                }
            }

            // Tier 1: Towers below 95% (or 100% during combat) — highest priority
            if (!target && needyTowers.length > 0) {
                needyTowers.sort((a, b) => {
                    const ratioDiff = getEnergyRatio(a) - getEnergyRatio(b);
                    if (Math.abs(ratioDiff) > 0.05) return ratioDiff;
                    return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
                });
                target = needyTowers.at(0);
            }

            // Tier 2: Alliance minimum reserve (< 2,000 energy) in Terminal
            if (!target && terminalNeedsMinEnergy) {
                target = terminal;
            }

            // Tier 3: Spawns & Extensions
            if (!target) {
                const spawnExt = myStructures.filter(
                    (s) =>
                        (s.structureType === STRUCTURE_SPAWN || s.structureType === STRUCTURE_EXTENSION) &&
                        s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                );
                if (spawnExt.length > 0) {
                    target = creep.pos.findClosestByRange(spawnExt) || spawnExt.at(0);
                }
            }

            // Tier 4: Upgraders, Builders, Non-Source Containers, and Tower 95%->100% top-off
            if (!target) {
                const primaryCandidates = [];
                const topoffCandidates = [];

                // @ts-ignore
                if (flows.upgrading !== false) {
                    for (const c of myCreeps) {
                        if (c.memory.role === 'upgrader' && c.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                            if (getEnergyRatio(c) < 0.85) {
                                primaryCandidates.push(c);
                            } else {
                                topoffCandidates.push(c);
                            }
                        }
                    }

                    if (room.controller) {
                        for (const s of allStructures) {
                            const isSourceStorage = s.structureType === STRUCTURE_CONTAINER &&
                                sources.some((source) => s.pos.inRangeTo(source, 2));
                            if (
                                s.structureType === STRUCTURE_CONTAINER &&
                                (!creep.memory.loadedFromLink || !isSourceStorage) &&
                                s.pos.inRangeTo(room.controller, 3) &&
                                s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                            ) {
                                if (getEnergyRatio(s) < 0.85) {
                                    primaryCandidates.push(s);
                                } else {
                                    topoffCandidates.push(s);
                                }
                            }
                        }
                    }
                }

                // @ts-ignore
                if (flows.building !== false) {
                    for (const c of myCreeps) {
                        if (c.memory.role === 'builder' && c.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                            if (getEnergyRatio(c) < 0.85) {
                                primaryCandidates.push(c);
                            } else {
                                topoffCandidates.push(c);
                            }
                        }
                    }
                }

                for (const s of allStructures) {
                    if (
                        s.structureType === STRUCTURE_CONTAINER &&
                        s.store.getFreeCapacity(RESOURCE_ENERGY) > 0 &&
                        !sources.some((src) => s.pos.inRangeTo(src, 2))
                    ) {
                        if (getEnergyRatio(s) < 0.85) {
                            primaryCandidates.push(s);
                        } else {
                            topoffCandidates.push(s);
                        }
                    }
                }

                if (allowTowers) {
                    for (const s of myStructures) {
                        if (
                            s.structureType === STRUCTURE_TOWER &&
                            s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                        ) {
                            topoffCandidates.push(s);
                        }
                    }
                }

                // @ts-ignore
                const allowTerminal = flows.terminal !== false;
                const canUseTerminal = Boolean(
                    allowTerminal &&
                    terminal &&
                    terminal.my &&
                    terminal.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                );
                const terminalEnergy = canUseTerminal ? (terminal.store[RESOURCE_ENERGY] || 0) : 0;

                const pool = primaryCandidates.length > 0 ? primaryCandidates : topoffCandidates;
                if (pool.length > 0) {
                    pool.sort((a, b) => {
                        const ratioDiff = getEnergyRatio(a) - getEnergyRatio(b);
                        if (Math.abs(ratioDiff) > 0.02) {
                            return ratioDiff;
                        }
                        return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
                    });
                    target = pool.at(0);
                } else if (room.storage && room.storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                    target = room.storage;
                } else if (canUseTerminal && terminalEnergy < terminalTarget) {
                    target = terminal;
                } else {
                    const harvesters = myCreeps.filter(
                        (c) => c.memory.role === 'harvester' && c.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                    );
                    if (harvesters.length > 0) {
                        harvesters.sort((a, b) => getEnergyRatio(a) - getEnergyRatio(b));
                        target = harvesters.at(0);
                    }
                }
            }

            if (target) {
                creep.memory.deliveryTargetId = target.id;
                // @ts-ignore
                const res = transferWithTrace(creep, target, '#00e676');
                if (res === ERR_NOT_IN_RANGE) {
                    smartMove(creep, target, '#00e676');
                } else {
                    delete creep.memory.deliveryTargetId;
                }
            } else if (freeCap > 0) {
                creep.memory.delivering = false;
            }
            return;
        }

        // ============================================================
        // PHASE 2: GATHER ENERGY & LOOT GRAVES (TOMBSTONES / RUINS)
        // ============================================================
        const allLinks = allStructures.filter((s) => s.structureType === STRUCTURE_LINK);
        const anyLinkHasEnergy = allLinks.some((s) => (s.store[RESOURCE_ENERGY] || 0) > 0);

        let pickup = creep.memory.pickupTargetId ? Game.getObjectById(creep.memory.pickupTargetId) : null;
        if (
            pickup &&
            (getAvailableResources(pickup) === 0 ||
                isSourceLink(pickup, sources) ||
                (anyLinkHasEnergy &&
                    pickup.structureType !== STRUCTURE_LINK &&
                    !(pickup instanceof Tombstone) &&
                    !(pickup instanceof Ruin) &&
                    sources.some((src) => pickup.pos.inRangeTo(src, 2))))
        ) {
            pickup = null;
            delete creep.memory.pickupTargetId;
        }

        // 1. Receiver links
        const receiverLinks = allLinks.filter(
            (s) =>
                (s.store[RESOURCE_ENERGY] || 0) > 0 &&
                !isSourceLink(s, sources)
        );
        const nearestReceiverLink = creep.pos.findClosestByRange(receiverLinks);
        if (nearestReceiverLink) {
            pickup = nearestReceiverLink;
            creep.memory.loadedFromLink = true;
        }

        // 2. Tombstones & Ruins (loot before they decay)
        if (!pickup) {
            const graves = [
                ...get(room, FIND_TOMBSTONES).filter((t) => t.store.getUsedCapacity() > 0),
                ...get(room, FIND_RUINS).filter((r) => r.store.getUsedCapacity() > 0)
            ];
            if (graves.length > 0) {
                pickup = creep.pos.findClosestByRange(graves) || graves.at(0);
            }
        }

        // 3. Fast hub pull from Storage when Towers or Terminal minimum need urgent refill
        if (!pickup && (needyTowers.length > 0 || terminalNeedsMinEnergy) && room.storage && (room.storage.store[RESOURCE_ENERGY] || 0) > 0) {
            pickup = room.storage;
        }

        // 4. Source containers (only if no link has energy)
        if (!pickup && !anyLinkHasEnergy) {
            const sourceContainers = allStructures.filter(
                (s) =>
                    s.structureType === STRUCTURE_CONTAINER &&
                    (s.store[RESOURCE_ENERGY] || 0) > 0 &&
                    sources.some((src) => s.pos.inRangeTo(src, 2))
            );

            if (sourceContainers.length > 0) {
                sourceContainers.sort((a, b) => {
                    const diff = (b.store[RESOURCE_ENERGY] || 0) - (a.store[RESOURCE_ENERGY] || 0);
                    if (diff !== 0) return diff;
                    return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
                });
                pickup = sourceContainers.at(0);
            }
        }

        // 5. Buffer containers & non-mine drops
        if (!pickup) {
            const fallbackPool = [];

            for (const s of allStructures) {
                if (
                    s.structureType === STRUCTURE_CONTAINER &&
                    (s.store[RESOURCE_ENERGY] || 0) > 0 &&
                    (!room.controller || !s.pos.inRangeTo(room.controller, 3)) &&
                    (!anyLinkHasEnergy || !sources.some((src) => s.pos.inRangeTo(src, 2)))
                ) {
                    fallbackPool.push(s);
                }
            }

            const drops = get(room, FIND_DROPPED_RESOURCES);
            for (const r of drops) {
                if (
                    r.amount >= 15 &&
                    (!anyLinkHasEnergy || !sources.some((src) => r.pos.inRangeTo(src, 2)))
                ) {
                    fallbackPool.push(r);
                }
            }

            if (fallbackPool.length > 0) {
                fallbackPool.sort((a, b) => {
                    const diff = getAvailableResources(b) - getAvailableResources(a);
                    if (diff !== 0) return diff;
                    return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
                });
                pickup = fallbackPool.at(0);
            }
        }

        // 6. General Storage withdrawal for spawns/extensions/workers
        if (!pickup && room.storage && (room.storage.store[RESOURCE_ENERGY] || 0) > 0) {
            const consumerNeedsEnergy =
                needyTowers.length > 0 ||
                terminalNeedsMinEnergy ||
                room.energyAvailable < room.energyCapacityAvailable ||
                myCreeps.some(
                    (c) => (c.memory.role === 'upgrader' || c.memory.role === 'builder') && getEnergyRatio(c) < 0.85
                );
            if (consumerNeedsEnergy) {
                pickup = room.storage;
            }
        }

        // 7. Last-resort container pull for urgent tower or Terminal minimum refill
        if (!pickup && (needyTowers.length > 0 || terminalNeedsMinEnergy)) {
            const anyContainer = allStructures.find(
                (s) => s.structureType === STRUCTURE_CONTAINER && (s.store[RESOURCE_ENERGY] || 0) > 0
            );
            if (anyContainer) {
                pickup = anyContainer;
            }
        }

        if (pickup) {
            creep.memory.pickupTargetId = pickup.id;
            let res;
            if (pickup instanceof Resource) {
                res = creep.pickup(pickup);
            } else if (pickup instanceof Tombstone || pickup instanceof Ruin) {
                const resourceType = (pickup.store[RESOURCE_ENERGY] || 0) > 0
                    ? RESOURCE_ENERGY
                    : Object.keys(pickup.store).find((k) => pickup.store[k] > 0);
                res = resourceType ? creep.withdraw(pickup, resourceType) : ERR_NOT_ENOUGH_RESOURCES;
            } else {
                res = creep.withdraw(pickup, RESOURCE_ENERGY);
            }

            if (res === ERR_NOT_IN_RANGE) {
                smartMove(creep, pickup, '#00e5ff');
            } else {
                delete creep.memory.pickupTargetId;
            }
        } else if (totalCarried > 0) {
            creep.memory.delivering = true;
        }
    }
};

export default roleCarrier;
