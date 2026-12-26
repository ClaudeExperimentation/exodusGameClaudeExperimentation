// Every enemy is generated. A foe's genome sets its body, what it has fitted,
// how it thinks and how it is likely to behave, all from one seed. The seven
// guardians keep their minds and their part in the story, and the rest of them
// is drawn again for each journey.
import { RNG } from "../sim/rng.js";
import { MODULES, fitStats } from "./modules.js";
import { ENEMIES, enemyStats } from "./enemies.js";

const FIRST = ["Patient", "Old", "Hollow", "Second", "Copper", "Limping", "Honest", "Unpaid", "Quiet", "Borrowed", "Late", "Left-Handed", "Sleepless", "Polite", "Burnt", "Thirteenth", "Humming", "Loyal", "Crooked", "Last"];
const LAST = ["Welder", "Ostler", "Deacon", "Porter", "Usher", "Ferryman", "Gleaner", "Sexton", "Cooper", "Bailiff", "Lamplighter", "Tinker", "Warden", "Piper", "Reeve", "Chandler", "Drover", "Clerk", "Mason", "Fuller"];
// Build: health, damage and speed factors, then the body it tends to have.
const BUILDS = {
  runner:  { hp: 0.8, dmg: 0.92, speed: 4.3, torso: ["ribs", "slab"], arms: ["blade", "claw"], legs: ["stilt", "biped"], scale: [0.9, 1.05] },
  bruiser: { hp: 1.12, dmg: 1.04, speed: 3, torso: ["box", "barrel"], arms: ["hammer", "claw"], legs: ["biped", "treads"], scale: [1.1, 1.35] },
  gunner:  { hp: 0.95, dmg: 0.95, speed: 3.4, torso: ["slab", "orb"], arms: ["cannon", "claw"], legs: ["hover", "biped"], scale: [0.95, 1.1] },
  bulwark: { hp: 1.3, dmg: 0.88, speed: 2.8, torso: ["barrel", "box"], arms: ["hammer", "drill"], legs: ["treads", "biped"], scale: [1.1, 1.3] },
  stalker: { hp: 0.9, dmg: 1.02, speed: 3.8, torso: ["ribs", "orb"], arms: ["blade", "drill"], legs: ["hover", "stilt"], scale: [1, 1.15] }
};
// How a temper leans on approach, light, heavy, block, retreat, grab and jump.
export const TEMPERS = {
  bold: { lean: [1.5, 1.3, 1.5, 0.6, 0.4, 0.9, 1.3], text: "rushes in" }, careful: { lean: [0.7, 0.9, 0.7, 1.8, 1.5, 0.9, 0.6], text: "waits for you to miss" },
  sly: { lean: [0.9, 1, 0.7, 1, 1.3, 1.9, 1.2], text: "likes to grab" }, grim: { lean: [1.1, 0.8, 1.8, 1, 0.5, 1, 0.5], text: "swings heavy" }
};
const MINDS = { rules: "Deterministic rules", dice: "Markov chain", memory: "Adaptive Markov chain", judge: "Regret-matching equilibrium", learned: "Reinforcement learning" };
export const MIND_EASE = { rules: 1, dice: 1.25, memory: 1.6, judge: 2.6, learned: 2.8 };
const PAINT = { plate: [0x59656c, 0xb98a2c, 0x37424a], ice: [0xa9c0cc, 0x3f6c86, 0x5d7583], garden: [0x4f6b3c, 0xb79a55, 0x3a4634], ember: [0x5a3428, 0xc9562a, 0x2f2825], glass: [0x9aa6bd, 0xd7c9a0, 0x4b5266], bone: [0xb5a892, 0x7a5a40, 0x4d4740] };
const HIGH = ["lance", "emp", "well", "swarm", "blink", "ward"], REST = ["extender", "recharger", "thrusters", "hardener", "governor", "plating", "frame", "control", "servo", "breaker", "leech", "spite"];

function face(r, build, biome, mind) {
  return { torso: r.pick(build.torso), arms: [r.pick(build.arms), r.pick(build.arms)], legs: r.pick(build.legs), head: r.pick(["box", "visor", "lamp", "lenses", "cowl", "none"]), back: r.pick(["tank", "spines", "aerial", "banner", "fan"]), paint: PAINT[biome] || PAINT.plate, scale: r.range(...build.scale), wide: r.range(0.88, 1.18), arm: r.range(0.36, 0.52), leg: r.range(0.42, 0.56), eye: mind === "learned" || mind === "judge" ? 0xb98cff : r.pick([0xff9a3c, 0xff5a48, 0x9fd67a, 0x7fb4ff]), seed: r.int(1e9) };
}
export function makeFoe(seed, level, difficulty, biome = "plate") {
  const r = new RNG(seed), key = r.pick(Object.keys(BUILDS)), build = BUILDS[key], temper = r.pick(Object.keys(TEMPERS));
  const mind = Object.keys(MINDS)[r.weighted([Math.max(0.2, 3 - level), 4, 0.6 + level * 0.5, Math.max(0, level - 2) * 0.45, Math.max(0, level - 2.5) * 0.45])];
  // What it carries comes from the same shelf as yours, so you can take it.
  const carried = []; if (level > 0.4 || key === "gunner") carried.push(r.pick(HIGH)); if (level > 3) carried.push(r.pick(HIGH.filter((x) => !carried.includes(x))));
  const extra = Math.min(3, Math.floor(level / 1.8 + r.next() * 0.9)); while (carried.length < extra + 1 && REST.length) { const m = r.pick(REST); if (!carried.includes(m)) carried.push(m); else break; }
  const high = carried.filter((m) => MODULES[m].slot === "high"), stats = fitStats({ core: [r.pick(["kinetic", "thermal", "ion"])], high: [high[0] || null, high[1] || null], mid: carried.filter((m) => MODULES[m].slot === "mid"), low: carried.filter((m) => MODULES[m].slot === "low") });
  const grow = Math.min(1.35, 0.6 + level * 0.075) * build.hp * difficulty.hp;
  for (const k of ["shield", "armor", "hull"]) stats[k] = Math.round(stats[k] * grow * r.range(0.85, 1.15));
  stats.damage *= Math.min(1.15, 0.74 + level * 0.045) * build.dmg * difficulty.enemy; stats.speed = build.speed * (stats.speed / 3.7);
  return { seed, level, id: "husk", name: `${r.pick(FIRST)} ${r.pick(LAST)}`, build: key, temper, mind, mindName: MINDS[mind], lean: TEMPERS[temper].lean, ease: MIND_EASE[mind], carried, stats, look: face(r, build, biome, mind), summary: `${MINDS[mind]}, ${TEMPERS[temper].text}`, scrip: Math.round(24 + level * 9 + r.range(0, 20)) };
}
export function makeGuardian(id, seed, difficulty) {
  const r = new RNG(seed ^ (Object.keys(ENEMIES).indexOf(id) + 1) * 7919), s = enemyStats(id, difficulty), temper = r.pick(Object.keys(TEMPERS)), keep = s.shield + s.armor + s.hull;
  for (const k of ["shield", "armor", "hull"]) s[k] *= r.range(0.75, 1.25); const t = keep / (s.shield + s.armor + s.hull); for (const k of ["shield", "armor", "hull"]) s[k] = Math.round(s[k] * t);
  s.speed *= r.range(0.94, 1.06); s.damage *= r.range(0.95, 1.05);
  if (id !== "scout") { s.type = r.int(3); s.sp1 = r.pick(HIGH); s.sp2 = s.sp2 ? r.pick(HIGH.filter((x) => x !== s.sp1)) : null; }
  const carried = [s.sp1, s.sp2].filter(Boolean);
  return { seed, id, guardian: true, temper, mindName: ENEMIES[id].mind, lean: TEMPERS[temper].lean.map((v) => 1 + (v - 1) * 0.5), carried, stats: s, look: { rig: r.int(1e9), eye: null }, epithet: `the ${r.pick(FIRST)}`, summary: `${ENEMIES[id].mind}, ${TEMPERS[temper].text}` };
}
