// Rigid bodies, by Rapier. Crates, barrels, loose stones, falling trees and
// the pieces of broken bots are real objects with mass, friction and spin.
// Gravity points at the middle of the planet, so it is applied by hand.
import { onFace, toFace } from "./universe.js";
import { add, cross, dist, dot, len, mul, norm, sub } from "./vec.js";

const xyz = (a) => ({ x: a[0], y: a[1], z: a[2] }), arr = (v) => [v.x, v.y, v.z];
const FIXED = 1, LOOSE = 2, LIVE = 4, group = (is, meets) => (is << 16) | meets;
// A rotation that stands something up at `up`, turned by `angle`.
export function stand(up, angle = 0, side = norm(cross([0.31, 0.9, 0.21], up))) { const c = Math.cos(angle), s = Math.sin(angle), t = cross(up, side); const x = add(mul(side, c), t, s), z = cross(x, up); return quat(x, up, z); }
export function quat(x, y, z) { const t = x[0] + y[1] + z[2]; let q; if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; } else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; } else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; } else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; } return { x: q[0], y: q[1], z: q[2], w: q[3] }; }

export class Physics {
  constructor(R, place) { this.R = R; this.place = place; this.world = new R.World({ x: 0, y: 0, z: 0 }); this.world.timestep = 1 / 60; this.things = new Set(); this.byBody = new Map(); this.trunks = new Map(); this.supply = null; this.tiles = new Map(); this.walls = new Map(); this.people = new Map(); this.events = []; this.queue = new R.EventQueue(true); this.t = 0; }
  // `shape` is ["box", x, y, z], ["ball", r], ["can", r, tall] or ["pill", r, tall].
  collider(shape, density = 1) { const C = this.R.ColliderDesc, [k, a, b, c] = shape; const d = k === "box" ? C.cuboid(a / 2, b / 2, c / 2) : k === "ball" ? C.ball(a) : k === "can" ? C.cylinder(b / 2, a) : C.capsule(b / 2, a); return d.setDensity(density).setFriction(0.8).setRestitution(k === "ball" ? 0.35 : 0.12); }
  loose(kind, shape, at, rot, { density = 1, v, spin, life = Infinity, hp = Infinity, ...more } = {}) {
    const B = this.R.RigidBodyDesc.dynamic().setTranslation(...at).setRotation(rot).setLinearDamping(0.12).setAngularDamping(0.5).setCcdEnabled(!!v); if (v) B.setLinvel(...v); if (spin) B.setAngvel(xyz(spin)); const body = this.world.createRigidBody(B); this.world.createCollider(this.collider(shape, density).setCollisionGroups(group(LOOSE, FIXED | LOOSE | LIVE)).setActiveEvents(this.R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(body.mass() * 200 + 60), body);
    const t = { kind, shape, body, life, hp, age: 0, size: Math.max(...shape.slice(1)) / 2 * (shape[0] === "box" ? 1.3 : 1.05), mass: body.mass(), struck: 0, ...more }; this.things.add(t); this.byBody.set(body.handle, t); return t;
  }
  drop(t) { if (this.things.delete(t)) { this.byBody.delete(t.body.handle); this.world.removeRigidBody(t.body); } t.gone = true; }
  still(key, list) { if (this.walls.has(key)) return; this.walls.set(key, list.map(({ shape, at, rot, o }) => { const c = this.world.createCollider(this.collider(shape).setTranslation(...at).setRotation(rot).setCollisionGroups(group(FIXED, LOOSE))); if (o?.tree) this.trunks.set(o.id, c); return c; })); }
  clear(key) { for (const c of this.walls.get(key) || []) if (this.world.getCollider(c.handle)) this.world.removeCollider(c, true); this.walls.delete(key); }
  // A tree comes down away from the blast.
  fell(o, from) { const c = this.trunks.get(o.id); if (c && this.world.getCollider(c.handle)) this.world.removeCollider(c, true); this.trunks.delete(o.id); this.place.flora.felled.add(o.id); const r = Math.max(0.22, o.core * 0.8), t = this.loose("tree", ["pill", r, Math.max(0.3, o.tall - 2 * r)], add(o.at, o.d, o.tall / 2 + 0.06), stand(o.d, o.turn), { density: 70, life: 14, plant: o }), way = add(sub(o.at, from), o.d, -dot(sub(o.at, from), o.d)); this.push(t, mul(norm(len(way) > 0.1 ? way : o.s), t.mass * 2.6), add(this.at(t), o.d, o.tall * 0.45)); return t; }
  // The very same triangles that are drawn, in squares about 27 m across.
  tile(f, i, j) {
    const id = f * 1e8 + i * 1e4 + j, have = this.tiles.get(id); if (have) { have.used = this.t; return; } const p = this.place.planet, N = 20, G = 2 ** p.deep, w = N + 1, ready = this.supply?.(f, i, j), v = ready || new Float32Array(w * w * 3), ix = new Uint32Array(N * N * 6); let k = 0;
    if (!ready) for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const d = onFace(f, (i + x / N) / G * 2 - 1, (j + y / N) / G * 2 - 1), r = p.surface(d); v[k++] = d[0] * r; v[k++] = d[1] * r; v[k++] = d[2] * r; } k = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = y * w + x, b = a + 1, c = a + w, d = c + 1; for (const q of (x + y) & 1 ? [a, b, d, a, d, c] : [a, b, c, b, d, c]) ix[k++] = q; }
    const c = this.world.createCollider(this.R.ColliderDesc.trimesh(v, ix).setFriction(0.95).setCollisionGroups(group(FIXED, LOOSE))), key = "t" + id; this.tiles.set(id, { c, key, used: this.t }); const mid = onFace(f, (i + 0.5) / G * 2 - 1, (j + 0.5) / G * 2 - 1), at = mul(mid, p.surface(mid)); this.still(key, this.place.flora.within(at, 21).flatMap((o) => (o.core ? [{ shape: ["can", o.core, o.tall], at: add(o.at, o.d, o.tall / 2), rot: stand(o.d), o }] : [])));
  }
  ground(p) { const [f, u, v] = toFace(norm(p)), G = 2 ** this.place.planet.deep, x = (u + 1) / 2 * G, y = (v + 1) / 2 * G; for (const a of [-0.3, 0.3]) for (const b of [-0.3, 0.3]) { const i = Math.floor(x + a), j = Math.floor(y + b); if (i >= 0 && j >= 0 && i < G && j < G) this.tile(f, i, j); } }
  // People and bots shove things aside but are not shoved themselves.
  person(o) { let b = this.people.get(o); const mid = add(o.p, o.up, (o.tall || 1.7) / 2 + (o.lift || 0)); if (!b) { b = this.world.createRigidBody(this.R.RigidBodyDesc.kinematicPositionBased().setTranslation(...mid)); const r = Math.min(o.r, (o.tall || 1.7) / 2 - 0.05), h = Math.max(0.05, (o.tall || 1.7) / 2 - r); this.world.createCollider(this.R.ColliderDesc.capsule(h, r).setCollisionGroups(group(LIVE, LOOSE)), b); this.people.set(o, b); } b.setNextKinematicTranslation(xyz(mid)); b.setNextKinematicRotation(stand(o.up)); b.seen = this.t; }
  step(folk) {
    this.t++; for (const o of folk) this.person(o); for (const [o, b] of this.people) if (b.seen !== this.t) { this.world.removeRigidBody(b); this.people.delete(o); }
    const g = this.place.gravity / 60, sea = this.place.planet.seaR; for (const t of this.things) { t.age += 1 / 60; if (t.age > t.life) { this.drop(t); continue; } if (t.body.isSleeping()) continue; const p = arr(t.body.translation()), l = len(p); if (this.t % 6 === 0) this.ground(p); t.body.applyImpulse(xyz(mul(p, -g * t.mass / l)), false); if (sea && l < sea + t.size) { const wet = Math.min(1, (sea + t.size - l) / (2 * t.size)), v = t.body.linvel(), f = t.sinks ? 0.45 : 1.7; t.body.applyImpulse({ x: p[0] / l * g * f * wet * t.mass - v.x * 0.05 * wet * t.mass, y: p[1] / l * g * f * wet * t.mass - v.y * 0.05 * wet * t.mass, z: p[2] / l * g * f * wet * t.mass - v.z * 0.05 * wet * t.mass }, false); } if (l < this.place.planet.surface(mul(p, 1 / l)) - 4) this.drop(t); }
    this.world.step(this.queue); this.queue.drainContactForceEvents((e) => { const a = this.owner(e.collider1()), b = this.owner(e.collider2()); for (const x of [a, b]) if (x && x.age > 0.1) this.events.push({ type: "bump", thing: x, force: e.totalForceMagnitude() / x.mass }); });
    if (this.t % 120 === 0) for (const [id, q] of this.tiles) if (this.t - q.used > 600 && ![...this.things].some((t) => dist(arr(t.body.translation()), this.middle(id)) < 45)) { this.world.removeCollider(q.c, false); this.clear(q.key); this.tiles.delete(id); }
  }
  middle(id) { const f = Math.floor(id / 1e8), i = Math.floor(id % 1e8 / 1e4), j = id % 1e4, G = 2 ** this.place.planet.deep, d = onFace(f, (i + 0.5) / G * 2 - 1, (j + 0.5) / G * 2 - 1); return mul(d, this.place.planet.surface(d)); }
  owner(handle) { const b = this.world.getCollider(handle)?.parent(); return (b && this.byBody.get(b.handle)) || null; }
  at(t) { return arr(t.body.translation()); }
  push(t, impulse, where) { if (where) t.body.applyImpulseAtPoint(xyz(impulse), xyz(where), true); else t.body.applyImpulse(xyz(impulse), true); }
  // A blast throws what it reaches, harder the nearer it is.
  blast(p, r, power) { const up = norm(p); for (const t of this.things) { const q = sub(this.at(t), p), d = len(q); if (d > r + t.size) continue; const k = (1 - d / (r + t.size)) * power * Math.min(t.mass, 60 + t.mass * 0.3); this.push(t, mul(norm(add(mul(q, 1 / (d || 1)), up, 0.55)), k), add(this.at(t), [0.2, 0.1, -0.15], t.size)); } }
  // First loose thing along a line.
  hit(p, d, far) { const h = this.world.castRay(new this.R.Ray(xyz(p), xyz(d)), far, true, undefined, group(LIVE, LOOSE), undefined, undefined, (c) => { const t = this.owner(c.handle); return !!t && t.kind !== "part"; }); return h && { thing: this.owner(h.collider.handle), far: h.timeOfImpact }; }
  // How high the top of a loose thing is above `p`, for standing on.
  under(p, up) { const h = this.world.castRay(new this.R.Ray(xyz(add(p, up, 0.75)), xyz(mul(up, -1))), 1.6, true, undefined, group(LIVE, LOOSE), undefined, undefined, (c) => { const t = this.owner(c.handle); return !!t && t.mass > 25; }); return h ? 0.75 - h.timeOfImpact : -9; }
  // Loose things a body overlaps: it gives way in part, so neither sinks in.
  around(p, r, f) { for (const t of this.things) { if (t.mass < 25) continue; const q = sub(p, this.at(t)); if (dot(q, q) < (r + t.size) ** 2) f(t, q); } }
  dispose() { this.world.free(); this.queue.free(); this.things.clear(); this.gone = true; }
}
