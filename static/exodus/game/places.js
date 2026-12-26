// What you find in the Drift. Each place is built from its site's seed and
// hands back things to work on, arches to walk through, and whoever lives there.
//   thing: { x, y, z, r, label, sub, hold, enabled(), act(), loose, voice }
//   gate:  { x, z, yaw, w, text, act() }   crossed on foot, from either side
import * as THREE from "three";
import { RNG, hashString } from "../sim/rng.js";
import { building, ROOMS } from "../world/building.js";
import { UNIT } from "../world/drift.js";
import { Builder, GLOW, SOLID, arch, cutaway, kit, label, release, veils } from "../render/mesh.js";
import { DRESS, THEMES } from "../render/dress.js";
import { Actor } from "../render/actors.js";
import { MODULES } from "../story/modules.js";
import { EVENTS, CAST, CHAPTERS } from "../story/script.js";
import { SIGNALS, DOOR_LINES } from "../story/lines.js";
import { makeFoe, makeGuardian } from "../story/foes.js";
import { moduleLine } from "../story/spoken.js";
import { ENEMIES } from "../story/enemies.js";
import { ui } from "../audio.js";

const SLOT_COLOR = { core: 0xff8a4c, high: 0x7fb4ff, mid: 0x7df0ae, low: 0xffd27a }, SALVAGE = ["servo coupling", "heat sink", "lens array", "copper loom", "bearing race", "pump head", "relay board", "gyro housing", "valve block", "fuse bank", "prism mount", "actuator"];
const LIGHT = { galley: 0xffc27a, workshop: 0xffb060, cryo: 0x8fd8ff, armoury: 0xff6a4c, chapel: 0xc79bff, court: 0xffa860, hall: 0xffd9a0, entry: 0xbfd8ff, cradle: 0x7fe3ff };
const SCRAP = [0x59656c, 0x8a6a34, 0x37424a, 0x6d5a45, 0x7d8890];

export class Place {
  constructor(G, site) { Object.assign(this, { G, site, root: new THREE.Group(), b: new Builder(), g: new Builder(), colliders: [], things: [], gates: [], lamps: [], foes: [], doors: [], kits: {}, ticks: [], labels: [], y: site.y + 0.04, rng: new RNG(site.seed ?? hashString(site.id)) }); G.stage.scene.add(this.root); }
  async build() {
    MAKE[this.site.kind](this, this.site, this.rng); for (const m of [this.b.mesh(), this.g.mesh(GLOW)]) if (m) this.root.add(m);
    await Promise.all(Object.entries(this.kits).map(async ([n, list]) => { const k = await kit(n, list); if (!this.gone) this.root.add(k); })); return this;
  }
  close() { this.gone = true; for (const f of this.foes) f.actor?.dispose(); this.bench?.group && release(this.bench.group); for (const l of this.labels) l.removeFromParent(); this.root.traverse((o) => { const k = veils.indexOf(o); if (k >= 0) veils.splice(k, 1); }); release(this.root); }
  key(n) { return this.site.id + ":" + n; } done(n) { return this.G.campaign?.isDone(this.key(n)); } finish(n) { this.G.campaign?.finish(this.key(n)); }

  /* Pieces */
  solid(x, z, w, h, d, color, { y = 0, yaw = 0, o } = {}) { this.b.box([x, this.y + y + h / 2, z], [w, h, d], color, yaw, o); const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)); if (h + y > 0.5) this.colliders.push({ x, z, hw: (w * c + d * s) / 2, hd: (w * s + d * c) / 2, y0: this.y + y, y1: this.y + y + h }); }
  lamp(x, y, z, color, power = 22, range = 13, bulb = true) { this.lamps.push({ x, y: this.y + y, z, color, power, range }); if (bulb) this.g.add("ball", [x, this.y + y, z], [0.2, 0.2, 0.2], color, [0, 0, 0], { power: 3 }); }
  text(t, x, y, z, o) { const l = label(t, o); l.position.set(x, this.y + y, z); this.root.add(l); this.labels.push(l); return l; }
  arch(x, z, yaw, text, act, { color = 0xffb067, sub = "", once = true, w = 2.7 } = {}) {
    const a = arch(color, { w }); a.position.set(x, this.y, z); a.rotation.y = yaw; this.root.add(a); const l = label(text, { sub, size: 0.32 }); l.position.set(x, this.y + 4.25, z); this.root.add(l);
    const c = Math.cos(yaw), s = Math.sin(yaw); for (const k of [-1, 1]) this.colliders.push({ x: x + k * (w / 2 + 0.17) * c, z: z - k * (w / 2 + 0.17) * s, r: 0.22, y0: this.y, y1: this.y + 3.4 });
    const gate = { x, z, yaw, w, text, act, once, remove: () => { a.removeFromParent(); l.removeFromParent(); veils.splice(veils.indexOf(a.veil), 1); this.gates = this.gates.filter((q) => q !== gate); this.colliders = this.colliders.filter((q) => q.gate !== gate); } }; for (const q of this.colliders.slice(-2)) q.gate = gate; this.gates.push(gate); return gate;
  }
  // Something that comes off in your hands.
  loose(mesh, thing) { this.root.add(mesh); thing.mesh = mesh; this.things.push({ r: 0.42, hold: 1, reach: 3.6, ...thing }); return thing; }
  part(n, x, y, z, { gold = false, name, scale = 1, after } = {}) {
    if (this.done(n)) return after?.(true); const r = this.rng, b = new Builder(), c = gold ? 0xffc34d : r.pick(SCRAP), kind = r.int(4), S = 0.34 * scale; name ||= r.pick(SALVAGE);
    if (kind === 0) { b.box([0, 0, 0], [S * 1.5, S, S], c); b.box([0, S * 0.55, 0], [S * 0.9, S * 0.2, S * 0.6], 0x2c343b); } else if (kind === 1) { b.add("cyl", [0, 0, 0], [S, S * 1.7, S], c, [0, 0, 1.4]); b.add("cyl", [0, 0, 0], [S * 1.2, S * 0.4, S * 1.2], 0x2c343b, [0, 0, 1.4]); } else if (kind === 2) { b.add("hex", [0, 0, 0], [S * 1.6, S * 0.7, S * 1.6], c); b.add("cyl", [0, S * 0.4, 0], [S * 0.5, S * 0.6, S * 0.5], 0x9aa4ac); } else { b.add("ball", [0, 0, 0], [S * 1.3, S * 1.3, S * 1.3], c); b.box([0, 0, 0], [S * 1.7, S * 0.25, S * 0.25], 0x2c343b); }
    const g = new THREE.Group(); g.add(b.mesh()); const l = new Builder(); l.box([0, 0, S * 0.62], [S * 0.5, S * 0.1, S * 0.1], gold ? 0xffd97a : 0xffa04c, 0, { power: gold ? 3.5 : 2 }); g.add(l.mesh(GLOW)); g.position.set(x, this.y + y, z); g.rotation.y = r.range(0, 6.28);
    const module = gold ? this.G.campaign?.stock(this.site.seed + n.length)[0] : null, scrip = Math.round(r.range(5, 12) + (this.level || 0) * 2.2);
    this.loose(g, { x, y: this.y + y, z, label: gold && module ? MODULES[module].name : name, sub: gold && module ? MODULES[module].text : `Pull it free, worth ${scrip} scrip`, hold: gold ? 1.6 : 0.9, strip: true, act: () => { this.finish(n); if (gold && module) this.G.gain(module); else this.G.pay(scrip); after?.(false); } });
  }
  // A dead machine with things worth having still bolted to it.
  wreckage(n, x, z, size = 1, count = 3, luck = 0.09) {
    const r = this.rng, yaw = r.range(0, 6.28), body = r.pick([0x4a545d, 0x6d5a45, 0x3f4a42]); this.solid(x, z, 1.7 * size, 0.7 * size, 1.1 * size, body, { yaw }); this.b.add("cyl", [x, this.y + 0.85 * size, z], [0.8 * size, 0.9 * size, 0.8 * size], 0x37424a, [0.5, yaw, 0.3]); this.b.box([x + Math.sin(yaw) * 0.5, this.y + 0.15, z + Math.cos(yaw) * 0.6], [0.3, 0.3, 1.5 * size], 0x2c343b, yaw + 0.6);
    for (let k = 0; k < count; k++) { const a = yaw + k / count * 6.28 + 0.4; this.part(`${n}.${k}`, x + Math.cos(a) * 0.98 * size, 0.35 + r.range(0.1, 0.85) * size, z + Math.sin(a) * 0.86 * size, { gold: r.next() < luck }); }
  }
  read(x, y, z, n, color = 0x7fe3ff) { // a slate somebody left behind
    if (this.done(n)) return; const b = new Builder(), g = new THREE.Group(), l = new Builder(); b.box([0, 0, 0], [0.42, 0.05, 0.3], 0x2c343b); l.box([0, 0.03, 0], [0.36, 0.01, 0.24], color, 0, { power: 1.7 }); g.add(b.mesh(), l.mesh(GLOW)); g.position.set(x, this.y + y, z); g.rotation.set(0.35, this.rng.range(0, 6), 0);
    this.loose(g, { x, y: this.y + y, z, label: "Somebody's log", sub: "Pick it up and it reads itself", hold: 0.6, act: () => { this.finish(n); this.G.readLog(); } });
  }
  async foe(x, z, foe, o = {}) {
    const f = { foe, x, z, y: this.y, home: { x, z }, yaw: this.rng.range(0, 6.28), state: "idle", place: this, t: 0, who: foe.guardian ? foe.id : "foe", roam: 4, ...o }; this.foes.push(f); f.actor = await Actor.create(foe.id, foe); if (this.gone) { f.actor.dispose(); return f; }
    this.G.stage.scene.add(f.actor.root); f.actor.roam(new THREE.Vector3(x, this.y, z), f.yaw, 0, 0.016); if (f.friendly) return f; f.tag = label(f.name || foe.name, { size: 0.24, sub: foe.summary, width: 40 }); f.tag.visible = false; this.root.add(f.tag); return f;
  }
  pack(n, x, z, count, bonus = 0, o = {}) {
    if (this.done(n)) return; const level = (this.level || 0) + bonus, left = { n: count }; const biome = this.G.drift.region(x, z).a;
    for (let k = 0; k < count; k++) { const a = this.rng.range(0, 6.28); this.foe(x + Math.cos(a) * 3.5 * (k ? 1 : 0.4), z + Math.sin(a) * 3.5 * (k ? 1 : 0.4), makeFoe((hashString(this.key(n + k)) ^ this.G.drift.seed) >>> 0, level, this.G.difficulty(), biome), { rich: 1 + bonus * 0.6, ...o, beaten: () => { if (--left.n <= 0) { this.finish(n); o.cleared?.(); } } }); }
  }

  /* Rooms */
  rooms(plan, { theme, locked } = {}) {
    const { site } = this, wall = (this.kits.WallAstra_Straight ||= []), floor = (this.kits.Platform_DarkPlates ||= []), X = site.x, Z = site.z, H = 3.6;
    for (let z = 0; z < plan.h; z++) for (let x = 0; x < plan.w; x++) floor.push([X + (x + 0.5 - plan.w / 2) * UNIT, this.y, Z + (z + 0.5 - plan.h / 2) * UNIT, 0]);
    const FACE = [[-1, 0, 0], [1, 0, Math.PI], [0, 1, Math.PI / 2], [0, -1, -Math.PI / 2]];
    for (const e of plan.edges) {
      const x = X + e.px, z = Z + e.pz, v = e.vertical;
      if (e.kind === "wall") { for (const [fx, fz, yaw] of FACE) if ((fx !== 0) === v) wall.push([x - fx * 0.624, this.y, z - fz * 0.624, yaw, [0.4, 1.2, 1]]); this.colliders.push({ x, z, hw: v ? 0.5 : 2, hd: v ? 2 : 0.5, y0: this.y, y1: this.y + H }); }
      else if (e.kind === "gap") { const n = this.rng.int(3); for (let k = 0; k < n + 1; k++) this.solid(x + this.rng.range(-1.3, 1.3), z + this.rng.range(-1.3, 1.3), this.rng.range(0.4, 1.1), this.rng.range(0.15, 0.5), this.rng.range(0.4, 1), this.rng.pick(SCRAP), { yaw: this.rng.range(0, 3) }); }
      else this.door(x, z, v, e, plan, { locked: e.kind === "arch" ? locked : null });
    }
    for (const o of plan.rooms) {
      const cx = X + o.cx, cz = Z + o.cz, color = theme && o.kind === "hall" ? THEMES[theme].a : LIGHT[o.kind]; for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.b.box([cx + dx * o.mw / 2, this.y + 1.95, cz + dz * o.mh / 2], [1.15, 3.9, 1.15], 0x39434c);
      this.lamp(cx, 3.1, cz, color, o.kind === "hall" ? 46 : o.kind === "court" ? 34 : 24, o.kind === "hall" ? 26 : 15, o.kind !== "hall" && o.kind !== "court");
      if (o.mw < 15) for (let k = 0; k < Math.max(1, o.mw / 5); k++) this.b.box([cx + (k + 0.5 - o.mw / 10) * 5, this.y + 3.85, cz], [0.22, 0.26, o.mh], 0x2c343b); this.g.box([cx, this.y + 0.06, cz - o.mh / 2 + 0.62], [o.mw * 0.6, 0.05, 0.05], color, 0, { power: 1.8 });
    }
  }
  door(x, z, v, e, plan, { locked } = {}) {
    const side = (k, w, h, y, c) => { const at = v ? [x, this.y + y, z + k] : [x + k, this.y + y, z]; this.b.box(at, v ? [0.7, h, w] : [w, h, 0.7], c); }; side(-1.5, 1, 3.6, 1.8, 0x39434c); side(1.5, 1, 3.6, 1.8, 0x39434c); side(0, 2, 0.6, 3.3, 0x4a545d);
    for (const k of [-1.5, 1.5]) this.colliders.push({ x: v ? x : x + k, z: v ? z + k : z, hw: v ? 0.4 : 0.5, hd: v ? 0.5 : 0.4, y0: this.y, y1: this.y + 3.6 });
    const b = new Builder(), l = new Builder(); b.box([0, 1.5, 0], v ? [0.18, 3, 2] : [2, 3, 0.18], 0x59656c); for (const h of [0.6, 1.5, 2.4]) b.box([0, h, 0], v ? [0.24, 0.12, 2] : [2, 0.12, 0.24], 0x37424a); l.box([0, 1.5, 0], v ? [0.26, 1.2, 0.07] : [0.07, 1.2, 0.26], locked ? 0xff5a48 : 0x7fe3ff, 0, { power: 2 });
    const panel = new THREE.Group(); panel.add(b.mesh(), l.mesh(GLOW)); panel.position.set(x, this.y, z); this.root.add(panel); const c = { x, z, hw: v ? 0.2 : 1, hd: v ? 1 : 0.2, y0: this.y, y1: this.y + 3 }; this.colliders.push(c); const d = { x, z, panel, c, open: 0, locked: locked || null }; this.doors.push(d);
    // The sign over each side names the room beyond it.
    for (const [room, s] of [[e.a, 1], [e.b, -1]]) { const r = plan.rooms[room]; if (!r || !ROOMS[r.kind].sign) continue; const t = this.text(ROOMS[r.kind].sign, v ? x + s * 0.55 : x, 3.35, v ? z : z + s * 0.55, { size: 0.3, sub: ROOMS[r.kind].hint, width: 30 }); t.userData.side = { x, z, v, s }; if (r.kind === "armoury") (this.armoury ||= []).push(d); }
    return d;
  }
  updateDoors(p, dt) { for (const d of this.doors) { const near = Math.hypot(p.x - d.x, p.z - d.z), lock = d.locked?.(); if (lock && near < 4 && !d.told) { d.told = true; this.G.hint(lock); } const want = near < 3.6 && !lock ? 1 : 0; if (want && d.open < 0.05 && !d.snd) { ui.door(); d.snd = true; } if (!want) d.snd = false; d.open += (want - d.open) * (1 - Math.exp(-9 * dt)); d.panel.position.y = this.y + d.open * 2.85; d.panel.scale.y = 1 - d.open * 0.8; d.c.y0 = d.open > 0.6 ? this.y + 90 : this.y; d.c.y1 = d.c.y0 + 3; } for (const l of this.labels) if (l.userData.side) { const q = l.userData.side; l.visible = (q.v ? p.x - q.x : p.z - q.z) * q.s > 0 && Math.hypot(p.x - q.x, p.z - q.z) < 17; } }

  /* Where modules are bought, sold, fitted and taken out: by hand. */
  shelf(x, z, id, thing) {
    const color = SLOT_COLOR[MODULES[id].slot], b = new Builder(), l = new Builder(), s = MODULES[id].slot; if (s === "core") { b.add("ball", [0, 0, 0], [0.26, 0.26, 0.26], 0x59656c); l.add("ring", [0, 0, 0], [0.2, 0.2, 0.2], color, [1.2, 0, 0], { power: 2 }); } else if (s === "high") { b.add("cyl", [0, 0, 0], [0.13, 0.42, 0.13], 0x59656c, [0, 0, 1.2]); l.add("ball", [0.2, 0.08, 0], [0.12, 0.12, 0.12], color, [0, 0, 0], { power: 2.4 }); } else if (s === "mid") { b.box([0, 0, 0], [0.34, 0.09, 0.26], 0x37424a); for (let k = -1; k < 2; k++) l.box([k * 0.1, 0.055, 0], [0.05, 0.02, 0.2], color, 0, { power: 2 }); } else { b.add("hex", [0, 0, 0], [0.38, 0.13, 0.38], 0x6d5a45); l.add("ring", [0, 0.07, 0], [0.14, 0.14, 0.14], color, [1.57, 0, 0], { power: 1.8 }); }
    const g = new THREE.Group(); g.add(b.mesh(), l.mesh(GLOW)); g.position.set(x, thing.y, z); return { g, thing: { x, z, r: 0.33, hold: 0.55, reach: 4.4, label: MODULES[id].name, voice: moduleLine(id), mesh: g, spin: true, module: id, ...thing } };
  }
  addBench(x, z, yaw) { this.bench = { x, z, yaw, group: null }; this.b.add("cyl", [x, this.y + 0.06, z], [3, 0.12, 3], 0x39434c); this.g.add("ring", [x, this.y + 0.13, z], [1.45, 1.45, 1.45], 0x7fe3ff, [1.5708, 0, 0], { power: 1.5 }); this.lamp(x, 3.4, z, 0x7fe3ff, 20, 11, false); this.refreshBench(); }
  refreshBench() {
    const B = this.bench, c = this.G.campaign; if (!B || !c) return; if (B.group) { release(B.group); this.things = this.things.filter((t) => !t.bench); } B.group = new THREE.Group(); this.root.add(B.group);
    const order = ["core", "high", "mid", "low"], fitted = Object.values(c.s.fit).flat(), list = [...c.s.owned].sort((a, b) => order.indexOf(MODULES[a].slot) - order.indexOf(MODULES[b].slot)), cols = Math.max(1, Math.ceil(list.length / 3)), step = Math.min(0.27, 2.7 / cols), posts = new Builder(), marks = new Builder();
    list.forEach((id, k) => { const col = Math.floor(k / 3), row = k % 3, a = B.yaw + (col - (cols - 1) / 2) * step, x = B.x + Math.sin(a) * 2.8, z = B.z + Math.cos(a) * 2.8, y = this.y + 0.8 + row * 0.6, on = fitted.includes(id), m = MODULES[id], q = this.shelf(x, z, id, { y, bench: true, label: m.name, sub: `${m.text} ${m.cpu} CPU, ${m.grid} grid. ${on ? (m.slot === "core" ? "Fitted." : "Fitted. Hold to take it out.") : "Hold to fit it."}`, act: () => { this.G.fit(id, on); } }); if (row === 0) posts.box([x + Math.sin(a) * 0.2, this.y + 1.2, z + Math.cos(a) * 0.2], [0.07, 2.4, 0.07], 0x39434c); if (on) marks.add("ring", [x, y, z], [0.27, 0.27, 0.27], 0x7df0ae, [0, a, 0], { power: 2 }); B.group.add(q.g); this.things.push(q.thing); });
    for (const m of [posts.mesh(), marks.mesh(GLOW)]) if (m) B.group.add(m);
  }
  refreshStall() {
    const c = this.G.campaign, S = this.stall; if (!S || !c) return; if (S.group) { release(S.group); this.things = this.things.filter((t) => !t.stall); } S.group = new THREE.Group(); this.root.add(S.group); const fitted = Object.values(c.s.fit).flat();
    S.stock.filter((id) => !c.s.owned.includes(id)).forEach((id, k) => { const a = -1.05 + k * 0.42, q = this.shelf(S.x + Math.sin(a) * 3.6, S.z - Math.cos(a) * 3.6 + 1.4, id, { y: this.y + 1.32, stall: true, label: `${MODULES[id].name}, ${c.price(id)} scrip`, sub: MODULES[id].text + " Hold to buy it.", act: () => this.G.buy(id, this) }); S.group.add(q.g); this.things.push(q.thing); });
    c.s.owned.filter((id) => !fitted.includes(id) && !MODULES[id].trophy).slice(0, 7).forEach((id, k) => { const q = this.shelf(S.x + 5.6, S.z + 0.6 + k * 0.62, id, { y: this.y + 1.2, stall: true, voice: null, label: `Sell ${MODULES[id].name}`, sub: `The trader gives ${Math.round(c.price(id) * 0.6)} scrip.`, hold: 0.9, act: () => this.G.sell(id, this) }); S.group.add(q.g); this.things.push(q.thing); });
  }
  cradle(x, z) { this.solid(x, z + 1.1, 1.6, 2.5, 0.25, 0x37424a); this.b.box([x, this.y + 0.1, z], [1.7, 0.2, 1.4], 0x59656c); this.g.box([x, this.y + 2.35, z + 0.95], [1.1, 0.07, 0.07], 0x7fe3ff, 0, { power: 3 }); for (const s of [-1, 1]) this.g.box([x + s * 0.75, this.y + 1.2, z + 0.94], [0.05, 1.9, 0.05], 0x7fe3ff, 0, { power: 1.8 }); this.lamp(x, 2.2, z, 0x7fe3ff, 16, 9, false); this.spawn = { x, z: z - 1.1 }; }
}

const MAKE = {
  // The seven hulls of the story.
  hull(P, s) {
    const c = CHAPTERS[s.chapter], lay = (n) => { const q = building((P.G.drift.seed ^ (s.chapter * 7717 + 5)) + n * 991, { w: 11, h: 13, hall: 7, ruin: 0.05 }), e = q.rooms[q.entry]; return n > 60 || (e.mw > 11 && e.mh > 11) ? q : lay(n + 1); }, plan = lay(0), t = THEMES[s.theme], C = P.G.campaign; P.level = s.chapter; P.plan = plan; const shut = () => (C && !C.open(s.chapter) ? "locked" : null);
    P.rooms(plan, { theme: s.theme, locked: shut }); const hall = plan.rooms.find((r) => r.kind === "hall"); P.hall = { x: s.x + hall.cx, z: s.z + hall.cz, w: hall.mw, h: hall.mh };
    const d = new THREE.Group(), sky = P.G.stage.land.panos[0].texture; P.tick = DRESS[s.theme]?.(d, t, P.rng, sky); d.traverse((o) => { if (o.isMesh) cutaway(o.material); }); d.position.set(P.hall.x, P.y, P.hall.z - P.hall.h / 2 + 5.4); P.root.add(d); for (const k of [-1, 1]) { P.lamp(P.hall.x + k * 9, 3.4, P.hall.z - 6, k < 0 ? t.a : t.b, 34, 19, false); (P.kits.Column_Pipes ||= []).push([P.hall.x + k * 13, P.y, P.hall.z + 12.6, 0], [P.hall.x + k * 13, P.y, P.hall.z - 4, 0]); }
    P.colliders.push({ x: P.hall.x, z: P.hall.z - P.hall.h / 2 + 1.4, hw: 13, hd: 1.4, y0: P.y, y1: P.y + 3 });
    // A mast tall enough to find from the last hull.
    for (let k = 0; k < 12; k++) { const h = 6 + k * 7, w = 2.6 - k * 0.17; P.b.box([s.x + 24.5, P.y + h - 2.5, s.z - 18], [w, 7.2, w], k % 2 ? 0x4a545d : 0x39434c, k * 0.2); } P.g.add("ball", [s.x + 24.5, P.y + 88, s.z - 18], [3, 3, 3], t.b, [0, 0, 0], { power: 4 }); P.colliders.push({ x: s.x + 24.5, z: s.z - 18, r: 1.8, y0: P.y, y1: P.y + 80 });
    const way = plan.way; P.text(`THE ${c.hull}`, s.x + way.px, 5, s.z + way.pz + 0.8, { size: 0.9, sub: c.blurb, width: 40 });
    const home = plan.rooms[plan.entry]; P.cradle(s.x + home.cx + Math.min(2.4, home.mw / 2 - 2.6), s.z + home.cz + home.mh / 2 - 2.6 - 0); P.home = home; const bx = s.x + home.cx - Math.min(2, home.mw / 2 - 3), bz = s.z + home.cz; P.addBench(bx, bz, -Math.PI / 2 * 1);
    let n = 0; for (const o of plan.rooms) furnish(P, o, n++, plan); if (!P.done("boss")) { const foe = makeGuardian(s.theme, P.G.drift.seed, P.G.difficulty()); P.boss = { foe }; P.foe(P.hall.x, P.hall.z - 4, foe, { name: CAST[s.theme].name + ", " + foe.epithet, roam: 0, boss: s.chapter, yaw: 0 }).then((f) => { P.boss = f; }); const ring = new Builder(); ring.add("ring", [P.hall.x, P.y + 0.06, P.hall.z - 4], [5.5, 5.5, 2], t.b, [1.5708, 0, 0], { power: 1.8 }); P.ring = ring.mesh(GLOW); P.root.add(P.ring); }
    P.lamp(s.x + way.px, 4, s.z + way.pz + 3, t.b, 26, 15, false);
  },
  wreck(P, s) {
    P.level = P.G.drift.levelAt(s.x, s.z); const r = P.rng, plan = building(s.seed, { w: 9 + r.int(4), h: 9 + r.int(4), ruin: 0.2 }); P.plan = plan; const court = plan.rooms.find((o) => o.kind === "court"); P.rooms(plan);
    if (court && !P.done("yard")) { const lock = () => (P.done("yard") ? null : "locked2"); for (const d of P.armoury || []) d.locked = lock; P.pack("yard", s.x + court.cx, s.z + court.cz, 1 + (r.next() < 0.25 + P.level * 0.06 ? 1 : 0), 0, { hold: { x: s.x + court.cx, z: s.z + court.cz, m: court.mw / 2 - 9 }, roam: court.mw / 4 }); }
    let n = 0; for (const o of plan.rooms) furnish(P, o, n++, plan); const ring = r.range(9, 15); P.b.add("ring", [s.x + 4, P.y + ring * 0.42, s.z - plan.h * 2 - 5], [ring, ring, ring * 1.5], 0x4a545d, [0.1, 0.3, 0.2]);
  },
  camp(P, s) {
    P.level = P.G.drift.levelAt(s.x, s.z); const r = P.rng; for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28 + 0.3; if (k === 2 || k === 6) continue; P.solid(s.x + Math.cos(a) * 13, s.z + Math.sin(a) * 13, r.range(2, 3.6), r.range(0.9, 1.9), 0.3, r.pick(SCRAP), { yaw: -a + 1.57 }); }
    P.b.add("cone", [s.x, P.y + 0.3, s.z - 7], [2, 0.7, 2], 0x2f2825); P.g.add("rock", [s.x, P.y + 0.5, s.z - 7], [0.8, 0.7, 0.8], 0xff7a2a, [0, 0, 0], { power: 2.6 }); P.lamp(s.x, 1.7, s.z - 7, 0xff8a3c, 42, 18, false); P.pack("pack", s.x, s.z, 1 + (P.level > 1 && r.next() < 0.6 ? 1 : 0) + (P.level > 4 && r.next() < 0.4 ? 1 : 0), 0, { roam: 6 }); P.wreckage("heap", s.x + 8, s.z - 6.5, 1.2, 4, 0.16);
  },
  derelict(P, s) {
    P.level = P.G.drift.levelAt(s.x, s.z); const r = P.rng, c = r.pick([0x5d5348, 0x4a545d, 0x3f5a62]), yaw = r.range(-0.4, 0.4); P.b.add("cyl", [s.x, P.y + 1.5, s.z], [3.8, 9, 3.8], c, [1.5708, yaw, 0.12]); P.colliders.push({ x: s.x, z: s.z, hw: 1.9, hd: 4.4, y0: P.y, y1: P.y + 3.3 }); for (const k of [-1, 1]) { P.b.box([s.x + k * 3, P.y + 1.4, s.z + 1.5], [3.4, 0.2, 2.4], 0x37424a, yaw, {}); P.b.add("cyl", [s.x + k * 1.3, P.y + 1.4, s.z + 5], [1.3, 1.6, 1.3], 0x2c343b, [1.5708, yaw, 0]); P.g.add("cyl", [s.x + k * 1.3, P.y + 1.4, s.z + 5.75], [0.9, 0.1, 0.9], 0xff8a3c, [1.5708, yaw, 0], { power: 1.6 }); } P.lamp(s.x, 2.4, s.z + 7, 0xff9a5a, 26, 14, false); for (let k = 0; k < 7; k++) { const side = k % 2 ? 1 : -1; P.part("p" + k, s.x + side * 2.25, 0.7 + (k % 3) * 0.6, s.z - 3.4 + k * 1.1, { gold: k === 3 && r.next() < 0.45, scale: 1.2 }); } if (r.next() < 0.3) P.read(s.x + 3.4, 0.4, s.z - 3.6, "log"); if (P.level > 1.5 && r.next() < 0.3) P.pack("late", s.x - 7, s.z + 6, 1);
  },
  trader(P, s) {
    P.b.box([s.x, P.y + 0.04, s.z], [15, 0.1, 12], 0x39434c); for (const [x, z] of [[-6.5, -5], [6.5, -5]]) { P.b.box([s.x + x, P.y + 2, s.z + z], [0.18, 4, 0.18], 0x59656c); P.lamp(s.x + x, 4.1, s.z + z, 0x7df0ae, 26, 14); } P.b.box([s.x, P.y + 4, s.z - 4.6], [13.4, 0.12, 3.2], 0x6b4a32, 0, {}); for (let k = 0; k < 6; k++) { const a = -1.05 + k * 0.42; P.solid(s.x + Math.sin(a) * 3.6, s.z - Math.cos(a) * 3.6 + 1.4, 0.5, 1, 0.5, 0x4a545d); } P.solid(s.x + 5.6, s.z + 2.4, 0.6, 0.9, 5, 0x5d5348); P.text("TRADER", s.x, 4.9, s.z - 3, { size: 0.55, color: "#a9f5cb" }); P.text("Sell", s.x + 5.6, 2.1, s.z + 2.4, { size: 0.3, color: "#a9f5cb" });
    P.foe(s.x, s.z - 4.2, makeFoe(s.seed ?? 7, 1, P.G.difficulty(), "garden"), { friendly: true, yaw: 0, roam: 0 }); P.stall = { x: s.x, z: s.z, stock: P.G.campaign?.stock(s.seed ?? 7) || [] }; P.refreshStall(); P.addBench(s.x - 3.6, s.z + 3.4, -Math.PI / 2);
  },
  relay(P, s) {
    const h = 22; for (let k = 0; k < 4; k++) P.b.add("cyl", [s.x + (k % 2 ? 0.7 : -0.7), P.y + h / 2, s.z + (k < 2 ? 0.7 : -0.7)], [0.16, h, 0.16], 0x59656c, [k < 2 ? -0.028 : 0.028, 0, k % 2 ? 0.028 : -0.028]); for (let k = 1; k < 8; k++) P.b.box([s.x, P.y + k * 2.7, s.z], [1.5 - k * 0.12, 0.1, 1.5 - k * 0.12], 0x4a545d, k * 0.4); P.g.add("ball", [s.x, P.y + h + 0.3, s.z], [0.8, 0.8, 0.8], 0xff5a48, [0, 0, 0], { power: 4 }); P.colliders.push({ x: s.x, z: s.z, r: 0.9, y0: P.y, y1: P.y + h }); P.solid(s.x, s.z + 2.6, 0.9, 1.05, 0.5, 0x37424a); P.g.add("cyl", [s.x, P.y + 1.18, s.z + 2.6], [0.4, 0.12, 0.4], 0x7fe3ff, [0.6, 0, 0], { power: 1.8 }); P.lamp(s.x, 2.6, s.z + 3, 0x7fe3ff, 20, 12, false);
    P.things.push({ x: s.x, y: P.y + 1.18, z: s.z + 2.6, r: 0.42, reach: 3.6, hold: 1.3, label: "Relay dial", sub: "Hold it and listen. It also marks what's nearby.", act: () => { P.G.tune(SIGNALS[hashString(s.id) % SIGNALS.length], s); if (!P.done("tuned")) { P.finish("tuned"); P.G.pay(12); } } });
  },
  gate(P, s) {
    P.b.add("cyl", [s.x, P.y + 0.08, s.z], [14, 0.16, 14], 0x39434c); P.lamp(s.x, 4.6, s.z, 0xb98cff, 34, 17, false); P.arch(s.x - 3.6, s.z, 0.3, "Homeward", () => P.G.warpHome(), { color: 0x7fe3ff, sub: "The last hull you stood in", once: false }); P.arch(s.x + 3.6, s.z, -0.3, "Far", () => P.G.warpFar(s), { color: 0xb98cff, sub: "Nobody knows", once: false });
  },
  doors(P, s) {
    P.level = P.G.drift.levelAt(s.x, s.z); P.b.add("cyl", [s.x, P.y + 0.08, s.z], [19, 0.16, 19], 0x39434c); if (P.done("chosen")) return void P.text("The doors are gone.", s.x, 1.6, s.z, { size: 0.3 }); const list = [["safe", "Small and quiet", 0x7df0ae], ["loud", "Loud and rich", 0xff6a4c], ["odd", "It hums", 0xb98cff]].sort(() => P.rng.next() - 0.5);
    list.forEach(([k, t, color], n) => P.arch(s.x + (n - 1) * 4.8, s.z - 2 + Math.abs(n - 1) * 1.1, (1 - n) * 0.28, t, () => { P.finish("chosen"); for (const g of [...P.gates]) g.remove(); P.G.say("narrator", DOOR_LINES[k]); if (k === "safe") P.G.pay(45 + Math.round(P.level * 12)); else if (k === "loud") P.pack("loud", s.x, s.z - 6, 1, 1.5, { alert: true, module: true }); else P.G.warpFar(s, 500); }, { color })); P.lamp(s.x, 4.5, s.z + 2, 0xffd9a0, 30, 17, false);
  },
  event(P, s) {
    P.level = P.G.drift.levelAt(s.x, s.z); const e = P.G.campaign?.eventFor(s.seed); if (!e || P.done("event")) return MAKE.derelict(P, s); P.event = e; P.lamp(s.x, 3.4, s.z + 2.5, 0xffc890, 30, 15, false); const r = new RNG(s.seed), hold = (k, x, y, z, o = {}) => { const c = e.choices[k]; P.things.push({ x: s.x + x, y: P.y + y, z: s.z + z, r: 0.55, reach: 4, hold: c.act === "strip" ? 1.8 : 1.2, strip: c.act === "strip", label: c.text, sub: c.cost ? `Costs ${c.cost} scrip` : "", event: true, act: () => P.G.event(P, e, c, r), ...o }); }, stand = (k, x, z, seconds, moving) => { const c = e.choices[k]; P.g.add("ring", [s.x + x, P.y + 0.07, s.z + z], [1.7, 1.7, 1.7], 0xffb067, [1.5708, 0, 0], { power: 1.8 }); const l = P.text(c.text, s.x + x, 2.5, s.z + z, { size: 0.3, sub: moving ? "Move about inside the ring" : "Stand in the ring" }); l.userData.event = true; P.zone = { x: s.x + x, z: s.z + z, r: 1.7, need: seconds, moving, t: 0, act: () => P.G.event(P, e, c, r) }; };
    if (e.id === "e1") { P.solid(s.x, s.z - 1, 6, 2.6, 2.8, 0x5d5348, { yaw: 0.1 }); P.b.box([s.x - 1.5, P.y + 1.3, s.z + 0.55], [1.5, 1.7, 0.2], 0x8a6a34, 0.1); P.g.box([s.x + 2.4, P.y + 2, s.z + 0.35], [0.5, 0.14, 0.1], 0xffb45c, 0.1, { power: 3 }); hold(0, -1.5, 1.4, 0.8); hold(1, 1.6, 1.4, 0.7); }
    else if (e.id === "e2") { for (const k of [-3, 3]) P.solid(s.x + k, s.z, 0.35, 2.4, 0.35, 0x59656c); P.b.add("cyl", [s.x, P.y + 1.1, s.z], [0.06, 6, 0.06], 0xb98a2c, [0, 0, 1.5708]); P.b.add("cyl", [s.x - 2.2, P.y + 0.9, s.z + 0.4], [0.3, 0.34, 0.3], 0xb9c2c9); hold(0, -2.2, 0.95, 0.4); const c = e.choices[1]; P.gates.push({ x: s.x + 0.4, z: s.z, yaw: 0, w: 4.6, once: true, event: true, act: () => P.G.event(P, e, c, r) }); const l = P.text(c.text, s.x + 0.6, 2.2, s.z, { size: 0.3, sub: "Keep walking" }); l.userData.event = true; for (let k = 0; k < 3; k++) P.foe(s.x - 2 + k * 2, s.z - 5, makeFoe(s.seed + k, 0, P.G.difficulty(), "bone"), { friendly: true, yaw: 0, roam: 0 }); }
    else if (e.id === "e3") { P.cradle(s.x, s.z); P.text("7,040", s.x, 2.9, s.z + 1, { size: 0.3 }); P.solid(s.x + 2.1, s.z - 0.6, 0.9, 1.1, 0.7, 0x4a545d); P.g.box([s.x + 2.1, P.y + 0.8, s.z - 0.2], [0.5, 0.05, 0.06], 0xffb067, 0, { power: 2 }); hold(0, 2.1, 0.8, -0.2, { strip: true }); hold(1, 0, 0.7, 0); }
    else if (e.id === "e4") { for (const k of [-1, 1]) { P.b.add("box", [s.x + k * 3, P.y + 3, s.z - 2], [0.5, 6.6, 0.5], 0x59656c, [0, 0, k * 0.16]); P.colliders.push({ x: s.x + k * 3.5, z: s.z - 2, r: 0.5, y0: P.y, y1: P.y + 5 }); } P.b.box([s.x, P.y + 6.2, s.z - 2], [6, 0.7, 5], 0x4a545d, 0.05); P.g.box([s.x + 3.3, P.y + 1.4, s.z - 1.7], [0.1, 0.8, 0.1], 0xff5a48, 0, { power: 2.5 }); hold(1, 3.3, 1.4, -1.7, { hold: 3 }); stand(0, -0.4, -1.4, 3); }
    else if (e.id === "e5") { P.solid(s.x - 2.4, s.z - 1.6, 1.4, 1.5, 1, 0x6b4a32); P.b.add("cyl", [s.x - 2.4, P.y + 1.55, s.z - 1.6], [0.9, 0.06, 0.9], 0x14181c); P.g.add("ring", [s.x - 2.4, P.y + 1.6, s.z - 1.6], [0.36, 0.36, 0.36], 0xffb067, [1.5708, 0, 0], { power: 1.6 }); hold(0, -2.4, 1.62, -1.6); stand(1, 1.8, 0.6, 4, true); }
    else { P.foe(s.x, s.z, { ...makeFoe(s.seed, 0, P.G.difficulty()), id: "exile", look: {} }, { friendly: true, sitting: true, yaw: 0.2, roam: 0 }); P.text("6,112", s.x, 2.3, s.z, { size: 0.26 }); hold(1, 0, 0.9, 0.2); stand(0, 2.6, 0.6, 4); }
  },
  // Between lives: the menu, except that you walk through it.
  hub(P, s) {
    P.b.add("cyl", [0, P.y - 0.15, 0], [48, 0.3, 48], 0x39434c); for (let k = 0; k < 36; k++) { const a = k / 36 * 6.283; P.b.box([Math.sin(a) * 23.6, P.y + 0.2, Math.cos(a) * 23.6], [3.6, 0.5, 0.5], k % 2 ? 0x59656c : 0x2c343b, a); } for (const r of [9, 16]) P.g.add("ring", [0, P.y + 0.03, 0], [r, r, 1], 0x3a6a80, [1.5708, 0, 0], { power: 0.8 }); for (let k = 0; k < 6; k++) { const a = k * 1.047 + 0.52; P.solid(Math.sin(a) * 21, Math.cos(a) * 21, 0.9, 7, 0.9, 0x4a545d, { yaw: a }); P.lamp(Math.sin(a) * 19.8, 5, Math.cos(a) * 19.8, k % 2 ? 0xffb067 : 0x7fe3ff, 30, 18); } for (let k = 0; k < 40; k++) { const a = k * 0.157; P.colliders.push({ x: Math.sin(a) * 24, z: Math.cos(a) * 24, r: 1.3, y0: P.y - 4, y1: P.y + 9 }); } P.cradle(0, 6); P.G.dressHub(P);
  }
};
function furnish(P, o, n, plan) {
  const r = P.rng, x = P.site.x + o.cx, z = P.site.z + o.cz, w = o.mw / 2 - 1.5, h = o.mh / 2 - 1.5, side = (k) => [x + (k % 2 ? 1 : -1) * w * 0.72, z + (k < 2 ? -1 : 1) * h * 0.72];
  if (o.kind === "workshop") { P.wreckage("w" + n, x - w * 0.3, z - h * 0.25, 0.95, 3); if (o.mw * o.mh > 90) P.wreckage("v" + n, x + w * 0.6, z + h * 0.5, 0.85, 2); }
  else if (o.kind === "galley") { const [a, b] = side(0); P.solid(a, b, 1.4, 0.85, 0.7, 0x6b4a32); if (r.next() < 0.42) P.read(a, 0.95, b, "log" + n); else P.part("tin" + n, a, 1, b, { name: "tin with a folded lid" }); for (let k = 0; k < 2; k++) (P.kits.Prop_Crate4 ||= []).push([x + w * 0.7, P.y + 0.45, z + h * (0.2 + k * 0.5), k, 0.8]); }
  else if (o.kind === "cryo") for (let k = 0; k < 4; k++) { const [a, b] = side(k); P.solid(a, b, 0.9, 1.9, 0.8, 0x5d7583); P.g.box([a, P.y + 1.3, b + 0.42], [0.5, 0.9, 0.03], k === 1 ? 0x4dffa0 : 0x27506a, 0, { power: k === 1 ? 1.6 : 0.7 }); if (k === 2 && r.next() < 0.3) P.part("cold" + n, a, 0.9, b + 0.6, { gold: r.next() < 0.3 }); }
  else if (o.kind === "armoury") { P.solid(x, z - h * 0.4, 1.8, 0.8, 0.7, 0x37424a); P.part("arm" + n, x, 1.05, z - h * 0.4, { gold: true }); P.part("arn" + n, x + 0.6, 1, z - h * 0.4); }
  else if (o.kind === "chapel") { P.solid(x, z - h * 0.5, 0.5, 1.1, 0.5, 0x4a545d); P.g.add("ball", [x, P.y + 1.3, z - h * 0.5], [0.3, 0.3, 0.3], 0xc79bff, [0, 0, 0], { power: 2 }); P.things.push({ x, y: P.y + 1.3, z: z - h * 0.5, r: 0.4, reach: 3.6, hold: 0.8, label: "A recorder", sub: "Somebody left it running", act: () => P.G.tune(SIGNALS[hashString(P.key("c" + n)) % SIGNALS.length]) }); for (const k of [-1, 1]) P.solid(x + k * w * 0.4, z + h * 0.4, 1.4, 0.45, 0.4, 0x6b4a32); }
}
