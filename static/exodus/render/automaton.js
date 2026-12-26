// Characters built in code, for the roles the asset kits had nobody to play.
// One jointed rig, four bodies, and poses blended from the fight's frame data.
import * as THREE from "three";
import { MOVES } from "../sim/data.js";

export const mat = (color, roughness, metalness, extra) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, ...extra });
export const lit = (color, power = 3) => { const m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: power }); m.userData.eye = true; return m; };
export const add = (parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m; };
export const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), cap = (r, l) => new THREE.CapsuleGeometry(r, l, 6, 16), ball = (r) => new THREE.SphereGeometry(r, 24, 18), cyl = (a, b, h, n = 20) => new THREE.CylinderGeometry(a, b, h, n);
export const lathe = (points, n = 40) => new THREE.LatheGeometry(points.map((p) => new THREE.Vector2(...p)), n);
export const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

export function skeleton({ shoulder = 0.34, hip = 0.15, arm = 0.42, leg = 0.5, legs = true }) {
  const root = new THREE.Group(), hips = joint(root, 0, legs ? leg * 2 + 0.06 : 1.02, 0), spine = joint(hips, 0, 0.06, 0), head = joint(spine, 0, 0.72, 0), j = { root, hips, spine, head };
  for (const [s, k] of [[-1, "R"], [1, "L"]]) {
    j["arm" + k] = joint(spine, s * shoulder, 0.56, 0); j["fore" + k] = joint(j["arm" + k], 0, -arm, 0);
    if (legs) { j["leg" + k] = joint(hips, s * hip, 0, 0); j["shin" + k] = joint(j["leg" + k], 0, -leg, 0); }
  }
  return j;
}

const BODIES = {
  arbiter() {
    const j = skeleton({ shoulder: 0.42, arm: 0.5, legs: false }), gold = mat(0xd8a23c, 0.24, 1), dark = mat(0x241c17, 0.4, 0.85), ivory = mat(0xe9dcc2, 0.34, 0.1, { clearcoat: 0.7 }), eye = lit(0xffb347, 5);
    add(j.hips, lathe([[0.17, 0.05], [0.25, -0.15], [0.33, -0.55], [0.47, -0.94], [0.44, -0.95]]), dark);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, p = add(j.hips, box(0.15, 0.86, 0.025), k % 2 ? gold : ivory, Math.sin(a) * 0.36, -0.48, Math.cos(a) * 0.36); p.rotation.set(-0.27, a, 0, "YXZ"); }
    add(j.spine, lathe([[0, -0.02], [0.17, 0], [0.2, 0.2], [0.35, 0.5], [0.3, 0.62], [0.1, 0.7], [0, 0.7]]), dark).scale.z = 0.72;
    add(j.spine, box(0.09, 0.52, 0.03), gold, 0, 0.36, 0.235, 0.16); add(j.spine, new THREE.TorusGeometry(0.3, 0.028, 8, 40), gold, 0, 0.59, 0, Math.PI / 2);
    for (const k of ["R", "L"]) {
      const s = k === "R" ? -1 : 1; add(j["arm" + k], new THREE.SphereGeometry(0.19, 24, 12, 0, 6.3, 0, 1.6), gold, 0, 0.02, 0, 0, 0, s * -0.25); add(j["arm" + k], cap(0.065, 0.32), dark, 0, -0.25);
      add(j["fore" + k], cyl(0.1, 0.075, 0.36), ivory, 0, -0.2); add(j["fore" + k], cyl(0.105, 0.105, 0.04), gold, 0, -0.38); add(j["fore" + k], box(0.13, 0.17, 0.15), dark, 0, -0.5);
    }
    add(j.head, cyl(0.06, 0.09, 0.14), dark, 0, 0.02); add(j.head, lathe([[0, -0.06], [0.1, 0], [0.15, 0.14], [0.13, 0.3], [0, 0.38]]), ivory, 0, 0.08); add(j.head, box(0.026, 0.27, 0.03), eye, 0, 0.24, 0.135);
    const disc = add(j.head, new THREE.TorusGeometry(0.33, 0.018, 8, 64), gold, 0, 0.26, -0.12); add(j.head, new THREE.TorusGeometry(0.26, 0.007, 6, 64), eye, 0, 0.26, -0.12);
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; add(disc, box(0.02, k % 3 ? 0.07 : 0.14, 0.012), gold, Math.sin(a) * 0.38, Math.cos(a) * 0.38, 0, 0, 0, -a); }
    j.spin = disc; return j;
  },
  revenant() {
    const j = skeleton({ shoulder: 0.33 }), cloth = mat(0x8d8a80, 0.95, 0), worn = mat(0x55534e, 0.9, 0.05), steel = mat(0x23272b, 0.42, 0.9), glass = mat(0x060709, 0.06, 0.4, { clearcoat: 1 }), eye = lit(0xff3520, 6);
    add(j.hips, cap(0.17, 0.08), cloth, 0, 0, 0, 0, 0, Math.PI / 2); add(j.spine, cap(0.21, 0.3), cloth, 0, 0.32).scale.z = 0.82; add(j.spine, box(0.36, 0.46, 0.19), worn, 0, 0.4, -0.24); add(j.spine, box(0.2, 0.15, 0.06), steel, 0, 0.36, 0.17);
    for (const x of [-0.05, 0, 0.05]) add(j.spine, box(0.022, 0.022, 0.012), eye, x, 0.38, 0.205); for (const x of [-0.15, 0.15]) { add(j.spine, cyl(0.055, 0.055, 0.42), steel, x, 0.42, -0.36); add(j.spine, box(0.05, 0.5, 0.02), steel, x, 0.38, 0.165, -0.04); }
    add(j.head, new THREE.TorusGeometry(0.155, 0.035, 10, 32), steel, 0, 0.0, 0, Math.PI / 2); add(j.head, ball(0.215), cloth, 0, 0.17); add(j.head, new THREE.SphereGeometry(0.222, 28, 18, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.27, Math.PI * 0.42), glass, 0, 0.17); add(j.head, box(0.17, 0.018, 0.02), eye, 0.01, 0.19, 0.218, 0, 0, 0.16);
    for (const k of ["R", "L"]) {
      add(j["arm" + k], ball(0.115), worn); add(j["arm" + k], cap(0.088, 0.24), cloth, 0, -0.2); add(j["arm" + k], new THREE.TorusGeometry(0.088, 0.018, 8, 20), steel, 0, -0.35, 0, Math.PI / 2); add(j["fore" + k], cap(0.08, 0.22), cloth, 0, -0.17); add(j["fore" + k], cyl(0.095, 0.085, 0.07), steel, 0, -0.34); add(j["fore" + k], box(0.14, 0.17, 0.17), steel, 0, -0.45);
      add(j["leg" + k], cap(0.115, 0.28), cloth, 0, -0.24); add(j["shin" + k], ball(0.112), worn, 0, 0, 0.03); add(j["shin" + k], cap(0.098, 0.26), cloth, 0, -0.24); add(j["shin" + k], box(0.18, 0.13, 0.31), steel, 0, -0.48, 0.05);
    }
    return j;
  },
  chorus() {
    const j = skeleton({ shoulder: 0.33, arm: 0.5, legs: false }), pearl = mat(0xf3e6f0, 0.2, 0.15, { clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6 }), rose = mat(0x9c4a78, 0.3, 0.9), dark = mat(0x1a121b, 0.35, 0.8), eye = lit(0xff7ac8, 5);
    j.ribbons = []; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, g = joint(j.hips, Math.sin(a) * 0.15, 0, Math.cos(a) * 0.15); g.rotation.set(-0.22, a, 0, "YXZ"); add(g, lathe([[0.001, -0.95], [0.05, -0.55], [0.075, -0.1], [0.03, 0.02]], 5), k % 3 ? pearl : rose).scale.z = 0.3; j.ribbons.push(g); }
    add(j.spine, lathe([[0, -0.08], [0.1, 0], [0.13, 0.2], [0.26, 0.5], [0.22, 0.62], [0.06, 0.7]]), pearl).scale.z = 0.72; add(j.spine, ball(0.08), eye, 0, 0.42, 0.14);
    const mask = lathe([[0, -0.2], [0.075, -0.15], [0.125, 0], [0.12, 0.12], [0.06, 0.2], [0, 0.215]], 32);
    const face = (g, s) => { const m = add(g, mask, pearl); m.scale.set(s, s, s * 0.72); for (const x of [-0.05, 0.05]) add(m, box(0.045, 0.011, 0.02), eye, x, 0.025, 0.119, 0, x * 5, x * -3); add(m, box(0.035, 0.006, 0.02), dark, 0, -0.085, 0.108); return m; };
    add(j.head, cyl(0.035, 0.05, 0.16), dark, 0, 0.02); face(joint(j.head, 0, 0.26, 0), 1.15); j.masks = [];
    for (let k = 0; k < 6; k++) { const g = joint(j.head, 0, 0.26, 0); face(joint(g, 0, 0.52, -0.16), 0.55).parent.rotation.z = 0; g.rotation.z = (k - 2.5) * 0.52; j.masks.push(g); }
    for (const k of ["R", "L"]) { add(j["arm" + k], ball(0.085), rose); add(j["arm" + k], cap(0.046, 0.38), pearl, 0, -0.25); add(j["fore" + k], ball(0.056), rose); add(j["fore" + k], cyl(0.065, 0.034, 0.42), pearl, 0, -0.24); for (let q = -1; q < 2; q++) add(j["fore" + k], new THREE.ConeGeometry(0.02, 0.21, 8), rose, q * 0.035, -0.55, 0, Math.PI, 0, q * -0.12); }
    return j;
  },
  husk() {
    const j = skeleton({ shoulder: 0.36 }), rust = mat(0x6e4a35, 0.85, 0.55), steel = mat(0x4b545c, 0.55, 0.85), hazard = mat(0xb98a2c, 0.7, 0.4), eye = lit(0xff9a3c, 5);
    add(j.hips, box(0.36, 0.2, 0.24), steel); add(j.spine, box(0.54, 0.5, 0.36), rust, 0, 0.38); add(j.spine, box(0.56, 0.08, 0.38), hazard, 0, 0.2); for (let k = 0; k < 4; k++) add(j.spine, box(0.3, 0.02, 0.02), steel, 0, 0.36 + k * 0.05, 0.185); add(j.spine, cyl(0.04, 0.04, 0.4), steel, 0.17, 0.72, -0.12);
    add(j.head, box(0.26, 0.2, 0.24), steel, 0, 0.02); add(j.head, cyl(0.075, 0.075, 0.06), rust, 0.03, 0.03, 0.13, Math.PI / 2); add(j.head, ball(0.048), eye, 0.03, 0.03, 0.16);
    for (const k of ["R", "L"]) { add(j["arm" + k], ball(0.12), steel); add(j["arm" + k], box(0.12, 0.34, 0.13), rust, 0, -0.22); if (k === "R") { add(j["fore" + k], box(0.17, 0.36, 0.17), steel, 0, -0.2); add(j["fore" + k], box(0.23, 0.2, 0.24), hazard, 0, -0.43); } else { add(j["fore" + k], cyl(0.035, 0.035, 0.32), steel, 0, -0.17); add(j["fore" + k], box(0.05, 0.16, 0.17), rust, 0, -0.38); }
      add(j["leg" + k], box(0.13, 0.42, 0.15), steel, 0, -0.24); add(j["shin" + k], box(0.16, 0.44, 0.18), rust, 0, -0.24); add(j["shin" + k], box(0.21, 0.09, 0.33), steel, 0, -0.5, 0.04); }
    return j;
  }
};
export const buildBody = (id) => { const j = BODIES[id](); return { model: j.root, joints: j }; };

// [spine, twist, head, shoulderR, elbowR, shoulderL, elbowL, hipR, kneeR, hipL, kneeL, drop]. Positive swings a limb forward.
const POSE = {
  guard:  [0.08, 0.25, 0, 0.75, 1.75, 0.95, 1.65, -0.2, 0.45, 0.4, 0.45, 0.07],
  walk:   [0.14, 0.12, 0, 0.6, 1.5, 0.7, 1.5, 0, 0.25, 0, 0.25, 0.03],
  jabUp:  [0.05, -0.35, 0, -0.2, 2.1, 0.9, 1.7, -0.25, 0.4, 0.45, 0.5, 0.07], jab: [0.2, 0.75, 0, 1.62, 0.05, 0.4, 2, -0.45, 0.25, 0.6, 0.6, 0.1],
  crossUp: [0.05, 0.6, 0, 0.6, 1.9, -0.3, 2.1, -0.3, 0.5, 0.45, 0.5, 0.08], cross: [0.24, -0.7, 0, 0.3, 2, 1.64, 0.05, -0.55, 0.3, 0.65, 0.65, 0.12],
  kickUp: [-0.15, 0, 0, 0.5, 1.6, 0.7, 1.6, 0.5, 1.8, 0, 0.35, 0.05], kick: [-0.42, 0.3, 0.2, -0.3, 1.2, 1, 1.4, 1.65, 0.05, -0.05, 0.25, 0.03],
  smashUp: [-0.35, -0.3, 0.1, 2.9, 0.6, 2.8, 0.6, -0.35, 0.5, 0.35, 0.35, 0], smash: [0.75, 0.2, -0.3, 0.75, 0.15, 0.75, 0.15, -0.7, 0.4, 0.95, 1.05, 0.26],
  riseUp: [0.55, -0.4, -0.3, -0.5, 1.1, 0.6, 1.7, -0.2, 1, 0.75, 1.25, 0.32], rise: [-0.28, 0.6, 0.2, 2.75, 0.45, 0.2, 1.3, -0.15, 0.1, 0.35, 0.3, -0.08],
  grabUp: [0.05, 0, 0, 0.8, 0.8, 0.8, 0.8, -0.3, 0.4, 0.4, 0.4, 0.08], grab: [0.35, 0, 0, 1.5, 0.35, 1.5, 0.35, -0.6, 0.3, 0.6, 0.6, 0.12],
  castUp: [-0.1, 0, 0, 0.5, 1.6, 0.5, 1.6, -0.2, 0.4, 0.35, 0.4, 0.08], cast: [0.05, 0, 0, 1.55, 0.1, 1.55, 0.1, -0.4, 0.3, 0.45, 0.4, 0.08],
  block:  [0.12, 0, 0.15, 1.3, 2, 1.3, 2, -0.35, 0.6, 0.45, 0.75, 0.13], hurt: [-0.4, 0.35, -0.45, -0.3, 0.7, -0.5, 0.6, 0.3, 0.5, -0.15, 0.4, 0.06],
  air: [0.15, 0.1, 0, 0.6, 1.4, 1, 1.2, 0.8, 1.5, 0.2, 1.1, 0], dash: [0.5, 0, -0.3, -0.7, 0.6, -0.5, 0.6, -0.7, 0.5, 0.8, 0.9, 0.14],
  slump: [0.8, 0.2, 0.6, 0.1, 0.2, 0.2, 0.3, 0.9, 2, 0.7, 2, 0.62], dizzy: [0.35, 0, 0.5, 0.05, 0.3, 0.05, 0.3, -0.15, 0.4, 0.2, 0.5, 0.1]
};
const ATTACK = { L1: ["jabUp", "jab"], L2: ["crossUp", "cross"], L3: ["kickUp", "kick"], H: ["smashUp", "smash"], R: ["riseUp", "rise"], A: ["crossUp", "cross"], AH: ["smashUp", "smash"], G: ["grabUp", "grab"], ward: ["block", "block"] };

export function animateBody(actor, f, time, dt, frozen) {
  const j = actor.joints, now = actor.angles || (actor.angles = [...POSE.guard]); let rate = 15, goal = POSE.guard, sway = Math.sin(time * 2.2) * 0.03;
  if (f.state === "attack") { const m = MOVES[f.move], [up, out] = ATTACK[f.move] || ["castUp", "cast"]; goal = f.t < m.su * 0.72 ? POSE[up] : f.t < m.su + m.ac + m.rc * 0.4 ? POSE[out] : POSE.guard; rate = f.t < m.su * 0.72 ? 26 : 55; }
  else if (f.state === "block" || f.state === "blockstun") goal = POSE.block;
  else if (f.state === "dead" || f.state === "down") { goal = POSE.slump; rate = 9; }
  else if (f.state === "broken") goal = POSE.dizzy;
  else if (f.state === "hitstun" || f.state === "stagger") { goal = POSE.hurt; rate = 40; }
  else if (f.state === "dash") { goal = POSE.dash; rate = 30; }
  else if (f.y > 0) goal = POSE.air;
  if (f.state === "free" && f.y <= 0 && f.walking) { actor.gait = (actor.gait || 0) + dt * 9 * f.walking; const s = Math.sin(actor.gait), c = Math.cos(actor.gait); goal = [...POSE.walk]; goal[7] = s * 0.55; goal[8] += Math.max(0, c) * 0.8; goal[9] = -s * 0.55; goal[10] += Math.max(0, -c) * 0.8; goal[3] -= s * 0.25; goal[5] += s * 0.25; }
  if (!frozen) { const k = 1 - Math.exp(-rate * dt); for (let n = 0; n < 12; n++) now[n] += (goal[n] - now[n]) * k; }
  const [spine, twist, head, sR, eR, sL, eL, hR, kR, hL, kL, drop] = now;
  j.baseY ??= j.hips.position.y; j.hips.position.y = j.baseY - drop + sway * 0.4; j.spine.rotation.set(spine + sway, twist, 0); j.head.rotation.set(head - spine * 0.6, -twist * 0.8, 0);
  j.armR.rotation.set(-sR, 0, -0.14); j.armL.rotation.set(-sL, 0, 0.14); j.foreR.rotation.x = -eR; j.foreL.rotation.x = -eL;
  if (j.legR) { j.legR.rotation.x = -hR; j.legL.rotation.x = -hL; j.shinR.rotation.x = kR; j.shinL.rotation.x = kL; }
  if (j.spin) j.spin.rotation.z = time * 0.25;
  if (j.ribbons) j.ribbons.forEach((r, k) => { r.rotation.x = -0.22 - Math.abs(f.vx) * 0.035 + Math.sin(time * 1.7 + k * 1.3) * 0.09; });
  if (j.masks) j.masks.forEach((m, k) => { m.rotation.z = (k - 2.5) * (0.5 + 0.05 * Math.sin(time)) + Math.sin(time * 0.7 + k) * 0.05; });
}
