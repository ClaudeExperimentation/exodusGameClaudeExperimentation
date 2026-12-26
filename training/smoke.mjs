// Throughput plus a round robin between the scripted minds.
import { makeWorld, step, healthFraction } from "../static/exodus/sim/world.js";
import * as P from "../static/exodus/ai/policies.js";
const make = { scout: () => new P.DeterministicPolicy(), sentinel: (s) => new P.MarkovPolicy(s), overseer: (s) => new P.AdaptivePolicy(s), arbiter: (s) => new P.RegretPolicy(s) };
const names = Object.keys(make), n = Number(process.argv[2] || 12);
for (const a of names) for (const b of names) {
  let win = 0, frames = 0, think = 0; const t0 = performance.now();
  for (let s = 0; s < n; s++) {
    const w = makeWorld({ sp1: "lance", sp2: "emp" }, { sp1: "swarm", sp2: "blink" });
    const x = new P.Controller(make[a](s + 1)), y = new P.Controller(make[b](s + 99));
    let g = 0; while (!w.done && g++ < 20000) step(w, x.input(w, 0), y.input(w, 1));
    if (g >= 20000) console.log("STUCK", a, b);
    win += w.winner === 0 ? 1 : w.winner < 0 ? 0.5 : 0; frames += w.frame;
  }
  console.log(a.padEnd(9), "vs", b.padEnd(9), "win", (win / n).toFixed(2), "sec/fight", (frames / n / 60).toFixed(1), "us/frame", ((performance.now() - t0) * 1000 / frames).toFixed(1));
}
