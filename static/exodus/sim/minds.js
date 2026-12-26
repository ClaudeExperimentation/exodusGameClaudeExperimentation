// How bots decide. About twice a second a bot picks one of nine moves, and
// five kinds of mind pick in five different ways. When it shoots, it also has
// to guess where you'll be when the shot arrives.
import { MLP, softmax } from "./net.js";
import { TEMPERS, WEAPONS } from "./foes.js";
import { add, clamp, cross, dist, dot, flat, mul, norm, sub } from "./vec.js";

export const MOVES = ["advance", "retreat", "left", "right", "shoot", "lead", "guard", "dash", "leap"];
export const N_OBS = 27, SIZES = [N_OBS, 48, 32, MOVES.length];

// What you tend to do when a shot is on its way: double back, pull up or keep
// going, given what you did last time. It is kept between fights.
export class Habits {
  constructor(saved) { this.n = saved?.length === 9 && saved.every(Number.isFinite) ? saved.slice() : [1, 1, 2, 1, 1, 2, 1, 1, 3]; this.last = 2; }
  see(k) { const row = this.last * 3; for (let j = 0; j < 9; j++) this.n[j] *= 0.985; this.n[row + k] += 1; this.last = k; }
  guess() { const r = this.last * 3, t = this.n[r] + this.n[r + 1] + this.n[r + 2]; return [this.n[r] / t, this.n[r + 1] / t, this.n[r + 2] / t]; }
}
// Regret matching (Hart and Mas-Colell 2000) for a small zero-sum game. Returns
// the row player's average strategy.
export function solve(pay, rounds = 120) {
  const R = pay.length, C = pay[0].length, a = new Float64Array(R), b = new Float64Array(C), avg = new Float64Array(R), pick = (g, n) => { let t = 0; const p = new Float64Array(n); for (let k = 0; k < n; k++) t += p[k] = Math.max(0, g[k]); for (let k = 0; k < n; k++) p[k] = t > 0 ? p[k] / t : 1 / n; return p; };
  for (let q = 0; q < rounds; q++) { const p = pick(a, R), s = pick(b, C); let v = 0; const row = new Float64Array(R), col = new Float64Array(C); for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { row[i] += pay[i][j] * s[j]; col[j] += pay[i][j] * p[i]; } for (let i = 0; i < R; i++) v += row[i] * p[i]; for (let i = 0; i < R; i++) { a[i] = Math.max(0, a[i] + row[i] - v); avg[i] += p[i] * q; } for (let j = 0; j < C; j++) b[j] = Math.max(0, b[j] + v - col[j]); }
  const t = avg.reduce((x, y) => x + y, 0); return [...avg].map((x) => x / t);
}

export function look(b, me) { // everything a mind may use, seen from this bot
  const you = b.player, up = me.up, to = sub(you.p, me.p), d = len3(to), f = norm(flat(to, up)), side = cross(f, up), W = WEAPONS[me.weapon]; let danger = 0, from = 0;
  for (const s of b.shots) if (s.team !== me.team) { const q = sub(me.p, s.p), t = dot(q, s.v) / dot(s.v, s.v); if (t > 0 && t < 0.7) { const miss = add(q, s.v, -t); const m = len3(miss); if (m < 2.4) { danger = Math.max(danger, 1 - t); from = Math.sign(dot(miss, side)) || 1; } } }
  const friends = b.foes.filter((o) => o !== me && !o.dead); let near = 99; for (const o of friends) near = Math.min(near, dist(o.p, me.p));
  return { d, f, side, W, danger, from, friends: friends.length, near, ready: me.rest <= 0 && !me.shot, clear: me.clear, token: b.mayShoot(me), facing: -dot(you.aim, f), vside: dot(you.v, side), vfwd: dot(you.v, f) };
}
const len3 = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export function observe(b, me, s) {
  const you = b.player, W = s.W, h = b.habits.guess(); return [s.d / 20 - 1, (s.d - W.range) / 12, s.ready ? 1 : 0, clamp(me.rest, 0, 2) / 2, s.clear ? 1 : 0, s.token ? 1 : 0, s.danger, s.danger * s.from, s.facing, s.vside / 9, s.vfwd / 9, you.dashT > 0 ? 1 : 0, you.air > 0.5 ? 1 : 0, you.hp / you.maxHp, you.shield / Math.max(1, you.maxShield), me.hp / me.maxHp, clamp(s.friends / 4, 0, 1), clamp(s.near / 10, 0, 1), W.melee ? 1 : 0, W.arc ? 1 : 0, clamp((W.speed || 0) / 60, 0, 2), me.part === "shield" ? 1 : 0, me.dash > 0 ? 1 : 0, dot(me.v, s.side) / 7, h[0] - h[2], h[1], me.size - 1].map((x) => clamp(x, -3, 3));
}
export function allowed(me, s) { const shoot = s.ready && s.clear && s.token && (s.W.melee ? s.d < (s.W.reach || 7) : s.d < s.W.range * 1.9); return [1, 1, 1, 1, shoot ? 1 : 0, shoot && !s.W.melee ? 1 : 0, me.part === "shield" ? 1 : 0, me.dash <= 0 ? 1 : 0, me.dash <= 0 && me.legs !== "treads" ? 1 : 0]; }

// Markov rows: after this move, how likely each next move is.
const DICE = [
  [3, 0.4, 1.5, 1.5, 4, 3, 0.8, 0.9, 0.8], [0.8, 1.2, 1.8, 1.8, 4, 3, 1, 0.5, 0.4], [1.6, 0.6, 2, 0.6, 4.5, 3.5, 0.8, 0.6, 0.6], [1.6, 0.6, 0.6, 2, 4.5, 3.5, 0.8, 0.6, 0.6], [1.6, 1, 2.6, 2.6, 1, 1, 1, 0.8, 0.7],
  [1.6, 1, 2.6, 2.6, 1, 1, 1, 0.8, 0.7], [2, 0.6, 1.4, 1.4, 4, 3, 1, 0.5, 0.4], [1.8, 0.4, 1, 1, 5, 4, 0.5, 0.1, 0.3], [1.8, 0.4, 1, 1, 5, 4, 0.5, 0.3, 0.1]];
const place = (w, s) => { const off = (s.d - s.W.range) / Math.max(4, s.W.range * 0.45); w[0] *= Math.exp(clamp(off, -2, 2)); w[1] *= Math.exp(clamp(-off, -2, 1.2)) * (s.W.melee ? 0.3 : 1); if (s.danger > 0.3) { w[2] *= s.from > 0 ? 2.6 : 0.7; w[3] *= s.from > 0 ? 0.7 : 2.6; w[6] *= 2.5; w[7] *= 2; w[8] *= 1.6; } return w; };

const THINK = {
  rules(b, me, s, ok) {
    if (s.danger > 0.45 && ok[6]) return 6; if (s.danger > 0.55 && ok[7] && me.count % 3 === 0) return 7; if (ok[5] && me.count % 2) return 5; if (ok[4]) return 4;
    if (s.d > s.W.range * 1.25) return ok[7] && s.W.melee && s.d < 12 ? 7 : 0; if (s.d < s.W.range * 0.5 && !s.W.melee) return 1; return (me.count >> 2) % 2 ? 2 : 3;
  },
  dice: (b, me, s, ok) => b.rng.weighted(place(DICE[me.move].map((x, k) => x * me.lean[k] * ok[k]), s)),
  memory(b, me, s, ok) { const w = place(DICE[me.move].map((x, k) => x * me.lean[k] * ok[k]), s), g = b.habits.guess(), sure = Math.max(...g) - 0.33; w[5] *= 1 + sure * 5; if (s.vfwd < -3) w[0] *= 1.8; return b.rng.weighted(w); },
  judge(b, me, s, ok) { // Close in, back off or circle: weigh each against what you could do about it.
    const t = s.W.speed ? s.d / s.W.speed : 0.2, open = clamp(1.25 - t, 0.15, 1), w = place([1, 0.8, 1.2, 1.2, 5 * open, 5 * open, 1, 0.8, 0.7].map((x, k) => x * ok[k] * Math.sqrt(me.lean[k])), s); if (s.danger > 0.3) { w[4] *= 0.4; w[5] *= 0.4; } return b.rng.weighted(w.map((x) => x ** 1.7)); },
  learned(b, me, s, ok) { return b.rng.weighted(softmax(b.net.forward(observe(b, me, s)), ok, b.soft)); }
};
export const makeNet = (weights) => new MLP(SIZES, weights);
export function choose(b, me, s, ok) { let k = THINK[me.mind](b, me, s, ok); if (!ok[k]) k = 0; me.count++; return k; }

// Where to point the gun. `t` is how long the shot will take to arrive.
export function takeAim(b, me, s, t) {
  const you = b.player, now = flat(you.v, me.up), at = (k) => add(you.p, now, t * [-0.45, 0.3, 0.92][k]); if (me.move === 4) return add(you.p, now, t * 0.45); if (len3(now) < 2) return you.p;
  if (me.mind === "memory") { const g = b.habits.guess(); return at(g.indexOf(Math.max(...g))); }
  if (me.mind === "judge") { // A guessing game: you pick how to move, it picks where to shoot.
    const g = b.habits.guess(), miss = len3(now) * t / 1.6, X = [-0.45, 0.3, 0.92], pay = X.map((i) => X.map((j, n) => Math.max(0, 1 - miss * Math.abs(i - j)) * (0.4 + g[n]))); return at(b.rng.weighted(solve(pay))); }
  return at(2);
}
