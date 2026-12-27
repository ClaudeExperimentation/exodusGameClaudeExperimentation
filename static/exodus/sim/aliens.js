// Living things. Each planet with life has its own few species, worked out
// from its seed: gentle grazers that run from you, and hunters that don't.
// They fight with the same rules and minds as bots.
import { hash3 } from "./universe.js";
import { RNG } from "./rng.js";
import { MINDS, TEMPERS } from "./foes.js";
import { cross, dist, dot, mul, norm } from "./vec.js";

// How a body is built. wide: how much room it needs for its size.
export const PLANS = {
  beast: { legs: 4, wide: 0.8, hp: 78, speed: 6.6, size: 1.15 }, strider: { legs: 2, wide: 0.6, hp: 58, speed: 7.6, size: 1.1 }, crawler: { legs: 6, wide: 0.85, hp: 88, speed: 5.8, size: 1.05 }, slug: { legs: 0, wide: 0.75, hp: 110, speed: 4.2, size: 1.1 }, floater: { legs: 0, wide: 0.65, hp: 50, speed: 5.6, size: 1, lift: true }
};
const A = ["Gor", "Ulu", "Skri", "Mur", "Thra", "Ibi", "Oon", "Vel", "Kri", "Dra", "Hum", "Zil"], B = ["lak", "bex", "mog", "dil", "sna", "pod", "ruk", "wen", "tik", "loom"];
export function species(planet) {
  if (planet.life) return planet.life; if (!planet.living) return (planet.life = []); const r = new RNG(planet.seed ^ 0xa11e), out = [], plans = Object.keys(PLANS), colors = [planet.leaf[0], planet.leaf[1], planet.leaf[2], planet.accent, planet.ground[4]];
  for (let k = 0; k < 4; k++) { const calm = k === 0, plan = calm ? r.pick(["beast", "strider", "crawler", "floater"]) : plans[r.weighted(plans.map((p) => (out.some((s) => s.plan === p) ? 0.25 : 1)))], skin = r.pick(colors), belly = r.pick(colors.filter((c) => c !== skin)); const arms = plan === "floater" || plan === "slug" ? ["spit", "lob", "quills"] : k === 1 ? ["bite", "charge"] : ["bite", "charge", "spit", "quills", "lob"];
    out.push({ seed: r.int(1e9), plan, calm, name: r.pick(A) + r.pick(B), weapon: r.pick(arms), other: r.pick(["spit", "quills", "lob"]), size: calm ? r.range(0.7, 1.7) : r.range(0.8, 1.25), skin, belly, glow: planet.accent, neck: r.range(0, 1) ** 1.6, eyes: 1 + r.int(5), horn: r.int(5), back: r.int(5), tail: r.range(0.3, 1), spots: r.next() < 0.5, fat: r.range(0.8, 1.2) }); }
  return (planet.life = out);
}
export function makeAlien(sp, seed, level = 0, { queen = false } = {}) {
  const r = new RNG(seed), P = PLANS[sp.plan], size = P.size * sp.size * r.range(0.88, 1.12) * (queen ? 1.8 : 1), grow = 1 + level * 0.16, minds = Object.keys(MINDS);
  return { seed, level, captain: queen, alien: sp, calm: sp.calm, frame: "alien", legs: P.lift ? "hover" : sp.plan, weapon: sp.weapon, second: queen ? (sp.other === sp.weapon ? "bite" : sp.other) : null, part: "none", temper: r.pick(Object.keys(TEMPERS)), mind: minds[r.weighted([2.4, 3, 1 + level * 0.3, 0.4 + level * 0.2, 0.25 + level * 0.25])], name: sp.name + (queen ? " queen" : ""), size, wide: P.wide,
    hp: Math.round(P.hp * grow * size ** 0.8 * r.range(0.9, 1.1) * (queen ? 2 : 1) * (sp.calm ? 0.6 : 1)), speed: P.speed * r.range(0.92, 1.1) * (sp.weapon === "bite" ? 1.35 : 1), damage: (0.8 + level * 0.045) * (queen ? 1.2 : 1), reaction: Math.max(0.26, 0.55 - level * 0.035), look: { tone: r.next() } };
}
// Hunters for a nest or a pack. A nest is larger and may have a queen.
export function makePack(planet, seed, { nest = false } = {}) {
  const r = new RNG(seed), level = planet.level, kinds = species(planet).slice(1), n = nest ? Math.min(7, 3 + r.int(2) + Math.floor(level * 0.45)) : 2 + r.int(2 + Math.min(2, Math.floor(level / 2))), main = r.pick(kinds), out = []; for (let k = 0; k < n; k++) out.push(makeAlien(nest && k % 3 === 2 ? r.pick(kinds) : main, (seed + k * 7919) >>> 0, level)); if (nest && (level > 0 || r.next() < 0.35)) out.push(makeAlien(main, (seed ^ 0xabcdef) >>> 0, level, { queen: true })); return out;
}
// Herds of grazers on the open ground.
export function herds(planet) {
  const out = []; if (!planet.living) return out; const N = Math.round(planet.R * planet.R / (planet.quirk === "wild" ? 8000 : 16000)); for (let n = 0; n < N; n++) { const r = new RNG(hash3(n, 3, 17, planet.seed)), y = 1 - 2 * (n + r.next()) / N, q = Math.sqrt(1 - y * y), a = n * 2.39996 + 4 + r.range(-0.2, 0.2), d = norm([Math.cos(a) * q, y, Math.sin(a) * q]); if (planet.wet(d) || planet.ruins.some((u) => dist(u.d, d) * planet.R < 60)) continue; out.push({ id: planet.id + "h" + n, d, seed: r.int(1e9), n: 3 + r.int(4) }); } return out;
}
