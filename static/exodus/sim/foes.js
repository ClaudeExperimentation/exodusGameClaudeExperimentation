// Every bot is put together from a seed: a body, a way of moving, a weapon, a
// special part, a mind, and a temper that bends that mind.
import { RNG } from "./rng.js";

export const FRAMES = { // health, speed, size
  scamp:  { hp: 42, speed: 7.6, size: 0.75 }, trooper: { hp: 72, speed: 5.6, size: 1 }, brute: { hp: 160, speed: 3.9, size: 1.5 }, floater: { hp: 54, speed: 6.2, size: 0.95 }, crawler: { hp: 100, speed: 6, size: 1.2 }
};
export const LEGS = { scamp: ["android", "spider"], trooper: ["android", "biped", "spider"], brute: ["biped", "android"], floater: ["hover"], crawler: ["spider"] };
// wind: warning before a shot. rest: pause after. range: where it likes to be.
export const WEAPONS = {
  bolt:    { wind: 0.36, rest: 0.6, range: 17, speed: 38, dmg: 11, shots: 1 },
  burst:   { wind: 0.5, rest: 1.1, range: 19, speed: 38, dmg: 7, shots: 4, gap: 0.09, spread: 0.02 },
  scatter: { wind: 0.5, rest: 1.1, range: 9, speed: 32, dmg: 6, shots: 7, spread: 0.13 },
  mortar:  { wind: 0.7, rest: 1.6, range: 24, speed: 21, dmg: 24, shots: 1, arc: true, splash: 4 },
  sniper:  { wind: 1.25, rest: 2.4, range: 34, speed: 120, dmg: 24, shots: 1 },
  seeker:  { wind: 0.65, rest: 1.7, range: 21, speed: 14, dmg: 10, shots: 3, gap: 0.16, homing: 1.7, spread: 0.3 },
  blade:   { wind: 0.34, rest: 0.6, range: 2.6, dmg: 18, melee: true },
  // What living things use.
  bite:    { wind: 0.36, rest: 0.7, range: 2.5, dmg: 13, melee: true, alien: true },
  charge:  { wind: 0.75, rest: 1.7, range: 9, dmg: 22, melee: true, alien: true, rush: 24, long: 0.55, reach: 14 },
  spit:    { wind: 0.5, rest: 0.9, range: 15, speed: 27, dmg: 10, shots: 1, alien: true },
  quills:  { wind: 0.6, rest: 1.4, range: 11, speed: 31, dmg: 6, shots: 6, spread: 0.15, alien: true },
  lob:     { wind: 0.7, rest: 1.8, range: 20, speed: 19, dmg: 18, shots: 1, arc: true, splash: 3.4, alien: true }
};
const GUNS = Object.keys(WEAPONS).filter((k) => !WEAPONS[k].alien);
export const PARTS = { none: 5, shield: 2, medic: 1.1, splitter: 1.3, bomber: 1.2, jets: 2 };
// How tempers lean on advance, back off, go left, go right, shoot, lead the
// shot, guard, dash and leap.
export const TEMPERS = { bold: [1.8, 0.4, 0.8, 0.8, 1.3, 1.1, 0.5, 1.4, 1.2], careful: [0.7, 1.6, 1.2, 1.2, 0.9, 1.1, 1.8, 0.9, 0.7], tricky: [1, 0.9, 1.5, 1.5, 0.8, 1.3, 0.8, 1.7, 1.4], steady: [1, 0.8, 0.9, 0.9, 1.5, 1.5, 1, 0.6, 0.5] };
// The eye tells you what is thinking behind it.
export const MINDS = {
  rules:   { eye: 0xffb84a, name: "Follows rules" }, dice: { eye: 0x5fd0ff, name: "Rolls dice" }, memory: { eye: 0x6ff0a0, name: "Learns your habits" },
  judge:   { eye: 0xc08aff, name: "Solves the odds" }, learned: { eye: 0xff5a5a, name: "Taught itself" }
};
const NAME = ["Zip", "Bol", "Krag", "Tick", "Mo", "Vex", "Dro", "Pip", "Gron", "Sken", "Rusk", "Ob"], TAIL = ["-1", "-9", "bit", "tron", "ko", "ax", "o", "-77", "er", "ix"];

export function makeBot(seed, level = 0, { captain = false } = {}) {
  const r = new RNG(seed), frame = captain ? r.pick(["brute", "brute", "crawler"]) : Object.keys(FRAMES)[r.weighted([3, 4, 1 + level * 0.25, 2.2, 1.6])], F = FRAMES[frame];
  const legs = r.pick(LEGS[frame]), guns = GUNS, open = level < 1 ? [4, 2, 1.6, 0.7, 0.35, 0.5, 2.4] : [3, 2.6, 2.2, 1.6, 1.1, 1.6, 2.4], weapon = guns[r.weighted(open)], second = captain ? guns[r.weighted(open.map((w, k) => (guns[k] === weapon ? 0 : w)))] : null;
  const part = captain ? r.pick(["shield", "splitter", "jets"]) : Object.keys(PARTS)[r.weighted(Object.values(PARTS))], temper = r.pick(Object.keys(TEMPERS)), mind = Object.keys(MINDS)[r.weighted([Math.max(0.5, 3 - level * 0.7), 3, 0.8 + level * 0.3, 0.45 + level * 0.3, 0.3 + level * 0.3])];
  const size = F.size * r.range(0.9, 1.12) * (captain ? 1.45 : 1), grow = 1 + level * 0.16;
  return { seed, level, captain, frame, legs, weapon, second, part, temper, mind, name: r.pick(NAME) + r.pick(TAIL), size, hp: Math.round(F.hp * grow * r.range(0.88, 1.12) * (captain ? 2.5 : 1)), speed: F.speed * r.range(0.9, 1.1) * (captain ? 1.1 : 1) * (weapon === "blade" ? 1.55 : 1), damage: (0.82 + level * 0.045) * (captain ? 1.2 : 1), reaction: Math.max(0.24, 0.52 - level * 0.035), look: { shell: r.int(5), head: r.int(4), trim: r.int(4), horn: r.int(4), tone: r.next(), legs: r.int(3) } };
}
// A squad for a ruin or a patrol. Mixed roles make better company.
export function makeSquad(seed, level, { ruin = false } = {}) {
  const r = new RNG(seed), n = ruin ? Math.min(6, 2 + r.int(2) + Math.floor(level * 0.45)) : 1 + r.int(2 + Math.min(2, Math.floor(level / 2))), out = [];
  for (let k = 0; k < n; k++) { let b = null; for (let t = 0; t < 4; t++) { b = makeBot((seed + k * 7919 + t * 104729) >>> 0, level); if (out.filter((o) => o.weapon === b.weapon).length < 2) break; } out.push(b); }
  if (ruin && (level > 0 || r.next() < 0.35)) out.push(makeBot((seed ^ 0xabcdef) >>> 0, level, { captain: true })); return out;
}
