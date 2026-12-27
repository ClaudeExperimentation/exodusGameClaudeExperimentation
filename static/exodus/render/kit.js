// The models and surfaces everything is made of. The station parts, the
// machines and the yellow robot are the ones from the original EXODUS.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { hazy } from "./light.js";

const BASE = new URL("../assets/", import.meta.url).href, blank = () => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
// Surfaces: normal x and y, and how light the stone is there. Grey until loaded.
export const SURFACES = ["rock", "rubble", "sand", "snow", "cracked", "metal"], T = Object.fromEntries(SURFACES.map((k) => [k, { value: blank() }]));
export const kit = { parts: {}, bots: {}, clips: {}, robot: null };
const surface = (k) => new Promise((ok, no) => new THREE.TextureLoader().load(BASE + k + ".webp", (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; T[k].value = t; ok(); }, undefined, no));
export async function loadKit() {
  const l = new GLTFLoader(), get = (f) => l.loadAsync(BASE + f), [station, bots, extras, robot] = await Promise.all([get("station.glb"), get("bots.glb"), get("extras.glb"), get("robot.glb"), ...SURFACES.map(surface)]);
  for (const g of [station, extras]) for (const o of g.scene.children) { o.updateMatrixWorld(true); const list = []; o.traverse((m) => { if (m.isMesh) list.push({ geometry: m.geometry.clone().applyMatrix4(m.matrixWorld), material: m.material }); }); const box = new THREE.Box3(); for (const p of list) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); } kit.parts[o.name] = { list, min: box.min, size: box.getSize(new THREE.Vector3()) }; }
  for (const o of bots.scene.children) kit.bots[o.name] = o; for (const c of bots.animations) { const [who, name] = c.name.split(":"); (kit.clips[who] ||= {})[name] = c; } kit.bots.Android = robot.scene; kit.clips.Android = Object.fromEntries(robot.animations.map((c) => [c.name, c])); kit.robot = robot; return kit;
}
// What shiny things reflect: a dark hangar with one cold lamp overhead, a red
// strip on one side and a blue one on the other.
export function hangar(renderer) {
  const s = new THREE.Scene(), add = (c, k, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); }; s.background = new THREE.Color(0x0b1018);
  add(0xdbe8ff, 9, 5, 3, 1, 8, 2); add(0xdbe8ff, 4, 1.2, 7, -3, 6, -5); add(0xff2233, 7, 1.4, 9, -8, 1.5, -2); add(0xff2233, 3, 7, 0.8, -4, 0.6, 8); add(0x2266ff, 9, 1.4, 9, 8, 1.5, 1); add(0x2266ff, 4, 7, 0.8, 4, 0.8, -8); add(0x8fa6c0, 0.7, 30, 3, 0, 0.6, 14); add(0x8fa6c0, 0.7, 30, 3, 0, 0.6, -14); add(0x141a22, 1, 40, 40, 0, -6, 0);
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, 0.03).texture; s.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); }); return t;
}
// Station materials, with the planet's haze and a little more shine.
const done = new Map(), LIFT = { MI_Trim_01: 2.2, MI_Trim_02: 2.2, MI_Trim_03: 1.8, MI_Trim_03_Dark: 1.6, MI_PaddedWall: 0.62 };
export function dress(m) { if (!done.has(m)) { const q = hazy(new THREE.MeshStandardMaterial({ map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap, roughness: m.roughness, metalness: m.metalness, color: m.color.clone().multiplyScalar(LIFT[m.name] || 1), envMapIntensity: 1.6 })); if (/Screen/.test(m.name)) { q.emissive.set(0xffffff); q.emissiveMap = m.map; q.emissiveIntensity = 0.9; } q.name = m.name; if (m.map) m.map.anisotropy = 4; done.set(m, q); } return done.get(m); }
const tints = new Map(); export function tinted(c, glow = 0, metal = 0.8) { const k = [c, glow, metal].join(); if (!tints.has(k)) tints.set(k, hazy(new THREE.MeshStandardMaterial(glow ? { color: 0, emissive: c, emissiveIntensity: glow } : { color: c, roughness: 0.36, metalness: metal, envMapIntensity: 1.4 }))); return tints.get(k); }
