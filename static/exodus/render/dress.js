// What makes each guardian's hall its own. Each piece is built to stand along
// a wall that is 28 metres wide, with the floor at y = 0.
import * as THREE from "three";

export const THEMES = {
  scout:    { key: 0xffe0b5, a: 0x3f8f7a, b: 0xff9a4a, fog: 0x0a1216, gravity: 26, dust: 0xffd9a0, },
  sentinel: { key: 0xe9ffd8, a: 0x57c46a, b: 0x4a9bff, fog: 0x0a1610, gravity: 24, dust: 0xd8ffb0 },
  overseer: { key: 0xe6dcff, a: 0x8a5cff, b: 0x3fb8ff, fog: 0x0e0b1a, gravity: 26, dust: 0xc9b0ff },
  arbiter:  { key: 0xfff0cf, a: 0xffa53c, b: 0xffe2a0, fog: 0x17110a, gravity: 28, dust: 0xffe0a8 },
  revenant: { key: 0xffc7b0, a: 0xff3a22, b: 0xff8a3c, fog: 0x170807, gravity: 27, dust: 0xff7a3c },
  echo:     { key: 0xf5f7ff, a: 0xbfd6ff, b: 0xffe6b8, fog: 0x10131a, gravity: 22, dust: 0xffffff },
  chorus:   { key: 0xffe3f4, a: 0x3dff9a, b: 0xff6ec4, fog: 0x0b0d14, gravity: 25, dust: 0xffb0e0 },
  husk:     { key: 0xd8e4f0, a: 0x4a7dff, b: 0xff5533, fog: 0x0a0f16, gravity: 23, dust: 0xa8c4e0 }
};

export const glow = (color, power = 2) => { const m = new THREE.MeshBasicMaterial({ color }); m.color.multiplyScalar(power); return m; };
export const metal = (color, roughness = 0.45, metalness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
function box(group, size, at, material, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  m.position.set(...at); m.castShadow = m.receiveShadow = shadow; group.add(m); return m;
}
function instances(group, geometry, material, count, place) {
  const mesh = new THREE.InstancedMesh(geometry, material, count), o = new THREE.Object3D();
  for (let k = 0; k < count; k++) { o.rotation.set(0, 0, 0); o.scale.setScalar(1); place(o, k); o.updateMatrix(); mesh.setMatrixAt(k, o.matrix); }
  mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh); return mesh;
}

export const DRESS = {
  scout(g, t, rng) { // printer cradles
    for (const x of [-9, -5.6, 5.6, 9]) {
      box(g, [1.7, 0.25, 1.1], [x, 0.12, -3.1], metal(0x59656c));
      box(g, [1.7, 2.6, 0.18], [x, 1.3, -3.6], metal(0x37424a, 0.6));
      box(g, [1.2, 0.05, 0.05], [x, 2.35, -3.48], glow(0xffb060, x === 5.6 ? 4 : 0.6), false);
    }
  },
  sentinel(g, t, rng) { // the garden
    const leaf = new THREE.SphereGeometry(0.16, 6, 4); leaf.scale(1, 0.25, 0.55);
    const green = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
    const m = instances(g, leaf, green, 1500, (o, k) => {
      const v = k % 15, x = -11 + v * 1.55, h = rng.next();
      o.position.set(x + Math.sin(h * 9 + v) * 0.3, h * 4.6, -3.7 + Math.cos(h * 7 + v) * 0.35 + rng.range(-0.2, 0.3)); o.rotation.set(rng.range(-1, 1), rng.range(0, 6), rng.range(-1, 1)); o.scale.setScalar(rng.range(0.4, 1.1));
    });
    const c = new THREE.Color();
    for (let k = 0; k < 1500; k++) m.setColorAt(k, c.setHSL(rng.range(0.24, 0.36), 0.5, rng.range(0.04, 0.15)));
    instances(g, new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe0301c, roughness: 0.3 }), 46, (o, k) => o.position.set(rng.range(-11, 11), rng.range(0.5, 3.6), rng.range(-3.5, -3)));
    for (let x = -9; x <= 9; x += 6) box(g, [4.6, 0.55, 0.9], [x, 0.27, -3.4], metal(0x4d4438, 0.9, 0.1));
  },
  overseer(g, t, rng) { // record stacks
    for (let x = -11; x <= 11; x += 2.75) if (Math.abs(x) > 1.4) box(g, [2.1, 3.7, 0.7], [x, 1.85, -3.9], metal(0x262a3a, 0.5));
    const c = new THREE.Color(), m = instances(g, new THREE.BoxGeometry(0.09, 0.28, 0.05), glow(0xffffff, 1.3), 640, (o, k) => {
      const col = [-11, -8.25, -5.5, -2.75, 2.75, 5.5, 8.25, 11][k % 8]; o.position.set(col + rng.range(-0.95, 0.95), 0.35 + Math.floor(rng.range(0, 9)) * 0.39, -3.53);
    });
    for (let k = 0; k < 640; k++) m.setColorAt(k, c.setHSL(rng.range(0.6, 0.8), 0.7, rng.next() < 0.12 ? 0.75 : 0.18));
  },
  arbiter(g, t) { // the bench and the scales
    const stone = metal(0x6a5a42, 0.55, 0.35), gold = metal(0xd9a441, 0.22);
    for (let k = 0; k < 4; k++) box(g, [15 - k * 2.4, 0.4, 0.5], [0, 0.2 + k * 0.4, -3.2 - k * 0.42], stone);
    box(g, [0.16, 3.4, 0.16], [0, 3.1, -4.6], gold);
    const beam = box(g, [5.4, 0.12, 0.12], [0, 4.7, -4.6], gold);
    for (const s of [-1, 1]) {
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.5, 0.16, 32), gold); pan.position.set(s * 2.6, -1.4, 0); beam.add(pan);
      for (const q of [-0.6, 0.6]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.45), gold); w.position.set(s * 2.6 + q * 0.5, -0.7, 0); w.rotation.z = q * 0.38; beam.add(w); }
    }
    return (time) => { beam.rotation.z = Math.sin(time * 0.5) * 0.045; };
  },
  revenant(g, t, rng) { // hanging printer arms over molten channels
    const steel = metal(0x33383d, 0.5), arms = [];
    for (let k = 0; k < 9; k++) {
      const arm = new THREE.Group(); arm.position.set(-10 + k * 2.5, 6.2, -2.8 - (k % 2) * 0.7);
      box(arm, [0.22, 2.2, 0.22], [0, -1.1, 0], steel); const e = new THREE.Group(); e.position.y = -2.2; e.rotation.z = rng.range(-0.9, 0.9);
      box(e, [0.17, 1.5, 0.17], [0, -0.75, 0], steel); box(e, [0.08, 0.3, 0.08], [0, -1.6, 0], glow(0xff5a22, 3), false); arm.add(e); g.add(arm); arms.push(e);
    }
    for (const z of [-3.1, 3.4]) box(g, [26, 0.04, 0.3], [0, 0.03, z], glow(0xff4a14, 2.4), false);
    return (time) => arms.forEach((e, k) => { e.rotation.x = Math.sin(time * 0.6 + k) * 0.06; });
  },
  echo(g, t, rng, sky) { // mirrors, one chair and one coat
    // The panes show the live sky render, each from its own flipped patch.
    const silver = new THREE.MeshBasicMaterial({ map: sky, color: 0x9fb0c8 });
    for (let k = 0; k < 11; k++) { if (k === 5) continue; const m = box(g, [1.7, 4.6, 0.08], [-11 + k * 2.2, 2.3, -3.8 + Math.abs(k - 5) * 0.12], silver, false); m.rotation.y = (5 - k) * 0.055; const uv = m.geometry.attributes.uv; for (let n = 0; n < uv.count; n++) uv.setXY(n, 0.98 - (k + uv.getX(n)) * 0.085, 0.15 + uv.getY(n) * 0.75); }
    const wood = metal(0x4a3426, 0.7, 0.05); box(g, [0.7, 0.08, 0.7], [0, 0.55, -3], wood); box(g, [0.7, 0.9, 0.08], [0, 1, -3.32], wood);
    for (const x of [-0.3, 0.3]) for (const z of [-3.3, -2.7]) box(g, [0.06, 0.55, 0.06], [x, 0.27, z], wood);
    box(g, [0.55, 0.1, 0.45], [0, 0.65, -3], metal(0x27405e, 0.95, 0));
  },
  chorus(g, t, rng) { // forty-one thousand sleepers, or the nearest rows of them
    const pods = instances(g, new THREE.CapsuleGeometry(0.16, 0.42, 4, 10), new THREE.MeshPhysicalMaterial({ color: 0x9fc4c0, roughness: 0.15, metalness: 0.2, transmission: 0, clearcoat: 1 }), 480, (o, k) => { o.position.set(-13 + (k % 48) * 0.555, 0.5 + Math.floor(k / 48) * 0.98, -4 - (k % 2) * 0.12); });
    const lights = instances(g, new THREE.SphereGeometry(0.045, 6, 5), glow(0x4dffa0, 2.6), 480, (o, k) => o.position.set(-13 + (k % 48) * 0.555, 0.88 + Math.floor(k / 48) * 0.98, -3.86));
    // They leave a gap around the window.
    const o = new THREE.Object3D(); o.scale.setScalar(0); o.updateMatrix();
    for (let k = 0; k < 480; k++) if (Math.abs(-13 + (k % 48) * 0.555) < 4.2) { pods.setMatrixAt(k, o.matrix); lights.setMatrixAt(k, o.matrix); }
    // About one breath a minute.
    return (time) => { lights.material.color.set(0x4dffa0).multiplyScalar(1.5 + 1.3 * Math.sin(time * 2 * Math.PI / 24)); };
  },
  husk(g) { for (const x of [-10, -8.4, 8, 9.7]) box(g, [1.2, 1.2, 1.2], [x, 0.6, -3.2], metal(0x54606a, 0.6)).rotation.y = x; }
};

