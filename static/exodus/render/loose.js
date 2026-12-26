// Draws what the physics moves: crates, barrels, stones, planks, falling trees,
// and what is left of whatever you beat.
import * as THREE from "three";
import { len } from "../sim/vec.js";
import { MATTE, Shape } from "./shapes.js";

const WOOD = 0xe0b684, BAND = 0x8b97a3, made = {}, geo = (k, f) => (made[k] ||= f(new Shape()).geometry());
export const crate = () => geo("crate", (s) => { s.add("box", [0, 0, 0], [1.02, 1.02, 1.02], WOOD, [0, 0, 0], { dark: 0.12 }); for (const a of [-1, 1]) for (const b of [-1, 1]) { s.add("box", [a * 0.49, b * 0.49, 0], [0.12, 0.12, 1.1], BAND); s.add("box", [a * 0.49, 0, b * 0.49], [0.12, 0.86, 0.12], BAND); s.add("box", [0, a * 0.49, b * 0.49], [0.86, 0.12, 0.12], BAND); } return s; });
export const barrel = () => geo("barrel", (s) => { s.add("cyl", [0, 0, 0], [0.76, 1.1, 0.76], 0xe8533f, [0, 0, 0], { dark: 0.15 }); for (const y of [-0.5, 0.5]) s.add("cyl", [0, y, 0], [0.8, 0.13, 0.8], BAND); return s.add("cyl", [0, 0, 0], [0.79, 0.24, 0.79], 0xffc23d, [0, 0, 0], { glow: 0.9 }); });
const stone = (p) => { const c = new THREE.Color(p.ground[4]).lerp(new THREE.Color(0xffffff), 0.18).getHex(); return new Shape().add("ball", [0, 0, 0], [1, 1, 1], c, [0, 0, 0], { rough: 0.1, seed: 3, dark: 0.1 }).geometry(); };
export class LooseView {
  constructor(scene, planet) { this.scene = scene; this.map = new Map(); this.stone = stone(planet); this.plank = new Shape().add("box", [0, 0, 0], [1, 1, 1], WOOD).geometry(); }
  add(t, plants) {
    let o; if (t.view) o = t.view; else if (t.kind === "tree") { o = new THREE.Group(); const m = plants.one(t.plant); m.position.y = -t.plant.tall / 2 - 0.06; o.add(m); } else { o = new THREE.Mesh(t.kind === "crate" ? crate() : t.kind === "barrel" ? barrel() : t.kind === "plank" ? this.plank : this.stone, MATTE); if (t.kind === "stone") o.scale.setScalar(t.shape[1] * 2); if (t.kind === "plank") o.scale.set(...t.shape.slice(1)); o.castShadow = o.receiveShadow = true; } this.scene.add(o); this.map.set(t, o); return o;
  }
  update(dt, physics, plants) {
    for (const t of physics.things) { const o = this.map.get(t) || this.add(t, plants), p = t.body.translation(), q = t.body.rotation(); o.position.set(p.x, p.y, p.z); o.quaternion.set(q.x, q.y, q.z, q.w); const left = t.life - t.age; if (left < 0.7) { const k = Math.max(0.01, left / 0.7); if (t.full === undefined) t.full = o.scale.clone(); o.scale.copy(t.full).multiplyScalar(k); } t.tick?.(dt); }
    for (const [t, o] of this.map) if (t.gone) { o.removeFromParent(); t.free?.(); this.map.delete(t); }
  }
  dispose() { for (const [t, o] of this.map) { o.removeFromParent(); t.free?.(); } this.map.clear(); this.stone.dispose(); this.plank.dispose(); }
}
// Takes a bot apart. Returns each part, centred on its own middle.
export function pieces(v) {
  const out = [], P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(); v.root.updateMatrixWorld(true); const take = []; v.root.traverse((m) => { if (m.isMesh && m.material === v.mat && m.geometry.attributes.position.count) take.push(m); });
  for (const m of take) { m.matrixWorld.decompose(P, Q, S); const g = m.geometry; g.computeBoundingBox(); g.boundingBox.getCenter(C); g.boundingBox.getSize(D); const box = [D.x, D.y, D.z].map((x) => Math.max(0.08, x * S.x * 0.86)), holder = new THREE.Group(), at = C.clone().multiplyScalar(S.x).applyQuaternion(Q).add(P); m.removeFromParent(); m.position.copy(C).multiplyScalar(-S.x); m.quaternion.identity(); m.scale.setScalar(S.x); holder.add(m); out.push({ view: holder, box, at: at.toArray(), rot: { x: Q.x, y: Q.y, z: Q.z, w: Q.w }, vol: box[0] * box[1] * box[2], free: () => g.dispose() }); }
  return out.sort((a, b) => b.vol - a.vol);
}
