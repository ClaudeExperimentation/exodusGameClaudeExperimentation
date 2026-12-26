// Renderer, post-processing, camera direction and quality scaling.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { BlackHole } from "./blackhole.js";
import { Arena, THEMES } from "./arena.js";
import { Actor } from "./actors.js";
import { Effects } from "./fx.js";

export const QUALITY = {
  low:    { pixel: 0.75, shadow: 512,  reflect: 0,    ao: false, bloom: true, sky: [512, 256],  skyEvery: 30, steps: 70,  samples: 0, hole: 0.4 },
  medium: { pixel: 1,    shadow: 1024, reflect: 512,  ao: false, bloom: true, sky: [1024, 512], skyEvery: 8,  steps: 110, samples: 4, hole: 0.6 },
  high:   { pixel: 1.5,  shadow: 2048, reflect: 1024, ao: true,  bloom: true, sky: [1536, 768], skyEvery: 2,  steps: 170, samples: 4, hole: 0.85 }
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

export class Stage {
  constructor(container, quality = "medium") {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120); this.scene = new THREE.Scene();
    this.eye = new THREE.Vector3(0, 2.6, 11); this.aim = new THREE.Vector3(0, 1.2, 0); this.wantEye = this.eye.clone(); this.wantAim = this.aim.clone(); this.wantFov = 38;
    this.shake = 0; this.time = 0; this.mode = "space"; this.shot = "fight"; this.actors = []; this.calm = false; this.punch = 0; this.ready = false;
    this.spaceEye = new THREE.Vector3(-8, 3.2, 22); this.spaceAim = new THREE.Vector3(0, 0, 0); this.spaceRoll = 0.12; this.spaceNow = this.spaceEye.clone(); this.spaceAimNow = this.spaceAim.clone();
    this.fx = new Effects(this.scene); this.buildEnvironment(); this.setQuality(quality);
    addEventListener("resize", () => this.resize());
  }
  // Small studio scene, prefiltered so metal reflects light with the right
  // spread for its roughness (Karis' split-sum approximation).
  buildEnvironment() {
    const s = new THREE.Scene(), panel = (c, p, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.material.color.multiplyScalar(p); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    s.background = new THREE.Color(0x0b0f15); panel(0xffb066, 7, 0, 1, -9, 13, 1.3); panel(0xbfe0ff, 5, 0, 8, 2, 9, 3); panel(0xffe8cc, 3, -8, 3, 4, 2, 5); panel(0x7ab0ff, 3, 8, 2, 3, 2, 5);
    const g = new THREE.PMREMGenerator(this.renderer); this.scene.environment = g.fromScene(s, 0.03).texture; this.scene.environmentIntensity = 0.62; g.dispose();
  }
  setQuality(name) {
    this.qualityName = name; const q = this.q = QUALITY[name];
    this.hole = new BlackHole(q.steps); this.sky?.dispose(); this.sky = new THREE.WebGLRenderTarget(q.sky[0], q.sky[1], { type: THREE.HalfFloatType, generateMipmaps: false });
    this.skyDirty = true;
    this.composer?.dispose();
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.samples });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (q.ao) { this.ao = new GTAOPass(this.scene, this.camera, 4, 4); this.ao.updateGtaoMaterial({ radius: 0.4, distanceExponent: 1.4, thickness: 1, scale: 1.1 }); this.composer.addPass(this.ao); } else this.ao = null;
    this.composer.addPass(new ShaderPass(sanitise));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.5, 1.05); this.composer.addPass(this.bloom);
    this.finish = new ShaderPass(finish); this.composer.addPass(this.finish); this.composer.addPass(new OutputPass());
    this.holeTarget?.dispose(); this.holeTarget = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.space = this.space || (() => { const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { map: { value: null } }, vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: "uniform sampler2D map; varying vec2 v; void main() { gl_FragColor = texture2D(map, v); }", depthTest: false })); m.frustumCulled = false; s.add(m); s.m = m; return s; })();
    this.spaceCam = new THREE.Camera();
    this.resize();
    if (this.arena) this.rebuildArena = true;
  }
  resize() {
    const w = innerWidth, h = innerHeight, p = Math.min(devicePixelRatio || 1, this.q.pixel) * (this.scaleDown || 1);
    this.renderer.setPixelRatio(p); this.renderer.setSize(w, h); this.composer.setPixelRatio(p); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.holeTarget.setSize(Math.max(64, Math.round(w * this.q.hole)), Math.max(36, Math.round(h * this.q.hole)));
  }
  async loadFight(themeId, ids, seed = 1) {
    this.clearFight();
    const token = this.loading = {}, arena = new Arena(this.sky.texture, this.q);
    const [, ...actors] = await Promise.all([arena.build(themeId, seed), ...ids.map((id) => Actor.create(id))]);
    if (this.loading !== token) { arena.dispose(); actors.forEach((a) => a.dispose()); return; }
    this.arena = arena; this.args = [themeId, ids, seed]; this.actors = actors; this.scene.add(arena.root); actors.forEach((a) => this.scene.add(a.root));
    this.scene.fog = new THREE.FogExp2(THEMES[themeId].fog, 0.021); this.scene.background = new THREE.Color(THEMES[themeId].fog); this.skyDirty = true; this.mode = "arena"; this.rebuildArena = false;
    this.renderer.compile(this.scene, this.camera);
  }
  clearFight() { this.arena?.dispose(); this.arena = null; this.actors.forEach((a) => a.dispose()); this.actors = []; this.fx.clear(); }

  event(e, w) {
    this.fx.event(e, w); const f = e.who !== undefined ? w.f[e.who] : null;
    if (e.type === "hit") { this.actors[e.who]?.hit(e.heavy ? 1 : 0.6); this.shake = Math.max(this.shake, e.heavy ? 0.3 : 0.09); if (e.heavy) { this.wave(e.x, e.y, 0.8); this.punch = 1; } }
    if (e.type === "parry") { this.wave(e.x, e.y, 1.3); this.shake = Math.max(this.shake, 0.18); this.punch = 1.3; }
    if (e.type === "guardbreak" || e.type === "overdrive") { this.wave(f.x, 1.1, 1.6); this.shake = Math.max(this.shake, 0.3); }
    if (e.type === "special" && e.move === "emp") this.wave(f.x, 1.1, 1.8);
    if (e.type === "ko") { this.wave(f.x, 1.1, 2.4); this.shake = 0.6; this.finish.uniforms.flash.value = 0.5; }
    if ((e.type === "land" && e.hard) || e.type === "ko") this.arena?.crates.forEach((c) => { if (c.whole && Math.abs(c.x - f.x) < 1.7) { c.whole = false; c.mesh.visible = false; this.fx.shatter(c.x, 0.5, c.z, [0.9, 0.9, 0.9], 0x59626a, { count: 18, power: 4 }); } });
  }
  wave(x, y, power) { const v = new THREE.Vector3(x, y, 0).project(this.camera); if (!Number.isFinite(v.x + v.y)) return; this.finish.uniforms.shock.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, 0.02, power); }

  direct(a, b, dt) {
    const mid = (a.x + b.x) / 2, gap = Math.abs(a.x - b.x), tan = Math.tan(THREE.MathUtils.degToRad(19)) * this.camera.aspect;
    this.wantFov = 38;
    if (this.shot === "fight") { const d = Math.max(7.4, (gap + 4.6) / (2 * tan)); this.wantEye.set(mid * 0.86, 1.75 + d * 0.085, d); this.wantAim.set(mid * 0.93, 1.35 + Math.max(a.y, b.y) * 0.18, 0); }
    else if (this.shot === "ko") { const t = this.shotTime * 0.32; this.wantEye.set(mid + Math.sin(t + 0.5) * 5.2, 1.5, Math.cos(t + 0.5) * 6.2); this.wantAim.set(mid, 0.9, 0); }
    else if (this.shot === "wide") { this.wantEye.set(mid + Math.sin(this.time * 0.1) * 1.2, 1.7, 10.8); this.wantAim.set(mid, 1.9, -1); }
    else if (this.shot === "window") { this.wantEye.set(mid + 1, 1.5, 6.4); this.wantAim.set(mid, 3.3, -8); }
    else { // close on one speaker, over the other's shoulder
      const i = this.shot === "left" ? 0 : 1, f = i ? b : a, o = i ? a : b, s = Math.sign(o.x - f.x) || 1, tall = this.actors[i]?.look.height || 1.8;
      this.wantEye.set(f.x + s * 2.5, tall * 0.8 + 0.12, 3.1 + Math.sin(this.time * 0.25) * 0.12); this.wantAim.set(f.x + s * 0.55, tall * 0.68, 0);
    }
    this.shotTime = (this.shotTime || 0) + dt;
    const k = 1 - Math.exp(-(this.shot === "fight" ? 6 : 3.2) * dt);
    this.eye.lerp(this.wantEye, k); this.aim.lerp(this.wantAim, k);
  }
  setShot(name, cut = false) { if (this.shot !== name) { this.shot = name; this.shotTime = 0; } if (cut) this.cut = true; }

  frame(dt, w, alpha = 1, prev = null) {
    this.time += dt; const u = this.finish.uniforms, r = this.renderer;
    u.time.value = this.time % 100; u.aspect.value = this.camera.aspect; u.calm.value = this.calm ? 0.25 : 1;
    if (u.shock.value.w > 0.01) { u.shock.value.z += dt * 1.5; u.shock.value.w *= Math.exp(-4 * dt); } else u.shock.value.z = 9;
    this.punch *= Math.exp(-7 * dt); u.split.value = this.punch * 0.012; u.flash.value *= Math.exp(-9 * dt);
    if (this.mode === "space" || !this.arena || !w) {
      this.spaceNow.lerp(this.spaceEye, 1 - Math.exp(-1.6 * dt)); this.spaceAimNow.lerp(this.spaceAim, 1 - Math.exp(-1.6 * dt));
      this.hole.material.uniforms.exposure.value = this.spaceLight ?? 1; this.hole.look(this.spaceNow, this.spaceAimNow, this.spaceRoll, 0.85); this.hole.render(r, this.holeTarget, this.camera.aspect, this.time);
      this.space.m.material.uniforms.map.value = this.holeTarget.texture;
      const pass = this.composer.passes[0], scene = pass.scene, cam = pass.camera; pass.scene = this.space; pass.camera = this.spaceCam; if (this.ao) this.ao.enabled = false;
      this.composer.render(dt); pass.scene = scene; pass.camera = cam; if (this.ao) this.ao.enabled = true;
      return;
    }
    this.tick = (this.tick || 0) + 1;
    if (this.skyDirty || this.tick % this.q.skyEvery === 0) { const t = THEMES[this.args[0]]; this.hole.material.uniforms.exposure.value = 0.34; this.hole.look(new THREE.Vector3(...t.eye), new THREE.Vector3(0, -1.2, 0), t.roll, 0.95); this.hole.render(r, this.sky, 2, this.time); this.skyDirty = false; }
    const frozen = w.stop > 0, pos = w.f.map((f, i) => (prev ? { x: prev[i].x + (f.x - prev[i].x) * alpha, y: prev[i].y + (f.y - prev[i].y) * alpha } : f));
    if (prev && Math.abs(w.f[0].x - prev[0].x) > 1) pos[0] = w.f[0]; if (prev && Math.abs(w.f[1].x - prev[1].x) > 1) pos[1] = w.f[1];
    this.actors.forEach((a, i) => a.update(w.f[i], pos[i].x, pos[i].y, dt, frozen));
    this.arena.update(this.time, dt); this.fx.update(w, dt); this.direct(pos[0], pos[1], dt);
    if (this.cut) { this.eye.copy(this.wantEye); this.aim.copy(this.wantAim); this.cut = false; }
    this.shake *= Math.exp(-7.5 * dt); const s = this.calm ? this.shake * 0.2 : this.shake, t = this.time;
    this.camera.position.copy(this.eye); this.camera.position.x += Math.sin(t * 71) * s * 0.45; this.camera.position.y += Math.sin(t * 93 + 1) * s * 0.45;
    this.camera.lookAt(this.aim); this.camera.rotation.z += Math.sin(t * 57) * s * 0.035;
    this.camera.fov = this.wantFov - (this.shot === "fight" && !this.calm ? this.punch * 1.8 : 0); this.camera.updateProjectionMatrix();
    this.arena.skyPlane.position.x = this.camera.position.x * 0.82;
    this.composer.render(dt);
  }
}
