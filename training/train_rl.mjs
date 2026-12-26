// Proximal policy optimisation (Schulman et al. 2017), with no dependencies.
// A squad of bots shares one small network and learns from fights against
// stand-in players of many skills and habits. Each worker plays its own fights
// and computes its own gradients, which are averaged through shared memory.
//   node training/train_rl.mjs [minutes] [workers]
import { Worker, isMainThread, workerData, parentPort } from "node:worker_threads";
import { writeFileSync } from "node:fs";
import { MLP, softmax, encodeWeights } from "../static/exodus/sim/net.js";
import { MOVES, N_OBS, SIZES, observe } from "../static/exodus/sim/minds.js";
import { makeBot } from "../static/exodus/sim/foes.js";
import { basePlayer } from "../static/exodus/sim/battle.js";
import { RNG } from "../static/exodus/sim/rng.js";
import { Person, start } from "./people.mjs";

const VF = [N_OBS, 48, 32, 1], A = MOVES.length, ENVS = 16, N = 3072, EPOCHS = 3, BATCH = 384, GAMMA = 0.96, LAMBDA = 0.94, CLIP = 0.2;
const OUT = new URL("../static/exodus/models/bot.json", import.meta.url);

if (isMainThread) {
  const minutes = Number(process.argv[2] || 8), workers = Number(process.argv[3] || 4), np = new MLP(SIZES).count, n = np + new MLP(VF).count;
  const shared = { w: new SharedArrayBuffer(n * 4), g: new SharedArrayBuffer(n * 4 * workers), sync: new SharedArrayBuffer(16) }, w = new Float32Array(shared.w), rng = new RNG(5);
  w.set(new MLP(SIZES).init(rng, 0.05).w); w.set(new MLP(VF).init(rng, 0.1).w, np); const end = Date.now() + minutes * 60000;
  for (let id = 0; id < workers; id++) { const k = new Worker(new URL(import.meta.url), { workerData: { id, workers, shared, end, minutes } }); k.on("message", (m) => { console.log(m.log); writeFileSync(OUT, JSON.stringify({ sizes: SIZES, decisions: m.steps, weights: encodeWeights(w.slice(0, np)) })); }); k.on("error", (e) => { console.error(e); process.exit(1); }); }
} else {
  const { id, workers, shared, end, minutes } = workerData, np = new MLP(SIZES).count, n = np + new MLP(VF).count, w = new Float32Array(shared.w), G = new Float32Array(shared.g), sync = new Int32Array(shared.sync);
  const pi = new MLP(SIZES, w.subarray(0, np)), vf = new MLP(VF, w.subarray(np)), g = G.subarray(id * n, (id + 1) * n), rng = new RNG(1000 + id * 77), p = new Float32Array(A), go = new Float32Array(A);
  const barrier = () => { const turn = Atomics.load(sync, 1); if (Atomics.add(sync, 0, 1) === workers - 1) { Atomics.store(sync, 0, 0); Atomics.add(sync, 1, 1); Atomics.notify(sync, 1); } else while (Atomics.load(sync, 1) === turn) Atomics.wait(sync, 1, turn); };
  let data = [], score = [0, 0, 0];
  const open = (e) => {
    const level = rng.int(7), squad = Array.from({ length: 1 + rng.int(4) }, () => ({ ...makeBot(rng.int(1e9), level), mind: "learned" }));
    const b = e.b = start(squad, rng.int(1e9), { stats: { ...basePlayer(), damage: 10 * (1 + level * 0.2) } }); e.who = new Person(rng.int(1e9), rng.range(0.2, 1));
    b.decide = (f, s, ok) => { // close the last decision of this bot and open the next
      const ob = observe(b, f, s), v = vf.forward(ob)[0]; softmax(pi.forward(ob), ok, p); const a = rng.weighted(p), row = { ob, ok, a, lp: Math.log(p[a] + 1e-9), v, r: 0, next: null, end: false };
      if (f.row) f.row.next = row; f.row = row; data.push(row); return a; };
  };
  const envs = Array.from({ length: ENVS }, () => { const e = {}; open(e); return e; });
  const play = (e) => {
    const b = e.b; b.step(e.who.act(b));
    for (const v of b.events) {
      if (v.type === "hurt") { const f = v.by?.by || (v.by?.team === 1 && v.by.id ? v.by : null); score[0] += v.dmg; if (f?.row) f.row.r += v.dmg / 12; for (const o of b.foes) if (o.row && o !== f) o.row.r += v.dmg / 60; }
      else if (v.type === "hit" && v.who.row) v.who.row.r -= v.dmg / v.who.maxHp * 1.1; else if (v.type === "kill" && v.who.row) { v.who.row.r -= 0.6; v.who.row.end = true; } else if (v.type === "down") for (const o of b.foes) if (o.row) { o.row.r += 2; o.row.end = true; }
    }
    b.events.length = 0; score[1] += 1 / 60; if (b.player.dead || !b.foes.length || b.t > 60) { score[2]++; open(e); }
  };
  const m1 = new Float32Array(n), m2 = new Float32Array(n); let adam = 0, it = 0, steps = 0; const begun = Date.now();
  while (true) {
    if (id === 0) Atomics.store(sync, 2, Date.now() > end ? 1 : 0); barrier(); if (Atomics.load(sync, 2)) break; const progress = Math.min(1, (Date.now() - begun) / (minutes * 60000));
    data = data.filter((r) => !r.next && !r.end); while (data.length < N + 400) for (const e of envs) play(e);
    // Advantages, worked back along each bot's own chain of decisions.
    const rows = data.filter((r) => r.next || r.end); for (let k = rows.length - 1; k >= 0; k--) { const r = rows[k], q = r.end ? null : r.next, d = r.r + (q ? GAMMA * q.v : 0) - r.v; r.adv = d + (q && q.adv !== undefined ? GAMMA * LAMBDA * q.adv : 0); r.ret = r.adv + r.v; }
    const batch = rows.slice(0, N); steps += batch.length * workers; let mean = 0, sd = 0; for (const r of batch) mean += r.adv / batch.length; for (const r of batch) sd += (r.adv - mean) ** 2 / batch.length; sd = Math.sqrt(sd) + 1e-6;
    const lr = 7e-4 * (1 - 0.85 * progress), entropy = 0.014 * (1 - 0.6 * progress); let ent = 0, count = 0, size = 0;
    for (let epoch = 0; epoch < EPOCHS; epoch++) {
      for (let k = batch.length - 1; k > 0; k--) { const j = rng.int(k + 1); [batch[k], batch[j]] = [batch[j], batch[k]]; }
      for (let at = 0; at < N; at += BATCH) {
        g.fill(0); const gp = g.subarray(0, np), gv = g.subarray(np), part = batch.slice(at, at + BATCH); size = Math.max(1, part.length);
        for (const r of part) {
          softmax(pi.forward(r.ob), r.ok, p); const adv = (r.adv - mean) / sd, ratio = Math.exp(Math.log(p[r.a] + 1e-9) - r.lp), clipped = (adv > 0 && ratio > 1 + CLIP) || (adv < 0 && ratio < 1 - CLIP); let H = 0; for (let j = 0; j < A; j++) if (p[j] > 0) H -= p[j] * Math.log(p[j]);
          for (let j = 0; j < A; j++) go[j] = (r.ok[j] ? (clipped ? 0 : -adv * ratio * ((j === r.a) - p[j])) + entropy * p[j] * (p[j] > 0 ? Math.log(p[j]) + H : 0) : 0) / size;
          pi.backward(go, gp); const v = vf.forward(r.ob)[0]; vf.backward([Math.max(-1, Math.min(1, v - r.ret)) / size], gv); ent += H; count++;
        }
        barrier();
        if (id === 0) { adam++; for (const [lo, hi] of [[0, np], [np, n]]) { let norm = 0; for (let k = lo; k < hi; k++) { let s = 0; for (let q = 0; q < workers; q++) s += G[q * n + k]; s /= workers; G[k] = s; norm += s * s; } const scale = Math.min(1, 0.6 / (Math.sqrt(norm) + 1e-8)), c1 = 1 - 0.9 ** adam, c2 = 1 - 0.999 ** adam; for (let k = lo; k < hi; k++) { const s = G[k] * scale; m1[k] = 0.9 * m1[k] + 0.1 * s; m2[k] = 0.999 * m2[k] + 0.001 * s * s; w[k] -= lr * (m1[k] / c1) / (Math.sqrt(m2[k] / c2) + 1e-6); } } }
        barrier();
      }
    }
    for (const r of rows) r.used = true; it++;
    if (id === 0 && it % 20 === 0) { parentPort.postMessage({ steps, log: `${((Date.now() - begun) / 60000).toFixed(1)} min  ${(steps / 1e6).toFixed(2)}M decisions  hurt a second ${(score[0] / score[1]).toFixed(2)}  entropy ${(ent / count).toFixed(2)}` }); score = [0, 0, 0]; }
  }
  if (id === 0) parentPort.postMessage({ steps, log: "done" });
}
