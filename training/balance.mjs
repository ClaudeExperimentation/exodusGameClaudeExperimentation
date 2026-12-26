// How winnable is the campaign? Simulated people with human-like delay and
// mistakes fight every guardian at every difficulty, using a plausible build.
// A guardian gets a fresh body for every fight, as it would for every journey.
//   node training/balance.mjs [fights] [difficulty] [guardian]
//   node training/balance.mjs [fights] [difficulty] wild     generated foes by danger
import { readFileSync } from "node:fs";
import { makeWorld, step } from "../static/exodus/sim/world.js";
import * as P from "../static/exodus/ai/policies.js";
import { MLP, decodeWeights } from "../static/exodus/ai/net.js";
import { PlayerModel, Recorder } from "../static/exodus/ai/player_model.js";
import { softness } from "../static/exodus/story/enemies.js";
import { DIFFICULTY } from "../static/exodus/story/campaign.js";
import { makeFoe, makeGuardian } from "../static/exodus/story/foes.js";
import { START_FIT, fitStats } from "../static/exodus/story/modules.js";
import { PersonaPolicy } from "./league.mjs";

const load = (n) => JSON.parse(readFileSync(new URL(`../static/exodus/models/${n}.json`, import.meta.url)));
const r = load("revenant"), pilot = new MLP(r.sizes, decodeWeights(r.weights)), crowd = new PlayerModel(decodeWeights(load("chorus").weights));
const minds = { scout: () => new P.DeterministicPolicy(), sentinel: (s) => new P.MarkovPolicy(s), overseer: (s) => new P.AdaptivePolicy(s), arbiter: (s) => new P.RegretPolicy(s), revenant: (s) => new P.NeuralPolicy(pilot, s), echo: (s) => new P.EchoPolicy(crowd, pilot, s), chorus: (s) => new P.ChorusPolicy(crowd, pilot, s) };
const builds = [
  START_FIT, { ...START_FIT, high: ["lance", "emp"] }, { ...START_FIT, high: ["lance", "emp"], low: ["plating"] },
  { ...START_FIT, high: ["lance", "emp"], mid: ["extender"], low: ["plating"] }, { ...START_FIT, high: ["lance", "emp"], mid: ["extender"], low: ["plating", "servo"] },
  { ...START_FIT, high: ["lance", "emp"], mid: ["extender"], low: ["plating", "servo"] }, { ...START_FIT, high: ["lance", "emp"], mid: ["extender"], low: ["plating", "servo"] }];
const wild = { rules: minds.scout, dice: minds.sentinel, memory: minds.overseer, judge: minds.arbiter, learned: minds.revenant };
const [count = 60, onlyD, onlyG] = process.argv.slice(2);
function trial(foeAt, build) {
  let win = 0, time = 0; const by = {};
  for (let k = 1; k <= count; k++) {
    const [f, make, slip, d] = foeAt(k), w = makeWorld(fitStats(build), f.stats); w.events = [];
    const me = new P.Controller(new PersonaPolicy(k * 13), { delay: 15, slip: 0.08, seed: k }), foe = new P.Controller(P.withTemper(make(k), f.lean), { delay: d.delay, slip: Math.min(0.5, slip), seed: k + 500 }), rec = new Recorder(0); rec.onAction = (a) => foe.policy.watch?.(a);
    while (!w.done) { const i = me.input(w, 0); rec.see(w, i); step(w, i, foe.input(w, 1)); w.events.length = 0; }
    const won = w.winner === 0; win += won; time += w.frame / 60; for (const t of [f.mind, f.build, f.temper]) if (t) { (by[t] ||= [0, 0])[0] += won; by[t][1]++; }
  }
  return { text: `${(win / count).toFixed(2)} (${(time / count).toFixed(0)}s)`, by };
}
for (const [name, d] of Object.entries(DIFFICULTY)) {
  if (onlyD && onlyD !== name) continue; const row = [], all = {};
  if (onlyG === "wild") for (let level = 0; level < 7; level++) { const t = trial((k) => { const f = makeFoe(k * 7919 + level, level, d); return [f, wild[f.mind], d.slip * f.ease, d]; }, builds[level]); row.push(`${level}: ${t.text}`); for (const q in t.by) { all[q] ||= [0, 0]; all[q][0] += t.by[q][0]; all[q][1] += t.by[q][1]; } }
  else Object.keys(minds).forEach((id, chapter) => { if (!onlyG || onlyG === id) row.push(`${id} ${trial((k) => [makeGuardian(id, k * 101, d), minds[id], d.slip * softness(id), d], builds[chapter]).text}`); });
  console.log(name.padEnd(11), row.join("  ")); if (onlyG === "wild") console.log("  ", Object.entries(all).map(([q, [a, b]]) => `${q} ${(a / b).toFixed(2)}`).join("  "));
}
