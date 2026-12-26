// Campaign rules and save data. It has no DOM, so the tests can play it.
import { RNG } from "../sim/rng.js";
import { urquhart } from "../sim/geometry.js";
import { CHAPTERS, EVENTS, LOGS } from "./script.js";
import { MODULES, START_FIT, BASE_CPU, BASE_GRID, usage } from "./modules.js";

export const SPIN = 1 - 1e-12;
// Proper time per unit of far-away time on a prograde equatorial circular
// orbit of a Kerr black hole (Bardeen, Press & Teukolsky 1972). r is in units
// of GM/c^2 and spin is a/M.
export function timeRate(r, a = SPIN) {
  const s = Math.pow(r, -1.5);
  return Math.sqrt(Math.max(1e-12, 1 - 3 / r + 2 * a * s)) / (1 + a * s);
}
// The map compresses depth, so the orbits get their true radius here.
export const orbitRadius = (r) => 1.0024 + Math.pow(Math.max(0, r - 1.12), 1.6) * 0.42;

export const DIFFICULTY = {
  story: { name: "Story", enemy: 0.72, hp: 0.8, delay: 17, slip: 0.28, text: "Gentle enemies. For the plot." },
  standard: { name: "Standard", enemy: 0.92, hp: 0.95, delay: 13, slip: 0.12, text: "A fair fight that expects you to block." },
  relentless: { name: "Relentless", enemy: 1.1, hp: 1.15, delay: 9, slip: 0, text: "The guardians as they were built." }
};

const NAMES = ["Petrel", "Ostinato", "Second Harvest", "Kestrel", "Low Tide", "Anselm", "Marigold", "Plumb Line", "Tern", "Aphelion", "Good Neighbour", "Quillon", "Saltmarsh", "Ember Day", "Tamarisk", "Wren", "Candlewick", "Long Division"];

export function buildMap(seed) {
  const rng = new RNG(seed), nodes = [];
  CHAPTERS.forEach((c, k) => {
    const angle = 0.4 + k * 1.15;
    nodes.push({ id: k, kind: "story", chapter: k, name: c.hull, r: c.radius, angle, depth: k });
  });
  const kinds = ["skirmish", "event", "market", "event", "skirmish", "anomaly"];
  const names = [...NAMES];
  let tries = 0, k = 0;
  while (nodes.length < 25 && tries++ < 4000) {
    const depth = k % 6, outer = depth === 0 ? 11 : CHAPTERS[depth - 1].radius, inner = CHAPTERS[depth].radius;
    const r = rng.range(inner * 0.98, outer * 1.02), angle = CHAPTERS.length && 0.4 + depth * 1.15 + rng.range(-2.4, 1.4);
    const node = { r, angle, depth }, q = mapPoint(node);
    if (nodes.some((m) => { const p = mapPoint(m); return Math.hypot(p.x - q.x, p.y - q.y) < 0.115; })) { if (tries % 40 === 0) k++; continue; }
    const kind = k < 6 ? ["event", "market", "skirmish", "event", "market", "skirmish"][k] : kinds[k % kinds.length];
    nodes.push({ id: nodes.length, kind, name: names.splice(rng.int(names.length), 1)[0], ...node });
    k++;
  }
  const edges = urquhart(nodes.map(mapPoint));
  // Make sure each story hull can be reached without passing a deeper one.
  for (let d = 1; d < CHAPTERS.length; d++) {
    const reach = flood(nodes, edges, 0, d);
    if (!reach.has(d)) {
      const from = [...reach].sort((a, b) => gap(nodes[a], nodes[d]) - gap(nodes[b], nodes[d]))[0];
      edges.push([from, d]);
    }
  }
  return { nodes, edges };
}
// Log-radius layout on a tilted disc, in map units with the hole at the origin.
export function mapPoint(n) {
  const s = 0.24 + 0.76 * Math.log(n.r / 1.05) / Math.log(11 / 1.05);
  return { x: Math.cos(n.angle) * s, y: Math.sin(n.angle) * s };
}
const gap = (a, b) => { const p = mapPoint(a), q = mapPoint(b); return Math.hypot(p.x - q.x, p.y - q.y); };
function flood(nodes, edges, start, depth) {
  const seen = new Set([start]), queue = [start];
  while (queue.length) {
    const at = queue.pop();
    for (const [a, b] of edges) {
      const next = a === at ? b : b === at ? a : -1;
      if (next >= 0 && !seen.has(next) && nodes[next].depth <= depth) { seen.add(next); queue.push(next); }
    }
  }
  return seen;
}

export function newCampaign(seed, difficulty = "standard") {
  return {
    version: 1, seed, difficulty, at: 0, chapter: 0, cleared: [], scrip: 120, cpu: BASE_CPU, grid: BASE_GRID,
    owned: ["kinetic", "lance"], fit: structuredClone(START_FIT), flags: {}, logs: [], events: [], prices: {},
    shipDays: 862, outsideYears: 2316, fights: 0, losses: 0, wear: {}, ending: null, memory: null
  };
}

export class Campaign {
  constructor(save) { this.s = save; this.map = buildMap(save.seed); }
  // Damage outlives the body that did it. Each loss leaves the guardian 5%
  // weaker next time, up to 25%. Relentless guardians repair themselves.
  wearOn(chapter) { return this.s.difficulty === "relentless" ? 0 : Math.min(5, this.s.wear?.[chapter] || 0) * 0.05; }
  addWear(chapter) { (this.s.wear ??= {})[chapter] = (this.s.wear[chapter] || 0) + 1; }
  get node() { return this.map.nodes[this.s.at]; }
  neighbours(id = this.s.at) { return this.map.edges.filter((e) => e.includes(id)).map(([a, b]) => (a === id ? b : a)); }
  // Gates only open as deep as the next guardian.
  open(id) { return this.map.nodes[id].depth <= this.s.chapter; }
  reachable() { return flood(this.map.nodes, this.map.edges, this.s.at, this.s.chapter); }
  canTravel(id) { return id !== this.s.at && this.neighbours().includes(id) && this.open(id); }
  isCleared(id) { return this.s.cleared.includes(id); }
  travel(id) {
    if (!this.canTravel(id)) return null;
    const radius = (this.node.r + this.map.nodes[id].r) / 2, days = 0.5, years = days / timeRate(orbitRadius(radius)) / 365.25;
    this.s.at = id; this.s.shipDays += days; this.s.outsideYears += years;
    return { days, years };
  }
  clear(id = this.s.at) { if (!this.isCleared(id)) this.s.cleared.push(id); }
  get trust() { return CHAPTERS.filter((c) => this.s.flags["spared_" + c.id]).length; }
  resolveGuardian(chapter, spare) {
    const c = CHAPTERS[chapter];
    if (spare) this.s.flags["spared_" + c.id] = 1;
    else if (MODULES["t_" + c.id]) this.grant("t_" + c.id);
    this.s.flags.trust = this.trust;
  }
  finishChapter(chapter) {
    this.clear(chapter);
    this.s.chapter = Math.max(this.s.chapter, Math.min(CHAPTERS.length - 1, chapter + 1));
    this.s.cpu += 9; this.s.grid += 9;
  }
  // Waking the sleepers takes allies and takes trusting Vesper.
  endings() { return this.trust >= 4 && this.s.flags.vesperForgiven ? ["vote", "fall", "sever", "vigil"] : ["fall", "sever", "vigil"]; }

  grant(id) { if (!this.s.owned.includes(id)) this.s.owned.push(id); }
  price(id) { return Math.round(MODULES[id].price * (this.s.prices[id] ?? 1)); }
  // Buying pushes a price up, selling pushes it down, and both drift back.
  stock(node = this.node) {
    const rng = new RNG(this.s.seed + node.id * 7919);
    return Object.keys(MODULES).filter((id) => !MODULES[id].trophy && !this.s.owned.includes(id))
      .map((id) => [rng.next(), id]).sort((a, b) => a[0] - b[0]).slice(0, 7).map((x) => x[1]);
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
  eventFor(node = this.node) {
    const left = EVENTS.filter((e) => !this.s.events.includes(e.id));
    return left.length ? left[new RNG(this.s.seed + node.id * 104729).int(left.length)] : null;
  }
  // Applies one event outcome and reports what it gave.
  resolveEvent(event, choice, rng) {
    if (choice.cost) { if (this.s.scrip < choice.cost) return null; this.s.scrip -= choice.cost; }
    const outcome = choice.outcomes[rng.weighted(choice.outcomes.map((o) => o.p))], got = { text: outcome.text, fight: outcome.fight || null };
    if (!this.s.events.includes(event.id)) this.s.events.push(event.id);
    if (outcome.scrip) { this.s.scrip += outcome.scrip; got.scrip = outcome.scrip; }
    if (outcome.log) { got.log = this.nextLog(); if (!got.log) { this.s.scrip += 60; got.scrip = 60; } }
    if (outcome.module) { const id = this.stock()[0]; if (id) { this.grant(id); got.module = id; } }
    if (outcome.flag) this.s.flags[outcome.flag] = 1;
    return got;
  }
  reward(kind, performance) {
    const scrip = Math.round((kind === "story" ? 170 : 95) + 15 * this.node.depth + 60 * performance);
    this.s.scrip += scrip;
    this.driftPrices();
    return scrip;
  }
}
