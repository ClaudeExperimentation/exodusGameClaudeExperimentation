// Opponents and randomised loadouts shared by the trainers and the evaluator.
import { SPECIALS } from "../static/exodus/sim/data.js";
import * as P from "../static/exodus/ai/policies.js";
import { A, N_ACTIONS, actionMask } from "../static/exodus/ai/actions.js";
import { RNG } from "../static/exodus/sim/rng.js";
import { phase, stunned } from "../static/exodus/sim/world.js";

const SP = Object.keys(SPECIALS);
export function randomStats(rng) {
  const a = rng.pick(SP); let b = rng.pick(SP);
  while (b === a) b = rng.pick(SP);
  return {
    sp1: rng.next() < 0.85 ? a : null, sp2: rng.next() < 0.6 ? b : null, type: rng.int(3),
    shield: 30 + rng.int(50), armor: 35 + rng.int(50), hull: 45 + rng.int(40),
    speed: rng.range(3.3, 4.3), damage: rng.range(0.85, 1.2)
  };
}

// A stand-in for a person: a habit table with a personal bias, a plan that
// lasts a while and imperfect reactions. Every "client" gets its own.
export class PersonaPolicy {
  constructor(seed) {
    const r = this.rng = new RNG(seed);
    this.aggression = r.range(0.2, 1); this.guard = r.range(0, 1); this.grabby = r.range(0, 0.6);
    this.jumpy = r.next() < 0.35 ? r.range(0.2, 0.7) : 0.05; this.dashy = r.range(0, 0.5); this.zoner = r.range(0, 1);
    this.heavy = r.range(0.05, 0.8); this.combo = r.range(0.2, 0.98); this.plan = A.forward; this.left = 0;
    this.insight = {};
  }
  choose(w, i) {
    const r = this.rng, me = w.f[i], op = w.f[1 - i], d = Math.abs(me.x - op.x), m = actionMask(me);
    if (me.state === "attack") return me.contact && m[A.light] && r.next() < this.combo ? (r.next() < this.heavy * 0.3 ? A.heavy : A.light) : A.idle;
    if (stunned(me)) return m[A.overdrive] && r.next() < 0.3 ? A.overdrive : r.next() < 0.7 ? A.block : A.idle;
    if (op.state === "attack" && phase(op) !== "recovery" && d < 2.7 && r.next() < this.guard) return r.next() < this.dashy * 0.6 ? A.dashBack : A.block;
    if (this.left-- > 0 && m[this.plan]) return this.plan;
    const v = new Float32Array(N_ACTIONS);
    if (d > 2.4) {
      v[A.forward] = 1 + this.aggression * 2; v[A.back] = 0.6 * (1 - this.aggression); v[A.idle] = 0.3; v[A.block] = this.guard * 0.4;
      v[A.jumpForward] = this.jumpy; v[A.dashForward] = this.dashy * this.aggression; v[A.special1] = this.zoner * 1.5; v[A.special2] = this.zoner;
    } else {
      const punish = op.state === "attack" || stunned(op);
      v[A.light] = 1.2 + this.aggression + (punish ? 2 : 0); v[A.heavy] = this.heavy * (punish ? 2.5 : 1);
      v[A.grab] = this.grabby * (op.state === "block" ? 4 : 1); v[A.block] = this.guard * (punish ? 0.3 : 1.2); v[A.back] = 0.7 * (1 - this.aggression);
      v[A.jumpForward] = this.jumpy * 0.4; v[A.jumpBack] = this.jumpy * 0.3; v[A.dashBack] = this.dashy * 0.6; v[A.riser] = op.y > 0.3 ? 2 : 0.1;
      v[A.special1] = v[A.special2] = this.zoner * 0.5; v[A.overdrive] = 3; v[A.forward] = 0.4;
    }
    for (let a = 0; a < N_ACTIONS; a++) if (!m[a]) v[a] = 0;
    this.plan = r.weighted(v);
    this.left = this.plan <= A.back || this.plan === A.block ? r.int(4) : 0;
    return this.plan;
  }
}

export function scripted(rng) {
  const seed = rng.int(1e9), k = rng.next();
  if (k < 0.12) return new P.DeterministicPolicy();
  if (k < 0.27) return new P.MarkovPolicy(seed);
  if (k < 0.33) return new P.DummyPolicy(rng.pick([A.block, A.idle, A.heavy, A.light, A.grab]));
  return new PersonaPolicy(seed);
}
