// Building blocks for the world. Scenery is merged into one mesh per tile, and
// kit pieces are drawn as instances, so a big view costs few draw calls.
import * as THREE from "three";
import { loadProp } from "./assets.js";
import { RNG } from "../sim/rng.js";

// While a fight is on, anything between it and the camera is cut away.
export const CUT = { value: new THREE.Vector4(0, 0, 0, 0) };
export function cutaway(m, extra) {
  m.onBeforeCompile = (s) => {
    s.uniforms.cut = CUT;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld;").replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 wp = vec4(transformed, 1.); \n#ifdef USE_INSTANCING\n wp = instanceMatrix * wp;\n#endif\n vWorld = (modelMatrix * wp).xyz; }");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld; uniform vec4 cut;").replace("void main() {", "void main() {\n if (cut.z * cut.z + cut.w * cut.w > .5) { vec2 q = vWorld.xz - cut.xy; if (dot(q, cut.zw) > 2.8 && abs(q.x * cut.w - q.y * cut.z) < 15.) discard; }");
    extra?.(s);
  };
  m.customProgramCacheKey = () => "cut" + (extra ? extra.name : ""); return m;
}
export const SOLID = cutaway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.45, flatShading: true }));
export const GLOW = cutaway(new THREE.MeshBasicMaterial({ vertexColors: true }));

const T = {
  box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10), cone: new THREE.ConeGeometry(0.5, 1, 7), hex: new THREE.CylinderGeometry(0.32, 0.5, 1, 6), rock: new THREE.IcosahedronGeometry(0.62, 1),
  ball: new THREE.SphereGeometry(0.5, 12, 8), rib: new THREE.TorusGeometry(1, 0.07, 6, 18, Math.PI * 0.94), ring: new THREE.TorusGeometry(1, 0.05, 8, 48), leaf: new THREE.ConeGeometry(0.5, 1, 4)
};
for (const k in T) T[k] = T[k].index ? T[k].toNonIndexed() : T[k];
const m4 = new THREE.Matrix4(), n3 = new THREE.Matrix3(), v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
export class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; }
  // `rot` is [x, y, z] in radians. `rough` jitters a rock's corners.
  add(shape, at, size, color, rot = [0, 0, 0], { power = 1, jitter = 0, seed = 1 } = {}) {
    const g = T[shape], a = g.attributes.position.array, n = g.attributes.normal.array; col.set(color); const r = col.r * power, gr = col.g * power, b = col.b * power;
    m4.compose(p.set(...at), q.setFromEuler(e.set(rot[0], rot[1], rot[2], "YXZ")), sc.set(...size)); n3.getNormalMatrix(m4);
    for (let k = 0; k < a.length; k += 3) {
      v.set(a[k], a[k + 1], a[k + 2]);
      if (jitter) { const h = Math.sin(Math.round(v.x * 50) * 12.98 + Math.round(v.y * 50) * 78.23 + Math.round(v.z * 50) * 37.7 + seed) * 43758.5; v.multiplyScalar(1 + jitter * (h - Math.floor(h) - 0.5)); }
      v.applyMatrix4(m4); this.pos.push(v.x, v.y, v.z); v.set(n[k], n[k + 1], n[k + 2]).applyMatrix3(n3).normalize(); this.nor.push(v.x, v.y, v.z); this.col.push(r, gr, b);
    }
    return this;
  }
  box(at, size, color, ry = 0, o) { return this.add("box", at, size, color, [0, ry, 0], o); }
  mesh(material = SOLID, shadow = true) {
    if (!this.pos.length) return null; const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    const m = new THREE.Mesh(g, material); m.castShadow = shadow && material === SOLID; m.receiveShadow = material === SOLID; m.userData.own = true; return m;
  }
}

const kits = new Map();
async function kitParts(name) {
  if (!kits.has(name)) kits.set(name, loadProp(name).then((scene) => { const out = []; scene.updateMatrixWorld(true); scene.traverse((o) => { if (o.isMesh) for (const m of [o.material].flat()) out.push({ geometry: o.geometry, material: cutaway(m.clone()), matrix: o.matrixWorld.clone() }); }); return out; }));
  return kits.get(name);
}
// `places` is a list of [x, y, z, yaw, scale or [x, y, z]].
export async function kit(name, places, { shadow = true, tint } = {}) {
  const g = new THREE.Group(), parts = await kitParts(name), o = new THREE.Object3D(), w = new THREE.Matrix4(); if (!places.length) return g;
  for (const part of parts) {
    const mesh = new THREE.InstancedMesh(part.geometry, part.material, places.length); mesh.castShadow = shadow; mesh.receiveShadow = true;
    places.forEach(([x, y, z, yaw = 0, s = 1], k) => { o.position.set(x, y, z); o.rotation.set(0, yaw, 0); if (Array.isArray(s)) o.scale.set(...s); else o.scale.setScalar(s); o.updateMatrix(); mesh.setMatrixAt(k, w.multiplyMatrices(o.matrix, part.matrix)); if (tint) mesh.setColorAt(k, col.set(tint)); });
    mesh.computeBoundingSphere(); g.add(mesh);
  }
  return g;
}
export function release(root) { root.removeFromParent(); root.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.userData.own) { o.geometry?.dispose(); if (o.userData.ownMaterial) { o.material.map?.dispose(); o.material.dispose(); } } }); }

// Lettering in the world.
export function label(text, { size = 0.34, color = "#ffe2bd", width = 22, sub = "" } = {}) {
  const lines = [], c = document.createElement("canvas"), g = c.getContext("2d"), px = 46; let now = "";
  for (const w of text.split(" ")) { if (now && (now + " " + w).length > width) { lines.push(now); now = w; } else now = now ? now + " " + w : w; } lines.push(now); if (sub) lines.push("\u0001" + sub);
  const font = (l) => (l[0] === "\u0001" ? `600 ${px * 0.62}px Rajdhani, sans-serif` : `700 ${px}px Rajdhani, sans-serif`); let wide = 0; for (const l of lines) { g.font = font(l); wide = Math.max(wide, g.measureText(l.replace("\u0001", "")).width); }
  c.width = Math.ceil(wide + 40); c.height = Math.ceil(lines.length * px * 1.16 + 26); g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  lines.forEach((l, k) => { g.font = font(l); const y = 13 + px * 1.16 * (k + 0.5), t = l.replace("\u0001", ""); g.strokeStyle = "rgba(4,7,11,.85)"; g.lineWidth = 9; g.strokeText(t, c.width / 2, y); g.fillStyle = l[0] === "\u0001" ? "#b9c9d6" : color; g.fillText(t, c.width / 2, y); });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, fog: false, transparent: true })); s.scale.set(c.width / px * size, c.height / px * size, 1); s.renderOrder = 5; s.userData.own = s.userData.ownMaterial = true; return s;
}
// The surface inside an arch that you can walk through.
const veil = { vertexShader: "varying vec2 v; varying vec3 w; void main() { v = uv; w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }",
  fragmentShader: `varying vec2 v; varying vec3 w; uniform float time, power; uniform vec3 color; float h(vec2 p) { return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
    void main() { float a = n(v * vec2(5., 9.) + vec2(0., -time * .7)) * n(v * vec2(11., 4.) + vec2(time * .4, 0.)); vec2 e = min(v, 1. - v); float edge = 1. - smoothstep(0., .14, min(e.x, e.y)); gl_FragColor = vec4(color * (a * 1.1 + edge * .8) * power * (.35 + .65 * v.y), 1.); gl_FragColor.rgb *= smoothstep(.5, 3.2, distance(w, cameraPosition)); }` };
export const veils = [];
export function arch(color = 0xffb067, { w = 2.7, h = 3.4 } = {}) {
  const g = new THREE.Group(), b = new Builder(), l = new Builder();
  for (const s of [-1, 1]) { b.box([s * (w / 2 + 0.17), h / 2, 0], [0.34, h, 0.5], 0x39434c); b.box([s * (w / 2 + 0.17), 0.2, 0], [0.6, 0.4, 0.8], 0x59656c); l.box([s * (w / 2 - 0.015), h / 2, 0.2], [0.05, h * 0.94, 0.05], color, 0, { power: 2.4 }); }
  b.box([0, h + 0.17, 0], [w + 0.68, 0.34, 0.5], 0x39434c); l.box([0, h - 0.02, 0.2], [w, 0.05, 0.05], color, 0, { power: 2.4 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ ...veil, uniforms: { time: { value: 0 }, power: { value: 1 }, color: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  m.position.y = h / 2; m.userData.own = m.userData.ownMaterial = true; veils.push(m); g.add(b.mesh(), l.mesh(GLOW), m); g.veil = m; return g;
}
export const seeded = (seed) => new RNG(seed);
