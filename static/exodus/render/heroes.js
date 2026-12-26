// You, and your ship.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { add, cross, dot, flat, len, norm } from "../sim/vec.js";
import { hazy } from "./light.js";
import { metal, Shape } from "./shapes.js";

export class Hero {
  constructor(gltf) {
    this.root = new THREE.Group(); const m = (this.model = gltf.scene); m.scale.setScalar(1); m.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(m), k = 1.8 / (b.max.y - b.min.y); m.scale.setScalar(k); m.position.y = -b.min.y * k; this.root.add(m); this.flash = { value: new THREE.Color(0) };
    m.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; const map = o.material.map; o.material = hazy(new THREE.MeshStandardMaterial({ map, roughness: 0.6 })); });
    const s = new Shape(); s.add("soft", [0, 0, 0], [0.42, 0.5, 0.22], 0xf4f4f0).add("cyl", [-0.13, -0.24, 0], [0.15, 0.16, 0.15], 0x39424f).add("cyl", [0.13, -0.24, 0], [0.15, 0.16, 0.15], 0x39424f).add("box", [0, 0.08, -0.115], [0.22, 0.05, 0.02], 0x5fe0ff, [0, 0, 0], { glow: 2 }); this.pack = new THREE.Mesh(s.geometry(), metal()); this.pack.castShadow = true; this.pack.position.set(0, 0.98, -0.3); this.root.add(this.pack);
    // Standing still and shooting borrows its arms from the running clip.
    const clip = (n) => gltf.animations.find((c) => c.name.endsWith(n)), arm = (t) => /Arm|Shoulder|Index|Middle|Pinky|Thumb/.test(t.name), idle = clip("Idle_Gun"), run = clip("Run_Gun_Shoot"); gltf.animations.push(new THREE.AnimationClip("Aim", idle.duration, [...idle.tracks.filter((t) => !arm(t)), ...run.tracks.filter(arm).map((t) => { const q = t.clone(), n = t.getValueSize(); q.times = new Float32Array([0]); q.values = t.values.slice(0, n); return q; })]));
    this.mixer = new THREE.AnimationMixer(m); this.clips = Object.fromEntries(gltf.animations.map((c) => [c.name.split("|").at(-1), this.mixer.clipAction(c)])); this.face = [0, 0, 1]; this.shot = 9;
  }
  static async load(base) { return new Hero(await new GLTFLoader().loadAsync(base + "characters/Astronaut_RaeTheRedPanda.gltf")); }
  play(name, rate = 1, fade = 0.14) { const a = this.clips[name]; if (!a) return; a.timeScale = rate; if (this.now === a) return; a.reset().setEffectiveWeight(1); if (name === "Death" || name === "Jump") { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; } if (this.now) a.crossFadeFrom(this.now, fade, false); a.play(); this.now = a; }
  gun() { const g = this.model.getObjectByName("Pistol"); return g ? g.getWorldPosition(new THREE.Vector3()) : this.root.position.clone(); }
  update(dt, y, aim) {
    const up = y.up, v = flat(y.v, up), sp = len(v); this.shot += dt; const a = norm(flat(aim, up)), want = this.shot < 1.1 || sp < 0.8 ? (this.shot < 1.1 ? a : this.face) : norm(v), back = dot(v, want) < -1; const c = dot(cross(this.face, want), up), ang = Math.atan2(c, dot(this.face, want)) * (1 - Math.exp(-14 * dt)), t = cross(up, this.face); this.face = norm(flat(add(add([0, 0, 0], this.face, Math.cos(ang)), t, Math.sin(ang)), up));
    const Y = new THREE.Vector3(...up), Z = new THREE.Vector3(...this.face), X = new THREE.Vector3().crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y); this.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); this.root.position.set(...y.p);
    if (y.dead) this.play("Death"); else if (y.air > 0.5) this.play("Jump_Idle"); else if (sp > 5) this.play(this.shot < 1.1 ? "Run_Gun_Shoot" : "Run_Gun", sp / 7.4 * (back ? -1 : 1)); else if (sp > 0.8) this.play("Walk_Gun", sp / 2.6 * (back ? -1 : 1)); else this.play(this.shot < 1.1 ? "Aim" : "Idle_Gun"); this.mixer.update(dt);
  }
}
export function buildShip() {
  const g = new THREE.Group(), s = new Shape(), W = 0xf5f3ee, O = 0xff7a45, D = 0x39424f, S = { smooth: true };
  s.add("orb", [0, 1.75, 0.3], [2.5, 1.7, 6.4], W, [0, 0, 0], S).add("soft", [0, 1.35, -0.6], [2.3, 0.9, 4.2], W).add("soft", [0, 1.02, 0.1], [1.7, 0.35, 5], D).add("orb", [0, 1.62, 3], [1.1, 0.8, 1.7], O, [0, 0, 0], S).add("box", [0, 1.45, 0], [2.34, 0.16, 3.6], O);
  for (const k of [-1, 1]) { s.add("soft", [k * 2.1, 1.45, -0.9], [2.6, 0.22, 1.7], W, [0, k * 0.22, k * 0.1]).add("soft", [k * 3.35, 1.62, -1.25], [0.32, 0.6, 2], O, [0, 0, k * 0.1]).add("tube", [k * 1.35, 1.7, -1.9], [0.95, 0.9, 0.95], W, [1.57, 0, 0], S).add("cyl", [k * 1.35, 1.7, -2.95], [0.86, 0.5, 0.86], D, [1.57, 0, 0]).add("cyl", [k * 1.35, 1.7, -3.19], [0.64, 0.04, 0.64], 0x7fe4ff, [1.57, 0, 0], { glow: 1.6 }).add("ball", [k * 3.38, 1.62, -0.2], [0.18, 0.18, 0.18], k > 0 ? 0x5fff9a : 0xff5a5a, [0, 0, 0], { glow: 2 }); }
  s.add("soft", [0, 2.75, -2], [0.2, 1.3, 1.3], O, [-0.45, 0, 0]); const hull = new THREE.Mesh(s.geometry(), metal()); g.add(hull);
  const c = new Shape(); c.add("orb", [0, 2.2, 1.15], [1.5, 1.25, 2.6], 0x2f6f9a, [0.06, 0, 0], S); const glass = new THREE.Mesh(c.geometry(), hazy(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.2, clearcoat: 1 }))); g.add(glass);
  const l = new Shape(); for (const [x, z] of [[-1, -1.4], [1, -1.4], [0, 2.1]]) l.add("taper", [x, 0.6, z], [0.2, 1.1, 0.2], D).add("cyl", [x, 0.06, z], [0.62, 0.12, 0.62], D); const legs = new THREE.Mesh(l.geometry(), metal()); g.add(legs);
  const flame = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { power: { value: 0 }, t: { value: 0 } }, vertexShader: "varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "varying vec2 q; uniform float power, t; void main() { float k = pow(q.y, 2.2) * (.8 + .2 * sin(t * 60. + q.y * 30.)); gl_FragColor = vec4(mix(vec3(.25, .55, 1.), vec3(1.), pow(q.y, 5.)) * k * power * 1.7, 1.); }" }), cones = []; for (const k of [-1, 1]) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1, 14, 1, true).translate(0, -0.5, 0).rotateX(1.5708).rotateX(0).scale(1, 1, 1), flame); m.rotation.y = 0; m.position.set(k * 1.35, 1.7, -3.2); g.add(m); cones.push(m); }
  // The cone's wide end must sit on the engine.
  for (const m of cones) m.geometry = new THREE.ConeGeometry(0.36, 1, 14, 1, true).rotateX(-1.5708).translate(0, 0, -0.5); flame.fragmentShader = flame.fragmentShader.replaceAll("q.y", "(1. - q.y)");
  g.traverse((o) => { if (o.isMesh && o.material !== flame) o.castShadow = o.receiveShadow = true; });
  g.userData.update = (dt, power, fold) => { flame.uniforms.t.value += dt; flame.uniforms.power.value += (power - flame.uniforms.power.value) * Math.min(1, dt * 8); for (const m of cones) m.scale.set(1, 1, 0.4 + flame.uniforms.power.value * 4.5); legs.visible = fold < 0.95; legs.position.y = fold * 0.9; }; return g;
}
