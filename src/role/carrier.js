import { transferWithTrace } from '../action/relay';
import { get } from '../room/cache';
import { withdrawResource } from '../action/withdraw'; // Update path to match your folder structure

const TERMINAL_MIN_ENERGY = 2000;
const DEFAULT_TERMINAL_ENERGY_TARGET = 50000;
const DEFAULT_STORAGE_ENERGY_TARGET = 500000;

let cachedTick = -1;
let roomTopologyCache = {};

function getRoomTopology(room) {
    if (Game.time !== cachedTick) {
        cachedTick = Game.time;
        roomTopologyCache = {};
    }
    if (roomTopologyCache[room.name]) {
        return roomTopologyCache[room.name];
    }

    const myStructures = get(room, FIND_MY_STRUCTURES);
    const allStructures = get(room, FIND_STRUCTURES);
    const sources = get(room, FIND_SOURCES);

    const sourceAdjacentIds = new Set();
    const isNearSource = (pos) => sources.some((src) => pos.inRangeTo(src, 2));

    const receiverLinks = [];
    const towers = [];
    const spawnsAndExtensions = [];
    const labs = [];
    let factory = null;
    const nonSourceContainers = [];

    for (const s of allStructures) {
        const nearSrc = isNearSource(s.pos);
        if (nearSrc) {
            sourceAdjacentIds.add(s.id);
        }

        switch (s.structureType) {
            case STRUCTURE_LINK:
                if (!nearSrc) receiverLinks.push(s);
                break;
            case STRUCTURE_TOWER:
                if (s.my) towers.push(s);
                break;
            case STRUCTURE_SPAWN:
            case STRUCTURE_EXTENSION:
                if (s.my) spawnsAndExtensions.push(s);
                break;
            case STRUCTURE_LAB:
                if (s.my) labs.push(s);
                break;
            case STRUCTURE_FACTORY:
                if (s.my) factory = s;
                break;
            case STRUCTURE_CONTAINER:
                if (!nearSrc) nonSourceContainers.push(s);
                break;
        }
    }

    const topology = {
        myStructures,
        allStructures,
        sources,
        sourceAdjacentIds,
        isNearSource,
        receiverLinks,
        anyLinkHasEnergy: receiverLinks.some((l) => (l.store[RESOURCE_ENERGY] || 0) > 0),
        towers,
        spawnsAndExtensions,
        labs,
        factory,
        nonSourceContainers
    };

    roomTopologyCache[room.name] = topology;
    return topology;
}

function getEnergyRatio(obj) {
    if (!obj || !obj.store) return 1;
    const cap = obj.store.getCapacity(RESOURCE_ENERGY);
    if (!cap || cap <= 0) return 1;
    return (obj.store[RESOURCE_ENERGY] || 0) / cap;
}

function getAvailableResources(obj) {
    if (!obj) return 0;
    if (obj instanceof Resource) return obj.amount || 0;
    return obj.store ? obj.store.getUsedCapacity() : 0;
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
        delete creep.memory.withdrawTargetId;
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
        const carriedNonEnergy = totalCarried > carriedEnergy
            ? Object.keys(creep.store).find((r) => r !== RESOURCE_ENERGY && creep.store[r] > 0)
            : null;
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
            delete creep.memory.withdrawTargetId;
        }

        const room = creep.room;
        const topo = getRoomTopology(room);
        const myCreeps = get(room, FIND_MY_CREEPS);
        const hostiles = get(room, FIND_HOSTILE_CREEPS);

        // @ts-ignore
        const terminalMin = typeof flows.terminalMinEnergy === 'number' ? flows.terminalMinEnergy : TERMINAL_MIN_ENERGY;
        // @ts-ignore
        const terminalTarget = typeof flows.terminalEnergyTarget === 'number' ? flows.terminalEnergyTarget : DEFAULT_TERMINAL_ENERGY_TARGET;
        // @ts-ignore
        const storageTarget = typeof flows.storageEnergyTarget === 'number' ? flows.storageEnergyTarget : DEFAULT_STORAGE_ENERGY_TARGET;

        const terminal = room.terminal;
        const storage = room.storage;
        const storageEnergy = storage ? (storage.store[RESOURCE_ENERGY] || 0) : 0;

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
            ? topo.towers.filter(
                (s) =>
                    s.store.getFreeCapacity(RESOURCE_ENERGY) > 0 &&
                    getEnergyRatio(s) < towerUrgentThreshold
            )
            : [];

        if (!creep.memory.delivering && carriedEnergy > 0 && (needyTowers.length > 0 || terminalNeedsMinEnergy)) {
            creep.memory.delivering = true;
            delete creep.memory.pickupTargetId;
            delete creep.memory.withdrawTargetId;
        }

        // ============================================================
        // PHASE 1: DELIVER IN STRICT PRIORITY TIERS
        // ============================================================
        if (creep.memory.delivering) {
            if (carriedNonEnergy) {
                const hub = (storage && storage.store.getFreeCapacity() > 0)
                    ? storage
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
                const isSourceContainer = topo.sourceAdjacentIds.has(target.id);
                const isAllowedLink =
                    // @ts-ignore
                    target.structureType === STRUCTURE_LINK &&
                    !creep.memory.loadedFromLink &&
                    storageEnergy > storageTarget;

                if (
                    targetFree === 0 ||
                    // @ts-ignore
                    (target.structureType === STRUCTURE_LINK && !isAllowedLink) ||
                    (creep.memory.loadedFromLink && isSourceContainer) ||
                    (needyTowers.length > 0 && target.structureType !== STRUCTURE_TOWER)
                ) {
                    target = null;
                    delete creep.memory.deliveryTargetId;
                }
            }

            // Tier 1: Towers
            if (!target && needyTowers.length > 0) {
                needyTowers.sort((a, b) => {
                    const ratioDiff = getEnergyRatio(a) - getEnergyRatio(b);
                    if (Math.abs(ratioDiff) > 0.05) return ratioDiff;
                    return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
                });
                target = needyTowers.at(0);
            }

            // Tier 2: Terminal minimum reserve
            if (!target && terminalNeedsMinEnergy) {
                target = terminal;
            }

            // Tier 3: Spawns & Extensions
            if (!target) {
                const spawnExt = topo.spawnsAndExtensions.filter(
                    (s) => s.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                );
                if (spawnExt.length > 0) {
                    target = creep.pos.findClosestByRange(spawnExt) || spawnExt.at(0);
                }
            }

            // Tier 3.5: Labs & Factory
            // @ts-ignore
            if (!target && flows.labs !== false && topo.labs.length > 0) {
                target = topo.labs.find((l) => getEnergyRatio(l) < 0.8) || null;
            }
            // @ts-ignore
            if (!target && flows.factory !== false && topo.factory) {
                // @ts-ignore
                const factoryTarget = typeof flows.factoryEnergyTarget === 'number' ? flows.factoryEnergyTarget : 5000;
                if (
                    (topo.factory.store[RESOURCE_ENERGY] || 0) < factoryTarget &&
                    topo.factory.store.getFreeCapacity(RESOURCE_ENERGY) > 0
                ) {
                    target = topo.factory;
                }
            }

            // Tier 4: Workers, Non-Source Containers, Tower Top-off, Storage/Terminal
            if (!target) {
                const primaryCandidates = [];
                const topoffCandidates = [];

                // @ts-ignore
                const allowUpgrading = flows.upgrading !== false;
                // @ts-ignore
                const allowBuilding = flows.building !== false;

                for (const c of myCreeps) {
                    if (c.store.getFreeCapacity(RESOURCE_ENERGY) === 0) continue;
                    if (
                        (allowUpgrading && c.memory.role === 'upgrader') ||
                        (allowBuilding && c.memory.role === 'builder')
                    ) {
                        if (getEnergyRatio(c) < 0.85) {
                            primaryCandidates.push(c);
                        } else {
                            topoffCandidates.push(c);
                        }
                    }
                }

                for (const s of topo.nonSourceContainers) {
                    if (s.store.getFreeCapacity(RESOURCE_ENERGY) === 0) continue;
                    const isControllerCont = room.controller && s.pos.inRangeTo(room.controller, 3);
                    if (isControllerCont && !allowUpgrading) continue;

                    if (getEnergyRatio(s) < 0.85) {
                        primaryCandidates.push(s);
                    } else {
                        topoffCandidates.push(s);
                    }
                }

                if (allowTowers) {
                    for (const s of topo.towers) {
                        if (s.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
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
                        if (Math.abs(ratioDiff) > 0.02) return ratioDiff;
                        return creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
                    });
                    target = pool.at(0);
                } else if (
                    !creep.memory.loadedFromLink &&
                    storageEnergy > storageTarget &&
                    topo.receiverLinks.length > 0
                ) {
                    target = topo.receiverLinks.find((l) => l.store.getFreeCapacity(RESOURCE_ENERGY) >= 400) || null;
                }

                if (!target) {
                    if (storage && storage.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
                        target = storage;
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
        // PHASE 2: LOOT GRAVES/DROPS & WITHDRAW VIA SHARED MODULE
        // ============================================================
        let pickup = creep.memory.pickupTargetId ? Game.getObjectById(creep.memory.pickupTargetId) : null;
        if (pickup && getAvailableResources(pickup) === 0) {
            pickup = null;
            delete creep.memory.pickupTargetId;
        }

        // 1. Tombstones & Ruins (handled locally since withdrawResource only checks FIND_STRUCTURES)
        if (!pickup && !creep.memory.withdrawTargetId) {
            const graves = [
                ...get(room, FIND_TOMBSTONES).filter((t) => t.store.getUsedCapacity() > 0),
                ...get(room, FIND_RUINS).filter((r) => r.store.getUsedCapacity() > 0)
            ];
            if (graves.length > 0) {
                pickup = creep.pos.findClosestByRange(graves) || graves.at(0);
            }
        }

        // 2. Dropped energy (and minerals if hub space exists)
        if (!pickup && !creep.memory.withdrawTargetId) {
            const hasHubSpace = Boolean(
                (storage && storage.store.getFreeCapacity() > 0) ||
                (terminal && terminal.my && terminal.store.getFreeCapacity() > 0)
            );
            const drops = get(room, FIND_DROPPED_RESOURCES).filter(
                (r) =>
                    (r.resourceType === RESOURCE_ENERGY || hasHubSpace) &&
                    r.amount >= 15 &&
                    (!topo.anyLinkHasEnergy || !topo.isNearSource(r.pos))
            );
            if (drops.length > 0) {
                drops.sort((a, b) => b.amount - a.amount);
                pickup = drops.at(0);
            }
        }

        if (pickup) {
            creep.memory.pickupTargetId = pickup.id;
            let res;
            if (pickup instanceof Resource) {
                res = creep.pickup(pickup);
            } else {
                const resourceType = (pickup.store[RESOURCE_ENERGY] || 0) > 0
                    ? RESOURCE_ENERGY
                    : Object.keys(pickup.store).find((k) => pickup.store[k] > 0);
                res = resourceType ? creep.withdraw(pickup, resourceType) : ERR_NOT_ENOUGH_RESOURCES;
            }

            if (res === ERR_NOT_IN_RANGE) {
                smartMove(creep, pickup, '#00e5ff');
            } else {
                delete creep.memory.pickupTargetId;
            }
            return;
        }

        // 3. Delegate all structure withdrawals (links, containers, storage, terminal) to withdrawResource
        const withdrawStatus = withdrawResource(creep, RESOURCE_ENERGY, {
            allowPartial: true,
            minAmountRatio: (needyTowers.length > 0 || terminalNeedsMinEnergy) ? 0 : 0.25,
            excludeSourceContainers: topo.anyLinkHasEnergy,
            customMove: (c, t) => smartMove(c, t, '#00e5ff')
        });

        // If nothing left to withdraw and we are already holding energy, switch to delivery
        if (withdrawStatus === false && totalCarried > 0) {
            creep.memory.delivering = true;
        }
    }
};

export default roleCarrier;
