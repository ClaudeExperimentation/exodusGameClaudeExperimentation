// Shared by the hero and the machines: copies of a rigged model, an arm that
// can be pointed anywhere, and a model cut into its solid parts.
import * as THREE from "three";
import { kit } from "./kit.js";

export function copy(name) { // a clone whose skins follow its own bones
  const from = kit.bots[name], to = from.clone(true), a = [], b = []; from.traverse((o) => a.push(o)); to.traverse((o) => b.push(o));
  a.forEach((o, k) => { if (o.isSkinnedMesh) b[k].bind(new THREE.Skeleton(o.skeleton.bones.map((q) => b[a.indexOf(q)]), o.skeleton.boneInverses), o.bindMatrix); }); return to;
}
// The loader numbers names that come up twice, and bones win over meshes.
export function find(model, name) { let hit = null; model.traverse((o) => { if (o.name.replace(/_\d+$/, "") === name && (!hit || (o.isBone && !hit.isBone))) hit = o; }); return hit; }
const A = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Quaternion(), Q = new THREE.Quaternion(), W = new THREE.Quaternion();
// Turn a bone so that the way to `next` points along `dir`, by as much as k.
export function point(bone, next, dir, k = 1) { bone.updateWorldMatrix(true, false); next.updateWorldMatrix(true, false); bone.getWorldPosition(A); next.getWorldPosition(B).sub(A).normalize(); Q.setFromUnitVectors(B, dir); bone.getWorldQuaternion(W); bone.parent.getWorldQuaternion(P).invert(); Q.multiply(W).premultiply(P); bone.quaternion.slerp(Q, k); bone.updateMatrixWorld(true); }
// A holder that moves with a bone but is laid out in the model's own space.
export function mount(model, bone) { model.updateMatrixWorld(true); const g = new THREE.Group(); g.matrix.copy(bone.matrixWorld).invert().multiply(model.matrixWorld); g.matrix.decompose(g.position, g.quaternion, g.scale); bone.add(g); return g; }

// The solid parts of a skinned model, one per bone, each in its bone's space.
const cuts = new Map();
export function chunks(name) {
  if (cuts.has(name)) return cuts.get(name); const out = [], v = new THREE.Vector3(), m = new THREE.Matrix4(), n = new THREE.Matrix3();
  kit.bots[name].traverse((o) => { if (!o.isSkinnedMesh) return; const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, a = g.attributes, by = new Map(); for (let k = 0; k < a.position.count; k += 3) { let j = 0, w = 0; for (let c = 0; c < 4; c++) if (a.skinWeight.getComponent(k, c) > w) { w = a.skinWeight.getComponent(k, c); j = a.skinIndex.getComponent(k, c); } if (!by.has(j)) by.set(j, []); by.get(j).push(k); }
    for (const [j, l] of by) { if (l.length < 40) continue; const q = new THREE.BufferGeometry(), pos = [], nor = [], uv = []; m.copy(o.skeleton.boneInverses[j]).multiply(o.bindMatrix); n.getNormalMatrix(m); for (const k of l) for (let c = 0; c < 3; c++) { v.fromBufferAttribute(a.position, k + c).applyMatrix4(m); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(a.normal, k + c).applyMatrix3(n).normalize(); nor.push(v.x, v.y, v.z); uv.push(a.uv.getX(k + c), a.uv.getY(k + c)); } q.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); q.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); q.computeBoundingBox(); out.push({ bone: o.skeleton.bones[j].name, body: /Body/.test(o.name), geometry: q, n: l.length }); } });
  out.sort((a, b) => b.n - a.n); out.length = Math.min(out.length, 11); cuts.set(name, out); return out;
}
