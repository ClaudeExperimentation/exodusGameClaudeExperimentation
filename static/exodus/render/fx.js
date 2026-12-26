// Combat effects such as ballistic sparks, swing trails, energy shields,
// projectiles and rigid Voronoi debris.
import * as THREE from "three";
import { RNG } from "../sim/rng.js";
import { shatterBox, polyVolume } from "../sim/geometry.js";
import { MOVES } from "../sim/data.js";

const TYPE_COLOR = [0x55b8ff, 0xff7a2a, 0xffe2a8];
const SPARKS = 700;

const shieldShader = {
  vertexShader: "varying vec3 vN, vV, vP; void main() { vP = position; vec4 m = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }",
  fragmentShader: `uniform vec3 color; uniform float power, time; varying vec3 vN, vV, vP;
    float hex(vec2 p) { p = abs(p); return max(dot(p, vec2(.5, .8660254)), p.x); }
    float cell(vec2 p) { vec2 r = vec2(1., 1.7320508), h = r * .5, a = mod(p, r) - h, b = mod(p - h, r) - h; return .5 - hex(dot(a, a) < dot(b, b) ? a : b); }
    void main() { float f = pow(1. - abs(dot(vN, vV)), 2.4), e = 1. - smoothstep(.0, .06, cell(vP.zy * 5.)); float w = .6 + .4 * sin(vP.y * 7. - time * 9.);
      gl_FragColor = vec4(color * (f * 1.5 + e * .3 * w) * power, 1.); }`
};

export class Effects {
  constructor(scene) {
    this.scene = scene; this.root = new THREE.Group(); scene.add(this.root); this.rng = new RNG(9); this.time = 0;
    this.p = Array.from({ length: SPARKS }, () => ({ life: 0, max: 1, x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, drag: 1, grav: 14, bounce: true })); this.next = 0;
    this.lines = new THREE.BufferGeometry();
    this.lines.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 6), 3)); this.lines.setAttribute("color", new THREE.BufferAttribute(new Float32Array(SPARKS * 6), 3));
    this.sparkMesh = new THREE.LineSegments(this.lines, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    this.sparkMesh.frustumCulled = false; this.root.add(this.sparkMesh);
    this.flashLight = new THREE.PointLight(0xffffff, 0, 9, 2); this.root.add(this.flashLight);
    this.shields = [0, 1].map(() => this.makeShield()); this.trails = []; this.debris = []; this.projectiles = new Map();
    this.ringGeo = new THREE.RingGeometry(0.95, 1, 72); this.orb = new THREE.SphereGeometry(1, 20, 14);
  }
  makeShield() {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.ShaderMaterial({ ...shieldShader, uniforms: { color: { value: new THREE.Color(0x4fd2ff) }, power: { value: 0 }, time: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.scale.set(0.95, 1.25, 0.95); m.visible = false; this.root.add(m); return m;
  }
  sparks(x, y, count, color, { speed = 7, dir = 0, up = 2, life = 0.45, grav = 14, spread = 1 } = {}) {
    const c = new THREE.Color(color), r = this.rng;
    for (let k = 0; k < count; k++) {
      const p = this.p[this.next = (this.next + 1) % SPARKS], u = r.range(-1, 1), a = r.range(0, 6.283), s = speed * r.range(0.25, 1), q = Math.sqrt(1 - u * u) * spread;
      Object.assign(p, { life: life * r.range(0.5, 1.4), x, y, z: 0.25, vx: q * Math.cos(a) * s + dir * speed * 0.55, vy: q * Math.sin(a) * s + up, vz: u * s * 0.6, grav, r: c.r * 2.6, g: c.g * 2.6, b: c.b * 2.6 }); p.max = p.life;
    }
  }
  flash(x, y, color, power = 60) { this.flashLight.position.set(x, y, 1.2); this.flashLight.color.set(color); this.flashLight.intensity = power * 0.4; }
  ring(x, y, color, size = 2, life = 0.35, flat = false) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.material.color.multiplyScalar(1.1); m.position.set(x, y, flat ? 0 : 0.3); if (flat) m.rotation.x = -Math.PI / 2;
    this.root.add(m); this.trails.push({ mesh: m, t: 0, life, grow: size, kind: "ring" });
  }
  // The arc runs along the path the strike sweeps, facing the camera.
  swing(f, move, typeColor) {
    const m = MOVES[move]; if (!m || m.special || m.grab) return;
    const heavy = m.heavy || m.launch, R = m.range * 0.78, up = move === "R", from = up ? -1.25 : move === "L2" ? -0.95 : 1.05, to = up ? 1.5 : move === "L2" ? 0.75 : move === "AH" ? -1.4 : -0.65, n = 26;
    const pos = [], alpha = [], idx = [];
    for (let k = 0; k <= n; k++) { const a = from + (to - from) * k / n, taper = Math.sin(Math.PI * Math.pow(k / n, 1.6)); for (const s of [0, 1]) { const r = R - s * (heavy ? 0.5 : 0.28) * taper; pos.push(Math.cos(a) * r, Math.sin(a) * r * 0.9, 0); alpha.push(k / n, s); } if (k < n) { const q = k * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("ab", new THREE.Float32BufferAttribute(alpha, 2)); g.setIndex(idx);
    const c = new THREE.Color(heavy ? 0xff6a38 : typeColor).multiplyScalar(heavy ? 3 : 1.7);
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { c: { value: c }, t: { value: 0 } }, vertexShader: "attribute vec2 ab; varying vec2 v; void main() { v = ab; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "uniform vec3 c; uniform float t; varying vec2 v; void main() { float head = clamp(t * 2.4, 0., 1.); float on = smoothstep(head - .75, head, v.x) * step(v.x, head); gl_FragColor = vec4(c * on * (1. - v.y) * (1. - smoothstep(.45, 1., t)), 1.); }",
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    mesh.visible = false; this.root.add(mesh);
    this.trails.push({ mesh, t: 0, life: heavy ? 0.26 : 0.17, wait: Math.max(0, m.su - 2) / 60, follow: f, kind: "swing" });
  }
  // Break a box into convex Voronoi cells and throw each as a rigid body.
  shatter(x, y, z, size, color, { count = 14, power = 5, dir = 0, glow = 0 } = {}) {
    const mat = new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness: 0.42, flatShading: true, emissive: glow || 0x000000, emissiveIntensity: glow ? 1.4 : 0 });
    for (const cell of shatterBox(size, count, this.rng)) {
      const pos = []; for (const f of cell.faces) for (let k = 1; k + 1 < f.length; k++) for (const v of [f[0], f[k], f[k + 1]]) pos.push(v[0] - cell.seed[0], v[1] - cell.seed[1], v[2] - cell.seed[2]);
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, mat), s = cell.seed, l = Math.hypot(...s) || 1; mesh.castShadow = true; mesh.position.set(x + s[0], y + s[1], z + s[2]); this.root.add(mesh);
      // Impulse over mass, so small splinters fly further than big slabs.
      const j = power * Math.min(1.8, Math.pow(0.03 / Math.max(0.002, polyVolume(cell.faces, s)), 1 / 3)), r = this.rng;
      this.debris.push({ mesh, r: Math.cbrt(polyVolume(cell.faces, s)) * 0.5, v: new THREE.Vector3(s[0] / l * j + dir * power * 0.8, s[1] / l * j + power * 0.55, s[2] / l * j * 0.7), w: new THREE.Vector3(r.range(-9, 9), r.range(-9, 9), r.range(-9, 9)), life: 6 });
    }
    while (this.debris.length > 90) this.drop(this.debris.shift());
  }
  drop(d) { d.mesh.removeFromParent(); d.mesh.geometry.dispose(); }

  event(e, w) {
    const f = e.who !== undefined ? w.f[e.who] : null, other = f ? w.f[1 - e.who] : null;
    if (e.type === "swing") this.swing(f, e.move, TYPE_COLOR[f.stats.type]);
    else if (e.type === "hit") {
      const c = e.move === "emp" ? TYPE_COLOR[0] : e.move === "missile" ? TYPE_COLOR[1] : TYPE_COLOR[other.stats.type];
      this.sparks(e.x, e.y, e.heavy ? 60 : 22, c, { dir: e.dir, speed: e.heavy ? 11 : 7 }); this.flash(e.x, e.y, c, e.heavy ? 130 : 55); this.ring(e.x, e.y, c, e.heavy ? 1.7 : 0.8, 0.22);
    } else if (e.type === "block") { this.sparks(e.x, e.y, e.heavy ? 26 : 12, 0x7fdcff, { speed: 6 }); this.flash(e.x, e.y, 0x55ccff, 40); }
    else if (e.type === "parry") { this.sparks(e.x, e.y, 70, 0xffffff, { speed: 13, life: 0.35 }); this.ring(e.x, e.y, 0xffffff, 2.8, 0.4); this.flash(e.x, e.y, 0xffffff, 220); }
    else if (e.type === "guardbreak") { this.shatter(e.x, e.y, 0.1, [0.5, 1.6, 1], 0x3aa8d8, { count: 16, power: 5, glow: 0x2288cc }); this.flash(e.x, e.y, 0x55ccff, 200); }
    else if (e.type === "layer") this.sparks(f.x, f.y + 1, 34, e.layer === "shield" ? 0x5cc8ff : 0xffb45c, { speed: 8 });
    else if (e.type === "tech") { this.sparks(e.x, e.y, 24, 0xffffff); this.ring(e.x, e.y, 0xffffff, 1.2); }
    else if (e.type === "overdrive") { this.ring(f.x, 0.08, 0xffa040, 4.2, 0.55, true); this.ring(f.x, 1.1, 0xffd090, 2.6, 0.4); this.sparks(f.x, 0.3, 80, 0xffa040, { speed: 6, up: 6, life: 0.9, grav: 4 }); this.flash(f.x, 1, 0xffa040, 260); }
    else if (e.type === "dash") this.sparks(f.x - f.dashDir * 0.3, 0.25, 14, 0x9fdcff, { dir: -f.dashDir, speed: 5, up: 1, life: 0.28 });
    else if (e.type === "land") { if (e.hard) { this.ring(f.x, 0.05, 0xbfae98, 1.5, 0.4, true); this.sparks(f.x, 0.1, 18, 0xc8b8a0, { speed: 4, up: 1.5 }); } }
    else if (e.type === "special") {
      if (e.move === "emp") { this.ring(f.x, 1, 0x55b8ff, 3.4, 0.4); this.ring(f.x, 0.06, 0x55b8ff, 3.6, 0.5, true); this.sparks(f.x, 1, 70, 0x55b8ff, { speed: 13, grav: 0, life: 0.3 }); this.flash(f.x, 1, 0x55b8ff, 200); }
      if (e.move === "blink") this.sparks(f.x, 1, 60, 0xb18cff, { speed: 6, grav: -4 });
      if (e.move === "repair") this.sparks(f.x, 0.4, 50, 0x7dffb0, { speed: 2.5, up: 4, grav: -2, life: 0.9 });
      if (e.move === "lance") this.flash(f.x + f.facing, 1.1, 0xff9a50, 120);
    } else if (e.type === "ko") { this.shatter(f.x, f.y + 1, 0, [0.8, 1.1, 0.6], 0x6a7078, { count: 20, power: 6.5, dir: -f.facing * 0.5, glow: 0x551806 }); this.sparks(f.x, 1, 160, 0xffa860, { speed: 14, life: 0.9 }); this.ring(f.x, 1, 0xffe0b0, 4.5, 0.7); this.flash(f.x, 1.2, 0xffc080, 420); }
  }
  syncProjectiles(w) {
    const live = new Set();
    for (const p of w.proj) {
      live.add(p.id); let v = this.projectiles.get(p.id);
      if (!v) {
        const m = (c, k) => { const q = new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); q.color.multiplyScalar(k); return q; };
        v = new THREE.Group();
        if (p.kind === "lance") { const a = new THREE.Mesh(this.orb, m(0xff8a40, 4)); a.scale.set(0.75, 0.09, 0.09); const b = new THREE.Mesh(this.orb, m(0xff5a20, 0.5)); b.scale.set(1.1, 0.24, 0.24); v.add(a, b); }
        else if (p.kind === "missile") { const a = new THREE.Mesh(this.orb, m(0xffc060, 4)); a.scale.setScalar(0.09); v.add(a); }
        else { const core = new THREE.Mesh(this.orb, new THREE.MeshBasicMaterial({ color: 0x000000 })); core.scale.setScalar(0.26); v.add(core); for (let k = 0; k < 4; k++) { const r = new THREE.Mesh(this.ringGeo, m(k % 2 ? 0xffb070 : 0xb18cff, 1.6 - k * 0.3)); r.material.side = THREE.DoubleSide; r.scale.setScalar(0.36 + k * 0.24); r.rotation.x = 1.25 + k * 0.05; v.add(r); } }
        this.root.add(v); this.projectiles.set(p.id, v);
      }
      v.position.set(p.x, p.y, 0.1);
      if (p.kind === "lance") { if (this.rng.next() < 0.7) this.sparks(p.x, p.y, 1, 0xff8a40, { speed: 2, up: 0, life: 0.25, grav: 0 }); }
      else if (p.kind === "missile") this.sparks(p.x, p.y, 1, 0xffb060, { speed: 0.7, up: 0, life: 0.3, grav: 0 });
      else v.children.forEach((c, k) => { if (k) c.rotation.z += 0.09 / k; });
    }
    for (const [id, v] of this.projectiles) if (!live.has(id)) { v.removeFromParent(); this.projectiles.delete(id); }
  }
  update(w, dt) {
    this.time += dt; this.flashLight.intensity *= Math.exp(-14 * dt);
    if (w) {
      this.syncProjectiles(w);
      w.f.forEach((f, i) => {
        const s = this.shields[i], ward = f.state === "attack" && f.move === "ward", up = f.state === "block" || f.state === "blockstun" || ward, u = s.material.uniforms;
        u.power.value += ((up ? (f.state === "blockstun" ? 1.7 : 0.8) : 0) - u.power.value) * (1 - Math.exp(-20 * dt)); u.time.value = this.time;
        u.color.value.set(ward ? 0xd0b0ff : f.guard < 35 ? 0xff7a50 : 0x4fd2ff); s.visible = u.power.value > 0.02; s.position.set(f.x + f.facing * 0.12, f.y + 1, 0);
      });
    } else this.shields.forEach((s) => { s.visible = false; });
    const pos = this.lines.attributes.position.array, col = this.lines.attributes.color.array;
    for (let k = 0; k < SPARKS; k++) {
      const p = this.p[k], q = k * 6;
      if (p.life <= 0) { col.fill(0, q, q + 6); continue; }
      p.life -= dt; p.vy -= p.grav * dt; const d = Math.exp(-1.6 * dt); p.vx *= d; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.02 && p.vy < 0) { p.y = 0.02; p.vy *= -0.42; p.vx *= 0.7; }
      pos[q] = p.x; pos[q + 1] = p.y; pos[q + 2] = p.z; pos[q + 3] = p.x - p.vx * 0.028; pos[q + 4] = p.y - p.vy * 0.028; pos[q + 5] = p.z - p.vz * 0.028;
      const a = Math.max(0, p.life / p.max); col[q] = p.r * a; col[q + 1] = p.g * a; col[q + 2] = p.b * a; col[q + 3] = p.r * a * 0.1; col[q + 4] = p.g * a * 0.1; col[q + 5] = p.b * a * 0.1;
    }
    this.lines.attributes.position.needsUpdate = this.lines.attributes.color.needsUpdate = true;
    this.trails = this.trails.filter((t) => {
      if (t.wait > 0) { t.wait -= dt; return t.follow.state === "attack" || (t.mesh.removeFromParent(), t.mesh.geometry.dispose(), false); }
      t.t += dt; const k = t.t / t.life;
      if (k >= 1) { t.mesh.removeFromParent(); if (t.kind === "swing") t.mesh.geometry.dispose(); t.mesh.material.dispose(); return false; }
      if (t.kind === "ring") { t.mesh.scale.setScalar(0.15 + t.grow * (1 - (1 - k) ** 3)); t.mesh.material.opacity = 0.8 * (1 - k) ** 2.4; }
      else { t.mesh.visible = true; t.mesh.material.uniforms.t.value = k; t.mesh.position.set(t.follow.x, t.follow.y + 1.05, 0.35); t.mesh.scale.x = t.follow.facing; }
      return true;
    });
    this.debris = this.debris.filter((d) => {
      d.life -= dt; const p = d.mesh.position; d.v.y -= 15 * dt; p.addScaledVector(d.v, dt);
      const a = d.w.length() * dt; if (a > 1e-5) d.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(d.w.clone().normalize(), a));
      if (p.y < d.r && d.v.y < 0) { p.y = d.r; d.v.y *= -0.32; d.v.x *= 0.72; d.v.z *= 0.72; d.w.multiplyScalar(0.6); if (Math.abs(d.v.y) < 0.5) d.v.y = 0; }
      if (d.life < 1) d.mesh.scale.setScalar(Math.max(0.001, d.life));
      if (d.life <= 0) { this.drop(d); return false; } return true;
    });
  }
  clear() { for (const p of this.p) p.life = 0; for (const v of this.projectiles.values()) v.removeFromParent(); this.projectiles.clear(); this.debris.forEach((d) => this.drop(d)); this.debris = []; this.trails.forEach((t) => t.mesh.removeFromParent()); this.trails = []; this.shields.forEach((s) => { s.visible = false; s.material.uniforms.power.value = 0; }); }
}
