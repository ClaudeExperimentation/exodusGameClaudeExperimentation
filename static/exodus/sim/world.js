// The fight itself. It has no DOM and no wall clock, and all randomness lives
// in the policies. The browser, the trainers, the search-based enemies and the
// tests all run this same file.
import { ARENA, BODY, DT, IN, MOVES, SPECIALS, DASH_FRAMES, OVERDRIVE_FRAMES, baseStats } from "./data.js";

const ATTACK_BITS = IN.LIGHT | IN.HEAVY | IN.GRAB | IN.DASH | IN.SP1 | IN.SP2 | IN.UP;
const MIN_X = -ARENA + BODY / 2, MAX_X = ARENA - BODY / 2;

export function makeFighter(stats, x, facing) {
  const s = { ...baseStats(), ...stats };
  return {
    stats: s, x, y: 0, vx: 0, vy: 0, facing,
    shield: s.shield, armor: s.armor, hull: s.hull, cap: s.cap, guard: s.guard,
    over: 0, overT: 0,
    // free | block | attack | hitstun | blockstun | broken | stagger | dash | down | land | dead
    state: "free", t: 0, dur: 0, move: "", contact: 0,
    prev: 0, buf: 0, bufT: 0, blockAge: 999, blockGap: 999, dashDir: 0,
    cd1: 0, cd2: 0, invuln: 0, combo: 0, sinceHit: 999,
    dealt: 0, hits: 0, walking: 0
  };
}

export function makeWorld(statsA, statsB, options = {}) {
  return {
    f: [makeFighter(statsA, -3, 1), makeFighter(statsB, 3, -1)],
    proj: [], nextId: 1, frame: 0, stop: 0,
    limit: options.limit ?? 99 * 60,
    gravity: options.gravity ?? 26,
    done: false, winner: -1, events: null
  };
}

// Used by rollouts, which run without events.
export function cloneWorld(w) {
  return {
    f: [{ ...w.f[0] }, { ...w.f[1] }],
    proj: w.proj.length ? w.proj.map((p) => ({ ...p })) : [],
    nextId: w.nextId, frame: w.frame, stop: w.stop, limit: w.limit,
    gravity: w.gravity, done: w.done, winner: w.winner, events: null
  };
}

export const maxHealth = (f) => f.stats.shield + f.stats.armor + f.stats.hull;
export const health = (f) => f.shield + f.armor + f.hull;
export const healthFraction = (f) => health(f) / maxHealth(f);
export const canAct = (f) => f.state === "free" || f.state === "block";
export const stunned = (f) =>
  f.state === "hitstun" || f.state === "blockstun" || f.state === "broken" ||
  f.state === "stagger" || f.state === "down" || f.state === "dead";

export function phase(f) {
  if (f.state !== "attack") return "none";
  const m = MOVES[f.move];
  if (f.t < m.su) return "startup";
  return f.t < m.su + m.ac ? "active" : "recovery";
}

function emit(w, type, data) { if (w.events) w.events.push({ type, frame: w.frame, ...data }); }

function setState(f, state, dur = 0) { f.state = state; f.t = 0; f.dur = dur; }

function startMove(w, i, name) {
  const f = w.f[i];
  setState(f, "attack");
  f.move = name; f.contact = 0; f.buf = 0;
  if (!MOVES[name].air) f.vx = 0;
  emit(w, "swing", { who: i, move: name });
}

function specialReady(f, slot) {
  const id = slot === 1 ? f.stats.sp1 : f.stats.sp2;
  if (!id) return false;
  return (slot === 1 ? f.cd1 : f.cd2) <= 0 && f.cap >= SPECIALS[id].cost * f.stats.specialCost;
}
export { specialReady };

function trySpecial(w, i, slot) {
  const f = w.f[i];
  if (!specialReady(f, slot) || f.y > 0) return false;
  const id = slot === 1 ? f.stats.sp1 : f.stats.sp2;
  f.cap -= SPECIALS[id].cost * f.stats.specialCost;
  if (slot === 1) f.cd1 = SPECIALS[id].cd; else f.cd2 = SPECIALS[id].cd;
  startMove(w, i, id);
  return true;
}

function tryDash(w, i, dir) {
  const f = w.f[i];
  if (f.cap < f.stats.dashCost) return false;
  f.cap -= f.stats.dashCost;
  setState(f, "dash", DASH_FRAMES);
  f.dashDir = dir || f.facing; f.buf = 0; f.vy = Math.min(f.vy, 0);
  emit(w, "dash", { who: i });
  return true;
}

function tryOverdrive(w, i) {
  const f = w.f[i], o = w.f[1 - i];
  if (f.over < 100 || f.state === "dead" || f.state === "down") return;
  f.over = 0; f.overT = OVERDRIVE_FRAMES; f.invuln = 14;
  setState(f, "free");
  // The burst pushes the opponent off, so it also works as a combo breaker.
  if (Math.abs(o.x - f.x) < 3 && o.state !== "dead" && !o.invuln) {
    o.vx = Math.sign(o.x - f.x || 1) * 9;
    if (o.state !== "down") setState(o, "blockstun", 18);
  }
  emit(w, "overdrive", { who: i });
}

function control(w, i, input) {
  const f = w.f[i], o = w.f[1 - i];
  const pressed = input & ~f.prev;
  f.prev = input;
  if (pressed & IN.BLOCK) f.blockAge = f.blockGap >= 14 ? 0 : 999;
  else if (f.blockAge < 999) f.blockAge++;
  f.blockGap = input & IN.BLOCK ? 0 : Math.min(999, f.blockGap + 1);

  const wanted = pressed & ATTACK_BITS;
  if (wanted) { f.buf = wanted; f.bufT = 9; } else if (f.bufT > 0 && --f.bufT === 0) f.buf = 0;
  if (pressed & IN.OVER) tryOverdrive(w, i);

  const dir = (input & IN.RIGHT ? 1 : 0) - (input & IN.LEFT ? 1 : 0);
  f.walking = 0;

  if (canAct(f)) {
    if (f.y <= 0) f.facing = o.x > f.x ? 1 : o.x < f.x ? -1 : f.facing;
    if (f.buf & IN.OVER) f.buf = 0;
    if (f.buf & IN.DASH && tryDash(w, i, dir)) return;
    if (f.y > 0) {
      if (f.buf & IN.HEAVY) startMove(w, i, "AH");
      else if (f.buf & IN.LIGHT) startMove(w, i, "A");
      return;
    }
    if (f.buf & IN.SP1 && trySpecial(w, i, 1)) return;
    if (f.buf & IN.SP2 && trySpecial(w, i, 2)) return;
    if (f.buf & IN.GRAB) return startMove(w, i, "G");
    if (f.buf & IN.HEAVY) return startMove(w, i, input & IN.BLOCK ? "R" : "H");
    if (f.buf & IN.LIGHT) return startMove(w, i, "L1");
    if (f.buf & IN.UP) {
      f.vy = 9.6; f.y = 0.01; f.vx = dir * 4.8; f.buf = 0;
      setState(f, "free");
      emit(w, "jump", { who: i });
      return;
    }
    if (input & IN.BLOCK) {
      if (f.state !== "block") setState(f, "block");
      f.vx = 0;
      return;
    }
    if (f.state === "block") setState(f, "free");
    const speed = f.stats.speed * (f.overT > 0 ? 1.18 : 1) * (dir === f.facing ? 1 : 0.82);
    f.vx = dir * speed;
    f.walking = dir * f.facing;
    return;
  }

  // A connected strike may be cancelled into the next hit, a special or a dash.
  if (f.state === "attack" && f.contact && f.buf) {
    const m = MOVES[f.move];
    if (f.move[0] === "L" && f.y <= 0) {
      if (f.buf & IN.LIGHT && m.next) return startMove(w, i, m.next);
      if (f.buf & IN.HEAVY && m.next) return startMove(w, i, input & IN.BLOCK ? "R" : "H");
    }
    if (!m.special && !m.grab && f.y <= 0) {
      if (f.buf & IN.SP1 && trySpecial(w, i, 1)) return;
      if (f.buf & IN.SP2 && trySpecial(w, i, 2)) return;
      if (f.buf & IN.UP && f.move === "R") {
        f.vy = 10.2; f.y = 0.01; f.vx = f.facing * 3; f.buf = 0; setState(f, "free");
        emit(w, "jump", { who: i });
        return;
      }
    }
    if (f.buf & IN.DASH) tryDash(w, i, dir);
  }
}

function spawn(w, i, kind, extra) {
  const f = w.f[i];
  w.proj.push({ id: w.nextId++, owner: i, kind, x: f.x + f.facing * 0.9, y: 1.1, vx: 0, vy: 0, life: 90, ...extra });
}

function fireSpecial(w, i) {
  const f = w.f[i], o = w.f[1 - i];
  emit(w, "special", { who: i, move: f.move });
  if (f.move === "lance") spawn(w, i, "lance", { vx: f.facing * 15 });
  else if (f.move === "swarm") {
    for (let k = 0; k < 3; k++) spawn(w, i, "missile", { x: f.x, y: 1.5 + k * 0.3, vx: f.facing * (3 + k), vy: 4 - k * 1.5, life: 130 });
  } else if (f.move === "well") {
    const x = Math.max(-ARENA + 1, Math.min(ARENA - 1, f.x + f.facing * 2.1));
    spawn(w, i, "well", { x, life: 80 });
  } else if (f.move === "blink") {
    f.x = Math.max(MIN_X, Math.min(MAX_X, o.x - (o.x > f.x ? -1 : 1) * 1.5));
    if (Math.abs(f.x - o.x) < BODY) f.x = o.x + (o.x > 0 ? -1.5 : 1.5);
    f.facing = o.x > f.x ? 1 : -1;
  } else if (f.move === "repair") f.armor = Math.min(f.stats.armor, f.armor + f.stats.armor * 0.45);
}

function applyDamage(w, i, amount, type, attacker) {
  const f = w.f[i];
  let left = amount, total = 0;
  for (const layer of ["shield", "armor", "hull"]) {
    if (left <= 0) break;
    if (f[layer] <= 0) continue;
    const factor = 1 - f.stats.resist[layer][type];
    const dealt = Math.min(f[layer], left * factor);
    f[layer] -= dealt; total += dealt;
    left -= dealt / factor;
    if (f[layer] <= 1e-6) { f[layer] = 0; emit(w, "layer", { who: i, layer }); }
  }
  f.sinceHit = 0;
  f.over = Math.min(100, f.over + total * 0.75 * f.stats.overGain);
  if (attacker) {
    attacker.dealt += total;
    if (attacker.overT <= 0) attacker.over = Math.min(100, attacker.over + total * 0.5 * attacker.stats.overGain);
    if (attacker.stats.lifesteal && attacker.armor > 0)
      attacker.armor = Math.min(attacker.stats.armor, attacker.armor + total * attacker.stats.lifesteal);
  }
  if (f.hull <= 0) {
    setState(f, "dead");
    f.vy = 4; f.y = Math.max(f.y, 0.01);
    emit(w, "ko", { who: i });
  }
  return total;
}

function hit(w, a, m, name, fromX, projectile) {
  const f = w.f[a], d = 1 - a, o = w.f[d];
  const away = Math.sign(o.x - fromX) || f.facing;
  const type = m.type ?? f.stats.type;
  const x = (o.x + fromX) / 2 + away * 0.3, y = Math.max(0.6, o.y + 1);

  if (o.state === "attack" && o.move === "ward" && phase(o) === "active" && !m.grab) {
    if (!projectile) { setState(f, "stagger", 26); f.vx = -away * 4; }
    o.cap = Math.min(o.stats.cap, o.cap + 10);
    w.stop = 6;
    emit(w, "parry", { who: d, x, y });
    return "ward";
  }

  // Blocking only covers the front.
  const guarding = (o.state === "block" || o.state === "blockstun") && o.y <= 0 && (fromX - o.x) * o.facing >= -0.05;
  if (guarding && !m.grab) {
    if (o.state === "block" && o.blockAge <= o.stats.parry) {
      o.cap = Math.min(o.stats.cap, o.cap + 22);
      o.over = Math.min(100, o.over + 12);
      if (!projectile) { setState(f, "stagger", 34); f.vx = -away * 3; f.move = ""; }
      w.stop = 11;
      emit(w, "parry", { who: d, x, y });
      return "parry";
    }
    o.guard -= m.gd * f.stats.guardDamage;
    applyDamage(w, d, m.dmg * 0.1 * f.stats.damage, type, f);
    if (o.state === "dead") return "hit";
    o.vx = away * m.kb * 0.7;
    if (!projectile) f.vx = -away * 1.6;
    if (o.guard <= 0) {
      o.guard = o.stats.guard; setState(o, "broken", 64);
      w.stop = 12;
      emit(w, "guardbreak", { who: d, x, y });
    } else {
      setState(o, "blockstun", m.bs);
      w.stop = Math.ceil(m.stop / 2);
      emit(w, "block", { who: d, x, y, heavy: !!m.heavy });
    }
    return "block";
  }

  // Each extra hit in a combo does less and stuns for less, so none are infinite.
  const chained = o.state === "hitstun" || o.state === "broken" || o.state === "stagger";
  o.combo = chained ? o.combo + 1 : 1;
  const counter = o.state === "attack" && phase(o) !== "recovery";
  const scale = Math.pow(0.86, o.combo - 1) * (counter ? 1.2 : 1) * (f.overT > 0 ? 1.25 : 1) * f.stats.damage;
  const dealt = applyDamage(w, d, m.dmg * scale, type, f);
  f.hits++;
  if (o.stats.thorns && !projectile) applyDamage(w, a, dealt * o.stats.thorns, 1, null);
  w.stop = Math.max(w.stop, m.stop + (counter ? 3 : 0));
  emit(w, "hit", { who: d, x, y, dmg: dealt, move: name, heavy: !!(m.heavy || m.grab || m.down), counter, combo: o.combo, dir: away });
  if (o.state === "dead") { o.vx = away * 5; return "hit"; }
  o.move = ""; o.vx = away * m.kb;
  if (m.launch) { o.vy = m.launch; o.y = Math.max(o.y, 0.02); setState(o, "hitstun", 60); }
  else if (m.grab || m.down) { o.vy = 4.5; o.y = Math.max(o.y, 0.02); setState(o, "hitstun", 60); o.combo += 2; }
  else if (o.y > 0) { o.vy = 4.6; setState(o, "hitstun", 60); }
  else setState(o, "hitstun", Math.max(8, m.hs + (counter ? 4 : 0) - 2 * (o.combo - 1)));
  return "hit";
}

const vulnerable = (o) => o.state !== "down" && o.state !== "dead" && o.invuln <= 0 &&
  !(o.state === "dash" && o.t >= 1 && o.t <= 10) &&
  !(o.state === "attack" && o.move === "blink" && o.t < MOVES.blink.su) && !(o.state === "hitstun" && o.combo > 7);

function reaches(w, i) {
  const f = w.f[i], o = w.f[1 - i];
  if (f.state !== "attack" || f.contact || phase(f) !== "active") return false;
  const m = MOVES[f.move];
  if (!m.range || !vulnerable(o)) return false;
  const dx = o.x - f.x;
  if (Math.abs(dx) > m.range) return false;
  if (!m.radial && Math.abs(dx) > 0.3 && dx * f.facing < 0) return false;
  const dy = o.y - f.y;
  if (m.grab) return o.y <= 0 && !["hitstun", "blockstun", "dash"].includes(o.state);
  if (m.air) return dy > -2.1 && dy < 1.5;
  return m.antiair ? dy < 2.3 : dy < 1.35;
}

function resolveStrikes(w) {
  const r0 = reaches(w, 0), r1 = reaches(w, 1);
  if (!r0 && !r1) return;
  const [a, b] = w.f;
  if (r0 && r1) {
    const ga = !!MOVES[a.move].grab, gb = !!MOVES[b.move].grab;
    if (ga && gb) {
      const s = Math.sign(b.x - a.x) || 1;
      setState(a, "blockstun", 14); setState(b, "blockstun", 14);
      a.vx = -7 * s; b.vx = 7 * s;
      emit(w, "tech", { x: (a.x + b.x) / 2, y: 1.2 });
      return;
    }
    if (ga !== gb) { strike(w, ga ? 1 : 0); return; }
    // A true trade. Remember b's move because hitting b clears it.
    const mb = b.move, bx = b.x;
    strike(w, 0);
    if (b.state !== "dead") hit(w, 1, MOVES[mb], mb, bx, false);
    return;
  }
  strike(w, r0 ? 0 : 1);
}

function strike(w, i) {
  const f = w.f[i], o = w.f[1 - i], name = f.move;
  // Pressing grab just as you are grabbed escapes it.
  if (MOVES[name].grab && o.buf & IN.GRAB && canAct(o)) {
    f.contact = 1;
    setState(o, "blockstun", 12); setState(f, "blockstun", 14);
    const s = Math.sign(o.x - f.x) || 1;
    o.vx = 7 * s; f.vx = -7 * s;
    emit(w, "tech", { x: (f.x + o.x) / 2, y: 1.2 });
    return;
  }
  f.contact = 1;
  const result = hit(w, i, MOVES[name], name, f.x, false);
  if (name === "emp" && result === "hit") o.cap = Math.max(0, o.cap - 35);
}

const PROJECTILE = {
  lance: { dmg: 13, gd: 16, hs: 22, bs: 13, kb: 5, stop: 5 },
  missile: { dmg: 5, gd: 9, hs: 16, bs: 9, kb: 2, stop: 2, type: 1 }
};

function updateProjectiles(w) {
  for (const p of w.proj) {
    const o = w.f[1 - p.owner];
    p.life--;
    if (p.kind === "well") {
      if (o.state !== "dead" && o.state !== "dash" && Math.abs(o.x - p.x) < 5.5) {
        const pull = Math.sign(p.x - o.x) * Math.min(3.1, Math.abs(p.x - o.x) * 4);
        o.x += pull * DT;
      }
      continue;
    }
    if (p.kind === "missile") {
      const dx = o.x - p.x, dy = o.y + 1 - p.y, d = Math.hypot(dx, dy) || 1;
      p.vx += (dx / d * 9 - p.vx) * 0.07;
      p.vy += (dy / d * 9 - p.vy) * 0.07;
    }
    p.x += p.vx * DT; p.y += p.vy * DT;
    if (Math.abs(p.x) > ARENA + 1) p.life = 0;
    if (p.life > 0 && vulnerable(o) && Math.abs(p.x - o.x) < 0.75 && p.y > o.y - 0.1 && p.y < o.y + 2) {
      const result = hit(w, p.owner, PROJECTILE[p.kind], p.kind, p.x - Math.sign(p.vx) * 0.8, true);
      if (result === "ward" || result === "parry") {
        p.owner = 1 - p.owner; p.vx = -p.vx * 1.15; p.vy = 0; p.life = 90;
      } else p.life = 0;
    }
  }
  if (w.proj.length) w.proj = w.proj.filter((p) => p.life > 0);
}

function advance(w, i) {
  const f = w.f[i], g = w.gravity;
  f.t++;
  if (f.cd1 > 0) f.cd1--;
  if (f.cd2 > 0) f.cd2--;
  if (f.invuln > 0) f.invuln--;
  if (f.overT > 0) f.overT--;
  f.sinceHit++;
  if (f.state === "attack") {
    const m = MOVES[f.move];
    if (m.special && f.t === m.su) { fireSpecial(w, i); }
    if (!m.air && f.t < m.su && f.move[0] === "L" && f.move !== "lance") f.vx = f.facing * 1.6;
    if (f.move === "H" && f.t >= m.su - 5 && f.t < m.su + 2) f.vx = f.facing * 3.4;
    if (f.t >= m.su + m.ac + m.rc) { f.move = ""; setState(f, "free"); }
  } else if (f.state === "dash") {
    f.vx = f.dashDir * (f.t < 10 ? 13 : 5);
    if (f.t >= f.dur) { setState(f, "free"); f.vx = 0; }
  } else if (f.state === "hitstun") {
    if (f.y <= 0 && f.t >= f.dur) { setState(f, "free"); f.combo = 0; }
  } else if (f.state === "blockstun" || f.state === "broken" || f.state === "stagger" || f.state === "land") {
    if (f.t >= f.dur) { setState(f, "free"); f.combo = 0; }
  } else if (f.state === "down" && f.t >= f.dur) { setState(f, "free"); f.invuln = 8; f.combo = 0; }

  f.x += f.vx * DT;
  if (f.y > 0 || f.vy > 0) {
    if (f.state !== "dash") f.vy -= g * DT;
    else f.vy = 0;
    f.y += f.vy * DT;
    if (f.y <= 0) {
      f.y = 0; f.vy = 0;
      if (f.state === "hitstun") { setState(f, "down", 34); f.vx *= 0.3; }
      else if (f.state === "attack" && MOVES[f.move].air) { const hit = f.contact; f.move = ""; f.vx = 0; setState(f, "land", hit ? 5 : 13); }
      else if (f.state === "free") { f.vx = 0; setState(f, "land", 4); }
      emit(w, "land", { who: i, hard: f.state === "down" || f.state === "dead" });
    }
  } else if (f.state !== "free" && f.state !== "dash") f.vx *= 0.86;
  f.x = Math.max(MIN_X, Math.min(MAX_X, f.x));

  if (f.state === "dead") return;
  // Capacitor recharge follows EVE's curve, which peaks at 25% charge.
  const c = Math.max(0.01, f.cap / f.stats.cap);
  f.cap = Math.min(f.stats.cap, f.cap + 10 * f.stats.cap / f.stats.capTau * (Math.sqrt(c) - c) * DT * (f.overT > 0 ? 2.2 : 1) + 0.02);
  if (f.state !== "block" && f.state !== "blockstun") f.guard = Math.min(f.stats.guard, f.guard + 15 * DT);
  if (f.sinceHit > f.stats.shieldDelay) f.shield = Math.min(f.stats.shield, f.shield + f.stats.shieldRegen * DT);
}

function separate(w) {
  const [a, b] = w.f;
  if (a.state === "dash" || b.state === "dash" || a.state === "dead" || b.state === "dead") return;
  if (Math.abs(a.y - b.y) > 1.25) return;
  const d = b.x - a.x, overlap = BODY - Math.abs(d);
  if (overlap <= 0) return;
  const s = d >= 0 ? 1 : -1;
  a.x -= s * overlap / 2; b.x += s * overlap / 2;
  const left = s > 0 ? a : b, right = s > 0 ? b : a;
  if (left.x < MIN_X) { left.x = MIN_X; right.x = Math.max(right.x, MIN_X + BODY); }
  if (right.x > MAX_X) { right.x = MAX_X; left.x = Math.min(left.x, MAX_X - BODY); }
}

export function step(w, inputA, inputB) {
  if (w.stop > 0) {
    // Presses made during hitstop still count.
    w.stop--;
    const inputs = [inputA, inputB];
    for (let i = 0; i < 2; i++) {
      const f = w.f[i], pressed = inputs[i] & ~f.prev & ATTACK_BITS;
      if (pressed) { f.buf = pressed; f.bufT = 9; }
      f.prev = (f.prev & inputs[i]) | (inputs[i] & ATTACK_BITS);
    }
    return;
  }
  w.frame++;
  if (!w.done) { control(w, 0, inputA); control(w, 1, inputB); }
  advance(w, 0); advance(w, 1);
  separate(w);
  updateProjectiles(w);
  if (!w.done) resolveStrikes(w);
  if (w.done) return;
  const a = w.f[0].state === "dead", b = w.f[1].state === "dead";
  if (a || b || w.frame >= w.limit) {
    w.done = true;
    const ha = healthFraction(w.f[0]), hb = healthFraction(w.f[1]);
    w.winner = a && b ? -1 : a ? 1 : b ? 0 : Math.abs(ha - hb) < 1e-6 ? -1 : ha > hb ? 0 : 1;
    emit(w, "end", { winner: w.winner });
  }
}
