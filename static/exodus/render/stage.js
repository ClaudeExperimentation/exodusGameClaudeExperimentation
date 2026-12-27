// The renderer, the light, and a picture size that follows the machine's speed.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { add, anySide, cross, dist, dot, mix, norm, smooth } from "../sim/vec.js";
import { U } from "./light.js";
import { hangar } from "./kit.js";
import { Shade } from "./shade.js";

const clean = { uniforms: { tDiffuse: { value: null }, hurt: { value: 0 }, rush: { value: 0 }, shade: { value: null }, grid: { value: new THREE.Vector2(1, 1) } }, vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: "uniform sampler2D tDiffuse; uniform sampler2D shade; uniform vec2 grid; uniform float hurt, rush; varying vec2 v; void main() { float z = texture2D(shade, v).g, sum = 0., all = 0.; for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) { vec2 s = texture2D(shade, v + (vec2(x, y) - 1.5) * grid).rg; float w = 1. / (.02 + abs(s.g - z) / z); sum += s.r * w; all += w; } float ao = sum / all; vec2 q = v - .5; vec3 c = vec3(0.); for (int k = 0; k < 6; k++) c += texture2D(tDiffuse, .5 + q * (1. - rush * .012 * float(k))).rgb; c /= 6.; c *= mix(1., mix(ao, 1., smoothstep(1., 2., max(c.r, max(c.g, c.b)))), .85); if (!(c.r + c.g + c.b < 1e6)) c = vec3(0.); c = min(c, vec3(12.)); float e = dot(q, q) * 2.; c *= 1. - e * .32; c = mix(c, vec3(1., .16, .1), clamp(e * e * hurt * 1.5, 0., .8)); gl_FragColor = vec4(c, 1.); }" };
const DAY = new THREE.Color(), MOON = new THREE.Color(0x7f9cff), E = new THREE.Euler(), M = new THREE.Matrix4();
const WHITE = new THREE.Color(0xffffff);
export class Stage {
  constructor(box) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" })); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.25; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; this.canvas = r.domElement; box.appendChild(this.canvas); this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(68, 1, 0.25, 60000);
    this.sun = new THREE.DirectionalLight(0xfff1d8, 2.7); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.normalBias = 0.12; this.sun.shadow.bias = -0.0004; this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.45); this.rim = new THREE.DirectionalLight(0xff2b3d, 1.4); this.lamp = new THREE.PointLight(0xcfe4ff, 0, 24, 1.5); this.spots = Array.from({ length: 4 }, () => new THREE.PointLight(0xffffff, 0, 20, 1.6)); this.scene.add(this.sun, this.sun.target, this.hemi, this.rim, this.rim.target, this.lamp, ...this.spots); this.scene.environment = hangar(r); this.reach(70);
    const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); t.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); this.composer = new EffectComposer(r, t); this.composer.addPass(new RenderPass(this.scene, this.camera)); this.finish = new ShaderPass(clean); this.composer.addPass(this.finish); this.shade = new Shade(); const plain = this.finish.render.bind(this.finish); this.finish.render = (q, write, read, ...o) => { this.finish.uniforms.shade.value = this.shade.render(q, read.depthTexture, this.camera); this.finish.uniforms.grid.value.set(1 / this.shade.target.width, 1 / this.shade.target.height); plain(q, write, read, ...o); }; this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.6, 0.95); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    this.scale = 1; this.slow = 0; this.quick = 0; this.sunAt = norm([0.62, 0.5, 0.6]); this.shake = 0; this.sway = 0; this.resize(); addEventListener("resize", () => this.resize());
  }
  reach(m) { if (this.m === m) return; this.m = m; const c = this.sun.shadow.camera; c.left = c.bottom = -m; c.right = c.top = m; c.near = 1; c.far = 900; c.updateProjectionMatrix(); }
  resize() { const w = innerWidth, h = innerHeight; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); const p = Math.min(devicePixelRatio || 1, 2) * this.scale; this.renderer.setPixelRatio(p); this.renderer.setSize(w, h); this.composer.setPixelRatio(p); this.composer.setSize(w, h); this.shade.size(Math.round(w * p), Math.round(h * p)); }
  planet(p) { this.p = p; }
  // The nearest lamps of a ruin really light what is around them.
  lights(list, eye, dt) {
    const near = list.map((l) => [dist(l.at, eye), l]).filter((x) => x[0] < 46).sort((a, b) => a[0] - b[0]).slice(0, this.spots.length), left = new Set(near.map((x) => x[1])); for (const s of this.spots) { if (left.has(s.l)) { left.delete(s.l); s.on = true; } else s.on = false; } for (const s of this.spots) { if (!s.on && s.intensity < 0.4 && left.size) { const [l] = left; left.delete(l); s.l = l; s.on = true; s.color.set(l.c); s.position.set(...l.at); } s.intensity += ((s.on ? 46 : 0) - s.intensity) * Math.min(1, dt * 7); }
  }
  // Fewer pixels when frames run late, more when there is time to spare.
  pace(dt) { if (dt > 0.2 || document.hidden) return; this.slow = dt > 0.021 ? this.slow + dt : Math.max(0, this.slow - dt * 2); this.quick = dt < 0.0175 ? this.quick + dt : 0; const s = this.scale; if (this.slow > 1.2) this.scale = Math.max(0.42, s * 0.85); else if (this.quick > 9) this.scale = Math.min(1, s * 1.1); if (s !== this.scale) { this.slow = this.quick = 0; this.resize(); this.sun.shadow.mapSize.setScalar(this.scale < 0.6 ? 1024 : 2048); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } }
  // Light for a planet at `alt` metres. It is always some hour of the day.
  light(p, eye, alt, focus) {
    const up = norm(eye), near = 1 - smooth(160, 1100, alt), s = this.sunAt, e = dot(s, up), low = 0.42; let sun = s; if (e < low) sun = norm(add(s, up, (low - e) * near * (1.15 + Math.max(0, -e) * 1.2))); this.dir = sun; U.sun.value.set(...sun); U.up.value.set(...up); U.air.value = near * (p.bare ? 0 : 1); U.zenith.value.set(p.sky[0]); U.horizon.value.set(p.sky[1]); U.haze.value = mix(0.0017, 0.0007, smooth(30, 400, alt)); U.eye.value.set(...eye);
    const step = this.m * 2 / 2048 * 8, f = focus.map((x) => Math.round(x / step) * step); this.sun.position.set(...add(f, sun, 400)); this.sun.target.position.set(...f); this.sun.target.updateMatrixWorld(); this.hemi.position.set(...up); this.hemi.color.set(p.sky[1]).lerp(WHITE, 0.45); this.hemi.groundColor.set(p.ground[1]); const dark = p.quirk === "night" ? near : 0; this.hemi.intensity = (p.bare ? 0.5 : mix(0.5, 1.45, near)) * mix(1, 0.5, dark);
    // One pale light from the sun, one strong colour from the other side. On a
    // planet of endless night the sun is a moon.
    this.sun.intensity = mix(3.3, 1.2, dark); this.sun.color.copy(DAY.set(p.key)).lerp(MOON, dark); U.sunColor.value.copy(this.sun.color).multiplyScalar(mix(1, 0.35, dark)); U.dark.value = dark; const other = norm(add(add([0, 0, 0], sun, -1), up, dot(sun, up) + 0.62)); this.rim.color.set(p.rim); this.rim.intensity = mix(1.1, 1.7, near); this.rim.target.position.set(...focus); this.rim.target.updateMatrixWorld(); this.rim.position.set(...add(focus, other, 50)); this.lamp.intensity = near * (3 + dark * 24); this.lamp.position.set(...add(focus, up, 3.4));
    // Reflections keep their floor below and their lamp above, all round a planet.
    const x = anySide(up), z = cross(x, up); M.set(x[0], x[1], x[2], 0, up[0], up[1], up[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1); E.setFromRotationMatrix(M, "XYZ"); this.scene.environmentRotation.set(-E.x, -E.y, -E.z, "XYZ"); this.scene.environmentIntensity = mix(0.5, mix(0.62, 0.42, dark), near);
  }
  view(eye, aim, up, dt, fov = 68) { const c = this.camera; this.shake = Math.max(0, this.shake - dt * 2.2); const k = this.shake * this.shake * 0.25, j = () => (Math.random() * 2 - 1) * k; c.up.set(...up); c.position.set(eye[0] + j(), eye[1] + j(), eye[2] + j()); c.lookAt(...add(eye, aim, 10)); if (Math.abs(c.fov - fov) > 0.05) { c.fov += (fov - c.fov) * Math.min(1, dt * 6); c.updateProjectionMatrix(); } c.updateMatrixWorld(); }
  render(dt) { U.time.value += dt; this.composer.render(dt); }
}
