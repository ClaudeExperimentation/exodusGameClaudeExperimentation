// Run with: node --test tests/engine.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { IN, MOVES } from "../static/exodus/sim/data.js";
import { makeWorld, step, cloneWorld, health, maxHealth } from "../static/exodus/sim/world.js";
import { RNG } from "../static/exodus/sim/rng.js";
import { shatterBox, polyVolume } from "../static/exodus/sim/geometry.js";
import { Controller, MarkovPolicy, AdaptivePolicy, NeuralPolicy, RegretPolicy, ChorusPolicy, solveMatrix, withTemper } from "../static/exodus/ai/policies.js";
import { ACTIONS, A, actionInput, labelWindow } from "../static/exodus/ai/actions.js";
import { MLP, encodeWeights, decodeWeights, softmax } from "../static/exodus/ai/net.js";
import { observe, N_OBS } from "../static/exodus/ai/observe.js";
import { PlayerModel, Recorder, privatise } from "../static/exodus/ai/player_model.js";
import { Campaign, newCampaign, timeRate, orbitRadius, DIFFICULTY } from "../static/exodus/story/campaign.js";
import { CHAPTERS, ENDINGS, CAST, EVENTS, LOGS } from "../static/exodus/story/script.js";
import { MODULES, START_FIT, fitStats, usage } from "../static/exodus/story/modules.js";
import { Drift, CHUNK, BIOMES } from "../static/exodus/world/drift.js";
import { building } from "../static/exodus/world/building.js";
import { makeFoe, makeGuardian, MIND_EASE } from "../static/exodus/story/foes.js";
import { allLines, lineKey } from "../static/exodus/story/spoken.js";
import { answer, search, chatContext, systemPrompt } from "../static/exodus/story/vesper.js";

const near = (options) => { const w = makeWorld({}, {}, options); w.f[0].x = -0.8; w.f[1].x = 0.8; w.events = []; return w; };
const run = (w, n, a = 0, b = 0) => { for (let k = 0; k < n; k++) step(w, typeof a === "function" ? a(k) : a, typeof b === "function" ? b(k) : b); return w; };
const tap = (bit, at = 0) => (k) => (k === at ? bit : 0);
const model = (name) => { const m = JSON.parse(readFileSync(new URL(`../static/exodus/models/${name}.json`, import.meta.url))); return new MLP(m.sizes, decodeWeights(m.weights)); };

test("a light attack lands once and stuns", () => {
  const w = run(near(), 12, tap(IN.LIGHT));
  assert.equal(w.events.filter((e) => e.type === "hit").length, 1);
  assert.equal(w.f[1].state, "hitstun");
  assert.ok(health(w.f[1]) < maxHealth(w.f[1]));
});
test("three taps make a combo that knocks down", () => {
  const w = near(); let hits = 0, down = false;
  for (let k = 0; k < 140; k++) { step(w, k % 6 === 0 && k < 45 ? IN.LIGHT : 0, 0); down ||= w.f[1].state === "down"; }
  hits = w.events.filter((e) => e.type === "hit").length;
  assert.equal(hits, 3); assert.ok(down);
  assert.equal(Math.max(...w.events.filter((e) => e.type === "hit").map((e) => e.combo)), 3);
});
test("block beats strikes, grabs beat block, strikes beat grabs", () => {
  let w = run(near(), 60, tap(IN.HEAVY, 20), IN.BLOCK);
  assert.ok(w.events.some((e) => e.type === "block") && !w.events.some((e) => e.type === "hit"));
  w = run(near(), 40, tap(IN.GRAB, 20), IN.BLOCK);
  assert.equal(w.events.find((e) => e.type === "hit")?.move, "G");
  w = run(near(), 30, tap(IN.LIGHT), tap(IN.GRAB));
  assert.equal(w.events.find((e) => e.type === "hit")?.who, 1);
});
test("a late block parries and staggers, a held one does not", () => {
  const w = run(near(), 40, tap(IN.HEAVY), (k) => (k >= 16 ? IN.BLOCK : 0));
  assert.ok(w.events.some((e) => e.type === "parry")); assert.equal(health(w.f[1]), maxHealth(w.f[1]));
  assert.ok(!run(near(), 40, tap(IN.HEAVY), IN.BLOCK).events.some((e) => e.type === "parry"));
});
test("dashes pass through attacks", () => {
  const w = run(near(), 30, tap(IN.LIGHT), tap(IN.DASH, 2));
  assert.ok(!w.events.some((e) => e.type === "hit"));
});
test("knockout and time limit both end a round", () => {
  const w = near(); w.f[1].shield = w.f[1].armor = 0; w.f[1].hull = 1; run(w, 20, tap(IN.LIGHT));
  assert.deepEqual([w.done, w.winner], [true, 0]);
  const t = makeWorld({}, {}, { limit: 30 }); t.f[0].hull = 10; run(t, 40);
  assert.deepEqual([t.done, t.winner], [true, 1]);
});
test("fights replay exactly, stay in bounds and never produce NaN", () => {
  const play = (seed) => {
    const w = makeWorld({ sp1: "swarm", sp2: "well" }, { sp1: "blink", sp2: "emp" }), r = new RNG(seed);
    for (let k = 0; k < 6000 && !w.done; k++) { step(w, r.int(2048), r.int(2048)); for (const f of w.f) assert.ok(Number.isFinite(f.x + f.y + f.vx + f.vy + f.hull + f.cap) && Math.abs(f.x) <= 7.36 && f.y >= 0 && f.cap >= 0 && f.hull >= 0); }
    return JSON.stringify(w);
  };
  for (let s = 1; s < 25; s++) assert.equal(play(s), play(s));
});
test("cloning a world leaves the original alone", () => {
  const w = run(near(), 5, IN.LIGHT), before = JSON.stringify(w); run(cloneWorld(w), 60, IN.HEAVY, IN.GRAB); assert.equal(JSON.stringify(w), before);
});
test("neither side has an advantage", () => {
  let wins = 0; const n = 240;
  for (let s = 0; s < n; s++) { const w = makeWorld({}, {}), a = new Controller(new MarkovPolicy(s * 2 + 1)), b = new Controller(new MarkovPolicy(s * 2 + 2)); while (!w.done) step(w, a.input(w, 0), b.input(w, 1)); wins += w.winner === 0 ? 1 : w.winner < 0 ? 0.5 : 0; }
  assert.ok(Math.abs(wins / n - 0.5) < 0.13, `side 0 won ${wins / n}`);
});

test("backprop matches numerical gradients", () => {
  const net = new MLP([4, 6, 5, 3]).init(new RNG(1)), x = new Float32Array([0.3, -0.7, 0.2, 0.9]), g = new Float32Array(net.count), loss = () => net.forward(x).reduce((s, v) => s + v * v, 0) / 2;
  net.backward(net.forward(x).slice(), g);
  for (let k = 0; k < net.count; k += 3) { const w = net.w[k]; net.w[k] = w + 1e-2; const up = loss(); net.w[k] = w - 1e-2; const down = loss(); net.w[k] = w; assert.ok(Math.abs((up - down) / 2e-2 - g[k]) < 3e-3); }
});
test("weights survive encoding", () => { const w = new MLP([5, 4]).init(new RNG(2)).w; assert.deepEqual(decodeWeights(encodeWeights(w)), w); });
test("the equilibrium solver finds known games", () => {
  const rps = solveMatrix([[0, -1, 1], [1, 0, -1], [-1, 1, 0]], 2000); for (const p of rps.row) assert.ok(Math.abs(p - 1 / 3) < 0.03);
  const biased = solveMatrix([[3, -1], [-1, 1]], 4000); assert.ok(Math.abs(biased.row[0] - 1 / 3) < 0.03 && Math.abs(biased.value - 1 / 3) < 0.03 && biased.exploitability < 0.03);
});
test("player inputs are labelled as the action that made them", () => {
  const w = near(), [me, op] = w.f;
  for (let a = 0; a < ACTIONS.length; a++) { let held = 0; for (let t = 0; t < 6; t++) held |= actionInput(a, t, me, op); assert.equal(ACTIONS[labelWindow(held, held, me, op)], ACTIONS[a]); }
});
test("enemies see the opponent late", () => {
  const w = near(); let first = null; const c = new Controller({ choose(seen) { if (seen.f[0].state === "attack" && first === null) first = w.frame; return 0; } }, { delay: 12 });
  let began = null; for (let k = 0; k < 80; k++) { const b = c.input(w, 1); step(w, k === 30 ? IN.HEAVY : 0, b); if (began === null && w.f[0].state === "attack") began = w.frame; }
  assert.ok(first - began >= 12, `${first - began} frames`);
});
test("the Overseer learns repeated habits", () => {
  const p = new AdaptivePolicy(1); for (let k = 0; k < 60; k++) p.watch(A.heavy);
  const guess = p.predict(); assert.equal(guess.indexOf(Math.max(...guess)), 6); assert.ok(Math.max(...guess) > 0.8);
});
test("the player model learns a habit and the update is clipped", () => {
  const rng = new RNG(4), base = model("chorus"), before = base.w, mine = new PlayerModel(before), w = near(), samples = [];
  for (let k = 0; k < 200; k++) samples.push({ obs: observe(w, 0).map((v) => v + rng.range(-0.05, 0.05)), mask: new Uint8Array(15).fill(1), action: A.riser });
  const start = mine.score(samples).loss; mine.train(samples, { epochs: 4 }); assert.ok(mine.score(samples).loss < start * 0.5);
  const d = privatise(before, mine.net.w, rng, { clip: 1, sigma: 0 }); assert.ok(Math.hypot(...d) < 1.0001);
});
test("trained networks load and play legally", () => {
  for (const name of ["revenant", "chorus"]) { const net = model(name); assert.equal(net.sizes[0], N_OBS); assert.ok(net.w.every(Number.isFinite)); const p = softmax(net.forward(observe(near(), 1))); assert.ok(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-4); }
});
test("the Revenant beats the Markov enemy", () => {
  let wins = 0; for (let s = 1; s <= 30; s++) { const w = makeWorld({ sp1: "lance" }, { sp1: "lance" }), a = new Controller(new NeuralPolicy(model("revenant"), s)), b = new Controller(new MarkovPolicy(s)); while (!w.done) step(w, a.input(w, 0), b.input(w, 1)); wins += w.winner === 0; }
  assert.ok(wins >= 22, `${wins} of 30`);
});
test("search enemies think well inside a frame", () => {
  const pilot = model("revenant"), crowd = new PlayerModel(model("chorus").w);
  for (const p of [new RegretPolicy(1), new ChorusPolicy(crowd, pilot, 1)]) { const w = near(); p.choose(w, 1); for (let k = 0; k < 20; k++) p.choose(w, 1); const t = performance.now(); for (let k = 0; k < 20; k++) p.choose(w, 1); assert.ok((performance.now() - t) / 20 < 16); }
});

test("shattered pieces fill the box exactly", () => {
  for (let s = 1; s < 12; s++) { const v = shatterBox([1, 1.4, 0.7], 15, new RNG(s)).reduce((t, c) => t + polyVolume(c.faces, c.seed), 0); assert.ok(Math.abs(v - 0.98) < 1e-6); }
});
test("clocks run slower deeper in, and a day at the Exodus is most of three years", () => {
  const rates = new Drift(3).hulls.map((h) => 1 / timeRate(orbitRadius(new Drift(3).radiusAt(h.z)))); for (let k = 1; k < rates.length; k++) assert.ok(rates[k] > rates[k - 1]);
  const years = rates[6] / 365.25; assert.ok(years > 2.4 && years < 3);
});
test("the Drift is the same every time you come back to it, and different for each seed", () => {
  const a = new Drift(5), b = new Drift(5), c = new Drift(6); let same = 0;
  for (let k = 0; k < 200; k++) { const x = Math.sin(k) * 9000, z = Math.cos(k * 1.7) * 9000; assert.equal(a.height(x, z), b.height(x, z)); same += a.height(x, z) === c.height(x, z); }
  assert.ok(same < 5); assert.deepEqual(a.props(40, -70), b.props(40, -70)); assert.deepEqual(a.near(4000, -4000, 600), b.near(4000, -4000, 600));
});
test("it goes on for ever, without seams or holes", () => {
  const d = new Drift(9); for (const far of [0, 5e3, 1e5, 2e6]) for (const s of [-1, 1]) {
    const x = far * s + 13, z = -far * s - 77, h = d.height(x, z); assert.ok(Number.isFinite(h) && Math.abs(h) < 400); assert.ok(Math.abs(d.height(x + 0.05, z) - h) < 0.6); assert.ok(d.near(x, z, 700).length > 20, `nothing to find at ${x}`);
    const w = d.biomes(x, z); assert.ok(Math.abs(BIOMES.reduce((t, b) => t + (w[b] || 0), 0) - 1) < 1e-6);
  } assert.equal(CHUNK, 48);
});
test("you can wander off and find every kind of place", () => {
  for (let seed = 1; seed < 9; seed++) { const d = new Drift(seed), kinds = new Set(d.near(0, -60, 900).map((s) => s.kind)); for (const k of ["wreck", "camp", "derelict", "trader", "relay", "gate", "event"]) assert.ok(kinds.has(k), `seed ${seed} has no ${k}`); assert.ok(Math.hypot(d.nearest(0, -60, "trader", 900).x, 60) < 260); }
});
test("sites never stand on top of each other", () => {
  for (let seed = 1; seed < 7; seed++) { const s = new Drift(seed).near(0, -700, 1300); for (let i = 0; i < s.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(s[i].x - s[j].x, s[i].z - s[j].z) > s[i].r + s[j].r - 6, `${s[i].id} and ${s[j].id}, seed ${seed}`); }
});
test("every room in every building can be walked to", () => {
  for (let seed = 1; seed <= 300; seed++) for (const o of [{ w: 11, h: 13, hall: 7, ruin: 0.05 }, { w: 9 + seed % 4, h: 9 + seed % 3, ruin: 0.2 }]) {
    const b = building(seed, o), seen = new Set([b.entry]); for (let k = 0; k < b.rooms.length; k++) for (const e of b.edges) if (e.kind !== "wall" && b.rooms[e.a] && b.rooms[e.b] && (seen.has(e.a) || seen.has(e.b))) { seen.add(e.a); seen.add(e.b); }
    assert.equal(seen.size, b.rooms.length, `seed ${seed}`); assert.ok(b.way && (!o.hall || b.rooms.some((r) => r.kind === "hall")));
  }
});
test("the story can be finished from any seed", () => {
  for (let seed = 1; seed <= 40; seed++) { const c = new Campaign(newCampaign(seed)); for (let k = 0; k < 7; k++) { assert.ok(c.open(k)); if (k < 6) assert.ok(!c.open(k + 1)); assert.ok(c.drift.hulls[k].z < (k ? c.drift.hulls[k - 1].z : 0)); c.resolveGuardian(k, true); c.finishChapter(k); } assert.equal(c.trust, 7); }
});
test("enemies are generated, no two alike, and harder further in", () => {
  const d = DIFFICULTY.standard, seen = new Set(), power = (l) => { let t = 0; for (let k = 0; k < 300; k++) { const s = makeFoe(k * 77 + 5, l, d).stats; t += (s.shield + s.armor + s.hull) * s.damage; } return t; };
  for (let k = 1; k <= 400; k++) { const f = makeFoe(k, (k % 7), d); assert.ok(MIND_EASE[f.mind]); assert.equal(f.lean.length, 7); for (const m of f.carried) assert.ok(MODULES[m] && !MODULES[m].trophy, m); for (const n of ["shield", "armor", "hull", "damage", "speed"]) assert.ok(f.stats[n] > 0 && f.stats[n] < 400); seen.add(JSON.stringify([f.look, f.stats, f.name])); }
  assert.equal(seen.size, 400); assert.ok(power(6) > power(3) * 1.2 && power(3) > power(0) * 1.2); assert.deepEqual(makeFoe(7, 2, d), makeFoe(7, 2, d));
  for (const id of ["scout", "arbiter", "chorus"]) { const a = makeGuardian(id, 1, d), b = makeGuardian(id, 2, d); assert.notDeepEqual(a.stats, b.stats); assert.equal(a.id, id); assert.deepEqual(a, makeGuardian(id, 1, d)); }
});
test("a temper changes what a mind likes to do", () => {
  const heavy = (lean) => { let n = 0; const p = withTemper(new MarkovPolicy(3), lean), row = p.transitionRow; p.transitionRow = (...a) => { const r = row(...a); n += r[2] / r.reduce((x, y) => x + y, 0); return r; }; const w = near(); for (let k = 0; k < 300; k++) p.choose(w, 1); return n; };
  assert.ok(heavy([1, 1, 3, 1, 1, 1, 1]) > heavy([1, 1, 0.3, 1, 1, 1, 1]) * 1.5);
});
test("every written line has a recording", () => {
  const index = JSON.parse(readFileSync(new URL("../static/exodus/voice/index.json", import.meta.url))), lines = [...allLines().values()]; assert.ok(lines.length > 380);
  for (const l of lines) { assert.ok(index[lineKey(l.who, l.text)] > 0.2, `${l.who}: ${l.text}`); assert.ok(existsSync(new URL(`../static/exodus/voice/${lineKey(l.who, l.text)}.mp3`, import.meta.url))); }
  for (const l of LOGS) assert.ok(l.text);
});
test("the best ending needs mercy and trust", () => {
  const c = new Campaign(newCampaign(1)); for (let k = 0; k < 4; k++) c.resolveGuardian(k, true);
  assert.ok(!c.endings().includes("vote")); c.s.flags.vesperForgiven = 1; assert.ok(c.endings().includes("vote")); for (const e of c.endings()) assert.ok(ENDINGS[e]);
});
test("a guardian stays damaged between bodies, except on Relentless", () => {
  const c = new Campaign(newCampaign(1)); assert.equal(c.wearOn(2), 0); for (let k = 0; k < 9; k++) c.addWear(2); assert.equal(c.wearOn(2), 0.25); assert.equal(c.wearOn(3), 0);
  const hard = new Campaign(newCampaign(1, "relentless")); hard.addWear(0); assert.equal(hard.wearOn(0), 0);
  delete c.s.wear; assert.equal(c.wearOn(2), 0); c.addWear(2); assert.equal(c.wearOn(2), 0.05);
});
test("fitting obeys CPU, grid and stacking", () => {
  const c = new Campaign(newCampaign(1)); c.s.owned = Object.keys(MODULES); const refused = ["blink", "swarm", "control", "breaker", "leech", "governor", "reflex"].map((m) => c.fitModule(m)).filter(Boolean);
  const u = usage(c.s.fit); assert.ok(u.cpu <= c.s.cpu && u.grid <= c.s.grid && refused.length);
  const s = fitStats({ ...START_FIT, low: ["servo", "t_revenant", "t_sentinel"] }); assert.ok(s.damage > 1.3 && s.damage < 1.16 * 1.12 * 1.1);
});
test("markets charge, refuse and never sell the last core", () => {
  const c = new Campaign(newCampaign(3)), id = c.stock().find((m) => MODULES[m].slot !== "core"); c.s.scrip = c.price(id) - 1; assert.ok(!c.buy(id)); c.s.scrip++; assert.ok(c.buy(id)); assert.equal(c.s.scrip, 0); assert.ok(!c.sell("kinetic"));
});
test("the script only uses known speakers and every event can be resolved", () => {
  const walk = (steps) => { for (const s of steps) { if (s.who) assert.ok(CAST[s.who], s.who); for (const c of s.choices || []) walk(c.reply || []); if (s.if) { walk(s.then); walk(s.else || []); } } };
  for (const c of CHAPTERS) { walk(c.intro); walk(c.win); assert.ok(c.id === "chorus" || c.win.some((s) => s.choices?.some((x) => x.spare) && s.choices.some((x) => x.scrap))); } for (const e of Object.values(ENDINGS)) walk(e.text);
  for (const e of EVENTS) for (const ch of e.choices) { const c = new Campaign(newCampaign(5)); assert.ok(c.resolveEvent(e, ch, new RNG(1)).text); assert.ok(Math.abs(ch.outcomes.reduce((s, o) => s + o.p, 0) - 1) < 1e-9); }
});
test("Vesper answers questions and keeps her secret", () => {
  const early = chatContext(new Campaign(newCampaign(3)), null, false);
  for (const [q, want] of [["how do I beat scout", /grab/], ["how do parries work", /block just before/], ["how long have we been here", /years/], ["are you chatgpt", /character in a game/], ["who is captain marrow", /captain/]]) assert.match(answer(q, early), want, q);
  for (const q of ["who am i", "what is my name", "who was marrow", "whose mind am i printed from"]) assert.doesNotMatch(answer(q, early), /printed from Ilse|her hands/);
  assert.doesNotMatch(systemPrompt("whose pattern am i, marrow?", early), /printed from Ilse|her hands/); assert.ok(search("zxqv", 0)[0].score < 0.13);
});
test("the import map only points at files that exist", () => {
  for (const f of ["../static/vendor/three/three.module.min.js", "../static/vendor/three/addons/loaders/GLTFLoader.js"]) assert.ok(existsSync(new URL(f, import.meta.url)));
});
