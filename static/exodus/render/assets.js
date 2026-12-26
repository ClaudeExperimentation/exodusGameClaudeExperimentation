import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";

const base = new URL("../../assets/", import.meta.url).href, small = new URL("../textures/", import.meta.url).href;
export const manager = new THREE.LoadingManager();
// The kits ship with 2K PNGs. Use the 1K WebP copies instead.
manager.setURLModifier((url) => (/\/T_[^/]+\.png$/.test(url) ? small + url.split("/").pop().replace(".png", ".webp") : url));
const loader = new GLTFLoader(manager), cache = new Map();
const load = (path) => { if (!cache.has(path)) cache.set(path, loader.loadAsync(base + path)); return cache.get(path); };

export async function loadProp(name) { return (await load(`environments/${name}.gltf`)).scene; }
export async function loadCharacter(file) {
  const gltf = await load("characters/" + file);
  return { model: cloneSkinned(gltf.scene), clips: gltf.animations };
}
