// Where plants and rocks grow. Each candidate has a rank, and grows only if
// nothing of higher rank is in its way, so no two ever overlap and the answer
// doesn't depend on which way you walked in.
import { RNG } from "./rng.js";
import { hash3, onFace, toFace } from "./universe.js";
import { add, cross, dist, dot, mul, norm } from "./vec.js";

// wide: how far it spreads. core: the part you bump into. tall: of that part.
// high: how far up it reaches.
export const FLORA = {
  round: { wide: 2.5, core: 0.34, tall: 3.4, tree: true }, pine: { wide: 1.7, core: 0.36, tall: 5, tree: true }, palm: { wide: 3.4, core: 0.3, tall: 4.6, tree: true }, dead: { wide: 1.9, core: 0.3, tall: 3, tree: true }, mushroom: { wide: 2.9, core: 0.5, tall: 3, tree: true }, cactus: { wide: 1.15, core: 0.4, tall: 2.4, tree: true },
  bush: { wide: 1.35, core: 0.75, tall: 0.8 }, coral: { wide: 1.6, core: 0.6, tall: 1.8 }, rock: { wide: 1.9, core: 1.15, tall: 1.3 }, spike: { wide: 1.8, core: 0.85, tall: 2.6 }, crystal: { wide: 2, core: 0.7, tall: 2 }, vent: { wide: 1.3, core: 1.05, tall: 1.1 }, arch: { wide: 5.8, core: 1.15, tall: 3, feet: 4.4 }
};
const CELL = 17, len3 = (a) => Math.sqrt(dot(a, a));
export class Flora {
  constructor(planet) { this.p = planet; this.kinds = [...new Set(planet.plants)].filter((k) => FLORA[k]); this.weights = this.kinds.map((k) => (k === "arch" ? 0.05 : planet.plants.filter((x) => x === k).length)); this.G = Math.round(planet.R * 1.571 / CELL); this.raw = new Map(); this.done = new Map(); this.felled = new Set(); this.scale = planet.quirk === "giant" ? 1.9 : 1; }
  at(d) { const q = toFace(d), G = this.G, c = (x) => Math.max(0, Math.min(G - 1, Math.floor((x + 1) / 2 * G))); return [q[0], c(q[1]), c(q[2])]; }
  spot(f, i, j) { return onFace(f, i / this.G * 2 - 1, j / this.G * 2 - 1); }
  id(f, i, j) { return f * 4e6 + i * 2000 + j; }
  // Squares around one, stepping over the cube's edges where needed.
  around(f, i, j, n, out = []) { const seen = new Set(); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) { let q = [f, i + a, j + b]; if (q[1] < 0 || q[2] < 0 || q[1] >= this.G || q[2] >= this.G) q = this.at(this.spot(f, i + a + 0.5, j + b + 0.5)); const id = this.id(...q); if (!seen.has(id)) { seen.add(id); out.push([q, id, a * a + b * b]); } } return out; }
  hopes(f, i, j) {
    const id = this.id(f, i, j); let c = this.raw.get(id); if (c) return c; c = []; const p = this.p, r = new RNG(hash3(f, i, j, p.seed)), wood = hash3(i >> 2, j >> 2, f, p.seed) % 100 / 100, n = Math.round((wood < 0.25 ? 1.5 : wood < 0.7 ? 4 : 9) * p.dense * (p.bare ? 0.4 : 1) / this.scale * r.range(0.6, 1.4));
    for (let k = 0; k < n; k++) { const d = this.spot(f, i + r.next(), j + r.next()), kind = this.kinds[r.weighted(this.weights)], F = FLORA[kind], size = r.range(0.72, 1.3) * this.scale, turn = r.next() * 6.28, look = r.int(4), rank = r.next(); c.push({ id: id * 32 + k, kind, d, size, turn, look, rank, wide: F.wide * size, core: F.core * size, tall: F.tall * size, tree: !!F.tree }); }
    if (this.raw.size > 6000) this.raw.clear(); this.raw.set(id, c); return c;
  }
  // What really stands in a square.
  square(f, i, j) {
    const id = this.id(f, i, j); let c = this.done.get(id); if (c) return c; const p = this.p, R = p.R, near = this.around(f, i, j, 1).flatMap(([q]) => this.hopes(...q)); c = [];
    for (const o of this.hopes(f, i, j)) {
      if (near.some((q) => q !== o && q.rank > o.rank && dist(q.d, o.d) * R < q.wide + o.wide)) continue; const h = p.height(o.d); if (p.seaR && R + h < p.seaR + 0.8) continue; if (p.ruins.some((q) => dot(q.d, o.d) > 0.995 && dist(q.d, o.d) * R < 33 + o.wide)) continue;
      const s = norm(cross([0.31, 0.9, 0.21], o.d)), t = cross(o.d, s), e = 1.5 / R, slope = Math.max(Math.abs(p.height(norm(add(o.d, s, e))) - h), Math.abs(p.height(norm(add(o.d, t, e))) - h)) / 1.5; if (slope > (o.tree ? 0.75 : 0.95)) continue;
      o.h = h - Math.min(0.5, slope * Math.max(0.25, o.core)) - 0.05; o.at = mul(o.d, R + o.h); o.s = s; c.push(o);
    } if (this.done.size > 6000) { this.done.clear(); this.solid = null; } this.done.set(id, c); return c;
  }
  // The solid things that could touch a point, as upright cylinders.
  solids(p) { const q = this.at(norm(p)), id = this.id(...q); this.solid ||= new Map(); let l = this.solid.get(id); if (!l) { l = []; for (const [k] of this.around(...q, 1)) for (const o of this.square(...k)) if (o.core) { const F = FLORA[o.kind]; if (F.feet) { const t = cross(o.d, o.s), x = add(mul(o.s, Math.cos(o.turn)), t, Math.sin(o.turn)); for (const e of [-1, 1]) l.push({ o, at: add(o.at, x, e * F.feet * o.size), r: o.core, tall: o.tall }); } else l.push({ o, at: o.at, r: o.core, tall: o.tall }); } this.solid.set(id, l); } return l; }
  touch(p, r, f) { const up = norm(p); for (const o of this.solids(p)) { if (this.felled.has(o.o.id)) continue; const q = [p[0] - o.at[0], p[1] - o.at[1], p[2] - o.at[2]], h = dot(q, up); if (h > o.tall || h < -1.8) continue; const x = add(q, up, -h), l = Math.sqrt(dot(x, x)) || 0.01; if (l < o.r + r) f(o, l - o.r, mul(x, 1 / l), h); } }
  // Is this point among the leaves of a tree?
  canopy(p) { const up = norm(p); for (const s of this.solids(p)) { const o = s.o; if (!o.tree || this.felled.has(o.id)) continue; const q = [p[0] - o.at[0], p[1] - o.at[1], p[2] - o.at[2]], h = dot(q, up); if (h > o.tall * 0.6 && h < o.tall * 1.9 && dot(q, q) - h * h < (o.wide * 0.72) ** 2) return true; } return false; }
  // Nothing grows where the ship stands.
  clear(p, r) { for (const o of this.within(p, r + 4)) if (dist(o.at, p) < r + Math.max(o.core, o.wide * 0.7)) this.felled.add(o.id); }
  // The highest thing in the way of something flying over.
  top(p, r) { let h = 0; for (const o of this.within(p, r)) h = Math.max(h, len3(o.at) + o.tall * (o.tree ? 1.5 : 1)); return h; }
  within(p, r) { const out = []; for (const [k] of this.around(...this.at(norm(p)), Math.ceil(r / CELL))) for (const o of this.square(...k)) if (!this.felled.has(o.id) && dist(o.at, p) < r + o.core) out.push(o); return out; }
}
