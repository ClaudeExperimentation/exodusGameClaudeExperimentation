// Fitting. As in EVE, every module costs CPU and power grid, so a frame can't
// carry everything, and stacked bonuses of one kind fade off on EVE's curve.
import { baseStats, SPECIALS } from "../sim/data.js";

export const SLOTS = { core: 1, high: 2, mid: 2, low: 3 };
export const SLOT_NAMES = { core: "Weapon core", high: "High slots (abilities)", mid: "Mid slots (electronics)", low: "Low slots (structure)" };
const hi = (name, cpu, grid, price, text) => ({ slot: "high", name, cpu, grid, price, text });

export const MODULES = {
  kinetic: { slot: "core", name: "Kinetic Knuckles", cpu: 5, grid: 5, price: 40, text: "Kinetic strikes. Best against armor, poor against shields.", mod: { type: 2 } },
  thermal: { slot: "core", name: "Thermal Edge", cpu: 12, grid: 14, price: 140, text: "Thermal strikes. Even against every layer, with +5% damage.", mod: { type: 1, damage: 0.05 } },
  ion: { slot: "core", name: "Ion Contacts", cpu: 16, grid: 9, price: 140, text: "EM strikes. They tear shields apart and struggle against armor.", mod: { type: 0 } },

  lance: hi("Plasma Lance", 16, 18, 90, "A fast bolt across the arena."),
  emp: hi("EMP Burst", 22, 20, 160, "A radial pulse that drains capacitor and ruins shields."),
  well: hi("Gravity Well", 24, 16, 170, "Drags your opponent toward a point for over a second."),
  swarm: hi("Hornet Swarm", 18, 24, 170, "Three seeking missiles."),
  blink: hi("Frame Drag", 26, 12, 190, "Vanish and reappear behind your opponent."),
  repair: hi("Nanite Cloud", 18, 26, 180, "Rebuild 45% of your armor, if nobody interrupts."),
  ward: hi("Mirror Ward", 20, 18, 160, "A brief field that staggers attackers and reflects projectiles."),

  extender: { slot: "mid", name: "Shield Extender", cpu: 16, grid: 14, price: 110, text: "+28 shield.", mod: { shield: 28 } },
  recharger: { slot: "mid", name: "Capacitor Recharger", cpu: 18, grid: 8, price: 120, text: "Capacitor recharges 40% faster.", mod: { capTau: -0.29 } },
  reflex: { slot: "mid", name: "Reflex Buffer", cpu: 22, grid: 4, price: 130, text: "Widens the parry window from 7 frames to 11.", mod: { parry: 4 } },
  thrusters: { slot: "mid", name: "Vector Thrusters", cpu: 14, grid: 16, price: 120, text: "+13% speed and cheaper dashes.", mod: { speed: 0.13, dashCost: -5 } },
  hardener: { slot: "mid", name: "EM Hardener", cpu: 18, grid: 10, price: 120, text: "+35% EM and +20% thermal resistance on shields.", mod: { resist: { shield: [0.35, 0.2, 0] } } },
  governor: { slot: "mid", name: "Overdrive Governor", cpu: 20, grid: 12, price: 150, text: "Builds overdrive 50% faster.", mod: { overGain: 0.5 } },

  plating: { slot: "low", name: "Tungsten Plating", cpu: 6, grid: 22, price: 110, text: "+32 armor, −4% speed.", mod: { armor: 32, speed: -0.04 } },
  frame: { slot: "low", name: "Braced Frame", cpu: 8, grid: 16, price: 110, text: "+30 hull.", mod: { hull: 30 } },
  control: { slot: "low", name: "Damage Control", cpu: 22, grid: 8, price: 180, text: "+12% resistance to everything on every layer.", mod: { resist: { shield: [0.12, 0.12, 0.12], armor: [0.12, 0.12, 0.12], hull: [0.12, 0.12, 0.12] } } },
  servo: { slot: "low", name: "Servo Actuators", cpu: 14, grid: 18, price: 160, text: "+12% damage.", mod: { damage: 0.12 } },
  breaker: { slot: "low", name: "Breaker Weights", cpu: 10, grid: 18, price: 130, text: "+40% guard damage.", mod: { guardDamage: 0.4 } },
  leech: { slot: "low", name: "Leech Nanites", cpu: 18, grid: 14, price: 190, text: "12% of the damage you deal comes back as armor.", mod: { lifesteal: 0.12 } },
  spite: { slot: "low", name: "Spite Coils", cpu: 12, grid: 14, price: 140, text: "Return 18% of melee damage as heat.", mod: { thorns: 0.18 } },

  t_scout: { slot: "mid", name: "Scout's Reflex Arc", cpu: 12, grid: 4, trophy: true, text: "Parry window +3 frames and +8% speed.", mod: { parry: 3, speed: 0.08 } },
  t_sentinel: { slot: "low", name: "Sentinel's Loaded Dice", cpu: 12, grid: 10, trophy: true, text: "+10% damage, +25% overdrive gain.", mod: { damage: 0.1, overGain: 0.25 } },
  t_overseer: { slot: "mid", name: "Overseer's Index", cpu: 14, grid: 8, trophy: true, text: "Abilities cost 25% less capacitor.", mod: { specialCost: -0.25 } },
  t_arbiter: { slot: "low", name: "Arbiter's Scales", cpu: 14, grid: 12, trophy: true, text: "+14% to all resistances.", mod: { resist: { shield: [0.14, 0.14, 0.14], armor: [0.14, 0.14, 0.14], hull: [0.14, 0.14, 0.14] } } },
  t_revenant: { slot: "low", name: "Hands of 2,006", cpu: 14, grid: 16, trophy: true, text: "+16% damage, +20% guard damage.", mod: { damage: 0.16, guardDamage: 0.2 } },
  t_echo: { slot: "mid", name: "Shard of the Glass", cpu: 14, grid: 10, trophy: true, text: "+20 shield and a 30% faster capacitor.", mod: { shield: 20, capTau: -0.23 } }
};

export const START_FIT = { core: ["kinetic"], high: ["lance", null], mid: [null, null], low: [null, null, null] };
export const BASE_CPU = 90, BASE_GRID = 90;

// EVE's stacking penalty, exp(-(n / 2.67)^2) for the nth bonus of one kind.
export const stacking = (n) => Math.exp(-((n / 2.67) ** 2));

export function usage(fit) {
  let cpu = 0, grid = 0;
  for (const slot in fit) for (const id of fit[slot]) if (id) { cpu += MODULES[id].cpu; grid += MODULES[id].grid; }
  return { cpu, grid };
}

const FLAT = ["shield", "armor", "hull", "parry", "dashCost"], RATIO = ["damage", "speed", "capTau", "overGain", "guardDamage", "specialCost"], ADD = ["lifesteal", "thorns"];
export function fitStats(fit) {
  const s = baseStats(), bonus = {}, resist = {};
  for (const slot in fit) for (const id of fit[slot]) {
    if (!id) continue;
    const mod = MODULES[id].mod || {};
    if ("type" in mod) s.type = mod.type;
    for (const k of FLAT) if (mod[k]) s[k] += mod[k];
    for (const k of ADD) if (mod[k]) s[k] += mod[k];
    for (const k of RATIO) if (mod[k]) (bonus[k] ||= []).push(mod[k]);
    if (mod.resist) for (const layer in mod.resist) mod.resist[layer].forEach((v, t) => v && (resist[layer + t] ||= []).push(v));
  }
  for (const k in bonus) bonus[k].sort((a, b) => Math.abs(b) - Math.abs(a)).forEach((v, n) => { s[k] *= 1 + v * stacking(n); });
  for (const layer of ["shield", "armor", "hull"]) for (let t = 0; t < 3; t++)
    (resist[layer + t] || []).sort((a, b) => b - a).forEach((v, n) => { s.resist[layer][t] = 1 - (1 - s.resist[layer][t]) * (1 - v * stacking(n)); });
  s.sp1 = fit.high[0]; s.sp2 = fit.high[1];
  s.dashCost = Math.max(6, s.dashCost);
  return s;
}
export const specialInfo = (id) => ({ ...MODULES[id], ...SPECIALS[id] });
