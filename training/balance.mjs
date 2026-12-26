// How winnable is the campaign? Simulated people with human-like delay and
// mistakes fight every guardian at every difficulty, using a plausible build.
//   node training/balance.mjs [fights] [difficulty] [guardian]
import { readFileSync } from "node:fs";
import { makeWorld, step } from "../static/exodus/sim/world.js";
import * as P from "../static/exodus/ai/policies.js";
import { MLP, decodeWeights } from "../static/exodus/ai/net.js";
import { PlayerModel, Recorder } from "../static/exodus/ai/player_model.js";
import { ENEMIES, enemyStats, softness } from "../static/exodus/story/enemies.js";
import { DIFFICULTY } from "../static/exodus/story/campaign.js";
import { START_FIT, fitStats } from "../static/exodus/story/modules.js";
import { PersonaPolicy } from "./league.mjs";

const load = (n) => JSON.parse(readFileSync(new URL(`../static/exodus/models/${n}.json`, import.meta.url)));
const r = load("revenant"), pilot = new MLP(r.sizes, decodeWeights(r.weights)), crowd = new PlayerModel(decodeWeights(load("chorus").weights));
const minds = { scout: () => new P.DeterministicPolicy(), sentinel: (s) => new P.MarkovPolicy(s), overseer: (s) => new P.AdaptivePolicy(s), arbiter: (s) => new P.RegretPolicy(s), revenant: (s) => new P.NeuralPolicy(pilot, s), echo: (s) => new P.EchoPolicy(crowd, pilot, s), chorus: (s) => new P.ChorusPolicy(crowd, pilot, s) };
const builds = [
  START_FIT, { ...START_FIT, high: ["lance", "emp"] }, { ...START_FIT, high: ["lance", "emp"], low: ["plating"] },
  { ...START_FIT, high: ["lance", "emp"], mid: ["extender"], low: ["plating"] }, { ...START_FIT, high: ["lance", "emp"], mid: ["extender"], low: ["plating", "servo"] },
  { ...START_FIT, high: ["lance", "emp"], mid: ["extender"], low: ["plating", "servo"] }, { ...START_FIT, high: ["lance", "emp"], mid: ["extender"], low: ["plating", "servo"] }];
const [count = 60, onlyD, onlyG] = process.argv.slice(2);
for (const [name, d] of Object.entries(DIFFICULTY)) {
  if (onlyD && onlyD !== name) continue;
  const row = [];
  Object.keys(minds).forEach((id, chapter) => {
    if (onlyG && onlyG !== id) return;
    let win = 0, time = 0;
    for (let k = 1; k <= count; k++) {
      const w = makeWorld(fitStats(builds[chapter]), enemyStats(id, d)); w.events = [];
      const me = new P.Controller(new PersonaPolicy(k * 13), { delay: 15, slip: 0.08, seed: k }), foe = new P.Controller(minds[id](k), { delay: d.delay, slip: Math.min(0.5, d.slip * softness(id)), seed: k + 500 }), rec = new Recorder(0);
      rec.onAction = (a) => foe.policy.watch?.(a);
      while (!w.done) { const i = me.input(w, 0); rec.see(w, i); step(w, i, foe.input(w, 1)); w.events.length = 0; }
      win += w.winner === 0; time += w.frame / 60;
    }
    row.push(`${id} ${(win / count).toFixed(2)} (${(time / count).toFixed(0)}s)`);
  });
  console.log(name.padEnd(11), row.join("  "));
}
