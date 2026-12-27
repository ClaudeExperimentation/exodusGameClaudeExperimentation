// Draws what the physics moves: crates, fuel tanks, stones, scraps, falling trees,
// and what is left of whatever you beat.
import * as THREE from "three";
import { len } from "../sim/vec.js";
import { dress, kit, tinted } from "./kit.js";
import { MATTE, PANEL, Shape } from "./shapes.js";

const PLATE = 0x3a4149; let made = {};
// The original's crate, and a fuel tank that glows red when it is worth shooting.
const whole = (name, size, look) => (made[name] ||= kit.parts[name].list.map((p) => { const q = kit.parts[name], g = p.geometry.clone().translate(-q.min.x - q.size.x / 2, -q.min.y - q.size.y / 2, -q.min.z - q.size.z / 2).scale(size[0] / q.size.x, size[1] / q.size.y, size[2] / q.size.z); return [g, look(p.material)]; }));
const model = (list) => { const o = new THREE.Group(); for (const [g, m] of list) { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; o.add(q); } return o; };
export const crate = () => model(whole("Prop_Crate4", [1.1, 1.1, 1.1], dress)), barrel = () => model(whole("Pickup_Tank", [0.8, 1.15, 0.8], (m) => tinted(/Green/.test(m.name) ? 0xff2430 : /Orange/.test(m.name) ? 0x5e0f16 : 0x2c323a, /Green/.test(m.name) ? 2.6 : 0)));
const stone = (p) => new Shape().add("stone2", [0, 0, 0], [1.12, 1.12, 1.12], p.ground[4], [0, 0, 0], { smooth: true }).geometry();
export class LooseView {
  constructor(scene, planet) { this.scene = scene; this.map = new Map(); this.stone = stone(planet); this.plank = new Shape().add("box", [0, 0, 0], [1, 1, 1], PLATE).geometry(); }
  add(t, plants) {
    let o; if (t.view) o = t.view; else if (t.kind === "tree") { o = new THREE.Group(); const m = plants.one(t.plant); m.position.y = -t.plant.tall / 2 - 0.06; o.add(m); } else if (t.kind === "crate" || t.kind === "barrel") o = t.kind === "crate" ? crate() : barrel(); else { o = new THREE.Mesh(t.kind === "plank" ? this.plank : this.stone, t.kind === "plank" ? PANEL : MATTE); if (t.kind === "stone") o.scale.setScalar(t.shape[1] * 2); if (t.kind === "plank") o.scale.set(...t.shape.slice(1)); o.castShadow = o.receiveShadow = true; } this.scene.add(o); this.map.set(t, o); return o;
  }
  update(dt, physics, plants) {
    for (const t of physics.things) { const o = this.map.get(t) || this.add(t, plants), p = t.body.translation(), q = t.body.rotation(); o.position.set(p.x, p.y, p.z); o.quaternion.set(q.x, q.y, q.z, q.w); const left = t.life - t.age; if (left < 0.7) { const k = Math.max(0.01, left / 0.7); if (t.full === undefined) t.full = o.scale.clone(); o.scale.copy(t.full).multiplyScalar(k); } t.tick?.(dt); }
    for (const [t, o] of this.map) if (t.gone) { o.removeFromParent(); t.free?.(); this.map.delete(t); }
  }
  dispose() { for (const [t, o] of this.map) { o.removeFromParent(); t.free?.(); } this.map.clear(); this.stone.dispose(); this.plank.dispose(); }
}
// Takes a bot apart. Returns each part, centred on its own middle.
export function pieces(v) {
  const out = [], P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(); v.root.updateMatrixWorld(true);
  for (const p of v.parts()) { p.matrix.decompose(P, Q, S); const g = p.geometry, C = new THREE.Vector3(), D = new THREE.Vector3(); if (!g.boundingBox) g.computeBoundingBox(); g.boundingBox.getCenter(C); g.boundingBox.getSize(D); const box = [D.x, D.y, D.z].map((x) => Math.max(0.08, x * S.x * 0.86)), holder = new THREE.Group(), at = C.clone().multiplyScalar(S.x).applyQuaternion(Q).add(P), m = new THREE.Mesh(g, p.material); m.castShadow = m.receiveShadow = true; m.position.copy(C).multiplyScalar(-S.x); m.scale.setScalar(S.x); holder.add(m); out.push({ view: holder, box, at: at.toArray(), rot: { x: Q.x, y: Q.y, z: Q.z, w: Q.w }, vol: box[0] * box[1] * box[2], free: () => { if (!p.keep) g.dispose(); } }); }
  return out.sort((a, b) => b.vol - a.vol);
}
