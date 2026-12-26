// Interiors. A rectangle of four-metre cells is split into rooms again and
// again (binary space partitioning), then joined by doors along a random
// spanning tree with a few extra ones, so there is always a way through and
// usually more than one.
import { RNG } from "../sim/rng.js";
import { UNIT } from "./drift.js";

// What is behind each door is written over it, so picking one means something.
export const ROOMS = {
  galley: { sign: "GALLEY", hint: "Quiet. People left things here." }, workshop: { sign: "WORKSHOP", hint: "Machines worth taking apart." },
  cryo: { sign: "CRYO", hint: "Cold and empty. Mostly empty." }, armoury: { sign: "ARMOURY", hint: "Good parts. Locked until the yard is quiet." },
  chapel: { sign: "CHAPEL", hint: "Somebody was talking to somebody." }, court: { sign: "YARD", hint: "You can hear it pacing." }, hall: { sign: "", hint: "" }, entry: { sign: "", hint: "" }, cradle: { sign: "CRADLE", hint: "You can be printed here." }
};

export function building(seed, { w = 11, h = 11, hall = 0, ruin = 0.16 } = {}) {
  const r = new RNG(seed), rooms = [], open = [{ x: 0, z: 0, w, h }];
  if (hall) { open.length = 0; const side = Math.floor((w - hall) / 2); rooms.push({ x: side, z: 0, w: hall, h: hall, kind: "hall" }); if (side) open.push({ x: 0, z: 0, w: side, h: hall }, { x: side + hall, z: 0, w: w - side - hall, h: hall }); open.push({ x: 0, z: hall, w, h: h - hall }); }
  while (open.length) {
    const q = open.pop(), wide = q.w >= q.h, long = Math.max(q.w, q.h), keep = !hall && !rooms.some((o) => o.kind === "court") && q.w >= 5 && q.h >= 5 && q.w <= 7 && q.h <= 7;
    if (keep) { rooms.push({ ...q, kind: "court" }); continue; }
    if (long < 5 || (long < 6 && r.next() < 0.4)) { rooms.push({ ...q, kind: "" }); continue; }
    const cut = 2 + r.int(long - 3);
    if (wide) open.push({ ...q, w: cut }, { ...q, x: q.x + cut, w: q.w - cut }); else open.push({ ...q, h: cut }, { ...q, z: q.z + cut, h: q.h - cut });
  }
  const grid = Array.from({ length: h }, () => new Array(w).fill(-1)); rooms.forEach((o, k) => { for (let z = o.z; z < o.z + o.h; z++) for (let x = o.x; x < o.x + o.w; x++) grid[z][x] = k; });
  // The front faces +z, away from the Maw.
  const edges = [], pairs = new Map(), at = (x, z) => (z < 0 || x < 0 || z >= h || x >= w ? -1 : grid[z][x]);
  for (let z = 0; z <= h; z++) for (let x = 0; x <= w; x++) {
    if (z < h) { const a = at(x - 1, z), b = at(x, z); if (a !== b) { const e = { x, z: z + 0.5, vertical: true, a, b, kind: "wall" }; edges.push(e); if (a >= 0 && b >= 0) push(pairs, Math.min(a, b) + "-" + Math.max(a, b), e); } }
    if (x < w) { const a = at(x, z - 1), b = at(x, z); if (a !== b) { const e = { x: x + 0.5, z, vertical: false, a, b, kind: "wall" }; edges.push(e); if (a >= 0 && b >= 0) push(pairs, Math.min(a, b) + "-" + Math.max(a, b), e); } }
  }
  const root = rooms.map((_, k) => k), find = (k) => (root[k] === k ? k : (root[k] = find(root[k])));
  const order = [...pairs.entries()].map((p) => [r.next(), ...p]).sort((a, b) => a[0] - b[0]);
  for (const [, key, list] of order) { const [a, b] = key.split("-").map(Number), join = find(a) !== find(b); if (join || r.next() < 0.28) { r.pick(list).kind = "door"; if (join) root[find(a)] = find(b); } }
  const front = edges.filter((e) => !e.vertical && e.z === h), way = front[Math.floor(front.length / 2)]; way.kind = "arch"; const entry = way.a >= 0 ? way.a : way.b; if (!rooms[entry].kind) rooms[entry].kind = hall ? "cradle" : "entry";
  // Time has opened some of the outer walls.
  if (ruin) for (const e of edges) if (e.kind === "wall" && (e.a < 0 || e.b < 0) && r.next() < ruin) e.kind = "gap";
  const kinds = ["workshop", "galley", "armoury", "workshop", "cryo", "chapel"]; let k = r.int(6);
  for (const o of rooms) if (!o.kind) o.kind = kinds[k++ % 6];
  // Where to stand everything: metres from the building's middle.
  const X = (x) => (x - w / 2) * UNIT, Z = (z) => (z - h / 2) * UNIT;
  for (const o of rooms) Object.assign(o, { cx: X(o.x + o.w / 2), cz: Z(o.z + o.h / 2), mw: o.w * UNIT, mh: o.h * UNIT });
  for (const e of edges) { e.px = X(e.x); e.pz = Z(e.z); }
  return { w, h, rooms, edges, entry, way };
}
function push(map, key, v) { if (map.has(key)) map.get(key).push(v); else map.set(key, [v]); }
