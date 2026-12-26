// You, on foot. Collisions are circles against boxes and posts, and the camera
// pulls in when something gets between it and you.
import * as THREE from "three";
const RADIUS = 0.42, TALL = 1.7;
export class Walker {
  constructor() { this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = Math.PI; this.view = 0; this.pitch = 0.02; this.ground = true; this.coyote = 0; this.jets = 0; this.stride = 0; this.speed = 0; this.dist = 4.8; this.near = []; }
  place(x, y, z, view = 0) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.view = view; this.pitch = 0.02; this.yaw = view + Math.PI; this.speed = 0; this.cut = true; }
  floor(world, x, z, y) { let h = world.height(x, z); for (const c of this.near) if (c.y1 <= y + 0.6 && c.y1 > h && !c.thin && inside(c, x, z, 0.1)) h = c.y1; return h; }
  update(dt, ctl, world, look, sense = 1) {
    this.view -= look.x * 0.0024 * sense; this.pitch = Math.max(-0.75, Math.min(1.05, this.pitch + look.y * 0.0021 * sense)); look.x = look.y = 0;
    const p = this.pos, move = Math.hypot(ctl.x, ctl.y), top = ctl.sprint ? 11.5 + Math.min(6, this.runUp || 0) : 5; this.runUp = ctl.sprint && move > 0.5 && this.ground ? (this.runUp || 0) + dt * 1.6 : Math.max(0, (this.runUp || 0) - dt * 5);
    this.near.length = 0; for (const c of world.colliders(p.x, p.z)) { const r = c.r ?? Math.hypot(c.hw, c.hd); if (Math.abs(c.x - p.x) < r + 8 && Math.abs(c.z - p.z) < r + 8) this.near.push(c); }
    const s = Math.sin(this.view), c = Math.cos(this.view), wx = (ctl.x * c + ctl.y * s) * top, wz = (-ctl.x * s + ctl.y * c) * top, k = 1 - Math.exp(-(this.ground ? 11 : 2.6) * dt); this.vel.x += (wx - this.vel.x) * k; this.vel.z += (wz - this.vel.z) * k;
    if (move > 0.1) { const want = Math.atan2(this.vel.x, this.vel.z); let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * (1 - Math.exp(-12 * dt)); }
    this.coyote = this.ground ? 0.12 : this.coyote - dt; const press = ctl.jump && !this.wasJump; this.wasJump = ctl.jump;
    if (press && this.coyote > 0) { this.vel.y = 8.6; this.ground = false; this.coyote = 0; this.jets = 1; this.jumped = true; } else if (press && this.jets > 0) { this.vel.y = Math.max(this.vel.y, 7.6); this.jets--; this.boosted = true; }
    this.vel.y -= (ctl.jump && this.vel.y < 0 ? 5 : 22) * dt; if (ctl.jump && this.vel.y < -3.4 && !this.ground) this.vel.y += (-3.4 - this.vel.y) * Math.min(1, dt * 5);
    // Take long steps in short pieces, so running never passes through a wall.
    const n = Math.max(1, Math.ceil(Math.hypot(this.vel.x, this.vel.z) * dt / 0.3)); for (let q = 0; q < n; q++) { p.x += this.vel.x * dt / n; p.z += this.vel.z * dt / n; this.push(); }
    p.y += this.vel.y * dt; const h = this.floor(world, p.x, p.z, p.y);
    if (p.y <= h || (this.ground && p.y - h < 0.5 && this.vel.y <= 0)) { if (!this.ground && this.vel.y < -7) this.landed = true; p.y = this.ground ? Math.max(h, p.y + (h - p.y) * (1 - Math.exp(-20 * dt))) : h; if (p.y < h) p.y = h; this.vel.y = 0; this.ground = true; } else this.ground = false;
    this.speed = Math.hypot(this.vel.x, this.vel.z) * (move > 0.1 || !this.ground ? 1 : 0.6); this.stride += this.ground ? this.speed * dt : 0;
  }
  push() {
    const p = this.pos;
    for (const c of this.near) {
      if (p.y > c.y1 - 0.5 || p.y + TALL < c.y0) continue;
      if (c.r !== undefined) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + RADIUS; if (d < m) { const u = d || 1; p.x = c.x + (d ? dx / u : 1) * m; p.z = c.z + dz / u * m; } continue; }
      const dx = p.x - c.x, dz = p.z - c.z, qx = Math.max(-c.hw, Math.min(c.hw, dx)), qz = Math.max(-c.hd, Math.min(c.hd, dz)), ex = dx - qx, ez = dz - qz, d = Math.hypot(ex, ez);
      if (d === 0) { const ax = c.hw - Math.abs(dx), az = c.hd - Math.abs(dz); if (ax < az) p.x = c.x + Math.sign(dx || 1) * (c.hw + RADIUS); else p.z = c.z + Math.sign(dz || 1) * (c.hd + RADIUS); } else if (d < RADIUS) { p.x += ex / d * (RADIUS - d); p.z += ez / d * (RADIUS - d); }
    }
  }
  camera(stage, world, dt) {
    const p = this.pos, cp = Math.cos(this.pitch), run = Math.min(1, Math.max(0, (this.speed - 6) / 11)), far = 5.2 + run * 1.8, s = Math.sin(this.view), c = Math.cos(this.view), head = [p.x + c * 0.92, p.y + 1.85, p.z - s * 0.92], dir = [s * cp, Math.sin(this.pitch), c * cp];
    let t = far; for (const q of this.near) t = Math.min(t, hit(q, head, dir, t)); for (let k = 1; k <= 6; k++) { const d = far * k / 6; if (d > t) break; if (world.height(head[0] + dir[0] * d, head[2] + dir[2] * d) > head[1] + dir[1] * d - 0.25) { t = Math.max(0.7, d - far / 6); break; } }
    // Keep yourself in view as well: nothing may stand between you and the camera.
    const o = [p.x, p.y + 1.6, p.z], v = [0, 1, 2].map((k) => head[k] + dir[k] * t - o[k]), l = Math.hypot(...v), u = v.map((q) => q / l); let m = l; for (const q of this.near) m = Math.min(m, hit(q, o, u, m)); t *= m / l;
    t = Math.max(0.55, t - 0.2); this.dist += (t - this.dist) * (t < this.dist ? 1 : 1 - Math.exp(-4 * dt)); stage.wantEye.set(head[0] + dir[0] * this.dist, head[1] + dir[1] * this.dist, head[2] + dir[2] * this.dist); stage.wantAim.set(head[0] - dir[0] * 6, head[1] - dir[1] * 6, head[2] - dir[2] * 6); stage.wantFov = 58 + run * 13; if (this.cut) { stage.cut = true; this.cut = false; }
  }
}
const inside = (c, x, z, m) => (c.r !== undefined ? Math.hypot(x - c.x, z - c.z) < c.r + m : Math.abs(x - c.x) < c.hw + m && Math.abs(z - c.z) < c.hd + m);
// How far along a ray the first box or post is.
function hit(c, o, d, limit) {
  if (c.r !== undefined && c.r < 0.5) return limit; const w = c.r ?? c.hw, h = c.r ?? c.hd, lo = [c.x - w, c.y0, c.z - h], hi = [c.x + w, c.y1, c.z + h]; let a = 0, b = limit;
  for (let k = 0; k < 3; k++) { if (Math.abs(d[k]) < 1e-6) { if (o[k] < lo[k] || o[k] > hi[k]) return limit; continue; } let u = (lo[k] - o[k]) / d[k], v = (hi[k] - o[k]) / d[k]; if (u > v) [u, v] = [v, u]; a = Math.max(a, u); b = Math.min(b, v); if (a > b) return limit; } return a > 0 ? a : limit;
}
