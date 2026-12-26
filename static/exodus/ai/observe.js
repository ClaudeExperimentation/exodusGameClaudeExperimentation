// Turns the world into the feature vector the neural policies read. It is
// written from the point of view of fighter i, so one network plays both sides.
import { ARENA, MOVES } from "../sim/data.js";
import { specialReady } from "../sim/world.js";

const PER_FIGHTER = 24, SHARED = 8;
export const N_OBS = SHARED + 2 * PER_FIGHTER;

function describe(f, out, k) {
  const s = f.stats, attack = f.state === "attack", m = attack ? MOVES[f.move] : null;
  out[k++] = f.shield / s.shield;
  out[k++] = f.armor / s.armor;
  out[k++] = f.hull / s.hull;
  out[k++] = f.cap / s.cap;
  out[k++] = f.guard / s.guard;
  out[k++] = f.over / 100;
  out[k++] = f.overT > 0 ? 1 : 0;
  out[k++] = f.y / 2;
  out[k++] = f.vy / 10;
  out[k++] = f.state === "free" ? 1 : 0;
  out[k++] = f.state === "block" ? 1 : 0;
  out[k++] = f.state === "dash" ? 1 : 0;
  out[k++] = f.state === "down" ? 1 : 0;
  out[k++] = f.state === "blockstun" ? 1 : 0;
  out[k++] = f.state === "hitstun" || f.state === "broken" || f.state === "stagger" ? 1 : 0;
  out[k++] = m && f.t < m.su ? (m.su - f.t) / 20 : 0;
  out[k++] = m && f.t >= m.su && f.t < m.su + m.ac ? 1 : 0;
  out[k++] = m && f.t >= m.su + m.ac ? (m.su + m.ac + m.rc - f.t) / 25 : 0;
  out[k++] = m && m.heavy ? 1 : 0;
  out[k++] = m && m.grab ? 1 : 0;
  out[k++] = attack && f.contact ? 1 : 0;
  out[k++] = specialReady(f, 1) ? 1 : 0;
  out[k++] = specialReady(f, 2) ? 1 : 0;
  out[k++] = f.dur && !attack ? Math.max(0, f.dur - f.t) / 60 : 0;
}

export function observe(w, i, out = new Float32Array(N_OBS)) {
  const me = w.f[i], op = w.f[1 - i], side = op.x >= me.x ? 1 : -1;
  const d = Math.abs(op.x - me.x);
  out[0] = d / 8;
  out[1] = Math.max(0, 1 - Math.abs(d - 1.3) / 1.2);
  out[2] = d < 2.4 ? 1 : 0;
  out[3] = (ARENA + me.x * side) / 16;
  out[4] = (ARENA - op.x * side) / 16;
  out[5] = (op.vx - me.vx) * side / 10;
  let threat = 0, help = 0;
  for (const p of w.proj) {
    if (p.owner === i) help = 1;
    else threat = Math.max(threat, 1 - Math.min(1, Math.abs(p.x - me.x) / 8));
  }
  out[6] = threat;
  out[7] = help;
  describe(me, out, SHARED);
  describe(op, out, SHARED + PER_FIGHTER);
  return out;
}
