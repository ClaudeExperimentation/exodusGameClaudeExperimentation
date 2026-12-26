// Renderer, post-processing, camera direction and quality scaling.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { BlackHole } from "./blackhole.js";
import { Land } from "./land.js";
import { CUT, veils } from "./mesh.js";
import { Effects } from "./fx.js";

// view: tiles drawn each way. giants: how far off the colossal wrecks show.
export const QUALITY = {
  low:    { pixel: 0.75, shadow: 1024, ao: false, sky: [768, 288],   strips: 1,  steps: 80,  samples: 0, hole: 0.4,  view: 3, giants: 1000, fog: 0.0062 },
  medium: { pixel: 1,    shadow: 2048, ao: false, sky: [2048, 768],  strips: 48, steps: 120, samples: 4, hole: 0.6,  view: 4, giants: 1500, fog: 0.0042 },
  high:   { pixel: 1.5,  shadow: 2048, ao: true,  sky: [3072, 1152], strips: 36, steps: 170, samples: 4, hole: 0.85, view: 6, giants: 1900, fog: 0.0032 }
};

// One NaN or infinite pixel would spread across the screen through the bloom.
const sanitise = {
  uniforms: { tDiffuse: { value: null } }, vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
  fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv; void main() { vec3 c = texture2D(tDiffuse, vUv).rgb; if (!(c.r + c.g + c.b < 1e6)) c = vec3(0.); gl_FragColor = vec4(clamp(c, 0., 14.), 1.); }"
};

// Shock-wave refraction, a lens split on impact, vignette, grain and a tint.
const finish = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, aspect: { value: 1 }, shock: { value: new THREE.Vector4(0.5, 0.5, 9, 0) }, split: { value: 0 }, flash: { value: 0 }, danger: { value: 0 }, calm: { value: 1 } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, aspect, split, flash, danger, calm; uniform vec4 shock; varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    void main() {
      vec2 uv = vUv, d = (uv - shock.xy) * vec2(aspect, 1.); float l = length(d), w = (l - shock.z) / .05;
      uv -= (d / max(l, .001)) * exp(-w * w) * shock.w * .03 * calm;
      vec2 c = uv - .5; float s = (split * calm + .0012) * dot(c, c) * 4.;
      vec3 col = vec3(texture2D(tDiffuse, uv + c * s).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - c * s).b);
      float v = smoothstep(1.05, .3, length(c * vec2(1.05, 1.2)));
      col *= mix(.42, 1., v); col += vec3(.5, .02, .01) * danger * (1. - v) * (.7 + .3 * sin(time * 5.));
      col += flash * calm * vec3(1., .96, .9); col *= 1. + (h(uv * 900.) - .5) * .035;
      gl_FragColor = vec4(col, 1.);
    }`
};

const LAMPS = 5, up = new THREE.Vector3(0, 1, 0);
export class Stage {
  constructor(container, quality = "medium") {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15; this.canvas = this.renderer.domElement;
    container.appendChild(this.canvas);
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.12, 3600); this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x05070a);
    this.eye = new THREE.Vector3(0, 3, 8); this.aim = new THREE.Vector3(); this.wantEye = this.eye.clone(); this.wantAim = this.aim.clone(); this.wantFov = 58; this.stiff = 14;
    this.shake = 0; this.time = 0; this.mode = "roam"; this.shot = "fight"; this.calm = false; this.punch = 0; this.sources = []; this.actors = [];
    this.spaceEye = new THREE.Vector3(-8, 3.2, 22); this.spaceAim = new THREE.Vector3(0, 0, 0); this.spaceRoll = 0.12; this.spaceNow = this.spaceEye.clone(); this.spaceAimNow = this.spaceAim.clone();
    // The fight runs on a line. This group lays that line anywhere in the world.
    this.duel = new THREE.Group(); this.scene.add(this.duel); this.fx = new Effects(this.duel); this.wfx = new Effects(this.scene); this.walls = [-1, 1].map((s) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.4), new THREE.ShaderMaterial({ uniforms: { near: { value: 0 }, time: { value: 0 } }, vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "uniform float near, time; varying vec2 v; void main() { float l = smoothstep(.9, 1., abs(sin(v.y * 40. + time * 2.))) * .5 + .12; float e = (1. - abs(v.x * 2. - 1.)) * (1. - v.y); gl_FragColor = vec4(vec3(1., .62, .3) * l * e * (.25 + near * 1.6), 1.); }", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.position.set(s * 8.1, 1.7, 0); m.rotation.y = Math.PI / 2; m.visible = false; this.duel.add(m); return m; });
    // A fixed set of lights. Changing the number would recompile every shader.
    this.sun = new THREE.DirectionalLight(0xffc79a, 3.1); this.sun.castShadow = true; const c = this.sun.shadow.camera; c.left = c.bottom = -34; c.right = c.top = 34; c.near = 1; c.far = 190; this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.06; this.scene.add(this.sun, this.sun.target);
    this.fill = new THREE.DirectionalLight(0x8fb4e0, 0.95); this.fill.position.set(6, 9, 14); this.scene.add(this.fill, this.fill.target); this.hemi = new THREE.HemisphereLight(0xa8bcd6, 0x4a382c, 1.05); this.scene.add(this.hemi);
    this.lamps = Array.from({ length: LAMPS }, () => { const l = new THREE.PointLight(0xffffff, 0, 16, 1.9); this.scene.add(l); return l; }); this.key = new THREE.PointLight(0xffe2c0, 0, 16, 1.6); this.key.position.set(0, 4.2, 4.5); this.duel.add(this.key);
    this.land = new Land(this); this.setQuality(quality); addEventListener("resize", () => this.resize());
  }
  setQuality(name) {
    this.qualityName = name; const q = this.q = QUALITY[name];
    this.composer?.dispose(); this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.samples }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (q.ao) { this.ao = new GTAOPass(this.scene, this.camera, 4, 4); this.ao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.4, thickness: 1, scale: 1.1 }); this.composer.addPass(this.ao); } else this.ao = null;
    this.composer.addPass(new ShaderPass(sanitise)); this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), 0.4, 0.5, 1.05));
    this.finish = new ShaderPass(finish); this.composer.addPass(this.finish); this.composer.addPass(new OutputPass());
    this.sun.shadow.mapSize.setScalar(q.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; this.scene.fog = new THREE.FogExp2(0x1b222b, q.fog); this.land.setQuality(q); this.envAt = null;
    this.hole?.material.dispose(); this.hole = new BlackHole(q.steps); this.holeTarget?.dispose(); this.holeTarget = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.space = this.space || (() => { const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { map: { value: null } }, vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: "uniform sampler2D map; varying vec2 v; void main() { gl_FragColor = texture2D(map, v); }", depthTest: false })); m.frustumCulled = false; s.add(m); s.m = m; return s; })();
    this.spaceCam = new THREE.Camera(); this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight, p = Math.min(devicePixelRatio || 1, this.q.pixel) * (this.scaleDown || 1);
    this.renderer.setPixelRatio(p); this.renderer.setSize(w, h); this.composer.setPixelRatio(p); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.holeTarget.setSize(Math.max(64, Math.round(w * this.q.hole)), Math.max(36, Math.round(h * this.q.hole)));
  }
  // Metal reflects the real sky over wherever you are standing.
  environment(x, z) {
    const g = new THREE.PMREMGenerator(this.renderer), s = new THREE.Scene(), dome = new THREE.Mesh(this.land.dome.geometry, this.land.skyMat); dome.frustumCulled = false; s.add(dome);
    this.envMap?.dispose(); this.envMap = g.fromScene(s, 0.02, 0.1, 50); this.scene.environment = this.envMap.texture; this.scene.environmentIntensity = 0.9; g.dispose(); this.envAt = [x, z];
  }

  /* Fights. `a` and `b` are actors already standing in the world. */
  startDuel(centre, dir, a, b) {
    this.duel.position.copy(centre); this.duel.rotation.y = Math.atan2(-dir.z, dir.x); this.duel.updateMatrixWorld(true); this.actors = [a, b]; this.from = this.actors.map((x) => this.duel.worldToLocal(x.root.position.clone())); this.enter = 0;
    for (const x of this.actors) { x.yaw = x.root.rotation.y - this.duel.rotation.y; this.duel.add(x.root); } this.mode = "fight"; this.shot = "fight"; this.shotTime = 0; this.walls.forEach((w) => { w.visible = true; }); this.stiff = 5;
  }
  endDuel() { for (const x of this.actors) { const p = this.duel.localToWorld(x.root.position.clone()), yaw = x.root.rotation.y + this.duel.rotation.y; this.scene.add(x.root); x.root.position.copy(p); x.root.rotation.y = yaw; } this.actors = []; this.fx.clear(); this.mode = "roam"; this.walls.forEach((w) => { w.visible = false; }); CUT.value.set(0, 0, 0, 0); this.stiff = 5; }

  event(e, w) {
    this.fx.event(e, w); const f = e.who !== undefined ? w.f[e.who] : null;
    if (e.type === "hit") { this.actors[e.who]?.hit(e.heavy ? 1 : 0.6); this.shake = Math.max(this.shake, e.heavy ? 0.3 : 0.09); if (e.heavy) { this.wave(e.x, e.y, 0.8); this.punch = 1; } }
    if (e.type === "parry") { this.wave(e.x, e.y, 1.3); this.shake = Math.max(this.shake, 0.18); this.punch = 1.3; }
    if (e.type === "guardbreak" || e.type === "overdrive") { this.wave(f.x, 1.1, 1.6); this.shake = Math.max(this.shake, 0.3); }
    if (e.type === "special" && e.move === "emp") this.wave(f.x, 1.1, 1.8);
    if (e.type === "ko") { this.wave(f.x, 1.1, 2.4); this.shake = 0.6; this.finish.uniforms.flash.value = 0.5; }
  }
  wave(x, y, power) { const v = this.duel.localToWorld(new THREE.Vector3(x, y, 0)).project(this.camera); if (!Number.isFinite(v.x + v.y)) return; this.finish.uniforms.shock.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, 0.02, power); }
  // Sparks and debris out in the world, at any point.
  burst(at, color, count = 24, options) { const g = this.wfx.root; g.position.set(at.x, at.y - 0.6, at.z); this.wfx.sparks(0, 0.6, count, color, { speed: 5, ...options }); this.wfx.flash(0, 0.7, color, 60); }

  direct(a, b, dt) {
    const mid = (a.x + b.x) / 2, gap = Math.abs(a.x - b.x), tan = Math.tan(THREE.MathUtils.degToRad(19)) * this.camera.aspect, e = this.wantEye, t = this.wantAim; this.wantFov = 38; this.shotTime += dt;
    if (this.shot === "ko") { const k = this.shotTime * 0.32; e.set(mid + Math.sin(k + 0.5) * 5.2, 1.7, Math.cos(k + 0.5) * 6.2); t.set(mid, 0.9, 0); }
    else { const d = Math.max(7.4, (gap + 4.6) / (2 * tan)); e.set(mid * 0.86, 1.75 + d * 0.085, d); t.set(mid * 0.93, 1.35 + Math.max(a.y, b.y) * 0.18, 0); }
    this.duel.localToWorld(e); this.duel.localToWorld(t); const g = this.land.drift?.height(e.x, e.z) ?? 0; e.y = Math.max(e.y, g + 1.1);
    const c = this.duel.position, n = Math.hypot(this.eye.x - c.x, this.eye.z - c.z) || 1; if (this.enter > 0.25) CUT.value.set(c.x, c.z, (this.eye.x - c.x) / n, (this.eye.z - c.z) / n);
  }
  setShot(name) { if (this.shot !== name) { this.shot = name; this.shotTime = 0; } }

  // `focus` is where you are, for streaming, shadows and light.
  frame(dt, focus, w, alpha = 1, prev = null) {
    this.time += dt; const u = this.finish.uniforms, r = this.renderer;
    u.time.value = this.time % 100; u.aspect.value = this.camera.aspect; u.calm.value = this.calm ? 0.25 : 1;
    if (u.shock.value.w > 0.01) { u.shock.value.z += dt * 1.5; u.shock.value.w *= Math.exp(-4 * dt); } else u.shock.value.z = 9;
    this.punch *= Math.exp(-7 * dt); u.split.value = this.punch * 0.012; u.flash.value *= Math.exp(-9 * dt);
    if (this.mode === "space" || !this.land.drift) {
      this.spaceNow.lerp(this.spaceEye, 1 - Math.exp(-1.6 * dt)); this.spaceAimNow.lerp(this.spaceAim, 1 - Math.exp(-1.6 * dt));
      this.hole.material.uniforms.exposure.value = 1; this.hole.look(this.spaceNow, this.spaceAimNow, this.spaceRoll, 0.85); this.hole.render(r, this.holeTarget, this.camera.aspect, this.time);
      this.space.m.material.uniforms.map.value = this.holeTarget.texture;
      const pass = this.composer.passes[0], scene = pass.scene, cam = pass.camera; pass.scene = this.space; pass.camera = this.spaceCam; if (this.ao) this.ao.enabled = false;
      this.composer.render(dt); pass.scene = scene; pass.camera = cam; if (this.ao) this.ao.enabled = true; return;
    }
    if (this.mode === "fight" && w) {
      this.enter = Math.min(1, this.enter + dt * 2.4); const e = this.enter * this.enter * (3 - 2 * this.enter);
      const frozen = w.stop > 0, pos = w.f.map((f, i) => (prev && Math.abs(f.x - prev[i].x) < 1 ? { x: prev[i].x + (f.x - prev[i].x) * alpha, y: prev[i].y + (f.y - prev[i].y) * alpha } : f));
      this.actors.forEach((a, i) => { a.update(w.f[i], pos[i].x, pos[i].y, dt, frozen); if (e < 1) a.root.position.lerpVectors(this.from[i], a.root.position.clone(), e); }); this.fx.update(w, dt); this.direct(pos[0], pos[1], dt);
      this.walls.forEach((m, i) => { m.material.uniforms.time.value = this.time; const s = i ? 1 : -1; m.material.uniforms.near.value = Math.max(0, 1 - (8 - s * (s > 0 ? Math.max(pos[0].x, pos[1].x) : Math.min(pos[0].x, pos[1].x))) / 3); }); this.key.intensity += (38 - this.key.intensity) * Math.min(1, dt * 3);
    } else { this.fx.update(null, dt); this.key.intensity *= Math.exp(-4 * dt); }
    this.wfx.update(null, dt); for (const v of veils) v.material.uniforms.time.value = this.time;
    const k = this.cut ? 1 : 1 - Math.exp(-this.stiff * dt); this.stiff += ((this.mode === "fight" ? 6 : 22) - this.stiff) * Math.min(1, dt * 1.6); this.eye.lerp(this.wantEye, k); this.aim.lerp(this.wantAim, k); this.cut = false;
    this.shake *= Math.exp(-7.5 * dt); const s = this.calm ? this.shake * 0.2 : this.shake, t = this.time, cam = this.camera;
    cam.position.copy(this.eye); cam.position.x += Math.sin(t * 71) * s * 0.45; cam.position.y += Math.sin(t * 93 + 1) * s * 0.45; cam.lookAt(this.aim); cam.rotation.z += Math.sin(t * 57) * s * 0.035;
    this.fov = (this.fov ?? 58) + (this.wantFov - (this.fov ?? 58)) * (1 - Math.exp(-5 * dt)); cam.fov = this.fov - (this.calm ? 0 : this.punch * 1.8); cam.updateProjectionMatrix();
    this.land.update(focus.x, focus.y, focus.z, dt, this.time); this.scene.fog.color.copy(this.land.haze); this.light(focus, dt);
    if (!this.envAt || Math.hypot(focus.x - this.envAt[0], focus.z - this.envAt[1]) > 260) this.environment(focus.x, focus.z);
    this.composer.render(dt);
  }
  light(p, dt) {
    const texel = 68 / this.q.shadow * 8, sx = Math.round(p.x / texel) * texel, sz = Math.round((p.z - 6) / texel) * texel; this.sun.target.position.set(sx, p.y, sz); this.sun.position.set(sx + 22, p.y + 46, sz - 74); this.sun.color.copy(this.land.air).lerp(new THREE.Color(0xffb27a), 0.6); this.fill.position.set(p.x + 6, p.y + 9, p.z + 14); this.fill.target.position.set(p.x, p.y, p.z);
    if ((this.lampTick = (this.lampTick || 0) + 1) % 8 === 1) { const near = []; for (const l of this.sources) { const d = (l.x - p.x) ** 2 + (l.z - p.z) ** 2; if (d < 2500) near.push([d, l]); } near.sort((a, b) => a[0] - b[0]); this.lit = near.slice(0, LAMPS).map((n) => n[1]); }
    // A light fades out where it was before it moves to another lamp.
    this.lamps.forEach((l) => { if (l.at && !this.lit.includes(l.at)) { l.intensity *= Math.exp(-9 * dt); if (l.intensity < 0.4) l.at = null; } }); for (const s of this.lit || []) if (!this.lamps.some((l) => l.at === s)) { const l = this.lamps.find((q) => !q.at); if (l) { l.at = s; l.intensity = 0; l.position.set(s.x, s.y, s.z); l.color.set(s.color); l.distance = s.range; } }
    this.lamps.forEach((l) => { if (l.at && this.lit.includes(l.at)) l.intensity += (l.at.power - l.intensity) * Math.min(1, 4 * dt); });
  }
}
