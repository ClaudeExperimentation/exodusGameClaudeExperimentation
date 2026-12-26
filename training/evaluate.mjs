// Round robin between the enemies, with an action and damage breakdown.
//   node training/evaluate.mjs <a> <b> [fights]
import { readFileSync } from "node:fs";
import { makeWorld, step } from "../static/exodus/sim/world.js";
import * as P from "../static/exodus/ai/policies.js";
import { ACTIONS } from "../static/exodus/ai/actions.js";
import { MLP, decodeWeights } from "../static/exodus/ai/net.js";
import { PlayerModel, Recorder } from "../static/exodus/ai/player_model.js";
import { RNG } from "../static/exodus/sim/rng.js";
import { PersonaPolicy, randomStats } from "./league.mjs";

const load = (n) => JSON.parse(readFileSync(new URL(`../static/exodus/models/${n}.json`, import.meta.url)));
let pilot = null, crowd = null;
try { const m = load("revenant"); pilot = new MLP(m.sizes, decodeWeights(m.weights)); } catch {}
try { crowd = new PlayerModel(decodeWeights(load("chorus").weights)); } catch {}
const make = {
  scout: () => new P.DeterministicPolicy(), sentinel: (s) => new P.MarkovPolicy(s), overseer: (s) => new P.AdaptivePolicy(s),
  arbiter: (s) => new P.RegretPolicy(s), revenant: (s) => new P.NeuralPolicy(pilot, s), echo: (s) => new P.EchoPolicy(crowd, pilot, s),
  chorus: (s) => new P.ChorusPolicy(crowd, pilot, s), persona: (s) => new PersonaPolicy(s)
};
const [a, b, count = 100] = process.argv.slice(2), rng = new RNG(3);
let win = 0, frames = 0; const acts = {}, dmg = {}, ends = {};
for (let k = 0; k < count; k++) {
  const w = makeWorld(randomStats(rng), randomStats(rng)); w.events = [];
  const x = new P.Controller(make[a](k + 1)), y = new P.Controller(make[b](k + 999)), seen = new Recorder(0);
  seen.onAction = (action) => { if (y.policy.watch) y.policy.watch(action); };
  const pick = x.policy.choose.bind(x.policy);
  x.policy.choose = (...z) => { const r = pick(...z); acts[ACTIONS[r]] = (acts[ACTIONS[r]] || 0) + 1; return r; };
  while (!w.done) { const i = x.input(w, 0); seen.see(w, i); step(w, i, y.input(w, 1)); }
  for (const e of w.events) if (e.type === "hit" && e.who === 1) dmg[e.move] = (dmg[e.move] || 0) + e.dmg; else if (e.type !== "hit") ends[e.type + (e.who ?? "")] = (ends[e.type + (e.who ?? "")] || 0) + 1;
  win += w.winner === 0 ? 1 : w.winner < 0 ? 0.5 : 0; frames += w.frame;
}
const share = (o) => { const t = Object.values(o).reduce((p, q) => p + q, 0); return Object.entries(o).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${(100 * v / t).toFixed(0)}%`).join(", "); };
console.log(`${a} vs ${b}: win ${(win / count).toFixed(2)}, ${(frames / count / 60).toFixed(1)} s per fight`);
if (process.argv[5]) console.log("  actions ", share(acts), "\n  damage  ", share(dmg), "\n  per fight", Object.entries(ends).map(([k, v]) => k + " " + (v / count).toFixed(1)).join(", "));
