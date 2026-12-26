// The ground as the fight sees it: a round planet, and ruins you can bump into,
// hide behind and stand on.
import { RNG } from "./rng.js";
import { add, anySide, clamp, cross, dist, dot, len, mul, norm } from "./vec.js";

// A ruin is a list of pieces on level ground. Solid ones stop you.
// kind, x, y (its base), z, size, turn, and which way it leans.
export function layout(seed) {
  const r = new RNG(seed), out = [], put = (kind, x, z, size, turn = 0, o = {}) => out.push({ kind, x, z, y: 0, size, turn, solid: true, ...o }), round = (n, R, f, from = r.next() * 6.28) => { for (let k = 0; k < n; k++) { const a = from + k / n * 6.2832; f(Math.cos(a) * R, Math.sin(a) * R, -a, k); } };
  const type = r.pick(["ring", "hall", "gates", "towers", "steps"]), broken = () => r.range(0.35, 1);
  put("plate", 0, 0, [7, 0.5, 7]); put("altar", 0, 0, [2.2, 1.3, 2.2], 0, { y: 0.5 });
  if (type === "ring") { round(9, 13, (x, z, a, k) => { const h = 5.5 * (r.next() < 0.6 ? 1 : broken()); put("column", x, z, [1.5, h, 1.5], a); if (h > 5 && k % 2 === 0) put("slab", x, z, [2.6, 0.8, 2.6], a, { y: h, solid: false }); }); round(4, 20, (x, z, a) => put("wall", x, z, [1, r.range(1.4, 3), r.range(4, 7)], a)); }
  if (type === "hall") { const n = 4; for (const s of [-1, 1]) for (let k = 0; k < n; k++) { const h = 6 * (r.next() < 0.65 ? 1 : broken()); put("column", s * 8, (k - 1.5) * 7, [1.6, h, 1.6]); if (k && h > 5.5 && r.next() < 0.75) put("slab", s * 8, (k - 2) * 7, [1.5, 0.9, 7.5], 0, { y: 6, solid: false }); } put("wall", 0, -16, [r.range(8, 13), r.range(3, 6), 1.2]); put("wall", r.range(-7, 7), 17, [6, 1.6, 1.1]); }
  if (type === "gates") { round(4, 14, (x, z, a) => put("gate", x, z, [6, 6.5, 1.5], a + 1.5708, { solid: false })); round(4, 14, (x, z, a) => { for (const s of [-1, 1]) put("post", x + Math.sin(a) * 2.6 * s, z + Math.cos(a) * 2.6 * s, [1.1, 5.5, 1.1], a, { hidden: true }); }, out.at(-1) && Math.atan2(out.at(-4).z, out.at(-4).x)); round(5, 21, (x, z, a) => put("wall", x, z, [1.2, r.range(1.2, 2.6), r.range(3, 6)], a)); }
  if (type === "towers") { round(3, 15, (x, z, a, k) => { const h = r.range(8, 15); put("tower", x, z, [4.2, h, 4.2], a); }); round(5, 9.5, (x, z, a) => put("wall", x, z, [0.9, r.range(1, 1.8), 3], a)); }
  if (type === "steps") { put("plate", 0, 0, [11, 0.5, 11]); out[0].y = 0.5; out[1].y = 1; round(4, 12.5, (x, z, a, k) => { put("block", x, z, [4, 1.1, 4], a); put("block", x * 1.14, z * 1.14, [2.4, 2.4, 2.4], a); put("lamp", x * 1.14, z * 1.14, [0.8, 1.6, 0.8], a, { y: 2.4, solid: false }); }); }
  for (let k = 0; k < 9; k++) { const a = r.next() * 6.28, q = r.range(9, 25), s = r.range(0.7, 1.9); put(r.next() < 0.25 ? "drum" : "chunk", Math.cos(a) * q, Math.sin(a) * q, [s * r.range(1, 1.6), s, s], r.next() * 6.28, { solid: s > 1.1 }); }
  round(4, 24, (x, z, a) => put("lamp", x, z, [0.7, 2.6, 0.7], a)); return { type, pieces: out };
}

export class Place {
  constructor(planet) { this.planet = planet; this.gravity = planet.gravity; this.sites = new Map(); }
  open(q) { if (this.sites.has(q.id)) return this.sites.get(q.id); const s = anySide(q.d), t = cross(q.d, s), L = layout(q.seed), site = { q, s, t, base: this.planet.R + q.h, ...L, solids: L.pieces.filter((p) => p.solid).map((p) => ({ ...p, c: Math.cos(p.turn), n: Math.sin(p.turn), r: Math.hypot(p.size[0], p.size[2]) / 2, round: p.kind === "column" || p.kind === "altar" || p.kind === "lamp" || p.kind === "post" })) }; this.sites.set(q.id, site); return site; }
  close(id) { this.sites.delete(id); }
  // Where a spot on a ruin's floor plan is in the world.
  spot(site, x, z, y = 0) { return mul(norm(add(add(mul(site.q.d, site.base), site.s, x), site.t, z)), site.base + y); }
  local(site, p) { const l = len(p), k = site.base / l; return [dot(p, site.s) * k, l - site.base, dot(p, site.t) * k]; }
  up(p) { return norm(p); }
  each(p, r, f) { for (const site of this.sites.values()) { if (dot(p, site.q.d) < 0.99 * len(p)) continue; const [x, y, z] = this.local(site, p); if (Math.abs(x) > 32 || Math.abs(z) > 32) continue; for (const o of site.solids) { const dx = x - o.x, dz = z - o.z; if (dx * dx + dz * dz > (o.r + r) ** 2) continue; let a, b, w; if (o.round) { const l = Math.hypot(dx, dz) || 0.01, m = o.size[0] / 2; w = l - m; a = dx / l; b = dz / l; } else { const u = dx * o.c - dz * o.n, v = dx * o.n + dz * o.c, hx = o.size[0] / 2, hz = o.size[2] / 2, ax = Math.abs(u) - hx, az = Math.abs(v) - hz; let pu = 0, pv = 0; if (ax > az) { w = ax; pu = Math.sign(u) || 1; } else { w = az; pv = Math.sign(v) || 1; } a = pu * o.c + pv * o.n; b = -pu * o.n + pv * o.c; } f(o, w, a, b, y, site); } } }
  alt(p, o) { const l = len(p), d = mul(p, 1 / l); let f = this.planet.floor(d); if (o) this.each(p, 0, (q, w, a, b, y, site) => { if (w < 0.15 && y > q.y + q.size[1] - 0.7) f = Math.max(f, site.base + q.y + q.size[1]); }); return l - f; }
  wall(p) { let hit = false; this.each(p, 0, (q, w, a, b, y) => { if (w < 0 && y > q.y && y < q.y + q.size[1]) hit = true; }); return hit; }
  push(p, r) { this.each(p, r, (q, w, a, b, y, site) => { if (w < r && y < q.y + q.size[1] - 0.65 && y > q.y - 1.6) { const k = r - w; for (let j = 0; j < 3; j++) p[j] += (site.s[j] * a + site.t[j] * b) * k; } }); }
  burn(p, air) { return this.planet.lava && air < 0.4 && this.planet.wet(norm(p)); }
}
// Squads that wander the open ground. They are worked out, never stored.
export function patrols(planet) { const r = new RNG(planet.seed ^ 0x99), N = Math.round(planet.R * planet.R / 9500), out = []; for (let n = 0; n < N; n++) { const y = 1 - 2 * (n + 0.5) / N, q = Math.sqrt(1 - y * y), a = n * 2.39996 + 1, d = norm([Math.cos(a) * q + r.range(-0.07, 0.07), y, Math.sin(a) * q + r.range(-0.07, 0.07)]); if (r.next() < 0.6 && !planet.wet(d) && !planet.ruins.some((u) => dist(u.d, d) * planet.R < 85)) out.push({ id: planet.id + "p" + n, d, seed: (planet.seed + n * 7717) >>> 0 }); } return out; }
