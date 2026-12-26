// Bodies for generated enemies, assembled from their genome on the same rig as
// the hand-made ones, so every combination moves and fights properly. Anything
// listed in `parts` can be pulled off afterwards.
import * as THREE from "three";
import { skeleton, mat, lit, add, box, cap, ball, cyl, lathe, joint } from "./automaton.js";
import { RNG } from "../sim/rng.js";

export function forge(g) {
  const r = new RNG(g.seed), hover = g.legs === "hover", treads = g.legs === "treads", legs = !hover && !treads, j = skeleton({ shoulder: 0.36 * g.wide, arm: g.arm, leg: g.leg * (g.legs === "stilt" ? 1.18 : 1), legs });
  const main = mat(g.paint[0], r.range(0.4, 0.85), r.range(0.3, 0.85)), trim = mat(g.paint[1], 0.5, 0.6), dark = mat(g.paint[2], 0.55, 0.85), eye = lit(g.eye, 5), W = g.wide;
  // Torso
  if (g.torso === "box") { add(j.spine, box(0.56 * W, 0.52, 0.36), main, 0, 0.38); add(j.spine, box(0.58 * W, 0.08, 0.38), trim, 0, 0.2); add(j.spine, box(0.3, 0.16, 0.05), dark, 0, 0.42, 0.19); }
  else if (g.torso === "barrel") { add(j.spine, lathe([[0, 0.02], [0.22 * W, 0.05], [0.33 * W, 0.28], [0.3 * W, 0.56], [0.14, 0.68], [0, 0.68]], 24), main); for (const y of [0.2, 0.44]) add(j.spine, new THREE.TorusGeometry(0.315 * W, 0.022, 8, 30), trim, 0, y, 0, Math.PI / 2); add(j.spine, cyl(0.1, 0.1, 0.06), eye, 0, 0.34, 0.31 * W, Math.PI / 2); }
  else if (g.torso === "ribs") { add(j.spine, cyl(0.045, 0.06, 0.7), dark, 0, 0.35, -0.08); for (let k = 0; k < 5; k++) add(j.spine, new THREE.TorusGeometry((0.2 + 0.035 * Math.sin(k)) * W, 0.022, 6, 20, Math.PI * 1.7), k % 2 ? main : trim, 0, 0.16 + k * 0.105, 0, Math.PI / 2, 0, -Math.PI * 0.35); add(j.spine, ball(0.09), eye, 0, 0.38, 0); }
  else if (g.torso === "orb") { add(j.spine, ball(0.33 * W), main, 0, 0.34); add(j.spine, new THREE.TorusGeometry(0.345 * W, 0.03, 8, 36), trim, 0, 0.34, 0, 0.3); add(j.spine, ball(0.11), eye, 0, 0.38, 0.26 * W); }
  else { add(j.spine, box(0.62 * W, 0.6, 0.17), main, 0, 0.36); add(j.spine, box(0.2, 0.5, 0.2), dark, 0, 0.36, 0.02); for (const x of [-1, 1]) add(j.spine, box(0.05, 0.44, 0.02), eye, x * 0.17 * W, 0.36, 0.09); }
  add(j.hips, box(0.32 * W, 0.18, 0.24), dark);
  // Head
  const h = j.head;
  if (g.head === "box") { add(h, box(0.25, 0.2, 0.24), main, 0, 0.06); add(h, box(0.16, 0.035, 0.02), eye, 0, 0.08, 0.125); }
  else if (g.head === "visor") { add(h, ball(0.17), dark, 0, 0.08); add(h, new THREE.SphereGeometry(0.176, 24, 10, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.38, Math.PI * 0.16), eye, 0, 0.08); }
  else if (g.head === "lamp") { add(h, cyl(0.03, 0.03, 0.2), dark, 0, 0); add(h, cyl(0.12, 0.16, 0.07), trim, 0, 0.28); add(h, ball(0.095), eye, 0, 0.18); }
  else if (g.head === "lenses") { add(h, box(0.22, 0.17, 0.2), main, 0, 0.06); for (let k = 0; k < 3; k++) { add(h, cyl(0.05 - k * 0.009, 0.05 - k * 0.009, 0.1), dark, -0.07 + k * 0.075, 0.09 - k * 0.025, 0.12, Math.PI / 2); add(h, ball(0.032), eye, -0.07 + k * 0.075, 0.09 - k * 0.025, 0.165); } }
  else if (g.head === "cowl") { add(h, new THREE.SphereGeometry(0.23, 20, 12, 0, 6.3, 0, 1.75), trim, 0, 0.05, -0.02); for (const x of [-0.06, 0.06]) add(h, ball(0.026), eye, x, 0.05, 0.17); add(h, ball(0.14), dark, 0, 0.05); }
  else { add(h, cyl(0.1, 0.13, 0.08), dark, 0, 0); for (let k = 0; k < 4; k++) add(h, cyl(0.008, 0.012, 0.22 + k * 0.05), k === 1 ? eye : trim, -0.05 + k * 0.035, 0.12, 0, 0, 0, (k - 1.5) * -0.18); }
  // Arms
  ["R", "L"].forEach((k, n) => {
    const a = j["arm" + k], f = j["fore" + k], L = g.arm, kind = g.arms[n], big = kind === "hammer" ? 1.35 : 1;
    add(a, ball(0.105 * big), trim); add(a, cap(0.055 * big, L * 0.62), main, 0, -L * 0.5); add(f, ball(0.07 * big), dark);
    if (kind === "hammer") { add(f, cyl(0.06, 0.07, L * 0.6), dark, 0, -L * 0.3); add(f, box(0.25, 0.24, 0.32), trim, 0, -L * 0.86); add(f, box(0.27, 0.05, 0.34), dark, 0, -L * 0.86); }
    else if (kind === "blade") { add(f, cap(0.045, L * 0.4), main, 0, -L * 0.35); const b = add(f, new THREE.ConeGeometry(0.075, L * 1.15, 4), trim, 0, -L * 1.05, 0.03, Math.PI); b.scale.z = 0.25; add(f, box(0.012, L * 0.8, 0.02), eye, 0, -L * 0.95, 0.055); }
    else if (kind === "cannon") { add(f, cyl(0.1, 0.12, L * 0.9, 12), dark, 0, -L * 0.45); add(f, cyl(0.075, 0.075, 0.12, 12), eye, 0, -L * 0.88); add(f, new THREE.TorusGeometry(0.115, 0.022, 8, 20), trim, 0, -L * 0.86, 0, Math.PI / 2); }
    else if (kind === "drill") { add(f, cyl(0.09, 0.075, L * 0.5), main, 0, -L * 0.3); const d = add(f, new THREE.ConeGeometry(0.11, L * 0.75, 9), trim, 0, -L * 0.9, 0, Math.PI); for (let q = 0; q < 4; q++) add(d, new THREE.TorusGeometry(0.095 - q * 0.02, 0.012, 5, 14), dark, 0, -0.13 + q * 0.08, 0, Math.PI / 2 + 0.25); }
    else { add(f, cap(0.05, L * 0.5), main, 0, -L * 0.35); for (let q = -1; q < 2; q++) add(f, new THREE.ConeGeometry(0.03, 0.24, 6), dark, q * 0.055, -L * 0.92, 0.02, Math.PI - 0.15, 0, q * 0.25); }
  });
  // Legs
  if (legs) for (const k of ["R", "L"]) { const u = j["leg" + k], s = j["shin" + k], L = g.leg * (g.legs === "stilt" ? 1.18 : 1), t = g.legs === "stilt" ? 0.6 : 1; add(u, cap(0.085 * t, L * 0.62), main, 0, -L / 2); add(s, ball(0.085 * t), trim); add(s, cap(0.07 * t, L * 0.58), dark, 0, -L / 2); add(s, box(0.17, 0.08, 0.3), trim, 0, -L - 0.01, 0.05); }
  else if (hover) { add(j.hips, lathe([[0.12, 0.08], [0.24, -0.1], [0.3, -0.42], [0.22, -0.62], [0, -0.66]], 20), main); add(j.hips, new THREE.TorusGeometry(0.25, 0.03, 8, 30), eye, 0, -0.56, 0, Math.PI / 2); }
  else { add(j.hips, cyl(0.1, 0.16, 0.55), dark, 0, -0.35); for (const x of [-0.27, 0.27]) { add(j.hips, cap(0.17, 0.42), dark, x, -0.84, 0, Math.PI / 2); add(j.hips, box(0.2, 0.1, 0.62), trim, x, -0.68, 0); } }
  // Back
  const back = joint(j.spine, 0, 0.36, -0.22);
  if (g.back === "tank") for (const x of [-0.11, 0.11]) { add(back, cap(0.08, 0.3), trim, x, 0, -0.04); add(back, cyl(0.03, 0.03, 0.12), dark, x, 0.27, -0.04); }
  else if (g.back === "spines") for (let k = 0; k < 7; k++) add(back, new THREE.ConeGeometry(0.028, 0.34, 5), k % 2 ? trim : dark, (k - 3) * 0.075, 0.1, -0.06, -0.9, 0, (k - 3) * -0.14);
  else if (g.back === "aerial") { add(back, box(0.26, 0.26, 0.12), dark, 0, 0, -0.02); add(back, cyl(0.01, 0.014, 1), trim, 0.09, 0.55, -0.02); add(back, ball(0.03), eye, 0.09, 1.06, -0.02); }
  else if (g.back === "banner") { add(back, cyl(0.014, 0.014, 1.05), dark, 0, 0.45, -0.03); add(back, box(0.4, 0.55, 0.012), mat(g.paint[1], 0.95, 0), 0, 0.68, -0.05); }
  else { add(back, new THREE.TorusGeometry(0.19, 0.03, 8, 24), dark, 0, 0.05, -0.06); for (let k = 0; k < 5; k++) add(back, box(0.05, 0.17, 0.015), trim, Math.sin(k * 1.257) * 0.09, 0.05 + Math.cos(k * 1.257) * 0.09, -0.06, 0, 0, -k * 1.257); }
  const names = { hammer: "hammer arm", blade: "blade arm", cannon: "cannon arm", drill: "drill arm", claw: "claw arm" };
  return { model: j.root, joints: j, parts: [{ name: "head", obj: j.head }, { name: names[g.arms[0]], obj: j.armR }, { name: names[g.arms[1]], obj: j.armL }, { name: { tank: "fuel tank", spines: "heat spines", aerial: "aerial", banner: "banner", fan: "cooling fan" }[g.back], obj: back }] };
}
// Extra plating for the guardians, drawn again for each journey.
export function rigGuardian(root, height, color, seed) {
  const r = new RNG(seed), g = new THREE.Group(), plate = mat(r.pick([0x4d565f, 0x6b5a48, 0x3b4654, 0x5e4a5a]), 0.45, 0.85), trim = mat(color, 0.4, 0.7), eye = lit(color, 3.2), out = [], H = height; root.add(g);
  const put = (name, x, y, z, fill) => { const p = joint(g, x, y, z); fill(p); out.push({ name, obj: p }); };
  const wing = r.pick(["shield", "fin", "vane"]);
  for (const s of [-1, 1]) put(s < 0 ? "left mantle" : "right mantle", s * (0.5 + H * 0.06), H * 0.74, -0.06, (p) => {
    if (wing === "shield") { add(p, new THREE.SphereGeometry(0.3, 14, 8, 0, 6.3, 0, 1.2), plate, 0, 0, 0, 0, 0, s * -1.1); add(p, new THREE.TorusGeometry(0.27, 0.018, 6, 26), eye, s * 0.045, 0.02, 0, 0, Math.PI / 2, 0); }
    else if (wing === "fin") for (let k = 0; k < 3; k++) { const c = add(p, new THREE.ConeGeometry(0.09, 0.62 - k * 0.1, 4), k ? plate : trim, s * k * 0.1, 0.12 - k * 0.1, -k * 0.05, 0, 0, s * -(0.5 + k * 0.35)); c.scale.z = 0.3; }
    else { add(p, box(0.05, 0.6, 0.32), plate, 0, 0, 0, 0, 0, s * 0.22); add(p, box(0.02, 0.5, 0.03), eye, s * 0.04, 0, 0.1, 0, 0, s * 0.22); }
  });
  put("crown", 0, H * 1.02, -0.05, (p) => { const n = 3 + r.int(6), kind = r.int(3); if (kind === 0) { add(p, new THREE.TorusGeometry(0.3, 0.02, 8, 36), trim, 0, 0.08, 0, 1.2); for (let k = 0; k < n; k++) add(p, ball(0.03), eye, Math.sin(k / n * 6.283) * 0.3, 0.08 + Math.cos(k / n * 6.283) * 0.1, Math.cos(k / n * 6.283) * 0.28); } else for (let k = 0; k < n; k++) add(p, kind === 1 ? new THREE.ConeGeometry(0.03, 0.34, 5) : box(0.03, 0.26 + (k % 2) * 0.12, 0.03), k % 2 ? eye : trim, (k - (n - 1) / 2) * 0.08, 0.12, 0, 0, 0, (k - (n - 1) / 2) * -0.16); });
  put("power core", 0, H * 0.6, -0.42, (p) => { add(p, cyl(0.15, 0.19, 0.34, 8), plate); add(p, cyl(0.1, 0.1, 0.36, 12), eye); for (const x of [-0.2, 0.2]) add(p, cap(0.05, 0.3), trim, x, 0.02); });
  return out;
}
