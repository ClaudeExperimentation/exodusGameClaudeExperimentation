// The ground as the fight sees it: a round planet, and ruins you can bump into,
// hide behind and stand on.
import { Flora } from "./flora.js";
import { RNG } from "./rng.js";
import { add, anySide, clamp, cross, dist, dot, len, mul, norm } from "./vec.js";

// A site is a list of pieces on level ground. Solid ones stop you.
// kind, x, y (its base), z, size and turn. `loose` holds the things you can
// knock about. Nothing is put where it would cut into something else.
const corners = (p) => { const c = Math.cos(p.turn), s = Math.sin(p.turn), a = p.size[0] / 2, b = p.size[2] / 2; return [[a, b], [a, -b], [-a, -b], [-a, b]].map(([u, v]) => [p.x + u * c + v * s, p.z - u * s + v * c]); };
export function clash(a, b, gap = 0) { // do two pieces overlap by more than `gap`?
  if (a.y + a.size[1] <= b.y + 0.02 || b.y + b.size[1] <= a.y + 0.02) return false; const A = corners(a), B = corners(b); for (const t of [a.turn, a.turn + Math.PI / 2, b.turn, b.turn + Math.PI / 2]) { const x = Math.cos(t), z = -Math.sin(t), f = (l) => { const v = l.map((q) => q[0] * x + q[1] * z); return [Math.min(...v), Math.max(...v)]; }, [p, q] = f(A), [r, s] = f(B); if (q <= r - gap || s <= p - gap) return false; } return true;
}
export function layout(seed, nest = false) {
  const r = new RNG(seed), out = [], loose = [], put = (kind, x, z, size, turn = 0, o = {}) => { const p = { kind, x, z, y: 0, size, turn, solid: true, ...o }; if (!o.must && out.some((q) => q.kind !== "plate" && clash(p, q, 0.15))) return null; delete p.must; out.push(p); return p; }, must = { must: true };
  const round = (n, R, f, from = r.next() * 6.28) => { for (let k = 0; k < n; k++) { const a = from + k / n * 6.2832; f(Math.cos(a) * R, Math.sin(a) * R, -a, k); } }, broken = () => r.range(0.35, 1);
  const type = nest ? "nest" : r.pick(["ring", "hall", "gates", "towers", "steps", "temple", "temple"]);
  if (nest) { put("mound", 0, 0, [5.5, 0.6, 5.5], 0, must); put("altar", 0, 0, [1.8, 0.9, 1.8], 0, { y: 0.6, hidden: true, ...must }); round(5 + r.int(3), 11, (x, z, a) => { const h = r.range(3.5, 8); put("horn", x * r.range(0.9, 1.15), z * r.range(0.9, 1.15), [1.9, h, 1.9], a); }); round(9, 17, (x, z, a) => put("egg", x * r.range(0.75, 1.1), z * r.range(0.75, 1.1), [1.5, 1.9, 1.5], a)); round(4, 23, (x, z, a) => put("horn", x, z, [1.4, r.range(2, 4), 1.4], a)); }
  else {
    const wide = type === "steps" ? 11 : 7; if (type === "steps") put("plate", 0, 0, [11, 0.5, 11], 0, must); const base = type === "steps" ? 0.5 : 0; put("plate", 0, 0, [7, 0.5, 7], 0, { y: base, ...must }); put("altar", 0, 0, [2.2, 1.3, 2.2], 0, { y: base + 0.5, ...must }); for (const s of [-1, 1]) put("console", s * 2.7, -2.7, [0.8, 1.6, 0.6], s * 0.5, { y: base + 0.5, ...must });
    if (type === "ring") { round(9, 13, (x, z, a, k) => { const h = 5.5 * (r.next() < 0.6 ? 1 : broken()); if (put("column", x, z, [1.5, h, 1.5], a) && h > 5 && k % 2 === 0) put("slab", x, z, [2.6, 0.8, 2.6], a, { y: h }); }); round(4, 20, (x, z, a) => put("wall", x, z, [1, r.range(1.4, 3), r.range(4, 7)], a)); }
    if (type === "hall") { for (const s of [-1, 1]) { const h = [0, 1, 2, 3].map(() => 6 * (r.next() < 0.65 ? 1 : broken())); h.forEach((q, k) => put("column", s * 8, (k - 1.5) * 7, [1.6, q, 1.6])); for (let k = 1; k < 4; k++) if (h[k] > 5.9 && h[k - 1] > 5.9) put("slab", s * 8, (k - 2) * 7, [1.5, 0.9, 6.9], 0, { y: 6 }); } put("wall", 0, -16, [r.range(8, 13), r.range(3, 6), 1.2]); put("wall", r.range(-7, 7), 17, [6, 1.6, 1.1]); }
    if (type === "gates") round(4, 14, (x, z, a) => { const t = a + Math.PI / 2; for (const s of [-1, 1]) put("post", x + Math.cos(t) * 2.6 * s, z - Math.sin(t) * 2.6 * s, [1.2, 5.5, 1.5], t); put("slab", x, z, [6.8, 1, 1.75], t, { y: 5.5 }); }), round(5, 21, (x, z, a) => put("wall", x, z, [1.2, r.range(1.2, 2.6), r.range(3, 6)], a));
    if (type === "towers") { round(3, 15, (x, z, a) => put("tower", x, z, [4.2, r.range(8, 15), 4.2], a)); round(5, 9.5, (x, z, a) => put("wall", x, z, [0.9, r.range(1, 1.8), 3], a)); }
    if (type === "steps") round(4, 12.5, (x, z, a) => { put("block", x, z, [4, 1.1, 4], a); put("block", x * 1.27, z * 1.27, [2.6, 2.4, 2.6], a); put("lamp", x * 1.27, z * 1.27, [0.8, 1.6, 0.8], a, { y: 2.4, solid: false }); });
    if (type === "temple") { // a roofed hall with a door on two sides and a yard of low walls
      const W = 18, D = 22, H = 6, t = 1.1; for (const s of [-1, 1]) { put("wall", s * W / 2, 0, [t, H, D], 0, { flat: true, ...must }); for (const e of [-1, 1]) put("wall", e * (W / 4 + 1.15), s * (D / 2 + t / 2 + 0.02), [W / 2 - 2.3 + t, H, t], 0, { flat: true, ...must }); } const hole = r.int(3); for (let k = 0; k < 3; k++) if (k !== hole) put("slab", 0, (k - 1) * 7.8, [W + 2.2, 0.8, 7.7], 0, { y: H, ...must }); for (const x of [-1, 1]) for (const z of [-1, 1]) put("column", x * 5.6, z * 6.4, [1.3, H - 0.02, 1.3], 0, must); round(5, 20, (x, z, a) => put("wall", x, z, [1, r.range(1.2, 2.2), r.range(3, 5)], a));
    }
    round(4, 24, (x, z, a) => put("lamp", x, z, [0.7, 2.6, 0.7], a)); for (let k = 0, n = 0; k < 40 && n < 6; k++) { const a = r.next() * 6.28, q = r.range(9, 26), s = r.range(1.2, 2.2); if (put("chunk", Math.cos(a) * q, Math.sin(a) * q, [s * r.range(1, 1.5), s * 0.8, s], r.next() * 6.28)) n++; }
  }
  // Loose things: crates in stacks, barrels that blow up, stones.
  const free = (p) => !out.some((q) => clash(p, q, 0.35)) && !loose.some((q) => clash(p, q, 0.12)); for (let k = 0, n = 0; k < 60 && n < (nest ? 6 : 9); k++) { const a = r.next() * 6.28, q = r.range(4.8, 21), kind = nest ? "stone" : r.pick(["crate", "crate", "barrel", "stone"]), s = kind === "barrel" ? [0.8, 1.15, 0.8] : kind === "crate" ? [1.1, 1.1, 1.1] : [r.range(0.7, 1.3), 0, 0]; if (kind === "stone") s[1] = s[2] = s[0]; const p = { kind, x: Math.cos(a) * q, z: Math.sin(a) * q, y: 0, size: s, turn: r.next() * 6.28 }; if (!free(p)) continue; n++; loose.push(p); if (kind === "crate") for (let h = 1; h < 1 + r.int(3); h++) loose.push({ ...p, y: h * 1.11, turn: p.turn + r.range(-0.2, 0.2) }); }
  return { type, pieces: out, loose };
}

export class Place {
  constructor(planet) { this.planet = planet; this.gravity = planet.gravity; this.sites = new Map(); this.flora = new Flora(planet); this.physics = null; }
  open(q) { if (this.sites.has(q.id)) return this.sites.get(q.id); const s = anySide(q.d), t = cross(q.d, s), L = layout(q.seed, q.kind === "nest"), site = { q, s, t, base: this.planet.R + q.h, ...L, solids: L.pieces.filter((p) => p.solid).map((p) => ({ ...p, c: Math.cos(p.turn), n: Math.sin(p.turn), r: Math.hypot(p.size[0], p.size[2]) / 2, round: p.kind === "column" || p.kind === "altar" || p.kind === "lamp" || p.kind === "horn" || p.kind === "egg" || p.kind === "mound" })) }; this.sites.set(q.id, site); return site; }
  // The parked ship is an obstacle like any other.
  park(d, face) { const s = norm(cross(d, face)); this.sites.set("ship", { q: { d, id: "ship" }, s, t: face, base: this.planet.surface(d), pieces: [], loose: [], solids: [[0, 0.8, 3, 2.7, 6.3], [0, -0.8, 8.8, 2.4, 2.6]].map(([x, z, w, h, l]) => ({ kind: "ship", x, z, y: 0, size: [w, h, l], c: 1, n: 0, turn: 0, r: Math.hypot(w, l) / 2 })) }); }
  close(id) { this.sites.delete(id); }
  // Where a spot on a ruin's floor plan is in the world.
  spot(site, x, z, y = 0) { return mul(norm(add(add(mul(site.q.d, site.base), site.s, x), site.t, z)), site.base + y); }
  local(site, p) { const l = len(p), k = site.base / l; return [dot(p, site.s) * k, l - site.base, dot(p, site.t) * k]; }
  up(p) { return norm(p); }
  each(p, r, f) { for (const site of this.sites.values()) { if (dot(p, site.q.d) < 0.997 * len(p)) continue; const [x, y, z] = this.local(site, p); if (Math.abs(x) > 32 || Math.abs(z) > 32) continue; for (const o of site.solids) { const dx = x - o.x, dz = z - o.z; if (dx * dx + dz * dz > (o.r + r) ** 2) continue; let a, b, w; if (o.round) { const l = Math.hypot(dx, dz) || 0.01, m = o.size[0] / 2; w = l - m; a = dx / l; b = dz / l; } else { const u = dx * o.c - dz * o.n, v = dx * o.n + dz * o.c, hx = o.size[0] / 2, hz = o.size[2] / 2, ax = Math.abs(u) - hx, az = Math.abs(v) - hz; let pu = 0, pv = 0; if (ax > az) { w = ax; pu = Math.sign(u) || 1; } else { w = az; pv = Math.sign(v) || 1; } a = pu * o.c + pv * o.n; b = -pu * o.n + pv * o.c; } f(o, w, a, b, y, site); } } }
  alt(p, o) { const l = len(p), d = mul(p, 1 / l); let f = this.planet.floor(d); if (o) { this.each(p, 0, (q, w, a, b, y, site) => { if (w < 0.15 && y > q.y + q.size[1] - 0.7) f = Math.max(f, site.base + q.y + q.size[1]); }); if (o.team === 0 && this.physics) f = Math.max(f, l + this.physics.under(p, d)); } return l - f; }
  wall(p, r = 0) { let hit = false; this.each(p, r, (q, w, a, b, y) => { if (w < r && y > q.y && y < q.y + q.size[1]) hit = true; }); if (!hit) this.flora.touch(p, r, (o, w, n, h) => { if (h > 0) hit = true; }); return hit; }
  // An open spot on a ruin's floor near the one asked for.
  free(site, a, m, r, y = 0.2) { for (let k = 0; k < 40; k++) { const t = a + (k % 2 ? 1 : -1) * k * 0.13, q = m + (k >> 3) * 0.9, p = this.spot(site, Math.cos(t) * q, Math.sin(t) * q, y); if (!this.wall(add(p, norm(p), 0.9), r + 0.25)) return p; } return this.spot(site, Math.cos(a) * 22, Math.sin(a) * 22, y); }
  // The top of whatever stands under a flying ship.
  top(p, r) { let h = 0; this.each(p, r, (q, w, a, b, y, site) => { if (w < r && q.kind !== "ship") h = Math.max(h, site.base + q.y + q.size[1] + (q.kind === "tower" ? 2 : 0)); }); return Math.max(h, this.flora.top(p, r)); }
  push(p, r, o) {
    const tall = o?.tall || 1.7, up = norm(p); this.each(p, r, (q, w, a, b, y, site) => { if (w < r && y < q.y + q.size[1] - 0.65 && y > q.y - tall) { const k = r - w; for (let j = 0; j < 3; j++) p[j] += (site.s[j] * a + site.t[j] * b) * k; } });
    if (!o?.lift || o.lift < 1) this.flora.touch(p, r, (q, w, n) => { const k = r - w; for (let j = 0; j < 3; j++) p[j] += n[j] * k; }); else this.flora.touch(p, r, (q, w, n, h) => { if (h + o.lift < q.tall) for (let j = 0; j < 3; j++) p[j] += n[j] * (r - w); });
    this.physics?.around(p, r, (t, q) => { const h = dot(q, up); if (h > t.size * 0.55 || h < -tall) return; const x = add(q, up, -h), l = len(x) || 0.01, k = Math.min(0.12, (r + t.size * 0.8 - l)) * 0.6; if (k > 0) for (let j = 0; j < 3; j++) p[j] += x[j] / l * k; });
  }
  burn(p, air) { return this.planet.lava && air < 0.4 && this.planet.wet(norm(p)); }
}
// Squads that wander the open ground. They are worked out, never stored.
export function patrols(planet) { const r = new RNG(planet.seed ^ 0x99), N = Math.round(planet.R * planet.R / 9500), out = []; for (let n = 0; n < N; n++) { const y = 1 - 2 * (n + 0.5) / N, q = Math.sqrt(1 - y * y), a = n * 2.39996 + 1, d = norm([Math.cos(a) * q + r.range(-0.07, 0.07), y, Math.sin(a) * q + r.range(-0.07, 0.07)]); if (r.next() < 0.6 && !planet.wet(d) && !planet.ruins.some((u) => dist(u.d, d) * planet.R < 85)) out.push({ id: planet.id + "p" + n, d, seed: (planet.seed + n * 7717) >>> 0 }); } return out; }
