// The fight, stepped 60 times a second. It knows nothing about drawing, so the
// trainer, the tests and the browser all run the same rules. The ground is
// anything with floor(p) (distance of the floor below p, and which way is up)
// and an optional push(p, r) for walls.
import { RNG } from "./rng.js";
import { WEAPONS, TEMPERS, makeBot } from "./foes.js";
import { Habits, allowed, choose, look, takeAim } from "./minds.js";
import { add, anySide, clamp, cross, dist, dot, flat, len, mul, norm, sub, turn } from "./vec.js";

export const STEP = 1 / 60;
export const FLAT = { up: () => [0, 1, 0], alt: (p) => p[1], push: () => false, wall: () => false, gravity: 20 };
export const basePlayer = () => ({ maxHp: 100, maxShield: 50, speed: 8.2, damage: 10, rate: 6.5, shots: 1, spread: 0.008, speedShot: 95, jetTime: 1.1, dashEvery: 0.95, regen: 14, homing: 0, blast: 0, pierce: 0, leech: 0 });

export class Battle {
  constructor(ground = FLAT, { seed = 1, stats = basePlayer(), habits, net } = {}) {
    this.ground = ground; this.rng = new RNG(seed); this.net = net; this.soft = new Float32Array(9); this.habits = habits || new Habits(); this.foes = []; this.shots = []; this.events = []; this.t = 0; this.id = 0;
    this.player = { team: 0, p: [0, 0, 0], v: [0, 0, 0], up: [0, 1, 0], aim: [0, 0, 1], r: 0.55, size: 1, air: 0, fire: 0, dash: 0, dashT: 0, jet: 1, hurt: 9, dead: false }; this.upgrade(stats, true);
  }
  upgrade(stats, heal) { const y = this.player; Object.assign(y, stats); if (heal) { y.hp = y.maxHp; y.shield = y.maxShield; } }
  add(spec, p, { squad = 0, home = p, awake = false } = {}) {
    const f = { ...spec, id: ++this.id, team: 1, p: p.slice(), v: [0, 0, 0], up: this.ground.up(p), maxHp: spec.hp, r: (spec.wide || 0.55) * spec.size, tall: 1.5 * spec.size, squad, home: home.slice(), awake, lean: TEMPERS[spec.temper], move: 0, count: this.rng.int(4), think: this.rng.next() * 0.5, rest: 0.4 + this.rng.next(), shot: null, dash: 0, dashT: 0, guard: 0, stun: 0, face: anySide(this.ground.up(p)), air: 0, flash: 9, clear: true, slot: this.rng.next() * 6.28, heal: 0, dead: false, age: 0, gun: 0 };
    f.face = turn(f.face, f.up, this.rng.next() * 6.28); if (f.legs === "hover") f.lift = 1.3 + this.rng.next() * 0.8; this.foes.push(f); return f;
  }
  // Only a few bots may shoot at once, so a big squad stays readable.
  mayShoot(me) { let n = 0; for (const o of this.foes) if (o !== me && !o.dead && o.shot && !WEAPONS[o.weapon].melee) n++; return WEAPONS[me.weapon].melee || n < 3 + Math.floor((me.level || 0) / 4); }
  chest(o) { return add(o.p, o.up, o.team ? o.tall * 0.55 + (o.lift || 0) : 1); }
  sees(a, b) { const d = sub(b, a), l = len(d), n = Math.ceil(l / 2.2); for (let k = 1; k < n; k++) { const q = add(a, d, k / n); if (this.ground.alt(q) < 0 || this.ground.wall(q)) return false; } return true; }

  step(input) { this.t += STEP; this.you(input); for (const f of this.foes) if (!f.dead) this.bot(f); this.apart(); this.fly(); this.crush(); if (this.foes.some((f) => f.dead)) this.foes = this.foes.filter((f) => !f.dead); }
  body(o, want, grip, dt = STEP) { // walk, fall and bump into things
    const g = this.ground, up = o.up = g.up(o.p); let vy = dot(o.v, up), h = flat(o.v, up); const k = 1 - Math.exp(-grip * dt); h = add(h, sub(want, h), k); vy -= g.gravity * (o.team && o.lift ? 0.6 : 1) * dt; o.v = add(h, up, vy); o.p = add(o.p, o.v, dt); g.push(o.p, o.r, o); const a = g.alt(o.p, o); o.up = g.up(o.p);
    if (a <= 0 || (o.air === 0 && a < 0.45 && vy <= 0)) { if (a < 0 && o.air > 1.2 && vy < -7) this.events.push({ type: "land", who: o, hard: -vy }); o.p = add(o.p, o.up, -a); o.v = flat(o.v, o.up); o.air = 0; } else o.air = Math.max(0.01, a);
  }
  // No two bodies ever share a place.
  apart() { const all = this.foes.filter((f) => !f.dead); if (!this.player.dead) all.push(this.player); for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) { const a = all[i], b = all[j], m = a.r + b.r, q = sub(a.p, b.p); if (dot(q, q) > (m + 4) ** 2) continue; const h = dot(q, a.up) + (a.lift || 0) - (b.lift || 0); if (h > (b.tall || 1.7) || h < -(a.tall || 1.7)) continue; const x = flat(q, a.up), l = len(x); if (l >= m) continue; const n = l > 0.01 ? mul(x, 1 / l) : anySide(a.up), k = m - l, w = a.team ? (b.team ? b.r / m : 1) : 0.15; for (const [o, s] of [[a, k * w], [b, -k * (1 - w)]]) { o.p = add(o.p, n, s); this.ground.push(o.p, o.r, o); } } }
  // Heavy things that fly into someone hurt them.
  crush() { const w = this.ground.physics; if (!w) return; for (const t of w.things) { if (t.mass < 30 || t.body.isSleeping()) continue; const v = t.body.linvel(), s = Math.hypot(v.x, v.y, v.z); if (s < 6.5 || t.struck > this.t) continue; const p = w.at(t); for (const f of this.foes) if (!f.dead && dist(this.chest(f), p) < f.r + t.size + 0.35) { t.struck = this.t + 0.5; this.hurt(f, Math.min(55, s * 2.4), { v: [v.x, v.y, v.z], p }); break; } } }
  // A shot met something loose.
  strike(t, s) { const w = this.ground.physics; w.push(t, mul(norm(s.v), Math.min(t.mass * 2.2, 40 + s.dmg * 6)), s.p); t.hp -= s.dmg; this.events.push({ type: "chip", p: s.p, thing: t }); if (t.hp <= 0) this.smash(t); }
  smash(t) { if (t.gone) return; const w = this.ground.physics, p = w.at(t), v = t.body.linvel(); w.drop(t); this.events.push({ type: "smash", p, thing: t, v: [v.x, v.y, v.z] }); if (t.kind === "barrel") this.burst({ team: 2, p, blast: 6.5, dmg: 46 }); }
  you(i) {
    const y = this.player, dt = STEP; if (y.dead) return; const up = y.up; y.aim = i.aim; let want = mul(i.move, y.speed * (y.boost || 1)); y.dash -= dt; y.dashT -= dt; y.hurt += dt; y.fire -= dt;
    if (i.dash && y.dash <= 0) { y.dash = y.dashEvery; y.dashT = 0.2; y.dashDir = len(i.move) > 0.1 ? norm(i.move) : norm(flat(i.aim, up)); this.events.push({ type: "dash", who: y }); }
    if (y.dashT > 0) { want = mul(y.dashDir, 27); y.v = add(want, up, Math.max(0, dot(y.v, up)) * 0.4); }
    if (i.jump && !y.jumped && y.air < 0.3) { y.v = add(flat(y.v, up), up, 8.4); y.air = 0.02; y.p = add(y.p, up, 0.06); this.events.push({ type: "jump", who: y }); }
    else if (i.jump && y.air > 0 && y.jet > 0 && (y.jumped ? dot(y.v, up) < 4 : true)) { const vy = dot(y.v, up); y.v = add(y.v, up, Math.min(46 * dt, Math.max(0, 7.5 - vy))); y.jet -= dt / y.jetTime; y.jetting = 0.1; } y.jumped = i.jump; y.jetting = (y.jetting || 0) - dt; if (y.air === 0) y.jet = Math.min(1, y.jet + dt * 1.6);
    this.body(y, want, y.air > 0 ? 4 : 13); if (y.hurt > 3.2 && y.shield < y.maxShield) y.shield = Math.min(y.maxShield, y.shield + y.regen * dt);
    if (i.fire && y.fire <= 0) { y.fire = 1 / y.rate; const from = i.from || add(this.chest(y), i.aim, 0.6), side = norm(cross(i.aim, up)); for (let k = 0; k < y.shots; k++) { const a = (k - (y.shots - 1) / 2) * 0.05, d = norm(add(turn(i.aim, up, -a), [this.rng.gauss(), this.rng.gauss(), this.rng.gauss()], y.spread)); this.shots.push({ team: 0, p: from.slice(), v: mul(d, y.speedShot), dmg: y.damage * (y.shots > 1 ? 0.78 : 1), life: 1.1, r: 0.16, homing: y.homing, blast: y.blast, pierce: y.pierce, hits: [] }); } this.events.push({ type: "fire", who: y, p: from, d: i.aim }); }
    const lava = this.ground.burn?.(y.p, y.air); if (lava) this.hurt(y, 22 * dt, null, true);
  }
  bot(f) {
    if (f.calm) return this.graze(f); const y = this.player, dt = STEP, W = WEAPONS[f.weapon]; f.age += dt; f.flash += dt; f.rest -= dt; f.dash -= dt; f.dashT -= dt; f.guard -= dt; f.stun -= dt; const d = dist(f.p, y.p); let want = [0, 0, 0];
    if (!f.awake) { if (!y.dead && d < 25 && (dot(norm(flat(sub(y.p, f.p), f.up)), f.face) > -0.35 || d < 8) && this.sees(this.chest(f), this.chest(y))) this.wake(f); else { f.think -= dt; if (f.think < 0) { f.think = 2 + this.rng.next() * 3; f.stroll = this.rng.next() < 0.5 ? null : flat(sub(add(f.home, turn(anySide(f.up), f.up, this.rng.next() * 6.28), 5), f.p), f.up); } if (f.stroll && len(f.stroll) > 0.5) { want = mul(norm(f.stroll), 1.6); f.face = this.turnTo(f, norm(f.stroll), 3); } } return this.body(f, want, 6); }
    if (y.dead || dist(f.p, f.home) > 75 || d > 90) { f.awake = false; f.hp = Math.min(f.maxHp, f.hp + f.maxHp * 0.3); f.shot = null; f.stroll = flat(sub(f.home, f.p), f.up); f.think = 6; return this.body(f, want, 6); }
    f.think -= dt; const flying = f.stun > 0; if ((this.id + f.id + Math.round(this.t * 60)) % 12 === 0) f.clear = this.sees(this.chest(f), this.chest(y));
    if (f.think <= 0 && !flying && !f.shot) { f.think = f.reaction * (0.8 + this.rng.next() * 0.5); const s = look(this, f), ok = allowed(f, s); f.move = this.decide ? this.decide(f, s, ok) : choose(this, f, s, ok); this.act(f, s); }
    const to = norm(flat(sub(y.p, f.p), f.up)), side = cross(to, f.up); if (!f.shot?.lock) f.face = this.turnTo(f, to, f.shot ? 7 : 5);
    if (!flying) { const m = f.shot ? (W.melee ? 0.85 : 0.35) : 1; if (f.move === 0) want = to; else if (f.move === 1) want = mul(to, -0.85); else if (f.move === 2) want = add(mul(side, -1), to, d > W.range ? 0.35 : -0.1); else if (f.move === 3) want = add(side, to, d > W.range ? 0.35 : -0.1); else if (f.move === 6) want = mul(to, 0.3); else want = mul(add(to, side, Math.sin(f.slot + this.t * 0.8)), d > W.range ? 0.7 : 0.25); want = mul(want, f.speed * m * (f.guard > 0 ? 0.5 : 1)); if (f.dashT > 0) { want = mul(f.dashDir, 17); f.v = add(want, f.up, dot(f.v, f.up)); } }
    // Keep out of each other's way, which also makes them surround you.
    for (const o of this.foes) if (o !== f && !o.dead) { const q = sub(f.p, o.p), l = len(q), m = (f.r + o.r) * 2.4 + 0.8; if (l < m && l > 0.01) want = add(want, flat(q, f.up), (m - l) / l * 3); }
    this.body(f, want, flying ? 1.5 : f.air > 0.3 ? 2 : 7); if (f.shot) this.shooting(f, W, d); if (f.part === "medic") this.mend(f);
  }
  graze(f) { // wander and feed, and run when frightened
    const y = this.player, dt = STEP; f.age += dt; f.flash += dt; f.think -= dt; f.scared = Math.max(0, (f.scared || 0) - dt); let want = [0, 0, 0]; const away = flat(sub(f.p, y.p), f.up), d = len(away); if (!y.dead && d < 5 && dot(y.v, y.v) > 40) this.scare(f);
    if (f.scared > 0) { const n = norm(add(norm(away), cross(norm(away), f.up), Math.sin(f.slot + this.t * 0.7) * 0.6)); want = mul(n, f.speed * 1.15); f.face = this.turnTo(f, n, 6); } else { if (f.think < 0) { f.think = 2 + this.rng.next() * 5; f.stroll = this.rng.next() < 0.45 ? null : flat(sub(add(f.home, turn(anySide(f.up), f.up, this.rng.next() * 6.28), 4 + this.rng.next() * 9), f.p), f.up); } if (f.stroll && len(f.stroll) > 0.5) { const n = norm(flat(f.stroll, f.up)); want = mul(n, 1.3); f.face = this.turnTo(f, n, 2); } } this.body(f, want, 5);
  }
  scare(f) { for (const o of this.foes) if (o.calm && !o.dead && (o === f || (o.squad === f.squad && f.squad))) { if (!o.scared) this.events.push({ type: "cry", who: o }); o.scared = 5 + this.rng.next() * 2; } }
  turnTo(f, to, rate) { const c = cross(f.face, to), s = dot(c, f.up), a = Math.atan2(s, dot(f.face, to)); return norm(flat(turn(f.face, f.up, a * (1 - Math.exp(-rate * STEP))), f.up)); }
  wake(f) { for (const o of this.foes) if (!o.awake && !o.dead && (o === f || (o.squad === f.squad && f.squad))) { o.awake = true; o.think = 0.25 + this.rng.next() * 0.6; } this.events.push({ type: "alert", who: f }); }
  act(f, s) {
    if (f.move === 4 || f.move === 5) { if (f.second && this.rng.next() < 0.5) { [f.weapon, f.second] = [f.second, f.weapon]; f.gun ^= 1; } const W = WEAPONS[f.weapon]; f.shot = { t: 0, n: 0, wind: W.wind * (f.captain ? 0.9 : 1) }; this.events.push({ type: "wind", who: f }); }
    else if (f.move === 6) f.guard = 0.9; else if (f.move === 7) { f.dash = f.part === "jets" ? 1.3 : 2.6; f.dashT = 0.22; const k = s.W.melee || s.d > s.W.range * 1.5 ? s.f : mul(s.side, s.from || (this.rng.next() < 0.5 ? 1 : -1)); f.dashDir = norm(k); this.events.push({ type: "dash", who: f }); }
    else if (f.move === 8) { f.dash = f.part === "jets" ? 1.5 : 3; f.v = add(add(f.v, f.up, f.part === "jets" ? 11 : 8), s.f, s.d > s.W.range ? 4 : -1); f.p = add(f.p, f.up, 0.5); f.air = 0.5; this.events.push({ type: "jump", who: f }); }
  }
  shooting(f, W, d) {
    const y = this.player, s = f.shot; s.t += STEP; if (s.t < s.wind) return;
    if (W.melee) { if (!s.lock) { s.lock = true; s.dir = norm(flat(sub(y.p, f.p), f.up)); this.events.push({ type: "swing", who: f }); } f.v = add(mul(s.dir, W.rush || 21), f.up, dot(f.v, f.up)); if (!s.hit && dist(f.p, y.p) < 1.5 + f.r + y.r * 0.4) { s.hit = true; this.hurt(y, W.dmg * f.damage, f); } if (s.t > s.wind + (W.long || 0.28)) this.rested(f, W); return; }
    if (s.n < W.shots && s.t >= s.wind + s.n * (W.gap || 0)) do {
      const from = add(this.chest(f), f.face, f.r * 1.5), t = dist(from, y.p) / W.speed; if (!s.at || W.gap) { s.at = takeAim(this, f, look(this, f), W.arc ? t * 1.15 : t); if (!s.n) this.expect(t); } const at = add(s.at, y.up, W.arc ? 0 : 0.95); let v;
      if (W.arc) { const q = sub(at, from), T = clamp(len(q) / W.speed, 0.7, 2.2); v = add(mul(q, 1 / T), f.up, this.ground.gravity * 0.5 * T); } else { let a = norm(sub(at, from)); const w = (W.spread || 0) + Math.max(0, 0.035 - f.level * 0.005); a = norm(add(a, [this.rng.gauss(), this.rng.gauss(), this.rng.gauss()], w)); v = mul(a, W.speed); }
      this.shots.push({ team: 1, p: from, v, dmg: W.dmg * f.damage, life: W.arc ? 4 : W.homing ? 3.6 : 60 / W.speed + 0.6, r: W.arc ? 0.35 : 0.22, arc: W.arc, blast: W.splash || 0, homing: W.homing || 0, by: f, kind: f.weapon, mark: W.arc ? s.at : null, hits: [] }); this.events.push({ type: "fire", who: f, p: from, d: norm(v) }); s.n++;
    } while (!W.gap && s.n < W.shots);
    if (s.n >= W.shots) this.rested(f, W);
  }
  rested(f, W) { f.shot = null; f.rest = W.rest * (0.85 + this.rng.next() * 0.4) / (1 + (f.level || 0) * 0.04); f.think = 0.05; }
  // Remember to check, once the shot lands, which way you went.
  expect(t) { const y = this.player, v = flat(y.v, y.up), l = len(v); if (this.watch || t < 0.15 || l < 3) return; const T = clamp(t, 0.25, 0.8); this.watch = { at: this.t + T, way: mul(v, 1 / (l * l * T)), from: y.p.slice() }; }
  mend(f) { let hurt = null; for (const o of this.foes) if (o !== f && !o.dead && o.hp < o.maxHp && dist(o.p, f.p) < 13) hurt = o; f.mending = hurt; if (hurt) hurt.hp = Math.min(hurt.maxHp, hurt.hp + 6 * STEP * (1 + f.level * 0.2)); }
  fly() {
    const y = this.player; if (this.watch && this.t > this.watch.at) { const m = dot(sub(y.p, this.watch.from), this.watch.way); this.habits.see(m < -0.05 ? 0 : m > 0.62 ? 2 : 1); this.watch = null; }
    for (const s of this.shots) {
      if ((s.life -= STEP) <= 0) { s.dead = true; if (s.blast) this.burst(s); continue; } const up = this.ground.up(s.p); if (s.arc) s.v = add(s.v, up, -this.ground.gravity * STEP);
      if (s.homing) { let to = null; if (s.team) to = y.dead ? null : this.chest(y); else { let m = 0.93; for (const f of this.foes) { const q = sub(this.chest(f), s.p), l = len(q); if (l < 40 && dot(norm(q), norm(s.v)) > m) { m = dot(norm(q), norm(s.v)); to = this.chest(f); } } } if (to) { const l = len(s.v); s.v = mul(norm(add(norm(s.v), norm(sub(to, s.p)), s.homing * STEP * (s.team ? 1.6 : 4))), l); } }
      const L = len(s.v), n = Math.max(1, Math.ceil(L * STEP / 0.8)), bar = this.ground.physics?.hit(s.p, mul(s.v, 1 / L), L * STEP); for (let k = 0; k < n && !s.dead; k++) {
        s.p = add(s.p, s.v, STEP / n); if (s.team) { if (!y.dead && this.touch(s, y, 0.5, 1.75)) { s.dead = true; if (y.dashT > 0) { s.dead = false; break; } if (s.blast) this.burst(s); else this.hurt(y, s.dmg, s); } }
        else for (const f of this.foes) if (!f.dead && !s.hits.includes(f.id) && this.touch(s, f, f.r * 1.15, f.tall, f.lift)) { s.hits.push(f.id); if (s.blast) { this.hurt(f, s.dmg, s); this.burst(s, f); } else this.hurt(f, s.dmg, s); if (s.hits.length > s.pierce) { s.dead = true; break; } }
        if (!s.dead && bar && (k + 1) / n * L * STEP >= bar.far) { s.dead = true; this.strike(bar.thing, s); if (s.blast) this.burst(s); break; }
        if (!s.dead && (this.ground.alt(s.p) < 0 || this.ground.wall(s.p))) { s.dead = true; if (s.blast) this.burst(s); else this.events.push({ type: "spark", p: s.p, team: s.team }); }
      }
    }
    if (this.shots.some((s) => s.dead)) this.shots = this.shots.filter((s) => !s.dead);
  }
  touch(s, o, r, tall, lift = 0) { const q = sub(s.p, o.p), h = dot(q, o.up) - lift; if (h < -0.2 || h > tall + 0.2) return false; return len(add(q, o.up, -(h + lift))) < r + s.r; }
  burst(s, skip) { this.events.push({ type: "boom", p: s.p, r: s.blast, team: s.team }); if (s.team !== 0 && !this.player.dead) { const d = dist(s.p, this.chest(this.player)); if (d < s.blast) this.hurt(this.player, s.dmg * (1 - d / s.blast * 0.6), s); } if (s.team !== 1) for (const f of this.foes) if (f !== skip && !f.dead) { const d = dist(s.p, this.chest(f)); if (d < s.blast + f.r) this.hurt(f, s.dmg * 0.6, s); } this.wreck(s); }
  // A blast throws loose things, sets off barrels and brings down trees.
  wreck(s) { const w = this.ground.physics; if (!w) return; const big = s.blast > 3; w.blast(s.p, s.blast + 1.5, big ? 11 : 5); for (const t of [...w.things]) if (t.hp < Infinity && !t.gone && dist(w.at(t), s.p) < s.blast * 0.85 + t.size) { t.hp -= s.dmg; if (t.hp <= 0) this.smash(t); } if (big) for (const o of this.ground.flora.within(s.p, s.blast * 0.7)) if (o.tree) this.events.push({ type: "fell", o, thing: w.fell(o, s.p) }); }
  hurt(o, dmg, by, soft) {
    if (o.dead || dmg <= 0) return; if (!o.team) { if (o.dashT > 0 && !soft) return; o.hurt = 0; const a = Math.min(o.shield, dmg); o.shield -= a; o.hp -= dmg - a; if (!soft) this.events.push({ type: "hurt", who: o, dmg, by }); if (o.hp <= 0) { o.hp = 0; o.dead = true; this.events.push({ type: "down", who: o }); } return; }
    if (o.calm) this.scare(o); else if (!o.awake) { this.wake(o); dmg *= 1.6; } let blocked = false; if (o.guard > 0 && by?.v && dot(norm(by.v), o.face) < -0.35) { dmg *= 0.2; blocked = true; } o.hp -= dmg; o.flash = 0; const y = this.player; if (y.leech) y.hp = Math.min(y.maxHp, y.hp + dmg * y.leech);
    if (by?.v) o.v = add(o.v, norm(by.v), Math.min(3, dmg * 0.12) / o.size); this.events.push({ type: "hit", who: o, dmg, blocked, p: by?.p || this.chest(o) });
    if (o.hp <= 0) { o.dead = true; this.events.push({ type: "kill", who: o }); if (o.part === "bomber") { const s = { team: 2, p: this.chest(o), blast: 5, dmg: 22 * o.damage }; this.burst(s); } if (o.part === "splitter" && !o.mini) for (const k of [-1, 1]) { const m = { ...makeBot((o.seed + k * 31) >>> 0, o.level), part: "none", mini: true, captain: false }; m.size = Math.max(0.55, o.size * 0.55); m.hp = Math.round(o.maxHp * 0.25); m.weapon = o.weapon === "sniper" || o.weapon === "mortar" ? "bolt" : o.weapon; m.second = null; m.look = o.look; const c = this.add(m, add(o.p, anySide(o.up), k * 0.9), { squad: o.squad, home: o.home, awake: true }); c.v = add(mul(anySide(o.up), k * 5), o.up, 7); c.air = 0.3; c.p = add(c.p, o.up, 0.4); } }
  }
}
