// Frame data and tuning. All durations are in 60 Hz frames.
export const FPS = 60, DT = 1 / 60;
export const ARENA = 8, BODY = 1.3;

export const IN = {
  LEFT: 1, RIGHT: 2, UP: 4, BLOCK: 8, LIGHT: 16, HEAVY: 32, GRAB: 64,
  DASH: 128, SP1: 256, SP2: 512, OVER: 1024
};

// Damage types, in the order used by every resist table.
export const TYPES = ["em", "thermal", "kinetic"];
export const BASE_RESIST = {
  shield: [0, 0.2, 0.4],
  armor: [0.45, 0.2, 0],
  hull: [0.1, 0.1, 0.1]
};

// su/ac/rc: startup, active, recovery.  gd: guard damage.  hs/bs: hit/block stun.
export const MOVES = {
  L1:    { su: 5,  ac: 3, rc: 10, range: 1.85, dmg: 5,  gd: 7,  hs: 18, bs: 11, kb: 2.2, stop: 4, next: "L2" },
  L2:    { su: 6,  ac: 3, rc: 12, range: 1.95, dmg: 6,  gd: 8,  hs: 19, bs: 12, kb: 2.6, stop: 5, next: "L3" },
  L3:    { su: 8,  ac: 3, rc: 20, range: 2.15, dmg: 9,  gd: 13, hs: 26, bs: 13, kb: 8,   stop: 8, down: true },
  H:     { su: 19, ac: 4, rc: 23, range: 2.4,  dmg: 18, gd: 36, hs: 28, bs: 17, kb: 7,   stop: 10, heavy: true },
  R:     { su: 6,  ac: 7, rc: 25, range: 2.0,  dmg: 11, gd: 14, hs: 40, bs: 12, kb: 1.8, stop: 9, launch: 8.8, antiair: true },
  A:     { su: 6,  ac: 7, rc: 8,  range: 1.6,  dmg: 7,  gd: 10, hs: 21, bs: 13, kb: 3,   stop: 5, air: true },
  AH:    { su: 10, ac: 8, rc: 10, range: 1.75, dmg: 12, gd: 22, hs: 26, bs: 15, kb: 4,   stop: 8, air: true, down: true, heavy: true },
  G:     { su: 6,  ac: 3, rc: 26, range: 1.75, dmg: 15, gd: 0,  hs: 0,  bs: 0,  kb: 7,   stop: 12, grab: true },
  lance: { su: 14, ac: 1, rc: 18, special: true },
  emp:   { su: 16, ac: 4, rc: 20, special: true, range: 3.2, dmg: 9, gd: 26, hs: 26, bs: 15, kb: 5, stop: 8, radial: true, type: 0 },
  well:  { su: 12, ac: 1, rc: 14, special: true },
  swarm: { su: 12, ac: 1, rc: 18, special: true },
  blink: { su: 7,  ac: 1, rc: 5,  special: true },
  repair:{ su: 34, ac: 1, rc: 10, special: true },
  ward:  { su: 3,  ac: 44, rc: 9, special: true }
};

export const SPECIALS = {
  lance:  { cost: 28, cd: 80 },
  emp:    { cost: 34, cd: 170 },
  well:   { cost: 26, cd: 220 },
  swarm:  { cost: 34, cd: 200 },
  blink:  { cost: 26, cd: 130 },
  repair: { cost: 42, cd: 320 },
  ward:   { cost: 26, cd: 210 }
};

export const DASH_COST = 16, DASH_FRAMES = 15, PARRY_WINDOW = 7, OVERDRIVE_FRAMES = 360;

export function baseStats() {
  return {
    shield: 40, armor: 50, hull: 60, cap: 100, capTau: 18, guard: 100,
    speed: 3.7, damage: 1, type: 2,
    resist: { shield: [...BASE_RESIST.shield], armor: [...BASE_RESIST.armor], hull: [...BASE_RESIST.hull] },
    shieldRegen: 7, shieldDelay: 170, parry: PARRY_WINDOW, overGain: 1,
    guardDamage: 1, lifesteal: 0, thorns: 0, dashCost: DASH_COST, specialCost: 1,
    sp1: null, sp2: null
  };
}
