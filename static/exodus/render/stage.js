// The renderer, the light, and a picture size that follows the machine's speed.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { add, dot, mix, norm, smooth } from "../sim/vec.js";
import { U } from "./light.js";

const clean = { uniforms: { tDiffuse: { value: null }, hurt: { value: 0 }, rush: { value: 0 } }, vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: "uniform sampler2D tDiffuse; uniform float hurt, rush; varying vec2 v; void main() { vec2 q = v - .5; vec3 c = vec3(0.); for (int k = 0; k < 6; k++) c += texture2D(tDiffuse, .5 + q * (1. - rush * .012 * float(k))).rgb; c /= 6.; if (!(c.r + c.g + c.b < 1e6)) c = vec3(0.); c = min(c, vec3(12.)); float e = dot(q, q) * 2.; c *= 1. - e * .32; c = mix(c, vec3(1., .16, .1), clamp(e * e * hurt * 1.5, 0., .8)); gl_FragColor = vec4(c, 1.); }" };
const WHITE = new THREE.Color(0xffffff);
export class Stage {
  constructor(box) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" })); r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.08; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; this.canvas = r.domElement; box.appendChild(this.canvas); this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(68, 1, 0.25, 60000);
    this.sun = new THREE.DirectionalLight(0xfff1d8, 2.7); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.normalBias = 0.12; this.sun.shadow.bias = -0.0004; this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.45); this.scene.add(this.sun, this.sun.target, this.hemi); this.reach(70);
    const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.composer = new EffectComposer(r, t); this.composer.addPass(new RenderPass(this.scene, this.camera)); this.finish = new ShaderPass(clean); this.composer.addPass(this.finish); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.55, 1); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    this.scale = 1; this.slow = 0; this.quick = 0; this.sunAt = norm([0.62, 0.5, 0.6]); this.shake = 0; this.sway = 0; this.resize(); addEventListener("resize", () => this.resize());
  }
  reach(m) { if (this.m === m) return; this.m = m; const c = this.sun.shadow.camera; c.left = c.bottom = -m; c.right = c.top = m; c.near = 1; c.far = 900; c.updateProjectionMatrix(); }
  resize() { const w = innerWidth, h = innerHeight; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); const p = Math.min(devicePixelRatio || 1, 2) * this.scale; this.renderer.setPixelRatio(p); this.renderer.setSize(w, h); this.composer.setPixelRatio(p); this.composer.setSize(w, h); }
  // Fewer pixels when frames run late, more when there is time to spare.
  pace(dt) { if (dt > 0.2 || document.hidden) return; this.slow = dt > 0.021 ? this.slow + dt : Math.max(0, this.slow - dt * 2); this.quick = dt < 0.0175 ? this.quick + dt : 0; const s = this.scale; if (this.slow > 1.2) this.scale = Math.max(0.42, s * 0.85); else if (this.quick > 9) this.scale = Math.min(1, s * 1.1); if (s !== this.scale) { this.slow = this.quick = 0; this.resize(); this.sun.shadow.mapSize.setScalar(this.scale < 0.6 ? 1024 : 2048); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } }
  // Light for a planet at `alt` metres. It is always some hour of the day.
  light(p, eye, alt, focus) {
    const up = norm(eye), near = 1 - smooth(160, 1100, alt), s = this.sunAt, e = dot(s, up), low = 0.42; let sun = s; if (e < low) sun = norm(add(s, up, (low - e) * near * (1.15 + Math.max(0, -e) * 1.2))); this.dir = sun; U.sun.value.set(...sun); U.up.value.set(...up); U.air.value = near * (p.bare ? 0 : 1); U.zenith.value.set(p.sky[0]); U.horizon.value.set(p.sky[1]); U.haze.value = mix(0.0017, 0.0007, smooth(30, 400, alt)); U.eye.value.set(...eye);
    const step = this.m * 2 / 2048 * 8, f = focus.map((x) => Math.round(x / step) * step); this.sun.position.set(...add(f, sun, 400)); this.sun.target.position.set(...f); this.sun.target.updateMatrixWorld(); this.hemi.position.set(...up); this.hemi.color.set(p.sky[0]).lerp(WHITE, 0.62); this.hemi.groundColor.set(p.ground[1]).lerp(WHITE, 0.15); this.hemi.intensity = p.bare ? 0.75 : mix(0.7, 1.5, near); this.renderer.toneMappingExposure = 1.08;
  }
  view(eye, aim, up, dt, fov = 68) { const c = this.camera; this.shake = Math.max(0, this.shake - dt * 2.2); const k = this.shake * this.shake * 0.25, j = () => (Math.random() * 2 - 1) * k; c.up.set(...up); c.position.set(eye[0] + j(), eye[1] + j(), eye[2] + j()); c.lookAt(...add(eye, aim, 10)); if (Math.abs(c.fov - fov) > 0.05) { c.fov += (fov - c.fov) * Math.min(1, dt * 6); c.updateProjectionMatrix(); } c.updateMatrixWorld(); }
  render(dt) { U.time.value += dt; this.composer.render(dt); }
}
