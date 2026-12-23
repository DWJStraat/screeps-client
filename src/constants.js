import harvester from './role/harvester.js';
import upgrader from './role/upgrader.js';
import builder from './role/builder.js';
import carrier from './role/carrier.js';
import inter_hauler from './role/inter_hauler.js';
import static_miner from './role/static_miner.js';
import mineral_miner from './role/mineral_miner.js';
import guard from './role/guard.js';
import conquer from './role/conquer.js';
import attacker from './role/attacker.js';
import hunter from './role/hunter.js';
import thief from './role/thief.js';
import tank from './role/tank.js';
import reserver from './role/reserver.js';
import scout from './role/scout.js';
import remote_miner from './role/remote_miner.js';
import remote_carrier from './role/remote_carrier.js';

const roles = {
  harvester,
  upgrader,
  builder,
  carrier,
  inter_hauler,
  static_miner,
  mineral_miner,
  guard,
  conquer,
  attacker,
  hunter,
  thief,
  tank,
  reserver,
  scout,
  remote_miner,
  remote_carrier
};

const TERMINAL_INTERVAL = 10;

// Energy thresholds (Storage + Terminal combined)
const ENERGY_LOW_THRESHOLD = 40000;      // Room requests energy below this
const ENERGY_DONOR_THRESHOLD = 120000;   // Room can send energy above this
const ENERGY_BUY_THRESHOLD = 20000;      // Buy from market if no donor room has surplus
const ENERGY_SELL_THRESHOLD = 350000;    // Sell surplus energy above this

// Mineral & market safeguards
const MINERAL_SURPLUS_THRESHOLD = 10000; // Keep 10k buffer, sell anything above
const MIN_TERMINAL_ENERGY = 5000;        // Always keep 5k energy in terminal for transfer fees
const MIN_CREDITS_TO_BUY = 50000;        // Never buy energy if total credits drop below 50k
const MAX_ENERGY_BUY_PRICE = 3.0;        // Max credits per unit willing to pay for energy
const MIN_BATCH_AMOUNT = 1000;           // Avoid tiny, high-overhead market deals


export default roles
