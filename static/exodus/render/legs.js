// Legs that really stand on the ground. Each foot stays where it was put until
// the body has moved on, then takes a step, and the knee bends to suit.
import * as THREE from "three";
import { Shape } from "./shapes.js";

const V = () => new THREE.Vector3(), A = V(), B = V(), C = V(), D = V(), DOWN = new THREE.Vector3(0, -1, 0);
export class Legs {
  // Each: hip and foot (in the body's own space), a and b (bone lengths), w, pole (which way the knee points), set (0 or 1).
  constructor(root, list, mat, skin, joint, make) {
    this.root = root; this.inv = new THREE.Matrix4(); this.list = list.map((q) => { const bone = (l, w, end) => { const s = new Shape(); if (make) make(s, l, w, end); else { s.add("orb", [0, 0, 0], [w * 1.25, w * 1.25, w * 1.25], end ? joint : skin, [0, 0, 0], { smooth: true }).add("taper", [0, -l / 2, 0], [w * (end ? 0.9 : 1.1), l, w * (end ? 0.9 : 1.1)], end ? joint : skin, [3.1416, 0, 0]); if (end) s.add("orb", [0, -l + w * 0.35, w * 0.4], [w * 1.7, w * 0.8, w * 2.2], joint, [0, 0, 0], { smooth: true }); } const m = new THREE.Mesh(s.geometry(), mat); m.castShadow = m.receiveShadow = true; root.add(m); return m; }; return { ...q, up: bone(q.a, q.w), low: bone(q.b, q.w * 0.8, true), at: null, from: V(), to: V(), k: 1, hipAt: V().set(...q.hip), rest: V().set(...q.foot), p: V() }; });
  }
  meshes() { return this.list.flatMap((l) => [l.up, l.low]); }
  // ground(p) puts a world point on the ground. lift raises the hips.
  update(dt, { ground, v, lift = 0, air = false, limp = false, size = 1 }) {
    this.root.updateMatrixWorld(); this.inv.copy(this.root.matrixWorld).invert(); const fast = Math.min(1, v.length() / 6), step = [0, 0]; for (const l of this.list) if (l.k < 1) step[l.set]++;
    for (const l of this.list) {
      const rest = A.copy(l.rest); if (air || limp) { rest.y = l.hip[1] + lift - (limp ? 0.12 : (l.a + l.b) * 0.7); rest.x *= limp ? 1.1 : 0.8; if (!l.at) l.at = V(); C.copy(rest).applyMatrix4(this.root.matrixWorld); l.at.lerp(C, l.fresh ? 1 : Math.min(1, dt * 12)); l.k = 1; l.fresh = false; }
      else {
        rest.applyMatrix4(this.root.matrixWorld); if (!l.at || l.at.distanceTo(rest) > 3.5 * size) { l.at = V().copy(rest); ground(l.at); l.k = 1; }
        const reach = (0.22 + fast * 0.34) * size; if (l.k >= 1 && l.at.distanceTo(rest) > reach && (!step[1 - l.set] || l.at.distanceTo(rest) > reach * 2.2)) { l.k = 0; step[l.set]++; l.from.copy(l.at); l.to.copy(rest).addScaledVector(v, 0.13); ground(l.to); }
        if (l.k < 1) { l.k = Math.min(1, l.k + dt * (5 + fast * 5)); l.to.addScaledVector(v, dt * 0.35 * (1 - l.k)); const e = l.k * l.k * (3 - 2 * l.k); l.at.lerpVectors(l.from, l.to, e); B.set(0, 1, 0).transformDirection(this.root.matrixWorld); l.at.addScaledVector(B, Math.sin(e * Math.PI) * 0.24 * size); }
      }
      // Two bones, one knee.
      const f = l.p.copy(l.at).applyMatrix4(this.inv), h = l.hipAt.set(l.hip[0], l.hip[1] + lift, l.hip[2]), d = B.subVectors(f, h); let n = d.length(); const most = (l.a + l.b) * 0.995; if (n > most) { d.multiplyScalar(most / n); f.copy(h).add(d); n = most; } n = Math.max(n, Math.abs(l.a - l.b) + 0.02); d.normalize(); const x = (l.a * l.a - l.b * l.b + n * n) / (2 * n), y = Math.sqrt(Math.max(0, l.a * l.a - x * x)); C.set(...l.pole).addScaledVector(d, -C.dot(d)).normalize(); const knee = D.copy(h).addScaledVector(d, x).addScaledVector(C, y);
      l.up.position.copy(h); l.up.quaternion.setFromUnitVectors(DOWN, C.subVectors(knee, h).normalize()); l.low.position.copy(knee); l.low.quaternion.setFromUnitVectors(DOWN, C.subVectors(f, knee).normalize());
    }
  }
}
