// Rae, the astronaut from the original EXODUS. Loaded only once she is near.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { add, anySide, cross, dist, dot, flat, len, mul, norm, sub, turn } from "../sim/vec.js";
import { hazy } from "./light.js";
let file = null; export const loadRae = () => (file ||= new GLTFLoader().loadAsync(new URL("../assets/rae.glb", import.meta.url).href).catch((e) => { file = null; throw e; }));
export class Rae {
  constructor(gltf) {
    this.root = new THREE.Group(); const m = gltf.scene; m.traverse((o) => { if (!o.isMesh) return; if (/pistol/i.test(o.name) || /pistol/i.test(o.parent?.name)) { o.visible = false; return; } o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.material = hazy(new THREE.MeshStandardMaterial({ map: o.material.map, roughness: 0.55, metalness: 0.05 })); }); m.updateMatrixWorld(true); const box = new THREE.Box3(); m.traverse((o) => { if (o.isSkinnedMesh) { o.computeBoundingBox(); box.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); } }); const k = 1.5 / (box.max.y - box.min.y); m.scale.multiplyScalar(k); m.position.y = -box.min.y * k; this.root.add(m);
    this.mixer = new THREE.AnimationMixer(m); this.clips = Object.fromEntries(gltf.animations.map((c) => [c.name.split("|").pop(), this.mixer.clipAction(c)])); this.play("Idle"); this.wave = 0; this.root.visible = false;
  }
  play(n) { const a = this.clips[n]; if (!a || this.now === a) return; a.reset().play(); if (this.now) a.crossFadeFrom(this.now, 0.25, false); this.now = a; }
  // A clear, dry, level spot beside the ship, in view of where you stand.
  stand(game) { const { place, planet: p, shipAt, home, shipFace } = game, y = game.battle.player, at = (a, m) => { const q = norm(add(shipAt, turn(shipFace, home, a), m)); return mul(q, p.floor(q)); }; let best = null, low = 1e9; for (let k = 0; k < 24; k++) for (const m of [6.6, 8]) { const q = at(k / 24 * 6.28, m); if (p.wet(norm(q)) || place.wall(add(q, norm(q), 0.8), 0.7) || dist(q, y.p) < 2.6) continue; const v = dist(q, y.p) + Math.abs(len(q) - len(shipAt)) * 4; if (v < low) { low = v; best = q; } } this.p = best || at(1.2, 6.6); this.face = norm(flat(sub(y.p, this.p), norm(this.p))); this.met = false; return this; }
  update(dt, y, talking) {
    const up = norm(this.p), to = sub(y.p, this.p), d = len(to), side = flat(to, up), l = len(side); if (l > 0.5) { const n = norm(side), a = Math.atan2(dot(cross(this.face, n), up), dot(this.face, n)); this.face = norm(flat(turn(this.face, up, a * (1 - Math.exp(-4 * dt))), up)); }
    if (l < 0.95 && Math.abs(dot(to, up)) < 1.6 && !y.dead) y.p = add(y.p, l > 0.01 ? norm(side) : anySide(up), 0.95 - l); // solid enough to walk round
    if (d < 16 && !this.met) { this.met = true; this.wave = 2.6; } this.wave -= dt; this.nod = talking && this.wave < -2 ? (this.nod || 0) + dt : 0; this.play(this.wave > 0 ? "Wave" : this.nod % 7 > 5 ? "Yes" : "Idle"); this.mixer.update(dt);
    const Y = new THREE.Vector3(...up), Z = new THREE.Vector3(...this.face), X = new THREE.Vector3().crossVectors(Y, Z).normalize(); this.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); this.root.position.set(...this.p); return d;
  }
}
