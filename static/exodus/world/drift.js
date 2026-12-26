// The Drift, an endless country of wreckage around the Maw. Everything here is
// a pure function of the seed and a position, so any place can be built, left
// and built again, in any order and as far out as you care to walk.
// Inward is -z. Nothing here touches the DOM or the renderer.
import { RNG } from "../sim/rng.js";
import { CHAPTERS } from "../story/script.js";
import { hash2, unit, noise, fbm, smooth, lerp } from "./noise.js";

export const CHUNK = 48, CELL = 130, UNIT = 4, REGION = 430, GIANT = 620;
export const BIOMES = ["plate", "ice", "garden", "ember", "glass", "bone"];
const THEME_BIOME = { scout: "plate", sentinel: "garden", overseer: "bone", arbiter: "plate", revenant: "ember", echo: "glass", chorus: "ice" };
const KINDS = [["wreck", 30], ["camp", 17], ["derelict", 16], ["event", 11], ["trader", 8], ["relay", 8], ["doors", 6], ["gate", 6]];
export const RADIUS = { wreck: 36, camp: 17, derelict: 14, event: 15, trader: 15, relay: 11, doors: 17, gate: 13, hull: 46, hub: 60 };
const REGION_A = ["Quiet", "Low", "Second", "Long", "Patient", "Salt", "Broken", "Lantern", "Humming", "Unlit", "Ninth", "Folded", "Drowned", "Kindly", "Rust", "Slow", "Borrowed", "Winter"];
const REGION_B = ["Ostinato", "Harvest", "Tide", "Marigold", "Division", "Reach", "Shallows", "Orchard", "Ledger", "Parade", "Cradle", "Meridian", "Causeway", "Hush", "Almanac", "Terrace", "Fathom", "Anvil"];

export class Drift {
  constructor(seed, hub = false) {
    this.seed = seed >>> 0; this.hub = hub; this.cells = new Map();
    const r = new RNG(this.seed ^ 0x51ab); let x = 0;
    // The guardians' hulls lead inward along a wandering road.
    this.hulls = hub ? [] : CHAPTERS.map((c, k) => {
      if (k) x += r.range(110, 210) * (r.next() < 0.5 ? -1 : 1);
      const site = { id: "hull" + k, kind: "hull", chapter: k, theme: c.enemy, name: c.hull, x, z: -60 - k * 330, r: RADIUS.hull }; return site;
    });
    this.fixed = hub ? [{ id: "hub", kind: "hub", name: "THE THRESHOLD", x: 0, z: 0, r: RADIUS.hub }] : [...this.hulls, { id: "trader0", kind: "trader", x: this.hulls[0].x + (this.hulls[1].x > this.hulls[0].x ? -96 : 96), z: -120, r: RADIUS.trader, seed: this.seed ^ 77 }]; // Somebody friendly is always near the start.
    for (const s of this.fixed) s.y = this.raw(s.x, s.z);
  }
  // Orbit radius in the story's units. It falls towards the horizon for ever
  // and never arrives, which is what a distant observer would see.
  radiusAt(z) { return z > 0 ? 9.3 + z / 260 : 1.09 + 8.21 * Math.exp(z / 363.5); }
  depthAt(z) { return Math.max(0, Math.min(6, (-z - 60) / 330)); }
  // How dangerous a place is. It grows inward and it grows with distance.
  levelAt(x, z) { const road = this.roadDistance(x, z); return Math.max(0, Math.min(14, Math.max(0, -z - 60) / 330 + Math.max(0, road - 200) / 700 + Math.max(0, z) / 900)); }
  roadDistance(x, z) {
    let best = 1e9; const h = this.hulls; if (!h.length) return Math.hypot(x, z);
    for (let k = 0; k + 1 < h.length; k++) { if (z > h[k].z + best + 60 || z < h[k + 1].z - best - 60) continue; const a = h[k], b = h[k + 1], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))), w = Math.sin(t * Math.PI * 3) * 14 * Math.sin(t * Math.PI); best = Math.min(best, Math.hypot(x - a.x - dx * t - w, z - a.z - dz * t)); }
    return Math.min(best, Math.hypot(x - h[0].x, z - h[0].z), Math.hypot(x - h[6].x, z - h[6].z));
  }
  // The two nearest region cells, blended across their border.
  region(x, z) {
    const wx = x + (noise(x / 90, z / 90, this.seed + 5) - 0.5) * 90, wz = z + (noise(x / 90, z / 90, this.seed + 6) - 0.5) * 90, i = Math.floor(wx / REGION), j = Math.floor(wz / REGION); let a = null, b = null;
    for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) {
      const px = (u + 0.2 + 0.6 * unit(u, v, this.seed + 21)) * REGION, pz = (v + 0.2 + 0.6 * unit(u, v, this.seed + 22)) * REGION, d = Math.hypot(wx - px, wz - pz), c = { u, v, d };
      if (!a || d < a.d) { b = a; a = c; } else if (!b || d < b.d) b = c;
    }
    const kind = (c) => BIOMES[hash2(c.u, c.v, this.seed + 23) % BIOMES.length];
    return { a: kind(a), b: kind(b), mix: 0.5 * (1 - smooth(0, 60, b.d - a.d)), id: a.u + "," + a.v, name: `The ${REGION_A[hash2(a.u, a.v, this.seed + 24) % REGION_A.length]} ${REGION_B[hash2(a.u, a.v, this.seed + 25) % REGION_B.length]}` };
  }
  // Weight of every biome at a point. Near a hull its own theme takes over.
  biomes(x, z) {
    const r = this.region(x, z), w = { plate: 0, ice: 0, garden: 0, ember: 0, glass: 0, bone: 0 }; w[r.a] += 1 - r.mix; w[r.b] += r.mix;
    for (const h of this.hulls) { const d = Math.hypot(x - h.x, z - h.z); if (d < 170) { const t = 1 - smooth(80, 170, d); for (const k in w) w[k] *= 1 - t; w[THEME_BIOME[h.theme]] += t; } }
    if (this.hub) { for (const k in w) w[k] = 0; w.plate = 1; }
    return w;
  }
  low(x, z) { return (fbm(x / 340, z / 340, this.seed + 1, 3) - 0.5) * 74 + (noise(x / 95, z / 95, this.seed + 2) - 0.5) * 13; }
  raw(x, z) {
    if (this.hub) return (noise(x / 60, z / 60, 3) - 0.5) * 16 * smooth(55, 130, Math.hypot(x, z)) - 5 * smooth(55, 140, Math.hypot(x, z));
    const w = this.biomes(x, z), low = this.low(x, z), n = noise(x / 26, z / 26, this.seed + 3), ridge = 1 - Math.abs(2 * noise(x / 58, z / 58, this.seed + 4) - 1);
    let h = low + n * 2.2;
    if (w.plate) h += w.plate * (Math.floor(noise(x / 34, z / 34, this.seed + 7) * 5) * 1.25 - 2.5);
    if (w.ember) h += w.ember * (ridge * ridge * 9 - 3); if (w.glass) h += w.glass * ridge * 5; if (w.bone) h += w.bone * n * 3; if (w.ice) h -= w.ice * n * 1.6; if (w.garden) h += w.garden * n * 1.5;
    return h;
  }
  height(x, z, sites = this.near(x, z)) {
    let h = this.raw(x, z);
    if (!this.hub) { const d = this.roadDistance(x, z); if (d < 16) h = lerp(this.low(x, z), h, smooth(4, 16, d)); }
    for (const s of sites) { const d = Math.hypot(x - s.x, z - s.z); if (d < s.r + 24) h = lerp(s.y, h, smooth(s.r, s.r + 24, d)); }
    return h;
  }
  // At most one site in each cell. Cells next to a hull give way to it.
  cell(i, j) {
    const key = i + "," + j; if (this.cells.has(key)) return this.cells.get(key);
    let site = null;
    if (!this.hub && unit(i, j, this.seed + 40) < 0.86) {
      const r = new RNG(hash2(i, j, this.seed + 41)), kind = KINDS[r.weighted(KINDS.map((k) => k[1]))][0], rad = RADIUS[kind], room = CELL / 2 - rad - 14;
      const x = (i + 0.5) * CELL + r.range(-1, 1) * Math.max(4, room), z = (j + 0.5) * CELL + r.range(-1, 1) * Math.max(4, room);
      if (this.fixed.every((h) => Math.hypot(h.x - x, h.z - z) > h.r + rad + 30) && (kind !== "wreck" || this.roadDistance(x, z) > rad + 8)) site = { id: "s" + key, kind, x, z, r: rad, seed: hash2(i, j, this.seed + 42), y: this.raw(x, z) };
    }
    if (this.cells.size > 4000) this.cells.clear();
    this.cells.set(key, site); return site;
  }
  near(x, z, reach = 80) {
    const out = []; if (!this.hub) for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++) { const s = this.cell(i, j); if (s) out.push(s); }
    for (const s of this.fixed) if (Math.abs(s.x - x) < reach + s.r + 24 && Math.abs(s.z - z) < reach + s.r + 24) out.push(s);
    return out;
  }
  nearest(x, z, kind, reach = 600) { let best = null, d = 1e9; for (const s of this.near(x, z, reach)) if (s.kind === kind) { const e = Math.hypot(s.x - x, s.z - z); if (e < d) { d = e; best = s; } } return best; }
  // Colossal wrecks, seen from more than a kilometre away.
  giants(x, z, reach) {
    const out = []; if (this.hub) reach = 0;
    for (let i = Math.floor((x - reach) / GIANT); i <= Math.floor((x + reach) / GIANT); i++) for (let j = Math.floor((z - reach) / GIANT); j <= Math.floor((z + reach) / GIANT); j++) {
      const r = new RNG(hash2(i, j, this.seed + 60)), gx = (i + r.range(0.15, 0.85)) * GIANT, gz = (j + r.range(0.15, 0.85)) * GIANT; if (this.hub && Math.hypot(gx, gz) < 220) continue;
      if (this.near(gx, gz, 60).every((s) => Math.hypot(s.x - gx, s.z - gz) > s.r + 34) && this.roadDistance(gx, gz) > 40) out.push({ id: "g" + i + "," + j, x: gx, z: gz, y: this.raw(gx, gz), kind: ["ring", "spine", "hull", "tower"][r.int(4)], size: r.range(45, 120), yaw: r.range(0, 6.28), lean: r.range(-0.5, 0.5), seed: hash2(i, j, 61) });
    }
    return out;
  }
  // Loose scenery. Entries that you can bump into carry a radius `c`.
  props(ci, cj) {
    const out = [], r = new RNG(hash2(ci, cj, this.seed + 70)), x0 = ci * CHUNK, z0 = cj * CHUNK, sites = this.near(x0 + CHUNK / 2, z0 + CHUNK / 2, CHUNK), n = 34;
    for (let k = 0; k < n; k++) {
      const x = x0 + r.next() * CHUNK, z = z0 + r.next() * CHUNK, roll = r.next(), size = r.next(), yaw = r.range(0, 6.28), seed = r.int(1e9);
      if (sites.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 3) || (!this.hub && this.roadDistance(x, z) < 6)) continue;
      const w = this.biomes(x, z); let pick = roll * 1, b = "plate"; for (const q of BIOMES) { b = q; pick -= w[q]; if (pick < 0) break; }
      const p = SCENERY[b][Math.floor(size * SCENERY[b].length * 0.999)], s = p[1] + (p[2] - p[1]) * r.next() ** 2;
      out.push({ t: p[0], x, z, y: this.height(x, z, sites), s, yaw, seed, c: p[3] * s, h: p[4] * s });
    }
    return out;
  }
  // Lamps along the road, so there is always a way to follow.
  lamps(ci, cj) {
    const out = [], h = this.hulls, x0 = ci * CHUNK, z0 = cj * CHUNK;
    for (let k = 0; k + 1 < h.length; k++) for (let t = 0.14; t < 0.88; t += 0.066) { const a = h[k], b = h[k + 1], w = Math.sin(t * Math.PI * 3) * 14 * Math.sin(t * Math.PI), x = a.x + (b.x - a.x) * t + w + (Math.round(t / 0.066) % 2 ? 3.4 : -3.4), z = a.z + (b.z - a.z) * t; if (x >= x0 && x < x0 + CHUNK && z >= z0 && z < z0 + CHUNK) out.push({ x, z, y: this.height(x, z) }); }
    return out;
  }
}
// name, smallest, largest, collision radius per size, height per size
const SCENERY = {
  plate: [["slab", 0.8, 5, 0.45, 0.5], ["panel", 1, 5, 0.3, 1.2], ["pipe", 1, 4, 0, 0.3], ["crate", 0.7, 1.7, 0.6, 1], ["mast", 3, 9, 0.05, 1], ["rock", 0.4, 1.6, 0.8, 0.8]],
  ice: [["rock", 0.5, 4, 0.8, 0.8], ["spike", 1, 6, 0.22, 1], ["spike", 0.6, 3, 0.22, 1], ["slab", 1, 3, 0.45, 0.5]],
  garden: [["bush", 0.6, 2.2, 0, 0], ["bush", 0.8, 3, 0, 0], ["tree", 3, 9, 0.06, 1], ["fern", 0.5, 1.4, 0, 0], ["fern", 0.5, 1.8, 0, 0], ["panel", 1, 3, 0.3, 1.2]],
  ember: [["rock", 0.6, 5, 0.8, 0.8], ["spike", 1, 5, 0.22, 1], ["pipe", 1, 5, 0, 0.3], ["slab", 1, 4, 0.45, 0.5]],
  glass: [["crystal", 0.8, 6, 0.22, 1], ["crystal", 0.5, 3, 0.22, 1], ["shard", 1, 5, 0.12, 1], ["rock", 0.4, 1.5, 0.8, 0.8]],
  bone: [["rib", 3, 10, 0, 1], ["rib", 2, 6, 0, 1], ["rock", 0.5, 2.5, 0.8, 0.8], ["mast", 2, 7, 0.05, 1], ["slab", 1, 4, 0.45, 0.5]]
};
