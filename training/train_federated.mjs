// Pre-trains the shared player model with real federated averaging (McMahan et
// al. 2017) over simulated clients, and measures it on clients held out of
// training. The live game continues from these weights.
//
//   node training/train_federated.mjs [clients] [rounds]
import { writeFileSync } from "node:fs";
import { makeWorld, step } from "../static/exodus/sim/world.js";
import { Controller } from "../static/exodus/ai/policies.js";
import { PlayerModel, Recorder, privatise } from "../static/exodus/ai/player_model.js";
import { encodeWeights } from "../static/exodus/ai/net.js";
import { RNG } from "../static/exodus/sim/rng.js";
import { PersonaPolicy, randomStats, scripted } from "./league.mjs";

const CLIENTS = Number(process.argv[2] || 160), ROUNDS = Number(process.argv[3] || 60), PER_ROUND = 24, HELD_OUT = 30;
const rng = new RNG(42), model = new PlayerModel();
model.net.init(rng, 0.1);

function play(client, fights) {
  const samples = [];
  for (let n = 0; n < fights; n++) {
    const w = makeWorld(randomStats(rng), randomStats(rng), { limit: 40 * 60 }), rec = new Recorder(0);
    const a = new Controller(client, { delay: 9 }), b = new Controller(scripted(rng), { delay: 9 });
    let guard = 0;
    while (!w.done && guard++ < 9000) { const x = a.input(w, 0), y = b.input(w, 1); rec.see(w, x); step(w, x, y); }
    samples.push(...rec.samples);
  }
  return samples;
}
const people = Array.from({ length: CLIENTS + HELD_OUT }, (_, k) => play(new PersonaPolicy(k * 97 + 5), 5));
const test = people.splice(CLIENTS).flat();
const counts = new Array(15).fill(0);
for (const s of test) counts[s.action]++;
console.log(`${people.flat().length} training windows, ${test.length} held out, always guessing the most common action scores ${(Math.max(...counts) / test.length).toFixed(3)}`);
const velocity = new Float32Array(model.net.count);
for (let r = 1; r <= ROUNDS; r++) {
  const before = Float32Array.from(model.net.w), sum = new Float32Array(before.length);
  for (let c = 0; c < PER_ROUND; c++) {
    const local = new PlayerModel(before);
    local.train(people[rng.int(CLIENTS)], { lr: 0.12, epochs: 2, seed: rng.int(1e9), anchor: before });
    const delta = privatise(before, local.net.w, rng, { clip: 3 });
    for (let k = 0; k < sum.length; k++) sum[k] += delta[k] / PER_ROUND;
  }
  for (let k = 0; k < sum.length; k++) { velocity[k] = 0.8 * velocity[k] + sum[k]; model.net.w[k] += velocity[k] * 0.8; }
  if (r % 10 === 0) { const s = model.score(test); console.log(`round ${r}  accuracy ${s.accuracy.toFixed(3)}  loss ${s.loss.toFixed(3)}`); }
}
writeFileSync(new URL("../static/exodus/models/chorus.json", import.meta.url), JSON.stringify({ sizes: model.net.sizes, round: 0, weights: encodeWeights(model.net.w) }));
