// The universe. Space is a grid of cells without end, most cells hold a planet,
// and everything about a planet follows from its cell and the seed. Nothing
// here is ever saved.
import { RNG } from "./rng.js";
import { add, anySide, clamp, cross, dist, dot, mix, mul, norm, smooth } from "./vec.js";

export const CELL = 9000;
export function hash3(x, y, z, s) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1440662683) ^ Math.imul(s | 0, 1610612741); h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 2246822519); return (h ^ (h >>> 13)) >>> 0; }
const G = [[1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1], [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1]];
// Gradient noise, about -1 to 1.
export function noise3(x, y, z, s) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k, a = u * u * u * (u * (u * 6 - 15) + 10), b = v * v * v * (v * (v * 6 - 15) + 10), c = w * w * w * (w * (w * 6 - 15) + 10);
  const g = (p, q, r) => { const t = G[hash3(i + p, j + q, k + r, s) % 12]; return t[0] * (u - p) + t[1] * (v - q) + t[2] * (w - r); }, l = (p, q, t) => p + (q - p) * t;
  return l(l(l(g(0, 0, 0), g(1, 0, 0), a), l(g(0, 1, 0), g(1, 1, 0), a), b), l(l(g(0, 0, 1), g(1, 0, 1), a), l(g(0, 1, 1), g(1, 1, 1), a), b), c);
}
export function fbm3(x, y, z, s, n) { let t = 0, a = 0.5; for (let k = 0; k < n; k++) { t += a * noise3(x, y, z, s + k * 131); a *= 0.5; x = x * 2.03 + 3.1; y = y * 2.03 - 7.7; z = z * 2.03 + 1.9; } return t; }

// A cube blown up into a sphere, so that a planet can be cut into squares.
const AX = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
export const onFace = (f, u, v) => { const a = Math.tan(u * 0.785398), b = Math.tan(v * 0.785398), [n, s, t] = AX[f]; return norm([n[0] + s[0] * a + t[0] * b, n[1] + s[1] * a + t[1] * b, n[2] + s[2] * a + t[2] * b]); };
export function toFace(d) { let f = 0, m = -2; for (let k = 0; k < 6; k++) { const x = dot(d, AX[k][0]); if (x > m) { m = x; f = k; } } return [f, Math.atan(dot(d, AX[f][1]) / m) / 0.785398, Math.atan(dot(d, AX[f][2]) / m) / 0.785398]; }

/* Kinds of planet. Colours are hand-picked, then shifted a little per planet.
   ground: shore, low, high, peak, cliff.  sky: overhead, horizon.  */
export const KINDS = {
  meadow:  { ground: [0xf2dca0, 0x7fc05a, 0x4f9e5a, 0xdfeee0, 0x9a8a78], sea: 0x2f9fc4, sky: [0x3f8fe0, 0xc4e8f6], leaf: [0xff8f6b, 0xffb35c, 0x3f9a62], accent: 0xffd35c, plants: ["round", "bush", "grass", "rock"], hills: 1, level: 0.06 },
  desert:  { ground: [0xf3d19a, 0xeeb46e, 0xd9824f, 0xc4603f, 0xb0573d], sea: null, sky: [0x5f9fd8, 0xffe3bd], leaf: [0x5fa06a, 0x8fbf6a, 0xd9c46a], accent: 0x4fd8d0, plants: ["cactus", "rock", "grass", "arch"], hills: 1.1, mesa: true, level: -9 },
  frost:   { ground: [0xd5eaf5, 0xf4fbff, 0xdcecf8, 0xffffff, 0x8fa9c4], sea: 0x4f9fd0, sky: [0x5f86d8, 0xe6e4fb], leaf: [0x5fa8a0, 0x8fd0d0, 0xe8f6ff], accent: 0xff8f5c, plants: ["pine", "rock", "spike", "bush"], hills: 1.25, level: 0.02 },
  jungle:  { ground: [0xe0cf8a, 0x4f9a48, 0x2f7f4c, 0x8fc060, 0x6f6a58], sea: 0x1f9f9a, sky: [0x3fa0b8, 0xe2f3c0], leaf: [0xe0529a, 0x3fae5a, 0x8f5fd0], accent: 0xffe25c, plants: ["palm", "round", "bush", "grass"], hills: 1.1, dense: 1.5, level: 0.05 },
  ember:   { ground: [0x5a4048, 0x6a5058, 0x4f3f4c, 0x8f7078, 0x3a303a], sea: 0xff6a1f, lava: true, sky: [0x7a4a78, 0xffa07a], leaf: [0x2f2830, 0xff9a4f, 0x6a4a50], accent: 0x6fe0ff, plants: ["dead", "spike", "rock", "vent"], hills: 1.2, level: 0.03 },
  crystal: { ground: [0xe6d0f2, 0xc4a8e4, 0x9a86d0, 0xf2e2ff, 0x7a68b0], sea: 0x5fd8e0, sky: [0x7a6fe0, 0xffd2ea], leaf: [0x6fe8f0, 0xff9ad8, 0xb89aff], accent: 0x8fffc0, plants: ["crystal", "crystal", "bush", "rock"], hills: 1, level: 0 },
  fungal:  { ground: [0xe2c48a, 0xc89a5a, 0x9a6a6f, 0xe0b8a0, 0x74586a], sea: 0x7fc45a, sky: [0x2f8f9a, 0xf6e0b0], leaf: [0xe2553f, 0xf2a03f, 0x8f6fd8], accent: 0x7fe8ff, plants: ["mushroom", "mushroom", "bush", "rock"], hills: 0.9, level: 0.02 },
  coral:   { ground: [0xfff0d0, 0xffb8a8, 0xf08a96, 0xffe8e0, 0xc06a80], sea: 0x35c8c8, sky: [0x35b0e0, 0xfff0e2], leaf: [0xffffff, 0xff7a8a, 0xffd06a], accent: 0x5f6fff, plants: ["coral", "round", "rock", "grass"], hills: 0.85, level: 0.14 },
  moon:    { ground: [0xb8b8c4, 0xa8a8b8, 0x9090a4, 0xd8d8e4, 0x74748a], sea: null, sky: [0x0a0c18, 0x20243a], leaf: [0x8fa0c0, 0xc0c8e0, 0x7f88a8], accent: 0xffb35c, plants: ["rock", "rock", "spike", "crystal"], hills: 0.8, craters: true, bare: true, level: -9 }
};
const A = ["Ka", "Ve", "Lo", "Tir", "Mo", "Ash", "Ne", "Bry", "Sol", "Ori", "Qua", "Fen", "Ju", "Ha", "Pel", "Zu"], B = ["ra", "lo", "mi", "den", "ta", "vex", "ri", "nu", "sha", "bor", "li", "gan"], C = ["", "", "s", "n", "th", "x", " Minor", " II", " Prime", "a"];
// Shifts a colour's hue, saturation and lightness.
export function shift(hex, h, s, l) {
  let r = (hex >> 16) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let H = 0, L = (mx + mn) / 2, S = d ? d / (1 - Math.abs(2 * L - 1)) : 0;
  if (d) H = (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6; H = (H + h + 1) % 1; S = clamp(S * s, 0, 1); L = clamp(L + l, 0, 1);
  const c = (1 - Math.abs(2 * L - 1)) * S, f = (n) => { const k = (n + H * 12) % 12; return Math.round(255 * (L - c / 2 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return (f(0) << 16) | (f(8) << 8) | f(4);
}

// One thing that sets a planet apart. It changes how you play there.
export const QUIRKS = {
  none: { w: 5, name: "" }, light: { w: 2, name: "Low gravity" }, heavy: { w: 1.3, name: "Heavy gravity" }, giant: { w: 1.6, name: "Giant plants" }, meteors: { w: 1.6, name: "Meteor showers" }, night: { w: 1.8, name: "Endless night" }, wild: { w: 1.6, name: "Teeming with life" }
};
export class Planet {
  constructor(seed, i, j, k) {
    this.id = `${i},${j},${k}`; this.cell = [i, j, k]; this.seed = hash3(i, j, k, seed); const r = new RNG(this.seed); this.home = !i && !j && !k;
    this.at = this.home ? [0, 0, 0] : [i + r.range(-0.24, 0.24), j + r.range(-0.24, 0.24), k + r.range(-0.24, 0.24)].map((x) => x * CELL);
    // Danger grows with every step away from where you started.
    this.level = Math.max(Math.abs(i), Math.abs(j), Math.abs(k)); this.kind = this.home ? "meadow" : r.pick(Object.keys(KINDS)); const K = KINDS[this.kind], hue = this.home ? 0 : r.range(-0.045, 0.045), sat = r.range(0.92, 1.1);
    const c = (x) => (x === null ? null : shift(x, hue, sat, 0)); this.ground = K.ground.map(c); this.sea = c(K.sea); this.sky = K.sky.map(c); this.leaf = K.leaf.map(c); this.accent = K.accent; this.plants = K.plants; this.dense = K.dense || 1; this.lava = !!K.lava; this.bare = !!K.bare; this.mesa = !!K.mesa; this.craters = !!K.craters;
    this.name = r.pick(A) + r.pick(B) + (r.next() < 0.4 ? r.pick(B) : "") + r.pick(C); this.R = Math.round(r.range(700, 1080)); this.amp = 42 * K.hills * r.range(0.85, 1.2); this.gravity = r.range(17, 23); const qk = Object.keys(QUIRKS); this.quirk = this.home ? "none" : qk[new RNG(this.seed ^ 0x51f).weighted(qk.map((x) => QUIRKS[x].w * (this.bare && (x === "giant" || x === "wild" || x === "night") ? 0 : 1)))]; if (this.quirk === "light" || (this.bare && this.quirk === "none")) this.gravity *= 0.42; if (this.quirk === "heavy") this.gravity *= 1.55; if (this.quirk === "night") this.sky = [0x070b24, 0x2a3570]; this.living = !this.bare && !this.lava; this.ring = r.next() < 0.28 && !this.home ? { tilt: r.range(-0.5, 0.5), turn: r.range(0, 3), color: c(K.ground[1]) } : null; this.deep = Math.max(4, Math.round(Math.log2(this.R * 1.571 / 27))); this.seaR = K.sea === null ? 0 : this.R + this.amp * (K.level - 0.13);
    this.pits = []; if (this.craters) for (let n = 0; n < 46; n++) this.pits.push({ d: norm([r.gauss(), r.gauss(), r.gauss()]), r: r.range(14, 90) });
  }
  // Ruins, spread evenly enough that one is always within a short walk.
  get ruins() {
    if (this.list) return this.list; const r = new RNG(this.seed ^ 0x77), list = [], N = Math.round(this.R * this.R / 26000), off = r.next() * 6.28, tilt = norm([r.gauss(), r.gauss(), r.gauss()]), w = 0.62 / Math.sqrt(N);
    for (let n = 0; n < N; n++) { const y = 1 - 2 * (n + 0.5) / N, q = Math.sqrt(1 - y * y), a = n * 2.39996 + off, d = norm([Math.cos(a) * q + r.range(-w, w), y + r.range(-w, w), Math.sin(a) * q + r.range(-w, w)]), s = anySide(tilt), t = cross(tilt, s); list.push({ id: this.id + ":" + n, n, d: norm(add(add(mul(s, d[0]), tilt, d[1]), t, d[2])), seed: hash3(n, 5, 9, this.seed), h: 0, kind: this.living && !this.home && hash3(n, 8, 1, this.seed) % 100 < (this.quirk === "wild" ? 60 : 34) ? "nest" : "ruin" }); }
    if (this.home) list[2].kind = "nest"; for (const q of list) { let h = this.raw(q.d); for (let n = 0; n < 5; n++) { const s = anySide(q.d), t = cross(q.d, s), a = n * 1.2566; h = Math.max(h, this.raw(norm(add(add(q.d, s, Math.cos(a) * 26 / this.R), t, Math.sin(a) * 26 / this.R))) - 3); } q.h = Math.max(h, this.seaR ? this.seaR - this.R + 2.5 : -99); }
    return (this.list = list);
  }
  // Metres above the base radius, before the ground is levelled for ruins.
  // `far` leaves out what can't be seen from space.
  raw(d, far = false) {
    const R = this.R, s = this.seed, x = d[0] * R, y = d[1] * R, z = d[2] * R, land = fbm3(x / 270, y / 270, z / 270, s, far ? 2 : 3) * 1.7, hill = fbm3(x / 105, y / 105, z / 105, s + 7, far ? 1 : 3), where = far ? 0 : smooth(0.04, 0.36, noise3(x / 260 + 9, y / 260, z / 260, s + 19)), ridge = far ? 0 : (1 - Math.abs(noise3(x / 150, y / 150, z / 150, s + 13)) * 2) ** 2;
    let h = land * 0.72 + hill * 0.36 + where * ridge * 0.95; if (this.mesa) { const q = h * 3.2, f = Math.floor(q); h = (f + smooth(0.62, 0.95, q - f)) / 3.2; }
    h *= this.amp; for (const c of this.pits) { const q = Math.acos(clamp(dot(c.d, d), -1, 1)) * R / c.r; if (q < 1.6) h += c.r * 0.22 * (q < 1 ? q * q - 0.72 : 0.28 * (1 - smooth(1, 1.6, q))); }
    return h + noise3(x / 13, y / 13, z / 13, s + 3) * 0.7;
  }
  height(d) {
    let h = null; for (const q of this.ruins) { const c = dot(q.d, d); if (c > 0.995) { const m = Math.acos(clamp(c, -1, 1)) * this.R; if (m < 56) { h ??= this.raw(d); h = mix(q.h, h, smooth(30, 56, m)); } } } return h ?? this.raw(d);
  }
  surface(d) { return this.R + this.height(d); }
  // Where your feet go. You wade in water up to your chest.
  floor(d) { const s = this.surface(d); return this.seaR ? Math.max(s, this.seaR - 1.05) : s; }
  wet(d) { return this.seaR > 0 && this.surface(d) < this.seaR; }
  nearestRuin(p, done = {}) { let best = null, m = 1e9; for (const q of this.ruins) if (!done[q.id]) { const l = dist(p, mul(q.d, this.R + q.h)); if (l < m) { m = l; best = q; } } return best && { ruin: best, dist: m }; }
  // Somewhere dry and fairly level near a direction.
  landing(d) { const s = anySide(d), t = cross(d, s); let best = d, score = 1e9; for (let n = 0; n < 90; n++) { const a = n * 2.4, l = Math.sqrt(n) * 7 / this.R, q = norm(add(add(d, s, Math.cos(a) * l), t, Math.sin(a) * l)), h = this.height(q); const e = 5 / this.R, slope = Math.abs(this.height(norm(add(q, s, e))) - h) + Math.abs(this.height(norm(add(q, t, e))) - h), v = slope * 3 + n * 0.06 + (this.seaR && this.R + h < this.seaR + 0.6 ? 500 : 0) + (this.ruins.some((u) => dist(u.d, q) * this.R < 38) ? 60 : 0); if (v < score) { score = v; best = q; } } return best; }
}

export class Universe {
  constructor(seed) { this.seed = seed; this.cache = new Map(); }
  planet(i, j, k) { const id = `${i},${j},${k}`; if (!this.cache.has(id)) { const there = (!i && !j && !k) || hash3(i, j, k, this.seed ^ 0x5bd1) % 100 < 62; if (this.cache.size > 900) this.cache.clear(); this.cache.set(id, there ? new Planet(this.seed, i, j, k) : null); } return this.cache.get(id); }
  get(id) { return this.planet(...id.split(",").map(Number)); }
  near(p, reach = 2) { const c = p.map((x) => Math.round(x / CELL)), out = []; for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (let k = -reach; k <= reach; k++) { const q = this.planet(c[0] + i, c[1] + j, c[2] + k); if (q) out.push(q); } return out.map((q) => ({ q, d: dist(q.at, p) - q.R })).sort((a, b) => a.d - b.d); }
}
