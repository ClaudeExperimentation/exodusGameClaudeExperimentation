// Draws the Drift around you. Tiles are built a few per frame as you approach
// and dropped behind you, so the world can go on for ever in fixed memory.
import * as THREE from "three";
import { CHUNK, BIOMES } from "../world/drift.js";
import { Builder, GLOW, SOLID, release } from "./mesh.js";
import { RNG } from "../sim/rng.js";
import { BlackHole } from "./blackhole.js";

export const LOOK = { // ground low, ground high, haze, light in the air
  plate: [0x3c454d, 0x6d7479, 0x1b222b, 0xffd2a0], ice: [0x5f7f92, 0xb9d3de, 0x26384a, 0xbfe4ff], garden: [0x2b3a22, 0x5d6b3a, 0x1b2a20, 0xd8ffb0],
  ember: [0x231a19, 0x4a332c, 0x2c1512, 0xff8a4c], glass: [0x4b4f63, 0xa39d92, 0x2a2636, 0xffffff], bone: [0x6b5b49, 0x9a8b74, 0x2b231c, 0xffe0a8]
};
const C = Object.fromEntries(Object.entries(LOOK).map(([k, v]) => [k, v.map((x) => new THREE.Color(x))]));
const RES = 24;
const far = { value: new THREE.Vector4(0, 0, 0, 0) };

function groundMaterial(isFar) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.12 });
  m.onBeforeCompile = (s) => {
    s.uniforms.around = far;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 kind; varying vec3 vKind; varying vec3 vW; uniform vec4 around;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n vKind = kind; ${isFar ? "{ float d = distance((modelMatrix * vec4(position, 1.)).xz, around.xy); transformed.y -= 22. * (1. - smoothstep(around.z - 45., around.z + 12., d)) + 1.; }" : ""} vW = (modelMatrix * vec4(transformed, 1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vKind; varying vec3 vW; float gRough = 0., gLine = 0.;
      float gh(vec2 p) { p = fract(p * vec2(.1031, .1131)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float gn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + 1.), f.x), f.y); }
      float gd(vec2 p) { return gn(p * .9) * .5 + gn(p * 3.1) * .3 + gn(p * 9.) * .2; }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float fade = 1. - smoothstep(40., 150., distance(vW, cameraPosition)); float d0 = gd(vW.xz); diffuseColor.rgb *= mix(1., .62 + .76 * d0, .35 + .65 * fade);
        vec2 cell = vW.xz / 3.2, id = floor(cell), e = abs(fract(cell) - .5); float seam = smoothstep(.485, .5, max(e.x, e.y)) * vKind.x * fade; float tone = gh(id); diffuseColor.rgb *= mix(1., (.78 + .44 * tone) * (1. - .75 * seam), vKind.x * .9);
        vec2 r = abs(e - .43); diffuseColor.rgb *= 1. - .5 * vKind.x * fade * (1. - smoothstep(.012, .02, length(r))); gRough = tone * vKind.x; gLine = seam;`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .34 + .4 * gRough, vKind.x * .85); roughnessFactor = mix(roughnessFactor, .16 + .5 * d0, vKind.z * .8);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, .72, vKind.x);")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        { float s = .12, a = gd(vW.xz + vec2(s, 0.)) - d0, b = gd(vW.xz + vec2(0., s)) - d0; vec3 bump = vec3(-a, 0., -b) * (1.7 - 1.35 * vKind.x) * fade; normal = normalize(normal + (viewMatrix * vec4(bump, 0.)).xyz); }`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        { float k = 1. - abs(2. * gn(vW.xz * .23 + 7.) - 1.); k = smoothstep(.93, 1., k + .05 * gn(vW.xz * 2.)); totalEmissiveRadiance += vKind.y * k * vec3(3.2, .75, .12); }`);
  };
  m.customProgramCacheKey = () => "ground" + isFar; return m;
}
const skyShader = {
  vertexShader: "varying vec3 d; void main() { d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }",
  fragmentShader: `uniform sampler2D a, b; uniform float mixer, power; uniform vec3 haze; varying vec3 d;
    void main() { vec3 n = normalize(d); vec2 uv = vec2(atan(n.x, -n.z) / 6.2831853 + .5, (asin(clamp(n.y, -1., 1.)) + .25) / 1.8207963); vec3 c = mix(texture2D(a, uv).rgb, texture2D(b, uv).rgb, mixer) * power; float h = exp(-max(n.y, 0.) * 7.5); vec3 glow = haze * (1. + 2.2 * pow(max(dot(normalize(vec3(n.x, 0., n.z)), vec3(0., 0., -1.)), 0.), 5.) * vec3(1.6, 1., .6)); gl_FragColor = vec4(mix(c, glow, clamp(h * .96, 0., 1.)), 1.); }`
};

export class Land {
  constructor(stage) {
    this.stage = stage; this.root = new THREE.Group(); stage.scene.add(this.root); this.tiles = new Map(); this.queue = []; this.giants = new Map(); this.ground = groundMaterial(false); this.farGround = groundMaterial(true);
    this.haze = new THREE.Color(0x1b222b); this.air = new THREE.Color(0xffd2a0); this.lights = []; this.skyMat = new THREE.ShaderMaterial({ ...skyShader, uniforms: { a: { value: null }, b: { value: null }, mixer: { value: 0 }, power: { value: 1 }, haze: { value: this.haze } }, side: THREE.BackSide, depthWrite: false });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), this.skyMat); this.dome.frustumCulled = false; this.dome.renderOrder = -100; this.root.add(this.dome);
    const N = 340, pos = new Float32Array(N * 3), r = new RNG(4); for (let k = 0; k < N * 3; k++) pos[k] = r.next() * 26; const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); this.motes = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.045, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })); this.motes.frustumCulled = false; this.root.add(this.motes);
  }
  setQuality(q) { this.q = q; this.panos?.forEach((t) => t.dispose()); this.panos = [0, 1, 2].map(() => { const t = new THREE.WebGLRenderTarget(q.sky[0], q.sky[1], { type: THREE.HalfFloatType, generateMipmaps: false }); t.texture.wrapS = THREE.RepeatWrapping; return t; }); this.hole?.material.dispose(); this.hole = new BlackHole(q.steps); this.skyReady = false; this.strip = 0; this.mix = 1; if (this.drift) this.renderSky(true); }
  open(drift) { this.close(); this.drift = drift; this.skyReady = false; }
  close() { for (const t of this.tiles.values()) release(t.root); this.tiles.clear(); this.queue = []; for (const g of this.giants.values()) if (g) release(g); this.giants.clear(); if (this.farMesh) { this.farMesh.removeFromParent(); this.farMesh.geometry.dispose(); this.farMesh = null; } }

  /* The Maw, painted onto a dome a strip at a time. Two finished paintings are
     cross-faded while a third is on the easel, so the disc never stops turning. */
  aim(z) {
    const deep = this.drift.depthAt(z) / 6, eye = new THREE.Vector3(-5 + deep * 3, 3.1 - deep * 1.3, 1).normalize().multiplyScalar(27 - deep * 13), m = this.hole.material.uniforms;
    eye.set(-4, 3.2 - deep * 1.2, 26 - deep * 13); this.hole.look(eye, new THREE.Vector3(0, 0, 0), 0.24, 0.9);
    const world = new THREE.PerspectiveCamera(); world.lookAt(0, Math.sin(0.33), -Math.cos(0.33)); world.updateMatrixWorld(); m.basis.value.setFromMatrix4(this.hole.camera.matrixWorld.clone().multiply(world.matrixWorld.clone().invert())); m.pano.value = 1; m.exposure.value = 1;
  }
  renderSky(all, z = this.z || 0, time = 0) {
    const N = all ? 1 : this.q.strips, t = this.panos[2], r = this.stage.renderer, h = Math.ceil(t.height / N); if (this.strip === 0) { this.aim(z); this.paintTime = time; }
    t.scissorTest = true; t.scissor.set(0, this.strip * h, t.width, h); this.hole.render(r, t, 1, this.paintTime ?? 0); t.scissorTest = false;
    if (++this.strip >= N) { this.strip = 0; const [a, b, c] = this.panos; this.panos = [b, c, a]; this.mix = 0; this.fresh = true; }
    this.skyMat.uniforms.a.value = this.panos[0].texture; this.skyMat.uniforms.b.value = this.panos[1].texture;
  }

  tile(ci, cj) {
    const d = this.drift, x0 = ci * CHUNK, z0 = cj * CHUNK, S = CHUNK / RES, sites = d.near(x0 + CHUNK / 2, z0 + CHUNK / 2, CHUNK), n = RES + 3, H = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = d.height(x0 + (i - 1) * S, z0 + (j - 1) * S, sites);
    const v = (RES + 1) ** 2, pos = new Float32Array(v * 3), nor = new Float32Array(v * 3), col = new Float32Array(v * 3), kind = new Float32Array(v * 3), idx = []; let q = 0;
    for (let j = 0; j <= RES; j++) for (let i = 0; i <= RES; i++, q += 3) {
      const at = (j + 1) * n + i + 1, y = H[at], x = x0 + i * S, z = z0 + j * S; pos[q] = i * S; pos[q + 1] = y; pos[q + 2] = j * S; const nx = H[at - 1] - H[at + 1], nz = H[at - n] - H[at + n], l = Math.hypot(nx, 2 * S, nz); nor[q] = nx / l; nor[q + 1] = 2 * S / l; nor[q + 2] = nz / l;
      this.shade(d, x, z, y, nor[q + 1], col, kind, q, d.hub ? 99 : d.roadDistance(x, z), sites); if (i < RES && j < RES) { const a = j * (RES + 1) + i; idx.push(a, a + RES + 1, a + 1, a + 1, a + RES + 1, a + RES + 2); }
    }
    const root = new THREE.Group(), mesh = new THREE.Mesh(this.geometry(pos, nor, col, kind, idx), this.ground); mesh.position.set(x0, 0, z0); mesh.receiveShadow = true; mesh.userData.own = true; root.add(mesh);
    const b = new Builder(), g = new Builder(), colliders = [], lamps = [];
    for (const p of d.hub ? [] : d.props(ci, cj)) { SCENERY[p.t](b, g, p); if (p.c > 0.3 && p.h > 0.45) colliders.push({ x: p.x, z: p.z, r: p.c, y0: p.y - 3, y1: p.y + p.h }); }
    for (const l of d.hub ? [] : d.lamps(ci, cj)) { b.box([l.x, l.y + 1.3, l.z], [0.12, 2.7, 0.12], 0x39434c); b.box([l.x, l.y + 0.1, l.z], [0.5, 0.2, 0.5], 0x59656c); g.add("ball", [l.x, l.y + 2.78, l.z], [0.34, 0.34, 0.34], 0xffb45c, [0, 0, 0], { power: 3 }); lamps.push({ x: l.x, y: l.y + 2.7, z: l.z, color: 0xffa850, power: 26, range: 15 }); colliders.push({ x: l.x, z: l.z, r: 0.25, y0: l.y - 1, y1: l.y + 3 }); }
    for (const m of [b.mesh(), g.mesh(GLOW)]) if (m) root.add(m);
    this.root.add(root); return { root, colliders, lamps, ci, cj };
  }
  geometry(pos, nor, col, kind, idx) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setAttribute("kind", new THREE.BufferAttribute(kind, 3)); g.setIndex(idx); return g; }
  shade(d, x, z, y, up, col, kind, q, road, sites) {
    const w = d.biomes(x, z), t = Math.max(0, Math.min(1, (y - d.low(x, z) + 2) / 8)); let r = 0, g = 0, b = 0;
    for (const k of BIOMES) if (w[k]) { const [lo, hi] = C[k], f = w[k]; r += f * (lo.r + (hi.r - lo.r) * t); g += f * (lo.g + (hi.g - lo.g) * t); b += f * (lo.b + (hi.b - lo.b) * t); }
    const steep = 0.45 + 0.55 * Math.min(1, Math.max(0, (up - 0.55) / 0.35)); let plate = w.plate * (up > 0.9 ? 1 : 0.3); let ember = w.ember;
    if (road < 5) { const k = 1 - Math.max(0, road - 3) / 2; r += (0.2 - r) * k * 0.75; g += (0.175 - g) * k * 0.75; b += (0.15 - b) * k * 0.75; plate = Math.max(plate, k * 0.6); ember *= 1 - k; }
    for (const s of sites) if (Math.hypot(s.x - x, s.z - z) < s.r) ember = 0;
    col[q] = r * steep; col[q + 1] = g * steep; col[q + 2] = b * steep; kind[q] = plate; kind[q + 1] = ember; kind[q + 2] = Math.max(w.ice, w.glass * 0.8);
  }
  buildFar(x, z) {
    const d = this.drift, N = 72, S = 40, ox = Math.round(x / S) * S - N * S / 2, oz = Math.round(z / S) * S - N * S / 2, v = (N + 1) ** 2, pos = new Float32Array(v * 3), nor = new Float32Array(v * 3), col = new Float32Array(v * 3), kind = new Float32Array(v * 3), idx = []; let q = 0; const H = new Float32Array(v);
    for (let k = 0; k < v; k++) H[k] = d.raw(ox + (k % (N + 1)) * S, oz + Math.floor(k / (N + 1)) * S);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++, q += 3) { const k = j * (N + 1) + i, a = H[k], hx = H[Math.min(v - 1, k + 1)] - a, hz = H[Math.min(v - 1, k + N + 1)] - a, l = Math.hypot(hx, S, hz); pos[q] = ox + i * S; pos[q + 1] = a; pos[q + 2] = oz + j * S; nor[q] = -hx / l; nor[q + 1] = S / l; nor[q + 2] = -hz / l; this.shade(d, pos[q], pos[q + 2], a, 1, col, kind, q, 99, []); kind[q] *= 0.5; if (i < N && j < N) idx.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2); }
    if (this.farMesh) { this.farMesh.removeFromParent(); this.farMesh.geometry.dispose(); } this.farMesh = new THREE.Mesh(this.geometry(pos, nor, col, kind, idx), this.farGround); this.farMesh.frustumCulled = false; this.root.add(this.farMesh); this.farAt = [x, z];
  }
  giant(s) {
    const b = new Builder(), g = new Builder(), r = new RNG(s.seed), c = r.pick([0x4a545d, 0x5d5348, 0x3c4853]), S = s.size, co = Math.cos(s.yaw), si = Math.sin(s.yaw), at = (x, y, z) => [s.x + x * co + z * si, s.y + y, s.z - x * si + z * co];
    if (s.kind === "ring") { b.add("ring", at(0, S * 0.45, 0), [S * 0.62, S * 0.62, S * 1.6], c, [0, s.yaw, s.lean]); b.add("ring", at(0, S * 0.45, 0), [S * 0.5, S * 0.5, S * 0.8], 0x2a323a, [0, s.yaw, s.lean]); for (let k = 0; k < 6; k++) { const a = k * 1.047 + s.lean; b.add("box", at(Math.cos(a) * S * 0.28, S * 0.45 + Math.sin(a) * S * 0.28, 0), [S * 0.56, S * 0.025, S * 0.03], c, [0, s.yaw, a]); g.add("ball", at(Math.cos(a) * S * 0.62, S * 0.45 + Math.sin(a) * S * 0.62, S * 0.05), [1.4, 1.4, 1.4], 0xff7a4a, [0, 0, 0], { power: 2.5 }); } }
    else if (s.kind === "spine") for (let k = 0; k < 9; k++) { const z = (k - 4) * S * 0.16, h = S * (0.42 - Math.abs(k - 4) * 0.045); b.add("rib", at(0, -h * 0.12, z), [h, h * 1.35, h * 1.6], k % 3 ? c : 0x776a58, [0, s.yaw + (r.next() - 0.5) * 0.14, 0]); if (k % 2) g.add("ball", at(0, h * 1.24, z), [0.9, 0.9, 0.9], 0x8fd0ff, [0, 0, 0], { power: 2 }); }
    else if (s.kind === "hull") { b.add("box", at(0, S * 0.16, 0), [S * 0.36, S * 0.34, S * 1.5], c, [s.lean * 0.6, s.yaw, 0.2]); b.add("cone", at(0, S * 0.16 + Math.sin(s.lean * 0.6) * -S * 0.9, S * 0.95), [S * 0.4, S * 0.5, S * 0.38], c, [1.57 + s.lean * 0.6, s.yaw, 0]); for (let k = 0; k < 14; k++) { const z = r.range(-0.7, 0.7) * S, y = 0.16 * S - Math.sin(s.lean * 0.6) * z; b.add("box", at(r.range(-0.15, 0.15) * S, y + S * 0.19, z), [S * r.range(0.04, 0.12), S * r.range(0.04, 0.14), S * r.range(0.04, 0.16)], r.pick([0x37424a, 0x59656c, c]), [s.lean * 0.6, s.yaw, 0.2]); if (k < 9) g.add("box", at((k % 2 ? 1 : -1) * S * 0.185, y + r.range(-0.05, 0.1) * S, z), [0.4, 0.5, S * 0.05], r.pick([0xffc46a, 0x8fd0ff]), [s.lean * 0.6, s.yaw, 0.2], { power: 1.8 }); } }
    else { for (let k = 0; k < 7; k++) { const w = S * (0.17 - k * 0.018); b.add("box", at(s.lean * k * S * 0.05, S * (0.08 + k * 0.165), 0), [w, S * 0.17, w], k % 2 ? c : 0x323b44, [0, s.yaw + k * 0.21, s.lean * -0.16]); if (k % 2) g.add("box", at(s.lean * k * S * 0.05, S * (0.16 + k * 0.165), 0), [w * 1.03, 0.5, w * 1.03], 0xffb060, [0, s.yaw + k * 0.21, 0], { power: 1.8 }); } g.add("ball", at(s.lean * S * 0.34, S * 1.2, 0), [2.4, 2.4, 2.4], 0xff5a48, [0, 0, 0], { power: 4 }); }
    const root = new THREE.Group(); for (const m of [b.mesh(), g.mesh(GLOW)]) if (m) root.add(m); this.root.add(root);
    root.userData.colliders = s.kind === "tower" ? [{ x: s.x, z: s.z, r: S * 0.1, y0: s.y - 5, y1: s.y + S }] : s.kind === "hull" ? [-0.6, -0.3, 0, 0.3, 0.6].map((k) => { const [x, , z] = at(0, 0, k * S); return { x, z, r: S * 0.19, y0: s.y - 5, y1: s.y + S * 0.33 - Math.sin(s.lean * 0.6) * k * S }; }) : [];
    return root;
  }
  // Keep the right tiles loaded. `budget` is how many may be built this frame.
  stream(x, z, budget = 1) {
    this.z = z; const R = this.q.view, ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK), want = []; far.value.set(x, z, (R - 0.5) * CHUNK, 0);
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const d = i * i + j * j; if (d <= R * R + 1 && !this.tiles.has(ci + i + "," + (cj + j))) want.push([d, ci + i, cj + j]); }
    want.sort((a, b) => a[0] - b[0]); for (const [, i, j] of want.slice(0, budget)) this.tiles.set(i + "," + j, this.tile(i, j));
    for (const [k, t] of this.tiles) if ((t.ci - ci) ** 2 + (t.cj - cj) ** 2 > (R + 2) ** 2) { release(t.root); this.tiles.delete(k); }
    if (!this.farMesh || Math.hypot(x - this.farAt[0], z - this.farAt[1]) > 170) {
      this.buildFar(x, z); const near = this.drift.giants(x, z, this.q.giants), ids = new Set(near.map((g) => g.id)); for (const g of near) if (!this.giants.has(g.id)) this.giants.set(g.id, this.giant(g)); for (const [id, g] of this.giants) if (!ids.has(id)) { release(g); this.giants.delete(id); }
    }
    return want.length - Math.min(budget, want.length);
  }
  *colliders(x, z) { const ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const t = this.tiles.get(ci + i + "," + (cj + j)); if (t) yield* t.colliders; } for (const g of this.giants.values()) yield* g.userData.colliders; }
  update(x, y, z, dt, time) {
    if (!this.skyReady) { for (let k = 0; k < 2; k++) this.renderSky(true, z, time); this.skyReady = true; } else if (this.q.strips > 1) this.renderSky(false, z, time);
    this.mix = Math.min(1, this.mix + 1 / Math.max(1, this.q.strips)); this.skyMat.uniforms.mixer.value = this.mix;
    const w = this.drift.biomes(x, z), haze = new THREE.Color(0, 0, 0), air = new THREE.Color(0, 0, 0); for (const k of BIOMES) { haze.add(C[k][2].clone().multiplyScalar(w[k])); air.add(C[k][3].clone().multiplyScalar(w[k])); } const k = 1 - Math.exp(-0.9 * dt); this.haze.lerp(haze, k); this.air.lerp(air, k);
    this.motes.material.color.copy(this.air); const p = this.motes.geometry.attributes.position, a = p.array, rise = w.ember * 1.4 + 0.08; for (let n = 0; n < a.length; n += 3) { a[n] += Math.sin(time * 0.4 + n) * dt * 0.25; a[n + 1] += dt * rise; a[n + 2] += Math.cos(time * 0.3 + n) * dt * 0.25; a[n] = x + (((a[n] - x + 13) % 26) + 26) % 26 - 13; a[n + 1] = y + (((a[n + 1] - y + 6) % 26) + 26) % 26 - 6; a[n + 2] = z + (((a[n + 2] - z + 13) % 26) + 26) % 26 - 13; } p.needsUpdate = true;
  }
}

/* Scenery. Each writes into the tile's solid builder `b` and glow builder `g`. */
const SCENERY = {
  rock: (b, g, p) => b.add("rock", [p.x, p.y + p.s * 0.22, p.z], [p.s * 1.3, p.s, p.s * 1.15], [0x5b5f63, 0x6e655b, 0x4a4b52][p.seed % 3], [0, p.yaw, 0.2], { jitter: 0.5, seed: p.seed % 97 }),
  slab: (b, g, p) => b.add("box", [p.x, p.y + p.s * 0.1, p.z], [p.s, p.s * 0.16, p.s * 0.75], [0x59656c, 0x6d5a45, 0x3c464f][p.seed % 3], [0.25 * Math.sin(p.seed), p.yaw, 0.3 * Math.cos(p.seed)]),
  panel(b, g, p) { b.add("box", [p.x, p.y + p.s * 0.5, p.z], [p.s * 0.8, p.s * 1.15, 0.14], [0x4d5962, 0x7a5e3a][p.seed % 2], [0.35 * Math.sin(p.seed), p.yaw, 0.25]); if (p.seed % 4 === 0) g.add("box", [p.x, p.y + p.s * 0.8, p.z], [p.s * 0.5, 0.05, 0.2], 0x6fd0ff, [0.35 * Math.sin(p.seed), p.yaw, 0.25], { power: 1.6 }); },
  pipe: (b, g, p) => b.add("cyl", [p.x, p.y + 0.12, p.z], [0.3 + p.s * 0.06, p.s * 2, 0.3 + p.s * 0.06], 0x6a5748, [1.5, p.yaw, 0]),
  crate(b, g, p) { b.box([p.x, p.y + p.s * 0.45, p.z], [p.s, p.s, p.s], [0x8a6a34, 0x59656c, 0x3f6c86][p.seed % 3], p.yaw); b.box([p.x, p.y + p.s * 0.45, p.z], [p.s * 1.04, p.s * 0.12, p.s * 1.04], 0x2c343b, p.yaw); },
  mast(b, g, p) { b.add("cyl", [p.x, p.y + p.s * 0.5, p.z], [0.16, p.s, 0.16], 0x4a545d, [0.12 * Math.sin(p.seed), 0, 0.12 * Math.cos(p.seed)]); b.add("box", [p.x, p.y + p.s * 0.8, p.z], [p.s * 0.3, 0.07, 0.07], 0x4a545d, [0, p.yaw, 0]); g.add("ball", [p.x + 0.12 * Math.cos(p.seed) * -p.s * 0.5, p.y + p.s, p.z + 0.12 * Math.sin(p.seed) * p.s * 0.5], [0.16, 0.16, 0.16], 0xff5a48, [0, 0, 0], { power: 3 }); },
  spike: (b, g, p) => b.add("cone", [p.x, p.y + p.s * 0.45, p.z], [p.s * 0.42, p.s, p.s * 0.38], p.seed % 5 ? [0xa9c9d6, 0x6a5148][p.seed % 2] : 0x8fb4c6, [0.22 * Math.sin(p.seed), p.yaw, 0.22 * Math.cos(p.seed)]),
  crystal(b, g, p) { for (let k = 0; k < 4; k++) { const a = p.yaw + k * 1.7, s = p.s * (1 - k * 0.2); b.add("hex", [p.x + Math.cos(a) * p.s * 0.16 * k, p.y + s * 0.42, p.z + Math.sin(a) * p.s * 0.16 * k], [s * 0.3, s, s * 0.3], [0xb9c4e0, 0xe0d6bd, 0x9c8fc0][p.seed % 3], [0.3 * Math.sin(a) * k * 0.5, a, 0.3 * Math.cos(a) * k * 0.5]); } if (p.seed % 3 === 0) g.add("hex", [p.x, p.y + p.s * 0.3, p.z], [p.s * 0.1, p.s * 0.7, p.s * 0.1], 0xcfd8ff, [0, 0, 0], { power: 1.5 }); },
  shard: (b, g, p) => b.add("box", [p.x, p.y + p.s * 0.45, p.z], [p.s * 0.5, p.s, 0.06], 0xc9d3ea, [0.3 * Math.sin(p.seed), p.yaw, 0.35]),
  rib: (b, g, p) => b.add("rib", [p.x, p.y - p.s * 0.1, p.z], [p.s * 0.62, p.s, p.s * 1.2], [0xb5a892, 0x8d7c66][p.seed % 2], [0.16 * Math.sin(p.seed), p.yaw, 0]),
  bush(b, g, p) { const r = new RNG(p.seed); for (let k = 0; k < 5; k++) b.add("rock", [p.x + r.range(-0.4, 0.4) * p.s, p.y + p.s * r.range(0.1, 0.34), p.z + r.range(-0.4, 0.4) * p.s], [p.s * 0.6, p.s * 0.5, p.s * 0.6], [0x3f5a2c, 0x56702f, 0x2f4a2a][k % 3], [0, k, 0], { jitter: 0.5, seed: k }); for (let k = 0; k < 3; k++) g.add("ball", [p.x + r.range(-0.4, 0.4) * p.s, p.y + p.s * r.range(0.25, 0.6), p.z + r.range(-0.4, 0.4) * p.s], [0.16, 0.16, 0.16], 0xe0301c, [0, 0, 0], { power: 0.8 }); },
  tree(b, g, p) { const r = new RNG(p.seed); b.add("cyl", [p.x, p.y + p.s * 0.4, p.z], [p.s * 0.07, p.s * 0.85, p.s * 0.07], 0x5a4a36, [0.1 * Math.sin(p.seed), 0, 0.1]); for (let k = 0; k < 6; k++) { const a = k * 2.4; b.add("rock", [p.x + Math.cos(a) * p.s * 0.2, p.y + p.s * r.range(0.62, 1), p.z + Math.sin(a) * p.s * 0.2], [p.s * 0.42, p.s * 0.28, p.s * 0.42], [0x48662f, 0x3a5528, 0x6b7a35][k % 3], [0, a, 0], { jitter: 0.6, seed: k }); } },
  fern(b, g, p) { for (let k = 0; k < 7; k++) { const a = p.yaw + k * 0.9; b.add("leaf", [p.x + Math.cos(a) * p.s * 0.22, p.y + p.s * 0.28, p.z + Math.sin(a) * p.s * 0.22], [p.s * 0.09, p.s * 0.75, p.s * 0.03], [0x5d8038, 0x76923f][k % 2], [Math.sin(a) * 0.75, 0, Math.cos(a) * -0.75]); } }
};
