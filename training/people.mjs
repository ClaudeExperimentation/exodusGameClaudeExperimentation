// Stand-in players, to train bots against and to check that fights are fair.
// They see late, aim badly and have habits, like the rest of us.
import { Battle, basePlayer, FLAT, STEP } from "../static/exodus/sim/battle.js";
import { RNG } from "../static/exodus/sim/rng.js";
import { add, cross, dist, dot, flat, len, mul, norm, sub, turn } from "../static/exodus/sim/vec.js";

export class Person {
  constructor(seed, skill = 0.5) { const r = this.r = new RNG(seed); this.skill = skill; this.range = r.range(9, 22); this.side = r.next() < 0.5 ? 1 : -1; this.swap = r.range(0.5, 2.4); this.hop = r.range(0, 0.5); this.dodge = r.range(0.15, 0.95) * (0.5 + skill); this.t = 0; this.next = 0; this.err = [0, 0, 0]; this.aim = [0, 0, 1]; this.jump = 0; }
  act(b) {
    const y = b.player, up = y.up; this.t += STEP; let best = null, m = 1e9; for (const f of b.foes) { const d = dist(f.p, y.p) + (f === this.last ? -4 : 0); if (d < m) { m = d; best = f; } } this.last = best; if (!best) return { move: [0, 0, 0], aim: this.aim };
    if (this.t > this.next) { this.next = this.t + this.swap * this.r.range(0.4, 1.5); if (this.r.next() < 0.62) this.side *= -1; if (this.r.next() < this.hop) this.jump = 0.35; const e = 0.085 - this.skill * 0.055; this.err = [this.r.gauss() * e, this.r.gauss() * e, this.r.gauss() * e]; }
    const at = b.chest(best), d = dist(at, y.p), want = norm(sub(add(at, best.v, d / y.speedShot * 0.8), add(b.chest(y), [0, 0, 0]))); this.aim = norm(add(add(this.aim, sub(want, this.aim), 0.06 + 0.07 * this.skill), this.err, 0.09)); const to = norm(flat(sub(best.p, y.p), up)), side = cross(to, up); let move = add(mul(side, this.side), to, d > this.range ? 0.8 : d < this.range * 0.5 ? -0.8 : 0), dash = false;
    for (const s of b.shots) if (s.team) { const q = sub(y.p, s.p), t = dot(q, s.v) / dot(s.v, s.v); if (t > 0.05 && t < 0.28 && len(add(q, s.v, -t)) < 1.6 && this.r.next() < this.dodge * 0.1) dash = true; } for (const f of b.foes) if (f.weapon === "blade" && f.shot && dist(f.p, y.p) < 7 && this.r.next() < this.dodge * 0.05) dash = true;
    this.jump -= STEP; return { move: norm(move), aim: this.aim, fire: d < 60 && dot(this.aim, want) > 0.98, dash, jump: this.jump > 0 };
  }
}
export function start(squad, seed, options = {}) { const b = new Battle(options.ground || FLAT, { seed, stats: { ...basePlayer(), ...options.stats }, net: options.net }), r = new RNG(seed), a = r.next() * 6.28; squad.forEach((s, k) => b.add(s, [Math.cos(a) * 20 + r.range(-6, 6), 0, Math.sin(a) * 20 + r.range(-6, 6)], { squad: 1, awake: true })); return b; }
