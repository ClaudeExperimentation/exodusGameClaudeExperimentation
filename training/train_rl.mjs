// Proximal policy optimisation (Schulman et al. 2017) with a self-play league
// (in the spirit of AlphaStar, Vinyals et al. 2019). It has no dependencies.
// Each worker plays its own fights and computes its own gradients, which are
// then averaged through shared memory.
//
//   node training/train_rl.mjs [minutes] [workers]
import { Worker, isMainThread, workerData, parentPort } from "node:worker_threads";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { makeWorld, step, healthFraction } from "../static/exodus/sim/world.js";
import { MLP, softmax, encodeWeights, decodeWeights } from "../static/exodus/ai/net.js";
import { observe, N_OBS } from "../static/exodus/ai/observe.js";
import { N_ACTIONS, DECISION, actionInput, actionMask } from "../static/exodus/ai/actions.js";
import { Controller, NeuralPolicy } from "../static/exodus/ai/policies.js";
import { RNG } from "../static/exodus/sim/rng.js";
import { randomStats, scripted } from "./league.mjs";

const PI = [N_OBS, 64, 48, N_ACTIONS], VF = [N_OBS, 64, 48, 1];
const ENVS = 24, STEPS = 96, EPOCHS = 3, BATCH = 384, GAMMA = 0.985, LAMBDA = 0.95, CLIP = 0.2, SNAPSHOTS = 12;
const OUT = new URL("../static/exodus/models/revenant.json", import.meta.url);

if (isMainThread) {
  const minutes = Number(process.argv[2] || 10), workers = Number(process.argv[3] || 4);
  const np = new MLP(PI).count, nv = new MLP(VF).count, n = np + nv;
  const shared = {
    w: new SharedArrayBuffer(n * 4), g: new SharedArrayBuffer(n * 4 * workers),
    pool: new SharedArrayBuffer(np * 4 * SNAPSHOTS), sync: new SharedArrayBuffer(16), stats: new SharedArrayBuffer(8 * 8 * workers)
  };
  const w = new Float32Array(shared.w), rng = new RNG(5);
  w.set(new MLP(PI).init(rng, 0.05).w); w.set(new MLP(VF).init(rng, 0.1).w, np);
  if (process.argv[4] === "resume" && existsSync(OUT)) w.set(decodeWeights(JSON.parse(readFileSync(OUT)).weights));
  const pool = new Float32Array(shared.pool);
  for (let k = 0; k < SNAPSHOTS; k++) pool.set(w.subarray(0, np), k * np);
  const start = Date.now();
  for (let id = 0; id < workers; id++) {
    const worker = new Worker(new URL(import.meta.url), { workerData: { id, workers, shared, end: start + minutes * 60000, minutes } });
    worker.on("message", (m) => {
      if (m.log) console.log(m.log);
      if (m.save) writeFileSync(OUT, JSON.stringify({ sizes: PI, steps: m.steps, weights: encodeWeights(w.slice(0, np)) }));
    });
    worker.on("error", (e) => { console.error(e); process.exit(1); });
  }
} else {
  const { id, workers, shared, end, minutes } = workerData, np = new MLP(PI).count, nv = new MLP(VF).count, n = np + nv;
  const w = new Float32Array(shared.w), G = new Float32Array(shared.g), pool = new Float32Array(shared.pool);
  const sync = new Int32Array(shared.sync), stats = new Float64Array(shared.stats);
  const pi = new MLP(PI, w.subarray(0, np)), vf = new MLP(VF, w.subarray(np)), g = G.subarray(id * n, (id + 1) * n);
  const rng = new RNG(1000 + id * 77);
  const barrier = () => {
    const turn = Atomics.load(sync, 1);
    if (Atomics.add(sync, 0, 1) === workers - 1) { Atomics.store(sync, 0, 0); Atomics.add(sync, 1, 1); Atomics.notify(sync, 1); }
    else while (Atomics.load(sync, 1) === turn) Atomics.wait(sync, 1, turn);
  };

  // The learner sees the same delayed view the finished enemy will.
  class Learner { constructor() { this.next = 0; this.seen = null; } choose(world) { this.seen = world; return 0; } }
  const envs = Array.from({ length: ENVS }, () => ({}));
  const totals = { self: [0, 0], past: [0, 0], script: [0, 0] };
  function reset(e) {
    e.w = makeWorld(randomStats(rng), randomStats(rng), { limit: 45 * 60, gravity: rng.range(18, 28) });
    const gap = rng.range(1.5, 6), mid = rng.range(-4, 4);
    e.w.f[0].x = mid - gap / 2; e.w.f[1].x = mid + gap / 2;
    for (const f of e.w.f) { f.over = rng.next() < 0.3 ? rng.range(0, 100) : 0; f.cap = rng.range(40, 100); }
    e.eye = new Learner(); e.me = new Controller(e.eye, { delay: 8 + rng.int(4) });
    const k = rng.next();
    e.kind = k < 0.35 ? "self" : k < 0.6 ? "past" : "script";
    const slot = rng.int(SNAPSHOTS);
    const policy = e.kind === "self" ? new NeuralPolicy(new MLP(PI, w.subarray(0, np)), rng.int(1e9))
      : e.kind === "past" ? new NeuralPolicy(new MLP(PI, pool.slice(slot * np, (slot + 1) * np)), rng.int(1e9)) : scripted(rng);
    e.op = new Controller(policy, { delay: 8 + rng.int(4), seed: rng.int(1e9) });
    e.hp = 0;
    look(e);
  }
  // Advance until the learner's controller asks for a decision.
  function look(e) {
    e.me.start = -99;
    if (e.me.lastFrame === e.w.frame) e.me.lastFrame = -1;
    e.me.input(e.w, 0);
    e.obs = observe(e.eye.seen, 0); e.mask = actionMask(e.eye.seen.f[0]).slice();
  }
  const diff = (world) => healthFraction(world.f[0]) - healthFraction(world.f[1]);
  function act(e, action) {
    e.me.action = action;
    const from = e.w.frame;
    let guard = 0;
    while (!e.w.done && e.w.frame - from < DECISION && guard++ < 60) {
      const f = e.w.f[0];
      // Remember this frame without deciding. Hitstop repeats are ignored.
      if (e.w.frame !== e.me.lastFrame) { e.me.start = e.w.frame; e.me.input(e.w, 0); e.me.start = from; }
      step(e.w, actionInput(action, e.w.frame - from, f, e.w.f[1]), e.op.input(e.w, 1));
    }
    const hp = diff(e.w);
    let r = (hp - e.hp) * 2 - 0.0006;
    e.hp = hp;
    if (e.w.done) {
      r += e.w.winner === 0 ? 1 : e.w.winner === 1 ? -1 : 0;
      totals[e.kind][0] += e.w.winner === 0 ? 1 : e.w.winner < 0 ? 0.5 : 0; totals[e.kind][1]++;
    }
    return r;
  }
  envs.forEach(reset);

  const N = ENVS * STEPS, OB = new Float32Array(N * N_OBS), MK = new Uint8Array(N * N_ACTIONS), AC = new Uint8Array(N);
  const LP = new Float32Array(N), RW = new Float32Array(N), VL = new Float32Array(N + ENVS), DN = new Uint8Array(N), AD = new Float32Array(N), RT = new Float32Array(N);
  const m1 = new Float32Array(n), m2 = new Float32Array(n), p = new Float32Array(N_ACTIONS), go = new Float32Array(N_ACTIONS), order = Array.from({ length: N }, (_, k) => k);
  let adam = 0, iteration = 0, steps = 0;
  const begun = Date.now();
  while (true) {
    if (id === 0) Atomics.store(sync, 2, Date.now() > end ? 1 : 0);
    barrier();
    if (Atomics.load(sync, 2)) break;
    const progress = Math.min(1, (Date.now() - begun) / (minutes * 60000));
    for (let t = 0; t < STEPS; t++) for (let e = 0; e < ENVS; e++) {
      const env = envs[e], k = t * ENVS + e;
      OB.set(env.obs, k * N_OBS); MK.set(env.mask, k * N_ACTIONS);
      softmax(pi.forward(env.obs), env.mask, p);
      const a = rng.weighted(p);
      AC[k] = a; LP[k] = Math.log(p[a]); VL[k] = vf.forward(env.obs)[0];
      RW[k] = act(env, a); DN[k] = env.w.done ? 1 : 0;
      if (DN[k]) reset(env); else look(env);
    }
    for (let e = 0; e < ENVS; e++) {
      VL[N + e] = vf.forward(envs[e].obs)[0];
      let last = 0;
      for (let t = STEPS - 1; t >= 0; t--) {
        const k = t * ENVS + e, live = 1 - DN[k];
        const delta = RW[k] + GAMMA * VL[k + ENVS] * live - VL[k];
        AD[k] = last = delta + GAMMA * LAMBDA * live * last;
        RT[k] = AD[k] + VL[k];
      }
    }
    steps += N * workers;
    let mean = 0, sd = 0;
    for (const x of AD) mean += x / N;
    for (const x of AD) sd += (x - mean) ** 2 / N;
    sd = Math.sqrt(sd) + 1e-6;
    const lr = 6e-4 * (1 - 0.85 * progress), entropy = 0.012 * (1 - 0.7 * progress);
    let ent = 0, count = 0;
    for (let epoch = 0; epoch < EPOCHS; epoch++) {
      for (let k = N - 1; k > 0; k--) { const j = rng.int(k + 1); [order[k], order[j]] = [order[j], order[k]]; }
      for (let b = 0; b < N; b += BATCH) {
        g.fill(0);
        const gp = g.subarray(0, np), gv = g.subarray(np), size = Math.min(BATCH, N - b);
        for (let q = b; q < b + size; q++) {
          const k = order[q], ob = OB.subarray(k * N_OBS, (k + 1) * N_OBS), mk = MK.subarray(k * N_ACTIONS, (k + 1) * N_ACTIONS), a = AC[k];
          softmax(pi.forward(ob), mk, p);
          const adv = (AD[k] - mean) / sd, ratio = Math.exp(Math.log(p[a] + 1e-9) - LP[k]);
          const clipped = (adv > 0 && ratio > 1 + CLIP) || (adv < 0 && ratio < 1 - CLIP);
          let H = 0;
          for (let j = 0; j < N_ACTIONS; j++) if (p[j] > 0) H -= p[j] * Math.log(p[j]);
          for (let j = 0; j < N_ACTIONS; j++) {
            go[j] = mk[j] ? (clipped ? 0 : -adv * ratio * ((j === a) - p[j])) + entropy * p[j] * (p[j] > 0 ? Math.log(p[j]) + H : 0) : 0;
            go[j] /= size;
          }
          pi.backward(go, gp);
          const v = vf.forward(ob)[0];
          vf.backward([Math.max(-1, Math.min(1, v - RT[k])) / size], gv);
          ent += H; count++;
        }
        barrier();
        if (id === 0) {
          const parts = [[0, np], [np, n]];
          adam++;
          for (const [lo, hi] of parts) {
            let norm = 0;
            for (let k = lo; k < hi; k++) { let s = 0; for (let q = 0; q < workers; q++) s += G[q * n + k]; s /= workers; G[k] = s; norm += s * s; }
            const scale = Math.min(1, 0.7 / (Math.sqrt(norm) + 1e-8)), c1 = 1 - 0.9 ** adam, c2 = 1 - 0.999 ** adam;
            for (let k = lo; k < hi; k++) {
              const s = G[k] * scale;
              m1[k] = 0.9 * m1[k] + 0.1 * s; m2[k] = 0.999 * m2[k] + 0.001 * s * s;
              w[k] -= lr * (m1[k] / c1) / (Math.sqrt(m2[k] / c2) + 1e-6);
            }
          }
        }
        barrier();
      }
    }
    iteration++;
    if (id === 0 && iteration % 25 === 0) pool.set(w.subarray(0, np), (iteration / 25 % SNAPSHOTS) * np);
    if (iteration % 40 === 0) {
      ["self", "past", "script"].forEach((k, j) => { stats[id * 8 + j * 2] = totals[k][0]; stats[id * 8 + j * 2 + 1] = totals[k][1]; totals[k] = [0, 0]; });
      barrier();
      if (id === 0) {
        const rate = [0, 1, 2].map((j) => { let a = 0, b = 0; for (let q = 0; q < workers; q++) { a += stats[q * 8 + j * 2]; b += stats[q * 8 + j * 2 + 1]; } return (a / b).toFixed(2); });
        parentPort.postMessage({ save: true, steps, log: `${((Date.now() - begun) / 60000).toFixed(1)} min  ${(steps / 1e6).toFixed(2)}M decisions  win: self ${rate[0]} past ${rate[1]} scripted ${rate[2]}  entropy ${(ent / count).toFixed(2)}` });
      }
    }
  }
  if (id === 0) parentPort.postMessage({ save: true, steps, log: `done, ${(steps / 1e6).toFixed(2)}M decisions` });
}
