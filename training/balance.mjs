// Are the fights fair? Stand-in players meet generated squads.
//   node training/balance.mjs [fights] [level]     and a win rate for each mind
import { readFileSync, existsSync } from "node:fs";
import { makePack } from "../static/exodus/sim/aliens.js";
import { Universe } from "../static/exodus/sim/universe.js";
import { makeSquad, makeBot, MINDS, WEAPONS } from "../static/exodus/sim/foes.js";
import { makeNet } from "../static/exodus/sim/minds.js";
import { decodeWeights } from "../static/exodus/sim/net.js";
import { basePlayer } from "../static/exodus/sim/battle.js";
import { boons, applyBoon } from "../static/exodus/sim/boons.js";
import { RNG } from "../static/exodus/sim/rng.js";
import { Person, start } from "./people.mjs";
const file = new URL("../static/exodus/models/bot.json", import.meta.url), net = makeNet(existsSync(file) ? decodeWeights(JSON.parse(readFileSync(file)).weights) : null);
export function fight(squad, seed, stats, skill, limit = 90) { const b = start(squad, seed, { net, stats }), p = new Person(seed * 7 + 1, skill); while (b.foes.length && !b.player.dead && b.t < limit) { b.step(p.act(b)); for (const e of b.events) if (e.type === "hurt") b.taken = (b.taken || 0) + e.dmg; b.events.length = 0; } return { win: !b.player.dead && !b.foes.length, t: b.t, hp: b.player.hp / b.player.maxHp, taken: b.taken || 0 }; }
const wild = new Universe(3).near([0, 0, 0], 2).map((x) => x.q).filter((q) => q.living), nest = (seed, level) => { const p = wild[seed % wild.length], was = p.level; p.level = level; const l = makePack(p, seed, { nest: true }); p.level = was; return l; };
const n = Number(process.argv[2] || 60), only = process.argv[3];
const gear = (level, seed) => { const s = basePlayer(), r = new RNG(seed); for (let k = 0; k < level * 2; k++) applyBoon(s, r.pick(boons)); return s; };
for (const level of only ? [Number(only)] : [0, 1, 2, 4, 6, 9]) { const row = []; for (const [name, ruin] of [["patrol", false], ["ruin", true], ["nest", 2]]) { let w = 0, t = 0, hp = 0; for (let k = 0; k < n; k++) { const f = fight(ruin === 2 ? nest(k * 991 + level, level) : makeSquad(k * 991 + level, level, { ruin }), k + 1, gear(level, k), 0.55); w += f.win; t += f.t; hp += f.hp; } row.push(`${name} win ${(w / n).toFixed(2)} ${(t / n).toFixed(0)}s hp ${(hp / n).toFixed(2)}`); } console.log("danger", level, row.join("   ")); }
if (!only) { const out = []; for (const mind of Object.keys(MINDS)) { let hurt = 0, w = 0; for (let k = 0; k < n; k++) { const f = fight([0, 1].map((q) => ({ ...makeBot(k * 31 + q * 7, 2), mind, part: "none" })), k + 3, basePlayer(), 0.55); hurt += f.taken / f.t; w += f.win; } out.push(`${mind} win ${(w / n).toFixed(2)} hurt ${(hurt / n).toFixed(2)}`); } console.log(out.join("  ")); const arms = []; for (const weapon in WEAPONS) { let hurt = 0; for (let k = 0; k < n; k++) { const f = fight([0, 1].map((q) => ({ ...makeBot(k * 31 + q * 7, 2), weapon, second: null })), k + 3, basePlayer(), 0.55); hurt += f.taken / f.t; } arms.push(`${weapon} ${(hurt / n).toFixed(2)}`); } console.log("damage a second, by weapon:", arms.join("  ")); }
