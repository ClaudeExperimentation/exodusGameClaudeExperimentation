// The rules of a journey and its save data. It has no DOM, so the tests can
// play it. The world itself comes from world/drift.js and is never saved.
import { RNG } from "../sim/rng.js";
import { CHAPTERS, EVENTS, LOGS } from "./script.js";
import { Drift } from "../world/drift.js";
import { MODULES, START_FIT, BASE_CPU, BASE_GRID, usage } from "./modules.js";

export const SPIN = 1 - 1e-12;
// Proper time per unit of far-away time on a prograde equatorial circular
// orbit of a Kerr black hole (Bardeen, Press & Teukolsky 1972). r is in units
// of GM/c^2 and spin is a/M.
export function timeRate(r, a = SPIN) {
  const s = Math.pow(r, -1.5);
  return Math.sqrt(Math.max(1e-12, 1 - 3 / r + 2 * a * s)) / (1 + a * s);
}
// The Drift compresses depth, so the orbits get their true radius here.
// Past the last hull they keep shrinking, and never quite reach the horizon.
export const orbitRadius = (r) => (r < 1.12 ? 1.0024 - (1.12 - r) * 0.06 : 1.0024 + Math.pow(r - 1.12, 1.6) * 0.42);

export const DIFFICULTY = {
  story: { name: "Story", enemy: 0.62, hp: 0.72, delay: 17, slip: 0.28, text: "Gentle enemies. For the plot." },
  standard: { name: "Standard", enemy: 0.82, hp: 0.9, delay: 13, slip: 0.14, text: "A fair fight that expects you to block." },
  relentless: { name: "Relentless", enemy: 1, hp: 1.05, delay: 9, slip: 0, text: "The guardians as they were built." }
};

export function newCampaign(seed, difficulty = "standard") {
  return {
    version: 3, seed, difficulty, chapter: 0, cleared: [], at: null, cradle: "hull0", home: 0, done: {}, seen: {}, hints: [], walked: 0, scrip: 120, cpu: BASE_CPU, grid: BASE_GRID,
    owned: ["kinetic", "lance"], fit: structuredClone(START_FIT), flags: {}, logs: [], events: [], prices: {},
    shipDays: 862, outsideYears: 2316, fights: 0, losses: 0, wear: {}, ending: null, memory: null
  };
}

export class Campaign {
  constructor(save) { this.s = save; this.drift = new Drift(save.seed); }
  // Damage outlives the body that did it. Each loss leaves the guardian 5%
  // weaker next time, up to 25%. Relentless guardians repair themselves.
  wearOn(chapter) { return this.s.difficulty === "relentless" ? 0 : Math.min(5, this.s.wear?.[chapter] || 0) * 0.05; }
  addWear(chapter) { (this.s.wear ??= {})[chapter] = (this.s.wear[chapter] || 0) + 1; }
  // Sites you have finished with stay finished. Everything else is rebuilt.
  isDone(id) { return !!this.s.done[id]; }
  finish(id) { this.s.done[id] = 1; }
  // A hull's doors open once the guardian before it has been dealt with.
  open(chapter) { return chapter <= this.s.chapter; }
  // Time passes as you walk. The deeper you are, the more of it passes outside.
  pass(seconds, z) { const days = seconds / 900, r = timeRate(orbitRadius(this.drift.radiusAt(z))); this.s.shipDays += days; this.s.outsideYears += days / r / 365.25; return 1 / r / 365.25; }
  get trust() { return CHAPTERS.filter((c) => this.s.flags["spared_" + c.id]).length; }
  resolveGuardian(chapter, spare) {
    const c = CHAPTERS[chapter];
    if (spare) this.s.flags["spared_" + c.id] = 1;
    else if (MODULES["t_" + c.id]) this.grant("t_" + c.id);
    this.s.flags.trust = this.trust;
  }
  finishChapter(chapter) {
    if (!this.s.cleared.includes(chapter)) this.s.cleared.push(chapter);
    this.s.chapter = Math.max(this.s.chapter, Math.min(CHAPTERS.length - 1, chapter + 1));
    this.s.cpu += 9; this.s.grid += 9;
  }
  // Waking the sleepers takes allies and takes trusting Vesper.
  endings() { return this.trust >= 4 && this.s.flags.vesperForgiven ? ["vote", "fall", "sever", "vigil"] : ["fall", "sever", "vigil"]; }

  grant(id) { if (!this.s.owned.includes(id)) this.s.owned.push(id); }
  price(id) { return Math.round(MODULES[id].price * (this.s.prices[id] ?? 1)); }
  // Buying pushes a price up, selling pushes it down, and both drift back.
  stock(seed = 1) {
    const rng = new RNG(this.s.seed + seed);
    return Object.keys(MODULES).filter((id) => !MODULES[id].trophy && !this.s.owned.includes(id))
      .map((id) => [rng.next(), id]).sort((a, b) => a[0] - b[0]).slice(0, 6).map((x) => x[1]);
  }
  buy(id) {
    const cost = this.price(id);
    if (MODULES[id].trophy || this.s.owned.includes(id) || cost > this.s.scrip) return false;
    this.s.scrip -= cost; this.grant(id);
    const slot = MODULES[id].slot;
    for (const other in MODULES) if (MODULES[other].slot === slot) this.s.prices[other] = Math.min(1.6, (this.s.prices[other] ?? 1) * 1.06);
    return true;
  }
  sell(id) {
    if (!this.s.owned.includes(id) || MODULES[id].trophy || MODULES[id].slot === "core" && this.s.owned.filter((o) => MODULES[o].slot === "core").length < 2) return false;
    this.unfit(id);
    this.s.owned = this.s.owned.filter((o) => o !== id);
    this.s.scrip += Math.round(this.price(id) * 0.6);
    this.s.prices[id] = Math.max(0.6, (this.s.prices[id] ?? 1) * 0.9);
    if (!this.s.fit.core[0]) this.s.fit.core[0] = this.s.owned.find((o) => MODULES[o].slot === "core");
    return true;
  }
  driftPrices() { for (const id in this.s.prices) this.s.prices[id] += (1 - this.s.prices[id]) * 0.25; }
  unfit(id) { for (const slot in this.s.fit) this.s.fit[slot] = this.s.fit[slot].map((x) => (x === id ? null : x)); }
  fitModule(id, index) {
    const slot = MODULES[id].slot, next = structuredClone(this.s.fit);
    if (!this.s.owned.includes(id)) return "You don't own that.";
    next[slot] = next[slot].map((x) => (x === id ? null : x));
    if (index === undefined) { index = next[slot].indexOf(null); if (index < 0) index = 0; }
    next[slot][index] = id;
    const u = usage(next);
    if (u.cpu > this.s.cpu) return `Not enough CPU. That needs ${u.cpu} of ${this.s.cpu}.`;
    if (u.grid > this.s.grid) return `Not enough power grid. That needs ${u.grid} of ${this.s.grid}.`;
    this.s.fit = next;
    return null;
  }
  nextLog() {
    const log = LOGS.find((l) => !this.s.logs.includes(l.id));
    if (log) this.s.logs.push(log.id);
    return log || null;
  }
  eventFor(seed = 1) {
    const left = EVENTS.filter((e) => !this.s.events.includes(e.id));
    return left.length ? left[new RNG(this.s.seed + seed).int(left.length)] : null;
  }
  // Applies one event outcome and reports what it gave.
  resolveEvent(event, choice, rng) {
    if (choice.cost) { if (this.s.scrip < choice.cost) return null; this.s.scrip -= choice.cost; }
    const outcome = choice.outcomes[rng.weighted(choice.outcomes.map((o) => o.p))], got = { text: outcome.text, fight: outcome.fight || null };
    if (!this.s.events.includes(event.id)) this.s.events.push(event.id);
    if (outcome.scrip) { this.s.scrip += outcome.scrip; got.scrip = outcome.scrip; }
    if (outcome.log) { got.log = this.nextLog(); if (!got.log) { this.s.scrip += 60; got.scrip = 60; } }
    if (outcome.module) { const id = this.stock(this.s.events.length)[0]; if (id) { this.grant(id); got.module = id; } }
    if (outcome.flag) this.s.flags[outcome.flag] = 1;
    return got;
  }
  reward(level, performance, guardian = false) {
    const scrip = Math.round((guardian ? 150 : 20) + 9 * level + (guardian ? 60 : 25) * performance);
    this.s.scrip += scrip; this.driftPrices(); return scrip;
  }
}
