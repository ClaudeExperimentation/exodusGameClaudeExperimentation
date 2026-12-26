// The renderer, the light, and a picture size that follows the machine's speed.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { add, dot, mix, norm, smooth } from "../sim/vec.js";
import { U } from "./light.js";
import { Shade } from "./shade.js";

const clean = { uniforms: { tDiffuse: { value: null }, hurt: { value: 0 }, rush: { value: 0 }, shade: { value: null }, grid: { value: new THREE.Vector2(1, 1) } }, vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: "uniform sampler2D tDiffuse; uniform sampler2D shade; uniform vec2 grid; uniform float hurt, rush; varying vec2 v; void main() { float z = texture2D(shade, v).g, sum = 0., all = 0.; for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) { vec2 s = texture2D(shade, v + (vec2(x, y) - 1.5) * grid).rg; float w = 1. / (.02 + abs(s.g - z) / z); sum += s.r * w; all += w; } float ao = sum / all; vec2 q = v - .5; vec3 c = vec3(0.); for (int k = 0; k < 6; k++) c += texture2D(tDiffuse, .5 + q * (1. - rush * .012 * float(k))).rgb; c /= 6.; c *= mix(1., mix(ao, 1., smoothstep(1., 2., max(c.r, max(c.g, c.b)))), .85); if (!(c.r + c.g + c.b < 1e6)) c = vec3(0.); c = min(c, vec3(12.)); float e = dot(q, q) * 2.; c *= 1. - e * .32; c = mix(c, vec3(1., .16, .1), clamp(e * e * hurt * 1.5, 0., .8)); gl_FragColor = vec4(c, 1.); }" };
const DAY = new THREE.Color(0xfff1d8), MOON = new THREE.Color(0x8fb0ff);
const WHITE = new THREE.Color(0xffffff);
export class Stage {
  constructor(box) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" })); r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.08; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; this.canvas = r.domElement; box.appendChild(this.canvas); this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(68, 1, 0.25, 60000);
    this.sun = new THREE.DirectionalLight(0xfff1d8, 2.7); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.normalBias = 0.12; this.sun.shadow.bias = -0.0004; this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.45); this.lamp = new THREE.PointLight(0xffe2b0, 0, 26, 1.4); this.scene.add(this.sun, this.sun.target, this.hemi, this.lamp); this.reach(70);
    const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); t.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); this.composer = new EffectComposer(r, t); this.composer.addPass(new RenderPass(this.scene, this.camera)); this.finish = new ShaderPass(clean); this.composer.addPass(this.finish); this.shade = new Shade(); const plain = this.finish.render.bind(this.finish); this.finish.render = (q, write, read, ...o) => { this.finish.uniforms.shade.value = this.shade.render(q, read.depthTexture, this.camera); this.finish.uniforms.grid.value.set(1 / this.shade.target.width, 1 / this.shade.target.height); plain(q, write, read, ...o); }; this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.55, 1); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    this.scale = 1; this.slow = 0; this.quick = 0; this.sunAt = norm([0.62, 0.5, 0.6]); this.shake = 0; this.sway = 0; this.resize(); addEventListener("resize", () => this.resize());
  }
  reach(m) { if (this.m === m) return; this.m = m; const c = this.sun.shadow.camera; c.left = c.bottom = -m; c.right = c.top = m; c.near = 1; c.far = 900; c.updateProjectionMatrix(); }
  resize() { const w = innerWidth, h = innerHeight; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); const p = Math.min(devicePixelRatio || 1, 2) * this.scale; this.renderer.setPixelRatio(p); this.renderer.setSize(w, h); this.composer.setPixelRatio(p); this.composer.setSize(w, h); this.shade.size(Math.round(w * p), Math.round(h * p)); }
  // Fewer pixels when frames run late, more when there is time to spare.
  pace(dt) { if (dt > 0.2 || document.hidden) return; this.slow = dt > 0.021 ? this.slow + dt : Math.max(0, this.slow - dt * 2); this.quick = dt < 0.0175 ? this.quick + dt : 0; const s = this.scale; if (this.slow > 1.2) this.scale = Math.max(0.42, s * 0.85); else if (this.quick > 9) this.scale = Math.min(1, s * 1.1); if (s !== this.scale) { this.slow = this.quick = 0; this.resize(); this.sun.shadow.mapSize.setScalar(this.scale < 0.6 ? 1024 : 2048); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } }
  // Light for a planet at `alt` metres. It is always some hour of the day.
  light(p, eye, alt, focus) {
    const up = norm(eye), near = 1 - smooth(160, 1100, alt), s = this.sunAt, e = dot(s, up), low = 0.42; let sun = s; if (e < low) sun = norm(add(s, up, (low - e) * near * (1.15 + Math.max(0, -e) * 1.2))); this.dir = sun; U.sun.value.set(...sun); U.up.value.set(...up); U.air.value = near * (p.bare ? 0 : 1); U.zenith.value.set(p.sky[0]); U.horizon.value.set(p.sky[1]); U.haze.value = mix(0.0017, 0.0007, smooth(30, 400, alt)); U.eye.value.set(...eye);
    const step = this.m * 2 / 2048 * 8, f = focus.map((x) => Math.round(x / step) * step); this.sun.position.set(...add(f, sun, 400)); this.sun.target.position.set(...f); this.sun.target.updateMatrixWorld(); this.hemi.position.set(...up); this.hemi.color.set(p.sky[0]).lerp(WHITE, 0.62); this.hemi.groundColor.set(p.ground[1]).lerp(WHITE, 0.15); this.hemi.intensity = p.bare ? 0.75 : mix(0.7, 1.5, near); // On a planet of endless night the sun is a moon, and you carry a lamp.
    const dark = p.quirk === "night" ? near : 0; this.sun.intensity = mix(2.7, 1.15, dark); this.sun.color.copy(DAY).lerp(MOON, dark); U.sunColor.value.copy(DAY).lerp(MOON, dark).multiplyScalar(mix(1, 0.35, dark)); U.dark.value = dark; this.hemi.intensity *= mix(1, 0.62, dark); this.lamp.intensity = dark * 26; this.lamp.position.set(...add(focus, up, 3.2));
  }
  view(eye, aim, up, dt, fov = 68) { const c = this.camera; this.shake = Math.max(0, this.shake - dt * 2.2); const k = this.shake * this.shake * 0.25, j = () => (Math.random() * 2 - 1) * k; c.up.set(...up); c.position.set(eye[0] + j(), eye[1] + j(), eye[2] + j()); c.lookAt(...add(eye, aim, 10)); if (Math.abs(c.fov - fov) > 0.05) { c.fov += (fov - c.fov) * Math.min(1, dt * 6); c.updateProjectionMatrix(); } c.updateMatrixWorld(); }
  render(dt) { U.time.value += dt; this.composer.render(dt); }
}
