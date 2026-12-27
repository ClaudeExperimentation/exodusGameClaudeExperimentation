// A planet's surface. Each face of a cube is split into finer squares near
// you, so there are metre-wide facets underfoot and a whole world from space.
import * as THREE from "three";
import { add, dist, dot, mix, mul, norm, smooth } from "../sim/vec.js";
import { noise3, onFace } from "../sim/universe.js";
import { T } from "./kit.js";
import { hazy, shared, SKY } from "./light.js";

export const N = 20;
// One index list for all squares, with a skirt that hides cracks.
const index = []; { const w = N + 1, id = (x, y) => y * w + x; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = id(x, y), b = id(x + 1, y), c = id(x, y + 1), d = id(x + 1, y + 1); if ((x + y) & 1) index.push(a, b, d, a, d, c); else index.push(a, b, c, b, d, c); } const rim = []; for (let x = 0; x < N; x++) rim.push(id(x, 0)); for (let y = 0; y < N; y++) rim.push(id(N, y)); for (let x = N; x > 0; x--) rim.push(id(x, N)); for (let y = N; y > 0; y--) rim.push(id(0, y)); const s = w * w; rim.forEach((a, k) => { const n = (k + 1) % rim.length; index.push(a, s + k, rim[n], rim[n], s + k, s + n); }); index.rim = rim; }
const SKIRT = new THREE.BufferAttribute(new Float32Array((N + 1) ** 2 + N * 4).fill(1, (N + 1) ** 2), 1);
const INDEX = new THREE.BufferAttribute(new Uint16Array(index), 1), SEA = new THREE.BufferAttribute(new Uint16Array(index.slice(0, N * N * 6)), 1);

// Real stone, read from three sides and blended by how steep the ground is.
// Flat parts can be wet, and shine like the station floors.
export const SKIN = { low: { value: null }, steep: { value: null }, wetness: { value: 0.6 }, lowDeep: { value: 1.1 } };
const crisp = (s) => {
  Object.assign(s.uniforms, { low: SKIN.low, steep: SKIN.steep, wetness: SKIN.wetness, lowDeep: SKIN.lowDeep }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vP, vG;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.)).xyz; vG = normal;").replace("#include <common>", "#include <common>\nattribute float skirt;").replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n#ifdef USE_SHADOWMAP\nworldPosition.xyz += normalize(worldPosition.xyz) * (.06 + skirt * 1.5);\n#endif");
  s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
    varying vec3 vP, vG; uniform sampler2D low, steep; uniform float wetness, lowDeep; vec3 stoneN; float wet;
    void side(sampler2D t, vec3 p, vec3 w, float k, inout vec3 n, inout float l) { vec3 a = texture2D(t, p.yz * k).rgb, b = texture2D(t, p.zx * k).rgb, c = texture2D(t, p.xy * k).rgb; l = a.b * w.x + b.b * w.y + c.b * w.z; vec2 x = (a.rg * 2. - 1.) * w.x, y = (b.rg * 2. - 1.) * w.y, z = (c.rg * 2. - 1.) * w.z; n = vec3(z.x + y.y, x.x + z.y, y.x + x.y); }`)
  .replace("#include <color_fragment>", `#include <color_fragment>
    { vec3 N = normalize(vG), U0 = normalize(vP), w = pow(abs(N), vec3(5.)); w /= w.x + w.y + w.z; float far = length(vP - cameraPosition), s = 1. - dot(N, U0), k = smoothstep(.1, .3, s), la, lb, lm; vec3 na, nb, nm; side(low, vP, w, .16, na, la); side(steep, vP, w, .085, nb, lb); side(steep, vP, w, .011, nm, lm); k = smoothstep(.3, .7, k + (lb - la) * .5); float close = exp(-far * .012); vec3 n = mix(na * lowDeep, nb * 1.5, k) * mix(.35, 1., close) + nm * .8; float l = mix(la, lb, k); stoneN = normalize(N + n * .9 - U0 * dot(n, U0) * .3);
      wet = wetness * (1. - k) * smoothstep(.58, .34, lm) * smoothstep(.9, .35, la); diffuseColor.rgb *= mix(1., .35 + l * 1.3, mix(.45, 1., close) * min(lowDeep, 1.)) * (.55 + lm * .9) * (1. - wet * .5); }`)
  .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(.95, .26, wet);").replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(mix(stoneN, normalize(vP), wet * .85), 0.)).xyz);");
}; crisp.key = "crisp2";
export const EARTH = hazy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, envMapIntensity: 0.14 }), crisp);
const seaShader = (lava) => new THREE.ShaderMaterial({ uniforms: { ...shared, color: { value: new THREE.Color() } }, transparent: !lava,
  vertexShader: "attribute float depth; varying float vD; varying vec3 vP, vN, vRay; void main() { vD = depth; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(vP); vRay = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }",
  fragmentShader: `varying float vD; varying vec3 vP, vN, vRay; uniform vec3 color; uniform float time; ${SKY}
    float h3(vec3 p) { return fract(sin(dot(p, vec3(12.98, 78.23, 37.71))) * 43758.5); } float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1)), f.x), f.y), f.z); }
    void main() { float l = length(vRay); vec3 d = vRay / l, N = normalize(vN); float near = exp(-l * .012);
      ${lava ? "float a = n3(vP * .16 + time * .05), b = n3(vP * .5 - time * .09), crack = smoothstep(.28, .0, abs(a + b * .35 - .68)); vec3 c = mix(vec3(.035, .012, .012), color * 2.4, crack + smoothstep(1.1, 0., vD) * .8); float alpha = 1.;"
      : `vec3 g = vec3(n3(vP * .9 + time * .5) - n3(vP * .9 - time * .43 + 7.), n3(vP * .83 + time * .37 + 3.) - .5, n3(vP * .97 - time * .41) - .5); N = normalize(N + g * .16 * near + g.zxy * .025);
      float sunny = clamp(dot(vN, sun) * .75 + .35, .16, 1.), deep = 1. - exp(-max(vD, 0.) * .32), fres = pow(1. - max(dot(-d, N), 0.), 4.); vec3 c = mix(color * .95 + .006, color * .22, deep) * sunny;
      vec3 r = reflect(d, N); c = mix(c, skyColor(r) * 1.25, clamp(.12 + fres * air, 0., .92)); c += sunColor * pow(max(dot(r, sun), 0.), 220.) * 1.6;
      float edge = vD + (n3(vP * .7 + time * .3) - .5) * .7 + sin(time * 1.1 + vP.x * .1) * .12; float foam = smoothstep(.42, .2, edge) + smoothstep(.1, .0, abs(edge - .85)) * .55; c = mix(c, (color * 1.4 + .07) * sunny, clamp(foam, 0., .7)); float alpha = clamp(.7 + deep * .3 + foam, 0., 1.);`}
      float k = (1. - exp(-pow(l * haze, 1.35))) * air; gl_FragColor = vec4(mix(c, skyColor(d), k), alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });

export class Ground {
  constructor(planet) {
    this.p = planet; SKIN.low.value = T[planet.skin[0]].value; SKIN.steep.value = T[planet.skin[1]].value; SKIN.lowDeep.value = planet.skin[0] === "sand" ? 0.45 : 1.1; SKIN.wetness.value = planet.kind === "desert" || planet.bare ? 0.15 : planet.kind === "frost" ? 0.9 : 0.75; this.group = new THREE.Group(); this.nodes = new Map(); this.queue = []; this.c = planet.ground.map((x) => new THREE.Color(x)); this.live = 0;
    if (planet.seaR) { this.sea = seaShader(planet.lava); this.sea.uniforms.color.value.set(planet.sea); }
    this.roots = [0, 1, 2, 3, 4, 5].map((f) => this.node(f, -1, -1, 2, 0)); for (const r of this.roots) this.build(r); this.deep = planet.deep;
  }
  node(f, u, v, s, depth) { const d = onFace(f, u + s / 2, v + s / 2); return { f, u, v, s, depth, d, size: s * this.p.R * 0.785, at: mul(d, this.p.R + this.p.raw(d)), kids: null, mesh: null }; }
  build(n) {
    const p = this.p, w = N + 1, W = N + 3, h = new Float32Array(W * W), dirs = [], pos = new Float32Array((w * w + index.rim.length) * 3), col = new Float32Array(pos.length), nor = new Float32Array(pos.length), step = n.s / N, o = n.at, cell = step * p.R * 0.785, C = this.c, c = new THREE.Color();
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const d = onFace(n.f, n.u + (x - 1) * step, n.v + (y - 1) * step); dirs.push(d); h[y * W + x] = p.height(d); }
    let low = 1e9; const depth = new Float32Array(w * w), sea = new Float32Array(w * w * 3), level = p.seaR - p.R;
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const q = (y + 1) * W + x + 1, d = dirs[q], a = h[q], k = y * w + x, r = p.R + a; pos[k * 3] = d[0] * r - o[0]; pos[k * 3 + 1] = d[1] * r - o[1]; pos[k * 3 + 2] = d[2] * r - o[2]; low = Math.min(low, a); depth[k] = level - a; sea[k * 3] = d[0] * p.seaR - o[0]; sea[k * 3 + 1] = d[1] * p.seaR - o[1]; sea[k * 3 + 2] = d[2] * p.seaR - o[2];
      const e1 = dirs[q + 1], e0 = dirs[q - 1], f1 = dirs[q + W], f0 = dirs[q - W], ax = [], bx = []; for (let j = 0; j < 3; j++) { ax.push(e1[j] * (p.R + h[q + 1]) - e0[j] * (p.R + h[q - 1])); bx.push(f1[j] * (p.R + h[q + W]) - f0[j] * (p.R + h[q - W])); } let nx = ax[1] * bx[2] - ax[2] * bx[1], ny = ax[2] * bx[0] - ax[0] * bx[2], nz = ax[0] * bx[1] - ax[1] * bx[0]; const nl = (nx * d[0] + ny * d[1] + nz * d[2] < 0 ? -1 : 1) / Math.hypot(nx, ny, nz); nor[k * 3] = nx * nl; nor[k * 3 + 1] = ny * nl; nor[k * 3 + 2] = nz * nl;
      const slope = Math.hypot(h[q + 1] - h[q - 1], h[q + W] - h[q - W]) / (2 * cell), wob = noise3(d[0] * p.R / 19, d[1] * p.R / 19, d[2] * p.R / 19, 77), big = noise3(d[0] * p.R / 70, d[1] * p.R / 70, d[2] * p.R / 70, 78), e = a / p.amp + wob * 0.1, shore = p.seaR ? (a - level) / p.amp : 1;
      c.copy(C[1]).lerp(C[2], smooth(-0.15, 0.4, big + wob * 0.4)); if (p.seaR) c.lerp(C[0], 1 - smooth(0.045, 0.085, shore + wob * 0.03)); else c.lerp(C[0], 1 - smooth(-0.3, 0.05, e)); c.lerp(C[3], smooth(0.62, 0.86, e)); c.lerp(C[4], smooth(0.62, 0.95, slope + wob * 0.12) * (cell > 12 ? 0.4 : 1)); if (p.seaR && depth[k] > 0) c.multiplyScalar(mix(0.95, 0.45, Math.min(1, depth[k] / 12)));
      const v = 1 + ((Math.sin(q * 91.7 + n.u * 911 + n.v * 577) * 43758.5) % 1) * 0.035; col[k * 3] = c.r * v; col[k * 3 + 1] = c.g * v; col[k * 3 + 2] = c.b * v;
    }
    index.rim.forEach((a, k) => { const j = (w * w + k) * 3, drop = 1 - cell * 1.6 / p.R; for (let q = 0; q < 3; q++) { pos[j + q] = (pos[a * 3 + q] + o[q]) * drop - o[q]; col[j + q] = col[a * 3 + q]; nor[j + q] = nor[a * 3 + q]; } });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("skirt", SKIRT); g.setIndex(INDEX); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), n.size * 0.95 + p.amp * (n.depth ? 0.7 : 1.5));
    const m = (n.mesh = new THREE.Mesh(g, EARTH)); m.position.set(...o); m.receiveShadow = true; m.castShadow = n.depth >= 4; m.visible = false; this.group.add(m);
    if (this.sea && low < level + 0.6) { const s = new THREE.BufferGeometry(); s.setAttribute("position", new THREE.BufferAttribute(sea, 3)); s.setAttribute("depth", new THREE.BufferAttribute(depth, 1)); s.setIndex(SEA); s.boundingSphere = g.boundingSphere; const q = new THREE.Mesh(s, this.sea); q.onBeforeRender = noop; q.renderOrder = 2; m.add(q); }
  }
  // The finest square at i, j as plain points, if it has been built.
  tile(f, i, j) { let n = this.roots[f]; for (let k = this.deep - 1; k >= 0 && n; k--) n = n.kids?.[((i >> k) & 1) + 2 * ((j >> k) & 1)]; if (!n?.mesh) return null; const p = n.mesh.geometry.attributes.position.array, w = (N + 1) ** 2 * 3, out = new Float32Array(w); for (let k = 0; k < w; k++) out[k] = p[k] + n.at[k % 3]; return out; }
  drop(n) { if (n.kids) { for (const k of n.kids) this.drop(k); n.kids = null; } if (n.mesh) { this.group.remove(n.mesh); for (const c of n.mesh.children) c.geometry.dispose(); n.mesh.geometry.dispose(); n.mesh = null; } }
  // Pick squares for an eye position. Work is limited, so frames stay smooth.
  update(eye, budget = 5) {
    const end = performance.now() + budget, want = []; const walk = (n) => {
      const d = dist(eye, n.at), split = n.depth < this.deep && d < n.size * (n.kids ? 1.75 : 1.55);
      if (!split) { if (n.kids && d > n.size * 2.2) { for (const k of n.kids) this.drop(k); n.kids = null; } show(n, true); return; }
      if (!n.kids) { const h = n.s / 2; n.kids = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => this.node(n.f, n.u + a * h, n.v + b * h, h, n.depth + 1)); }
      const ready = n.kids.every((k) => k.mesh); if (ready) { n.mesh.visible = false; for (const k of n.kids) walk(k); } else { show(n, true); for (const k of n.kids) if (!k.mesh) want.push([dist(eye, k.at) / k.size + k.depth * 0.1, k]); }
    }; const show = (n, on) => { n.mesh.visible = on; if (n.kids) for (const k of n.kids) hide(k); }, hide = (n) => { if (n.mesh) n.mesh.visible = false; if (n.kids) for (const k of n.kids) hide(k); };
    for (const r of this.roots) walk(r); want.sort((a, b) => a[0] - b[0]); for (const [, k] of want) { this.build(k); if (performance.now() > end) break; } return want.length;
  }
  dispose() { for (const r of this.roots) this.drop(r); this.group.removeFromParent(); this.sea?.dispose(); }
}
const noop = () => {};

// A whole planet in one mesh, for looking at from afar. It is made one face at
// a time by calling `next` until it returns true.
export class Globe {
  constructor(planet) { this.p = planet; this.f = 0; this.pos = []; this.col = []; this.idx = []; }
  next() {
    const p = this.p, n = 36, w = n + 1, C = p.ground.map((x) => new THREE.Color(x)), sea = new THREE.Color(p.sea || 0), c = new THREE.Color(), start = this.pos.length / 3, level = p.seaR - p.R;
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const d = onFace(this.f, x / n * 2 - 1, y / n * 2 - 1), h = p.raw(d, true), e = h / p.amp, big = noise3(d[0] * 3.1, d[1] * 3.1, d[2] * 3.1, 78), wet = p.seaR && h < level, r = p.R + (wet ? level : h) * 1.25; c.copy(C[1]).lerp(C[2], smooth(-0.25, 0.4, big)); c.lerp(C[4], smooth(0.35, 0.65, e) * 0.6); c.lerp(C[3], smooth(0.62, 0.9, e)); if (p.seaR) c.lerp(C[0], 1 - smooth(0.03, 0.12, (h - level) / p.amp)); else c.lerp(C[0], 1 - smooth(-0.35, 0.1, e)); if (wet) c.copy(sea).multiplyScalar(p.lava ? 1.3 : mix(1.15, 0.65, Math.min(1, (level - h) / 16))); this.pos.push(d[0] * r, d[1] * r, d[2] * r); this.col.push(c.r, c.g, c.b); if (x < n && y < n) { const a = start + y * w + x; this.idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); } }
    if (++this.f < 6) return false; const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3)); g.setIndex(this.idx); g.computeVertexNormals(); this.pos = this.col = this.idx = null;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...shared, rim: { value: new THREE.Color(p.sky[1]) }, power: { value: p.bare ? 0 : 1 }, pale: { value: 1 } }, vertexShader: "attribute vec3 color; varying vec3 c, n, r, u; void main() { c = color; n = normal; u = normalize(position); vec4 w = modelMatrix * vec4(position, 1.); r = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `varying vec3 c, n, r, u; uniform vec3 rim; uniform float power, pale; ${SKY} void main() { vec3 d = normalize(r); float day = smoothstep(-.18, .5, dot(u, sun)), l = day * (.45 + .75 * max(dot(normalize(n), sun), 0.)) + .13; vec3 k = c * l * 1.5; float e = pow(1. - max(dot(-d, normalize(u)), 0.), 2.6); k = mix(k, rim * (day + .05), e * .85 * power); gl_FragColor = vec4(mix(k, skyColor(d) + c * day * .1, air * pale * .72), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); return true;
  }
  dispose() { this.mesh?.geometry.dispose(); this.mesh?.material.dispose(); this.mesh?.removeFromParent(); }
}
