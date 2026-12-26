// The seven minds. Each has choose(world, i) -> macro-action, plus `insight`,
// a small description of its last decision for the Mind View overlay.
//
// `world` is what the enemy perceives. The Controller delays its view of the
// opponent, so none of these can react faster than a person could.
import { RNG } from "../sim/rng.js";
import { MOVES } from "../sim/data.js";
import { cloneWorld, step, health, maxHealth, phase, stunned, canAct } from "../sim/world.js";
import { A, ACTIONS, N_ACTIONS, DECISION, actionInput, actionMask } from "./actions.js";
import { observe } from "./observe.js";
import { softmax } from "./net.js";

const distance = (w) => Math.abs(w.f[0].x - w.f[1].x);
const threatened = (w, i) => w.proj.some((p) => p.owner !== i && p.kind !== "well" && Math.abs(p.x - w.f[i].x) < 3);

// Continue a string that has already connected.
function chain(f, rng, p) {
  if (f.state !== "attack" || !f.contact || !MOVES[f.move].next) return -1;
  return rng.next() < p ? A.light : A.idle;
}

// Level 1. The same situation always gets the same answer.
export class DeterministicPolicy {
  constructor() { this.insight = { kind: "rule", text: "waiting" }; }
  say(text, action) { this.insight = { kind: "rule", text }; return action; }
  choose(w, i) {
    const me = w.f[i], op = w.f[1 - i], d = distance(w), p = phase(op);
    if (me.state === "attack") {
      if (me.contact && MOVES[me.move].next) return this.say("strike connected → finish the string", A.light);
      return this.say("committed to attack", A.idle);
    }
    if (threatened(w, i)) return this.say("projectile inbound → block", A.block);
    if (op.state === "attack" && p !== "recovery" && d < MOVES[op.move].range + 0.4) return this.say("opponent attacking in range → block", A.block);
    if (op.state === "block" && d < 1.75) return this.say("opponent blocking at close range → grab", A.grab);
    if (me.cap > 60 && d > 3.5 && me.stats.sp1 && me.cd1 <= 0) return this.say("long range, capacitor charged → fire", A.special1);
    if (d < 1.9) return this.say("close range → light attack", A.light);
    if (d < 2.4) return this.say("mid range → heavy attack", A.heavy);
    return this.say("out of range → approach", A.forward);
  }
}

// Level 2. A context-weighted Markov chain over seven tactics.
const TACTICS = ["approach", "light", "heavy", "block", "retreat", "grab", "jump"];
const TACTIC_ACTION = [A.forward, A.light, A.heavy, A.block, A.back, A.grab, A.jumpForward];
const TRANSITIONS = [
  [0.14, 0.38, 0.22, 0.08, 0.03, 0.10, 0.05],
  [0.14, 0.32, 0.22, 0.12, 0.08, 0.10, 0.02],
  [0.20, 0.38, 0.10, 0.17, 0.08, 0.06, 0.01],
  [0.14, 0.34, 0.20, 0.14, 0.05, 0.12, 0.01],
  [0.50, 0.10, 0.12, 0.10, 0.06, 0.02, 0.10],
  [0.24, 0.32, 0.18, 0.12, 0.08, 0.04, 0.02],
  [0.18, 0.44, 0.16, 0.10, 0.04, 0.07, 0.01]
];
const CONTEXT = {
  neutral:  [1.0, 1.4, 1.1, 0.9, 0.6, 1.0, 1.0],
  windup:   [0.3, 0.7, 0.1, 8.0, 2.0, 0.1, 0.4],
  active:   [0.1, 0.1, 0.1, 14., 2.0, 0.1, 0.1],
  recovery: [1.0, 4.5, 3.5, 0.1, 0.1, 1.5, 0.3],
  blocking: [0.6, 0.6, 1.4, 0.1, 0.8, 5.0, 0.6],
  stunned:  [1.5, 4.0, 3.0, 0.1, 0.1, 0.5, 0.1],
  down:     [0.6, 0.1, 0.5, 1.5, 1.5, 0.1, 0.1]
};
const DWELL = [2, 1, 1, 3, 2, 1, 1];

export class MarkovPolicy {
  constructor(seed = 1) {
    this.rng = new RNG(seed); this.previous = 0; this.current = 0; this.left = 0; this.context = "";
    this.insight = { kind: "bars", title: "Transition probabilities", labels: TACTICS, values: new Array(7).fill(0) };
  }
  transitionRow() { return TRANSITIONS[this.previous]; }
  readContext(op) {
    if (op.state === "block" || op.state === "blockstun") return "blocking";
    if (op.state === "down") return "down";
    if (stunned(op)) return "stunned";
    const p = phase(op);
    return p === "startup" ? "windup" : p === "none" ? "neutral" : p;
  }
  probabilities(w, i) {
    const d = distance(w), row = this.transitionRow(w, i), context = CONTEXT[this.readContext(w.f[1 - i])];
    const feasible = [1, d < 2.1, d < 2.6, d < 4 || threatened(w, i), d < 4, d < 1.8, d > 1.8 && d < 4.5];
    const p = row.map((v, k) => (feasible[k] ? v * context[k] : 0));
    const total = p.reduce((a, b) => a + b, 0);
    return p.map((v) => v / total);
  }
  choose(w, i) {
    const me = w.f[i], follow = chain(me, this.rng, 0.7);
    if (follow >= 0) return follow;
    if (me.over >= 100 && this.rng.next() < 0.15) return A.overdrive;
    const d = distance(w), context = this.readContext(w.f[1 - i]);
    if (me.stats.sp1 && me.cd1 <= 0 && d > 2 && this.rng.next() < 0.12) return A.special1;
    if (me.stats.sp2 && me.cd2 <= 0 && this.rng.next() < 0.08) return A.special2;
    if (this.left > 0 && context === this.context) { this.left--; return TACTIC_ACTION[this.current]; }
    const p = this.probabilities(w, i);
    this.insight = { ...this.insight, values: p, note: "context " + context };
    this.current = this.previous = this.rng.weighted(p);
    this.left = DWELL[this.current] - 1;
    this.context = context;
    return TACTIC_ACTION[this.current];
  }
}

// Level 3. The same chain, bent toward a counter for whatever its running
// model says you will do next. The counts survive between fights.
const HABITS = ["wait", "approach", "retreat", "jump", "block", "light", "heavy", "grab", "dash", "special"];
const HABIT_OF = [0, 1, 2, 3, 3, 4, 5, 6, 7, 6, 8, 8, 9, 9, 9];
const COUNTER = [ // rows: your habit, columns: its tactics
  [0.35, 0.25, 0.20, 0.02, 0.02, 0.14, 0.02], [0.05, 0.40, 0.20, 0.15, 0.10, 0.08, 0.02],
  [0.60, 0.10, 0.15, 0.02, 0.01, 0.02, 0.10], [0.05, 0.10, 0.02, 0.60, 0.20, 0.01, 0.02],
  [0.10, 0.02, 0.15, 0.03, 0.05, 0.62, 0.03], [0.03, 0.10, 0.05, 0.62, 0.15, 0.01, 0.04],
  [0.05, 0.45, 0.02, 0.30, 0.08, 0.02, 0.08], [0.03, 0.55, 0.10, 0.01, 0.18, 0.05, 0.08],
  [0.10, 0.25, 0.10, 0.35, 0.10, 0.08, 0.02], [0.20, 0.15, 0.05, 0.35, 0.05, 0.02, 0.18]
];
export class AdaptivePolicy extends MarkovPolicy {
  constructor(seed = 1, memory = null) {
    super(seed);
    this.counts = memory || HABITS.map(() => new Array(HABITS.length).fill(0));
    this.last = 0; this.seen = memory ? memory.flat().reduce((a, b) => a + b, 0) : 0;
  }
  // Called once per decision window with your labelled action. Repeats count.
  watch(action) {
    const h = HABIT_OF[action];
    for (const row of this.counts) for (let k = 0; k < row.length; k++) row[k] *= 0.9985;
    this.counts[this.last][h]++;
    this.last = h; this.seen++;
  }
  predict() {
    const row = this.counts[this.last], total = row.reduce((a, b) => a + b, 0) + HABITS.length * 0.5;
    return row.map((c) => (c + 0.5) / total);
  }
  transitionRow() {
    const base = TRANSITIONS[this.previous], guess = this.predict(), k = 0.75 * Math.min(1, this.seen / 50);
    const p = base.map((b, j) => (1 - k) * b + k * guess.reduce((s, g, h) => s + g * COUNTER[h][j], 0));
    this.insight = { kind: "bars", title: "What it expects from you", labels: HABITS, values: guess };
    return p;
  }
  choose(w, i) {
    const action = super.choose(w, i);
    const guess = this.predict(), top = guess.indexOf(Math.max(...guess));
    this.insight = {
      kind: "bars", title: "What it expects from you", labels: HABITS, values: guess,
      note: `${Math.round(100 * Math.min(1, this.seen / 50))}% adapted · expects ${HABITS[top]}`
    };
    return action;
  }
}

// How good a position is for fighter i, in units of a full health bar.
export function evaluate(w, i) {
  const me = w.f[i], op = w.f[1 - i];
  let v = health(me) / maxHealth(me) - health(op) / maxHealth(op);
  if (op.state === "dead") v += 1;
  if (me.state === "dead") v -= 1;
  v += 0.05 * ((op.state === "broken") - (me.state === "broken")) + 0.03 * ((op.state === "stagger") - (me.state === "stagger"));
  v += 0.025 * (me.guard / me.stats.guard - op.guard / op.stats.guard) + 0.02 * (me.cap / me.stats.cap - op.cap / op.stats.cap);
  // Still being mid-swing at the horizon leaves you open.
  v -= 0.025 * ((me.state === "attack" && !me.contact) - (op.state === "attack" && !op.contact));
  return v - 0.004 * Math.abs(distance(w) - 2);
}

// Level 4. Each decision is treated as a simultaneous-move game. It fills in a
// payoff matrix with simulator rollouts and solves for an approximate Nash
// equilibrium with regret matching+ (Hart & Mas-Colell 2000; Tammelin 2014).
export function solveMatrix(M, iterations = 160) {
  const n = M.length, m = M[0].length;
  const ra = new Float64Array(n), rb = new Float64Array(m), sa = new Float64Array(n), sb = new Float64Array(m);
  const a = new Float64Array(n), b = new Float64Array(m), ua = new Float64Array(n), ub = new Float64Array(m);
  const match = (r, out) => {
    let t = 0;
    for (const x of r) t += x;
    for (let k = 0; k < r.length; k++) out[k] = t > 0 ? r[k] / t : 1 / r.length;
  };
  for (let it = 1; it <= iterations; it++) {
    match(ra, a); match(rb, b);
    let v = 0;
    ua.fill(0); ub.fill(0);
    for (let x = 0; x < n; x++) for (let y = 0; y < m; y++) { ua[x] += M[x][y] * b[y]; ub[y] -= M[x][y] * a[x]; }
    for (let x = 0; x < n; x++) v += a[x] * ua[x];
    for (let x = 0; x < n; x++) { ra[x] = Math.max(0, ra[x] + ua[x] - v); sa[x] += it * a[x]; }
    for (let y = 0; y < m; y++) { rb[y] = Math.max(0, rb[y] + ub[y] + v); sb[y] += it * b[y]; }
  }
  const norm = (s) => { const t = s.reduce((p, q) => p + q, 0); return Array.from(s, (x) => x / t); };
  const row = norm(sa), col = norm(sb);
  let best = -Infinity, worst = Infinity, value = 0;
  for (let x = 0; x < n; x++) { let u = 0; for (let y = 0; y < m; y++) u += M[x][y] * col[y]; best = Math.max(best, u); value += row[x] * u; }
  for (let y = 0; y < m; y++) { let u = 0; for (let x = 0; x < n; x++) u += M[x][y] * row[x]; worst = Math.min(worst, u); }
  return { row, col, value, exploitability: best - worst };
}

const GAME = [A.forward, A.back, A.block, A.light, A.heavy, A.grab, A.riser, A.jumpForward, A.dashForward, A.dashBack, A.special1, A.special2];
const HORIZON = 34;

function rollout(w, i, mine, theirs) {
  const c = cloneWorld(w), a = [0, 0];
  for (let t = 0; t < HORIZON && !c.done; t++) {
    for (let k = 0; k < 2; k++) {
      const f = c.f[k], act = k === i ? mine : theirs, tick = t % DECISION;
      let use = t < DECISION ? act : A.block;
      if (t >= DECISION && f.state === "attack") use = f.contact && MOVES[f.move].next ? A.light : A.idle;
      if (t >= DECISION && (act === A.forward || act === A.back || act === A.dashForward) && canAct(f) && distance(c) < 1.9) use = A.light;
      a[k] = actionInput(use, tick, f, c.f[1 - k]);
    }
    step(c, a[0], a[1]);
  }
  return evaluate(c, i);
}

export class RegretPolicy {
  constructor(seed = 1, temperature = 1) {
    this.rng = new RNG(seed); this.temperature = temperature;
    this.insight = { kind: "matrix", rows: [], cols: [], M: [], row: [], col: [] };
  }
  choose(w, i) {
    const me = w.f[i], op = w.f[1 - i];
    const follow = chain(me, this.rng, 0.92);
    if (follow >= 0) return follow;
    if (me.state === "attack") return A.idle;
    if (me.over >= 100 && (stunned(me) || distance(w) < 2.5)) return A.overdrive;
    if (distance(w) > 5.2 && !w.proj.length) return this.rng.next() < 0.2 && me.stats.sp1 && me.cd1 <= 0 ? A.special1 : A.forward;
    const mm = actionMask(me), mo = actionMask(op);
    const rows = GAME.filter((a) => mm[a]), cols = GAME.filter((a) => mo[a]);
    const M = rows.map((r) => cols.map((c) => rollout(w, i, r, c)));
    const s = solveMatrix(M);
    this.insight = {
      kind: "matrix", rows: rows.map((a) => ACTIONS[a]), cols: cols.map((a) => ACTIONS[a]), M, row: s.row, col: s.col,
      note: `game value ${s.value >= 0 ? "+" : ""}${s.value.toFixed(3)} · exploitability ${s.exploitability.toFixed(4)}`
    };
    return rows[this.rng.weighted(s.row)];
  }
}

// Level 5. A network trained by reinforcement learning against itself, its
// older selves and the scripted enemies (see training/train_rl.mjs).
export class NeuralPolicy {
  constructor(net, seed = 1, temperature = 1) {
    this.net = net; this.rng = new RNG(seed); this.temperature = temperature;
    this.p = new Float32Array(N_ACTIONS);
    this.insight = { kind: "bars", title: "Policy network output", labels: ACTIONS, values: this.p };
  }
  choose(w, i) {
    softmax(this.net.forward(observe(w, i)), actionMask(w.f[i]), this.p, this.temperature);
    this.insight = { ...this.insight, values: Array.from(this.p) };
    return this.rng.weighted(this.p);
  }
}

// Level 6. Your own habits, with better judgement. The first network is the one
// your browser has been fitting to your fights. Multiplying it by the self-play
// network keeps what you like to do and drops the times it was a mistake.
export class EchoPolicy {
  constructor(playerModel, pilot, seed = 1, judgement = 0.6) {
    this.model = playerModel; this.pilot = pilot; this.rng = new RNG(seed); this.judgement = judgement;
    this.q = new Float32Array(N_ACTIONS); this.p = new Float32Array(N_ACTIONS);
    this.insight = { kind: "bars", title: "What you would do here", labels: ACTIONS, values: [] };
  }
  choose(w, i) {
    const x = observe(w, i), mask = actionMask(w.f[i]), k = this.judgement;
    softmax(this.model.net.forward(x), mask, this.q); softmax(this.pilot.forward(x), mask, this.p);
    this.insight = { ...this.insight, values: Array.from(this.q) };
    for (let a = 0; a < N_ACTIONS; a++) this.p[a] = mask[a] ? (this.q[a] + 1e-4) ** (1 - k) * (this.p[a] + 1e-5) ** k : 0;
    return this.rng.weighted(this.p);
  }
}

// Level 7. Predicts you with the federated model of every player, imagines the
// next half second for each option, and takes the best one.
export class ChorusPolicy {
  constructor(playerModel, pilot, seed = 1, samples = 3) {
    this.model = playerModel; this.pilot = pilot; this.rng = new RNG(seed); this.samples = samples;
    this.insight = { kind: "bars", title: "What the Chorus thinks you will do", labels: ACTIONS, values: [] };
    this.q = new Float32Array(N_ACTIONS); this.r = new Float32Array(N_ACTIONS);
  }
  imagine(w, i, first) {
    const c = cloneWorld(w), a = [first, first], j = 1 - i;
    for (let t = 0; t < 36 && !c.done; t++) {
      if (t % DECISION === 0) {
        softmax(this.model.net.forward(observe(c, j)), actionMask(c.f[j]), this.q);
        a[j] = this.rng.weighted(this.q);
        if (t > 0) {
          softmax(this.pilot.forward(observe(c, i)), actionMask(c.f[i]), this.r, 0.5);
          a[i] = this.rng.weighted(this.r);
        }
      }
      const x = actionInput(a[0], t % DECISION, c.f[0], c.f[1]), y = actionInput(a[1], t % DECISION, c.f[1], c.f[0]);
      step(c, x, y);
    }
    return evaluate(c, i);
  }
  choose(w, i) {
    const me = w.f[i], mask = actionMask(me);
    if (stunned(me)) return me.over >= 100 && me.state !== "down" ? A.overdrive : A.block;
    if (me.state === "attack" && !me.contact) return A.idle;
    const guess = Array.from(softmax(this.model.net.forward(observe(w, 1 - i)), actionMask(w.f[1 - i])));
    const prior = Array.from(softmax(this.pilot.forward(observe(w, i)), mask));
    let best = 0, bestValue = -Infinity;
    for (let a = 0; a < N_ACTIONS; a++) {
      if (!mask[a] || (prior[a] < 0.02 && a !== A.block)) continue;
      let v = 0.02 * prior[a];
      for (let s = 0; s < this.samples; s++) v += this.imagine(w, i, a) / this.samples;
      if (v > bestValue) { bestValue = v; best = a; }
    }
    this.insight = { ...this.insight, values: guess, note: "answer: " + ACTIONS[best] };
    return best;
  }
}

// Bends a mind that picks tactics toward its owner's temper. The order is
// approach, light, heavy, block, retreat, grab, jump.
export function withTemper(policy, lean) {
  if (!policy.transitionRow) return policy; const row = policy.transitionRow.bind(policy);
  policy.transitionRow = (...a) => row(...a).map((v, k) => v * lean[k]); return policy;
}

// A sandbag for training mode.
export class DummyPolicy {
  constructor(action = A.idle) { this.action = action; this.insight = { kind: "rule", text: "holding still" }; }
  choose() { return this.action; }
}

// Runs a policy at the shared decision rate, with a human-like delay on what
// it sees of the opponent and an optional rate of fumbled choices.
export class Controller {
  constructor(policy, { delay = 10, slip = 0, seed = 7 } = {}) {
    this.policy = policy; this.delay = delay; this.slip = slip;
    this.rng = new RNG(seed); this.history = []; this.action = 0; this.start = -99; this.lastFrame = -1;
  }
  input(w, i) {
    const j = 1 - i;
    if (w.frame !== this.lastFrame) {
      this.lastFrame = w.frame;
      this.history.push({ f: { ...w.f[j] }, proj: w.proj.map((p) => ({ ...p })) });
      if (this.history.length > this.delay + 1) this.history.shift();
      if (w.frame - this.start >= DECISION) {
        const seen = cloneWorld(w), old = this.history[0];
        // It remembers what it saw `delay` frames ago and runs that forward in
        // its head, the way a player anticipates a swing already under way.
        const now = seen.f[j], guess = seen.f[j] = { ...old.f, x: now.x, y: now.y, vx: now.vx, vy: now.vy };
        const elapsed = this.history.length - 1, m = MOVES[guess.move];
        guess.t += elapsed;
        const over = guess.state === "attack" ? guess.t >= m.su + m.ac + m.rc
          : guess.dur > 0 && guess.t >= guess.dur;
        if (over && guess.state !== "dead") { guess.state = "free"; guess.move = ""; guess.t = 0; guess.dur = 0; }
        this.start = w.frame;
        this.action = this.policy.choose(seen, i);
        if (this.slip && this.rng.next() < this.slip) this.action = this.rng.pick([A.idle, A.forward, A.back, A.block]);
      }
    }
    return actionInput(this.action, w.frame - this.start, w.f[i], w.f[j]);
  }
}
