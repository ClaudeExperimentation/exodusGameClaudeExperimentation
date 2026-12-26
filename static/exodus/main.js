import * as THREE from "three";
import { Stage, QUALITY } from "./render/stage.js";
import { Actor } from "./render/actors.js";
import { THEMES } from "./render/dress.js";
import { makeWorld, step, healthFraction } from "./sim/world.js";
import { RNG, hashString } from "./sim/rng.js";
import { FPS, IN } from "./sim/data.js";
import * as P from "./ai/policies.js";
import { ACTIONS } from "./ai/actions.js";
import { MLP, decodeWeights } from "./ai/net.js";
import { Recorder } from "./ai/player_model.js";
import { FederatedClient } from "./ai/federated.js";
import { CHAPTERS, ENDINGS, LOGS, CAST, DEFEAT_LINES } from "./story/script.js";
import { HINTS, BIOME_LINES, SIGNALS, BARKS } from "./story/lines.js";
import { fill, logVoice } from "./story/spoken.js";
import { Campaign, DIFFICULTY, newCampaign } from "./story/campaign.js";
import { MODULES, START_FIT, fitStats, usage } from "./story/modules.js";
import { ENEMIES, enemyStats, softness } from "./story/enemies.js";
import { chatContext, coach, modelStatus, reply } from "./story/vesper.js";
import { Drift } from "./world/drift.js";
import { Walker } from "./game/walker.js";
import { Place } from "./game/places.js";
import { Input, DEFAULT_KEYS, KEY_LABELS, keyName } from "./ui/input.js";
import { HUD, esc } from "./ui/hud.js";
import { WorldHUD, MARK } from "./ui/worldhud.js";
import { startAudio, applyVolume, volume, ui, fightSound, score } from "./audio.js";
import { say, skip, hush, speech, loadVoices, canListen, listen } from "./voice.js";

const $ = (s) => document.querySelector(s), screen = $("#screen");
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("exodus." + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem("exodus." + k, JSON.stringify(v)); } catch {} } };
const touchDevice = matchMedia("(pointer: coarse)").matches;
const settings = { quality: touchDevice ? "low" : "medium", calm: matchMedia("(prefers-reduced-motion: reduce)").matches, share: false, asked: false, voice: "written", keys: {}, volume: { ...volume }, mind: false, touch: touchDevice, dwell: false, sense: 1, ...store.get("settings", {}) };
Object.assign(volume, settings.volume);
const saveSettings = () => { settings.volume = { ...volume }; store.set("settings", settings); };
const blankTelemetry = () => ({ fights: 0, wins: 0, actions: {}, takenBy: {}, parries: 0, guardBreaks: 0 });
let telemetry = { ...blankTelemetry(), ...store.get("telemetry", {}) };

const input = new Input(settings.keys), hud = new HUD(), view = new WorldHUD(), fed = new FederatedClient(localStorage), walker = new Walker();
let stage, campaign = null, drift = null, pilot = null, fight = null, chatLog = [], me = null;
// `overlay` is an open panel. `busy` holds you still, during a fade for instance.
let overlay = null, busy = true, scene = null, epoch = 0, roaming = false;
hud.showMind = settings.mind; if (!QUALITY[settings.quality]) settings.quality = "medium";
speech.onCaption = (who, text) => view.say(who, text);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fade = async (on) => { $("#fade").style.opacity = on ? 1 : 0; await sleep(on ? 420 : 60); };
let toastTimer; function toast(text) { const t = $("#toast"); t.textContent = text; t.classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 2800); }
function show(html) { screen.innerHTML = html; screen.scrollTop = 0; screen.querySelector("[autofocus]")?.focus({ preventScroll: true }); return screen; }
const on = (map) => { for (const s in map) screen.querySelectorAll(s).forEach((e) => e.addEventListener("click", (ev) => { ui.click(); map[s](e, ev); })); };
const save = () => { if (!campaign) return; if (roaming && !fight) campaign.s.at = [Math.round(walker.pos.x * 10) / 10, Math.round(walker.pos.z * 10) / 10, Math.round(walker.view * 100) / 100]; store.set("save3", campaign.s); };
function touchPads() { const world = settings.touch && roaming && !overlay && !fight; $("#roamtouch").hidden = !world; $("#touch").hidden = !(settings.touch && fight && !overlay); }

/* Main loop. A fight runs at a fixed 60 Hz whatever the display does. */
let last = performance.now(), fpsTime = 0, fpsFrames = 0;
function loop(now) {
  requestAnimationFrame(loop); const real = Math.max(0, (now - last) / 1000), dt = Math.min(0.1, real); last = now; const paused = overlay?.pause;
  if (fight && !paused) {
    fight.time += dt * fight.speed; fight.acc += dt * fight.speed; let n = 0; while (fight && fight.acc >= 1 / FPS && n++ < 7) { fight.acc -= 1 / FPS; tick(fight); } if (fight && fight.acc > 0.1) fight.acc = 0; if (fight) hud.update(fight.w, dt, fight.ai?.policy, fight.mindLabel);
  } else if (roaming && !paused) roam(dt);
  if (!paused) {
    fpsTime += real; fpsFrames++; // Give up resolution before giving up frame rate.
    if (fpsTime > 3) { const fps = fpsFrames / fpsTime; if (fps < 42 && document.hasFocus() && (stage.scaleDown || 1) > 0.5) { stage.scaleDown = (stage.scaleDown || 1) * 0.84; stage.resize(); } fpsTime = fpsFrames = 0; }
    stage.frame(dt, fight ? stage.duel.position : walker.pos, fight?.w, fight ? fight.acc * FPS : 1, fight?.prev);
  }
}

/* ------------------------------------------------------------------ Fights */
function tick(F) {
  const w = F.w; F.prev = w.f.map((f) => ({ x: f.x, y: f.y })); let a = 0, b = 0;
  if (F.live) { a = input.read(0, F.versus); b = F.ai ? F.ai.input(w, 1) : F.versus ? input.read(1, true) : 0; F.rec.see(w, a); }
  step(w, a, b); input.flush();
  if (F.training) for (const f of w.f) if (f.sinceHit > 90 && f.hull > 0) { f.shield = f.stats.shield; f.armor = f.stats.armor; f.hull = f.stats.hull; f.cap = f.stats.cap; f.over = Math.max(f.over, 60); }
  // Keep pushing against the edge of the ring, away from the enemy, to leave.
  const m = w.f[0], out = m.x < w.f[1].x ? IN.LEFT : IN.RIGHT; if (F.flee && F.live && Math.abs(m.x) > 7.1 && a & out && (m.state === "free" || m.state === "dash")) { if (++F.edge > 75) { F.live = false; F.quit = true; F.finishAt = F.time; } } else F.edge = 0;
  for (const e of w.events) {
    stage.event(e, w); hud.event(e); fightSound(e, w);
    if (e.type === "hit" && e.who === 0) F.tel.takenBy[e.move] = (F.tel.takenBy[e.move] || 0) + e.dmg; if (e.type === "parry" && e.who === 0) F.tel.parries++; if (e.type === "guardbreak" && e.who === 0) F.tel.guardBreaks++;
    if (e.type === "ko") { F.speed = 0.28; stage.setShot("ko"); }
  }
  w.events.length = 0; score.intensity = 0.62 + 0.38 * (1 - Math.min(healthFraction(w.f[0]), healthFraction(w.f[1])));
  if (w.done && F.live) { F.live = false; F.finishAt = F.time + (w.f.some((f) => f.state === "dead") ? 0.95 : 0.6); hud.call(w.winner < 0 ? "DRAW" : F.versus ? `PLAYER ${w.winner + 1} WINS` : w.winner === 0 ? F.winCall : "BODY LOST"); }
  if (!F.live && F.finishAt && F.time > F.finishAt) { const done = F.done; F.finishAt = 0; done(w); }
}
function mind(foe, seed) {
  const id = foe.guardian || foe.id !== "husk" ? foe.id : foe.mind; let p;
  if (id === "scout" || id === "rules") p = new P.DeterministicPolicy(); else if (id === "overseer") p = new P.AdaptivePolicy(seed, store.get("overseer", null)); else if (id === "memory") p = new P.AdaptivePolicy(seed); else if (id === "arbiter" || id === "judge") p = new P.RegretPolicy(seed);
  else if (id === "revenant" || id === "learned") p = new P.NeuralPolicy(pilot, seed, 1); else if (id === "echo") p = new P.EchoPolicy(fed.local, pilot, seed); else if (id === "chorus") p = new P.ChorusPolicy(fed.global, pilot, seed); else if (id === "dummy") p = new P.DummyPolicy(); else p = new P.MarkovPolicy(seed);
  return foe.lean ? P.withTemper(p, foe.lean) : p;
}
// The fight happens where you are standing. Nothing is loaded and nothing cuts.
async function duel(f, { sneak = false, versus = false, training = false, statsB, names, winCall } = {}) {
  const foe = f.foe, d = campaign ? DIFFICULTY[campaign.s.difficulty] : DIFFICULTY.standard, a = walker.pos, dx = f.x - a.x, dz = f.z - a.z, gap = Math.hypot(dx, dz) || 1, dir = { x: dx / gap, z: dz / gap }, c = new THREE.Vector3((a.x + f.x) / 2, 0, (a.z + f.z) / 2);
  const hold = f.hold || (f.place?.hall ? { x: f.place.hall.x, z: f.place.hall.z - 1, m: 5 } : { x: f.place.site.x, z: f.place.site.z, m: Math.max(2, f.place.site.r - 9) }); c.x = Math.max(hold.x - hold.m, Math.min(hold.x + hold.m, c.x)); c.z = Math.max(hold.z - hold.m, Math.min(hold.z + hold.m, c.z)); c.y = f.place.y;
  const w = makeWorld(fitStats(campaign ? campaign.s.fit : { ...structuredClone(START_FIT), high: ["lance", "emp"], low: ["servo", "plating", null] }), statsB || foe.stats, { gravity: THEMES[foe.id]?.gravity || 26 }); w.events = []; const g = Math.max(3.4, Math.min(6.2, gap)); w.f[0].x = -g / 2; w.f[1].x = g / 2; if (sneak) { w.f[1].state = "stagger"; w.f[1].dur = 46; }
  f.state = "fight"; if (f.tag) f.tag.visible = false; stage.startDuel(c, dir, me, f.actor); view.show(false); const seed = (foe.seed || 1) + (campaign?.s.fights || 0) * 31, slip = d.slip * (foe.guardian ? softness(foe.id) : foe.ease ?? 1);
  const ai = versus ? null : new P.Controller(mind(training ? { id: "dummy" } : foe, seed), { delay: d.delay, slip: Math.min(0.5, slip), seed }), rec = new Recorder(0), tel = { actions: {}, takenBy: {}, parries: 0, guardBreaks: 0 }; rec.onAction = (x) => { tel.actions[ACTIONS[x]] = (tel.actions[ACTIONS[x]] || 0) + 1; ai?.policy.watch?.(x); };
  score.set(f.boss !== undefined ? foe.id : "husk", 0.62); const k = input.keys, key = (n) => keyName(k[n]); if (training) w.limit = 1e9;
  hud.open(w, names || [["EXILE", campaign ? "body " + (7041 + campaign.s.losses).toLocaleString("en") : ""], [(f.name || foe.name).toUpperCase(), foe.summary]], [key("SP1"), key("SP2")], versus ? "Player 2 uses the arrow keys with , . / or the number pad" : settings.touch ? "" : `<kbd>${key("LEFT")}</kbd> <kbd>${key("RIGHT")}</kbd> move  <kbd>${key("UP")}</kbd> jump  <kbd>${key("BLOCK")}</kbd> block  <kbd>${key("LIGHT")}</kbd> light  <kbd>${key("HEAVY")}</kbd> heavy  <kbd>${key("GRAB")}</kbd> grab  <kbd>${key("DASH")}</kbd> dash  <kbd>${key("OVER")}</kbd> overdrive  <kbd>Tab</kbd> read its mind`);
  input.reset(); input.active = true; input.free = false; hud.call(sneak ? "UNSEEN" : "FIGHT"); if (sneak) hint("behind");
  const r = await new Promise((resolve) => { fight = { w, ai, rec, tel, versus, training, live: true, time: 0, acc: 0, speed: 1, prev: null, finishAt: 0, edge: 0, flee: f.boss === undefined, winCall: winCall || (f.boss !== undefined ? "GUARDIAN DOWN" : "DOWN"), mindLabel: foe.mindName || "", done: resolve }; touchPads(); });
  const F = fight, won = w.winner === 0, p = [0, 1].map((i) => stage.duel.localToWorld(new THREE.Vector3(w.f[i].x, 0, 0))), facing = w.f[0].facing; hud.close(); stage.endDuel(); fight = null; score.intensity = 0.15; input.reset(); input.free = true;
  walker.pos.set(p[0].x, f.place.y, p[0].z); walker.vel.set(0, 0, 0); walker.view = Math.atan2(-(p[1].x - p[0].x), -(p[1].z - p[0].z)); walker.yaw = Math.atan2(dir.x * facing, dir.z * facing); walker.runUp = 0; f.x = p[1].x; f.z = p[1].z; view.show(true); touchPads();
  if (F.quit) return { quit: true, winner: -1 }; let learned = { shared: false };
  if (!versus && !training) {
    telemetry.fights++; if (won) telemetry.wins++; for (const q of ["actions", "takenBy"]) for (const n in tel[q]) telemetry[q][n] = (telemetry[q][n] || 0) + tel[q][n]; telemetry.parries += tel.parries; telemetry.guardBreaks += tel.guardBreaks; store.set("telemetry", telemetry); if (foe.id === "overseer" && ai.policy.counts) store.set("overseer", ai.policy.counts); learned = await fed.learn(rec.samples, settings.share);
  }
  return { winner: w.winner, health: healthFraction(w.f[0]), tel, learned };
}
async function meet(f, sneak) {
  if (busy || fight || scene || f.busy) return; f.busy = true; const token = epoch, r = await duel(f, { sneak }); f.busy = false; if (token !== epoch) return;
  if (r.quit) { f.state = "idle"; f.calmUntil = performance.now() + 7000; const d = new THREE.Vector3(walker.pos.x - f.x, 0, walker.pos.z - f.z).normalize(); walker.pos.addScaledVector(d, 2.5); toast("It let you go."); return; }
  campaign.s.fights++;
  if (r.winner === 0) {
    fell(f); const scrip = campaign.reward(f.foe.level * (f.rich || 1), r.health); toast(`${scrip} scrip.${r.learned.shared ? " The Chorus learned a little from that." : ""}`); f.beaten?.(); if (Math.random() < 0.5) say("foe", BARKS.down[f.foe.seed % BARKS.down.length], { idle: true }); hint("won"); harvest(f, f.module); save();
    for (const o of f.place.foes) if (o !== f && o.state === "idle" && !o.friendly && o.boss === undefined) { o.state = "alert"; o.t = 0; }
  } else { if (r.winner === 1) { campaign.s.losses++; f.state = "idle"; await reprint("husk", r); f.x = f.home.x; f.z = f.home.z; } else { f.state = "idle"; f.calmUntil = performance.now() + 4000; toast("Even, down to the last decimal."); } save(); }
}
function fell(f) { f.state = "down"; f.actor.down = true; if (f.tag) f.tag.visible = false; }
// Whatever it was carrying is still bolted on. Go and get it.
function harvest(f, sure) {
  const rng = new RNG((f.foe.seed ?? 1) ^ 0x77), carried = [...f.foe.carried].filter((m) => !campaign.s.owned.includes(m)); f.actor.parts.forEach((p, k) => {
    const id = carried.length && (rng.next() < 0.2 + 0.03 * f.foe.level || (sure && k === 0)) ? carried.shift() : null, scrip = Math.round(8 + f.foe.level * 3 + rng.next() * 8); part(f, p, { label: id ? MODULES[id].name : p.name[0].toUpperCase() + p.name.slice(1), sub: id ? `${MODULES[id].text} It was using this on you.` : `Pull it off, worth ${scrip} scrip`, act: () => (id ? gain(id) : pay(scrip)) });
  });
}
function part(f, p, o) { const v = new THREE.Vector3(); f.place.things.push({ r: 0.4, reach: 3.8, hold: 1.05, strip: true, body: f, follow: () => (p.obj.getWorldPosition(v), v), x: f.x, y: f.place.y + 0.8, z: f.z, mesh: p.obj, ...o }); }
async function reprint(who, r) {
  await fade(true); const lines = DEFEAT_LINES[who] || DEFEAT_LINES.husk, tip = coach({ ...r.tel, fights: 1 }); await toCradle(); await fade(false); say("vesper", campaign.s.losses % 3 === 1 ? HINTS.lost : lines[campaign.s.losses % lines.length], { urgent: true }).then((ok) => ok && who !== "husk" && say("vesper", tip, { idle: true }));
}

/* ------------------------------------------------------------- The open world */
const places = new Map(); let ordered = [];
const G = { get stage() { return stage; }, get campaign() { return campaign; }, get drift() { return drift; }, difficulty: () => DIFFICULTY[campaign?.s.difficulty || "standard"], hint: (k) => hint(k, true), say: (who, t) => say(who, t), pay, gain, readLog, warpHome, warpFar, event, buy, sell, fit, dressHub,
  tune(line, site) { say("signal", line, { urgent: true }); if (site && campaign) for (const s of drift.near(site.x, site.z, 460)) mark(s); } };
const world = { height: (x, z) => drift.height(x, z), *colliders(x, z) { yield* stage.land.colliders(x, z); for (const p of places.values()) if (Math.abs(p.site.x - x) < p.site.r + 40 && Math.abs(p.site.z - z) < p.site.r + 40) yield* p.colliders; } };
function hint(key, again = false) { const list = campaign ? campaign.s.hints : (hint.hub ||= []); if (!HINTS[key] || scene || (list.includes(key) && !(again && !speech.busy && performance.now() - (hint.last || 0) > 9000))) return; hint.last = performance.now(); say("vesper", HINTS[key], { idle: true }).then(() => {}); if (!list.includes(key)) list.push(key); }
function mark(s) { if (campaign && !campaign.s.seen[s.id]) campaign.s.seen[s.id] = [Math.round(s.x), Math.round(s.z), s.kind]; }
async function openPlace(s) { if (places.has(s.id)) return places.get(s.id).ready; const p = new Place(G, s); places.set(s.id, p); p.ready = p.build().catch((e) => { console.error(e); return p; }); return p.ready; }
function closePlaces() { for (const p of places.values()) p.close(); places.clear(); }
async function enter(next, hub) { // swap the whole world for another
  if (!me) { me = await Actor.create("exile"); stage.scene.add(me.root); } epoch++; hush(); scene = null; closePlaces(); campaign = next; drift = hub ? new Drift(1, true) : campaign.drift; stage.land.open(drift); stage.mode = "roam"; stage.envAt = null; roaming = true; overlay = null; screen.replaceChildren(); $("#letterbox").classList.remove("on"); view.show(true); score.set(hub ? "title" : "map", hub ? 0.05 : 0.12); lastRegion = null; touchPads();
}
async function arrive(x, z, view = 0) { walker.place(x, drift.height(x, z) + 0.05, z, view); stage.land.haze.set(0x1b222b); await Promise.all(drift.near(x, z, 60).map(openPlace)); for (let k = 0; k < 40 && stage.land.stream(x, z, 6); k++) await sleep(0); walker.pos.y = drift.height(x, z) + 0.05; input.reset(); input.active = true; input.free = true; busy = false; }
async function toCradle() { busy = true; const h = drift.fixed.find((s) => s.id === campaign.s.cradle) || drift.hulls[0], p = await openPlace(h); await p.ready; await arrive(p.spawn.x, p.spawn.z, 0); }
async function warpTo(x, z, view) { if (busy) return; busy = true; ui.jump(); await fade(true); await arrive(x, z, view); save(); await fade(false); }
async function warpHome() { if (busy) return; busy = true; ui.jump(); await fade(true); await toCradle(); save(); await fade(false); }
function warpFar(s, reach = 1500 + Math.random() * 4500) { const a = Math.random() * 6.283, x = s.x + Math.sin(a) * reach, z = s.z + Math.cos(a) * reach, g = drift.nearest(x, z, "gate", 700); hint("far"); return g && reach > 900 ? warpTo(g.x, g.z + 6.5, Math.PI) : warpTo(x, z, Math.random() * 6); }

function pay(n) { if (!campaign) return; campaign.s.scrip += n; ui.good(); toast(`${n} scrip.`); save(); }
function gain(id) { if (campaign.s.owned.includes(id)) return pay(Math.round(campaign.price(id) / 2)); campaign.grant(id); ui.good(); toast(`${MODULES[id].name}. Fit it at any bench.`); refresh(); save(); }
function refresh() { for (const p of places.values()) { p.refreshBench(); p.refreshStall(); } }
function buy(id) { if (campaign.s.scrip < campaign.price(id)) { ui.deny(); return hint("poor", true); } if (campaign.buy(id)) { ui.good(); const e = campaign.s.fit[MODULES[id].slot].includes(null) ? campaign.fitModule(id) : "full"; toast(e ? "Bought. It's on your bench." : "Bought and fitted."); refresh(); save(); } }
function sell(id) { if (campaign.sell(id)) { ui.good(); toast("Sold."); refresh(); save(); } else { ui.deny(); toast("You need to keep one weapon core."); } }
function fit(id, isOn) { if (isOn) { if (MODULES[id].slot === "core") return toast("Hold another core to swap this one."); campaign.unfit(id); ui.click(); } else { const e = campaign.fitModule(id); if (e) { ui.deny(); return toast(e); } ui.good(); } refresh(); save(); }
function readLog() { const log = campaign.nextLog(); if (!log) return say("signal", SIGNALS[Math.floor(Math.random() * SIGNALS.length)], { urgent: true }); toast(`${log.title}. ${campaign.s.logs.length} of ${LOGS.length}.`); say(logVoice(log), log.text, { urgent: true }); save(); }
function event(place, e, choice, rng) {
  if (campaign.s.events.includes(e.id)) { place.zone = null; place.things = place.things.filter((t) => !t.event); return; } const before = campaign.s.scrip, got = campaign.resolveEvent(e, choice, rng); if (!got) { ui.deny(); return hint("poor", true); }
  place.things = place.things.filter((t) => !t.event); place.gates = place.gates.filter((g) => !g.event); place.zone = null; for (const l of place.labels) if (l.userData.event) l.visible = false; place.finish("event"); ui.good();
  say("narrator", got.text, { urgent: true }).then(() => { if (got.log) { toast(got.log.title); say(logVoice(got.log), got.log.text); } }); if (got.module) toast(`${MODULES[got.module].name}. Fit it at any bench.`); else if (campaign.s.scrip !== before) toast(`${Math.abs(campaign.s.scrip - before)} scrip ${campaign.s.scrip > before ? "found" : "spent"}.`); if (got.module) refresh();
  if (got.fight) place.pack("woken", place.site.x + 5, place.site.z - 5, 1, 0.3, { alert: true }); save();
}

let lastRegion = null, saveT = 0, slowT = 0, aimed = null, progress = 0, spent = false, workT = 0, before = new THREE.Vector3(), ray = new THREE.Raycaster(), heard = new Set(), aimT = 0, rate = 0; const flying = [];
function roam(dt) {
  const s = campaign?.s, still = busy || !!overlay, ctl = still ? { x: 0, y: 0, sprint: false, jump: false, act: false } : input.roam(); if (still) input.look.x = input.look.y = 0; before.copy(walker.pos); walker.update(dt, ctl, world, input.look, settings.sense); input.flush(); const p = walker.pos;
  if (walker.jumped) { ui.step(); walker.jumped = false; } if (walker.boosted) { stage.burst(p, 0x7fe3ff, 26, { up: -4, speed: 4, life: 0.4 }); ui.click(); walker.boosted = false; } if (walker.landed) { stage.shake = Math.max(stage.shake, 0.12); ui.step("plate"); walker.landed = false; } if (walker.stride > (walker.speed > 7 ? 2.6 : 1.7)) { walker.stride = 0; ui.step("plate"); }
  me.roam(p, walker.yaw, walker.speed, dt, walker.ground ? 0 : 0.3); me.root.position.y = p.y; me.root.visible = walker.dist > 1; walker.camera(stage, world, dt); stage.land.stream(p.x, p.z, 1);
  slowT -= dt; if (slowT <= 0) { slowT = 0.35; housekeeping(p, s); }
  for (const pl of ordered) { pl.tick?.(stage.time); pl.updateDoors(p, dt); for (const f of pl.foes) live(f, p, dt); if (pl.zone) zone(pl, p, dt); for (const g of [...pl.gates]) cross(g, before, p); } story(p);
  work(ctl, p, dt); if (s) { rate = campaign.pass(dt, p.z); s.walked += before.distanceTo(p) < 5 ? before.distanceTo(p) : 0; if ((saveT -= dt) < 0) { saveT = 6; save(); } }
  for (let k = flying.length - 1; k >= 0; k--) { const q = flying[k]; q.t += dt * 2.3; if (q.t >= 1) { q.mesh.removeFromParent(); flying.splice(k, 1); continue; } q.mesh.position.lerpVectors(q.from, new THREE.Vector3(p.x, p.y + 1.1, p.z), q.t * q.t); q.mesh.position.y += Math.sin(q.t * Math.PI) * 0.8; q.mesh.scale.copy(q.scale).multiplyScalar(1 - q.t * 0.8); q.mesh.rotation.x += dt * 9; q.mesh.rotation.z += dt * 7; }
}
function housekeeping(p, s) {
  const near = drift.near(p.x, p.z, stage.q.view * 40 + 20); let opened = 0; near.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); for (const q of near) if (!places.has(q.id) && !opened) { openPlace(q); opened++; }
  for (const [id, pl] of places) if (Math.hypot(pl.site.x - p.x, pl.site.z - p.z) > pl.site.r + stage.q.view * 40 + 110 && !scene) { pl.close(); places.delete(id); }
  ordered = [...places.values()].filter((q) => Math.hypot(q.site.x - p.x, q.site.z - p.z) < q.site.r + 60); stage.sources = [...[...stage.land.tiles.values()].flatMap((t) => t.lamps), ...[...places.values()].flatMap((t) => t.lamps)];
  for (const pl of places.values()) for (const t of pl.things) if (t.mesh && !t.body) t.mesh.visible = (t.x - p.x) ** 2 + (t.z - p.z) ** 2 < 4200;
  if (!s) { view.compass(p, walker.view, []); view.purse(""); view.bench(""); view.hint(`<kbd>W A S D</kbd> walk <kbd>Mouse</kbd> look <kbd>E</kbd> or mouse button, hold to work <kbd>Esc</kbd> settings`); return; }
  for (const q of near) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < 95) mark(q); if (d < q.r + 12) { if (["trader", "relay", "gate", "doors"].includes(q.kind)) hint(q.kind); if (q.kind === "event" && places.get(q.id)?.event && !places.get(q.id).told && d < q.r) { places.get(q.id).told = true; if (!places.get(q.id).done("event")) say("narrator", places.get(q.id).event.text, { idle: true }); } } }
  for (const pl of ordered) if (pl.spawn && pl.site.kind === "hull" && Math.hypot(pl.spawn.x - p.x, pl.spawn.z - p.z) < 3.4 && s.cradle !== pl.site.id) { s.cradle = pl.site.id; toast("You'll be printed here from now on."); hint("cradle"); save(); }
  (s.walkedOn ||= {})[Math.floor(p.x / 96) + "," + Math.floor(p.z / 96)] = 1; const r = drift.region(p.x, p.z); if (r.id !== lastRegion) { lastRegion = r.id; view.region(r.name, `Danger ${Math.round(drift.levelAt(p.x, p.z) * 10) / 10}`); } const w = drift.biomes(p.x, p.z), top = Object.keys(w).sort((a, b) => w[b] - w[a])[0]; if (w[top] > 0.9 && !s.hints.includes("biome_" + top) && !speech.busy && !scene && s.flags.met_scout) { s.hints.push("biome_" + top); say("vesper", BIOME_LINES[top], { idle: true }); }
  if (s.flags.met_scout && s.walked > 60 && !s.hints.includes("talk") && s.chapter > 0) hint("talk"); if (s.chapter > 0) hint("lamps");
  const next = drift.hulls[s.chapter], marks = [{ x: next.x, z: next.z, sign: "◆", color: "#ffb067", text: s.ending ? "" : CHAPTERS[s.chapter].name, keep: !s.ending }, { x: p.x, z: p.z - 1e5, sign: "Inward", bare: true, color: "#ffffff88", text: "" }]; if (Math.abs((next.x - p.x) / Math.max(1, Math.abs(next.z - p.z))) < 0.35 && next.z < p.z) marks.pop(); for (const q of near) if (s.seen[q.id] && q.kind !== "hull") marks.push({ x: q.x, z: q.z, sign: MARK[q.kind][0], color: MARK[q.kind][1] }); view.compass(p, walker.view, marks);
  view.purse(`<b>${s.scrip}</b> scrip<br><b>${s.outsideYears.toFixed(2)}</b> years outside<br>A day here is <b>${rate < 0.05 ? (rate * 365.25).toFixed(1) + "</b> days" : rate.toFixed(2) + "</b> years"}`); view.hint(settings.touch ? "" : `<kbd>E</kbd> work <kbd>Space</kbd> jump <kbd>Shift</kbd> run <kbd>V</kbd> talk to Vesper <kbd>M</kbd> map${speech.busy ? " <kbd>F</kbd> skip line" : ""}`);
  const b = ordered.find((q) => q.bench && Math.hypot(q.bench.x - p.x, q.bench.z - p.z) < 5 && q.things.some((t) => t.bench)); if (b) { hint("bench"); const u = usage(s.fit), t = fitStats(s.fit); view.bench(`<b>Your frame</b> CPU ${u.cpu} / ${s.cpu}, grid ${u.grid} / ${s.grid}<br>Shield ${Math.round(t.shield)}, armor ${Math.round(t.armor)}, hull ${Math.round(t.hull)}, damage ×${t.damage.toFixed(2)}, speed ${t.speed.toFixed(1)}`); } else view.bench("");
}
// Can one point see the other, or is there a wall in the way?
function blocked(pl, a, b) { const n = Math.ceil(Math.hypot(a.x - b.x, a.z - b.z) / 0.6); for (let k = 1; k < n; k++) { const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n; for (const c of pl.colliders) if (c.y1 - c.y0 > 1.2 && c.y0 < pl.y + 1 && (c.r !== undefined ? Math.hypot(c.x - x, c.z - z) < c.r : Math.abs(c.x - x) < c.hw && Math.abs(c.z - z) < c.hd)) return true; } return false; }
function live(f, p, dt) {
  if (!f.actor || f.state === "fight") return; const dx = p.x - f.x, dz = p.z - f.z, d = Math.hypot(dx, dz), a = f.actor; let speed = 0; const turn = (want, k = 5) => { let q = want - f.yaw; q = Math.atan2(Math.sin(q), Math.cos(q)); f.yaw += q * (1 - Math.exp(-k * dt)); };
  if (f.sitting && !f.sat) { f.sat = true; a.look = { ...a.look, clips: { ...a.look.clips, idle: "Sitting" } }; }
  if (f.friendly) { if (d < 6 && !f.sitting) turn(Math.atan2(dx, dz), 2.5); } else if (f.boss !== undefined) { if (f.state !== "down") turn(d < 26 ? Math.atan2(dx, dz) : 0, 2); }
  else if (f.state === "idle") {
    if (d > 60) return; const sees = d < 16 && Math.abs(dy(p, f)) < 4 && !blocked(f.place, f, p), facing = (Math.sin(f.yaw) * dx + Math.cos(f.yaw) * dz) / (d || 1), calm = !!scene || performance.now() < (f.calmUntil || 0); if (f.tag) f.tag.visible = sees; if (f.tag?.visible) f.tag.position.set(f.x, f.y + a.look.height + 0.75, f.z); if (sees) hint("foe");
    if (!calm && !busy && (f.alert || (sees && facing > 0.15))) { f.state = "alert"; f.t = 0; view.foeName = f.foe.name.toUpperCase(); const b = BARKS[f.foe.temper]; say("foe", b[f.foe.seed % b.length], { idle: true }); ui.deny(); } else if (!calm && sees && d < 3.6) return void meet(f, true);
    f.t -= dt; if (f.t <= 0) { f.t = 3 + Math.random() * 4; const q = Math.random() * 6.283, l = Math.random() * f.roam; f.goal = { x: f.home.x + Math.cos(q) * l, z: f.home.z + Math.sin(q) * l }; } if (f.goal) { const gx = f.goal.x - f.x, gz = f.goal.z - f.z, l = Math.hypot(gx, gz); if (l > 0.4) { turn(Math.atan2(gx, gz), 3); speed = 1.2; f.x += gx / l * speed * dt; f.z += gz / l * speed * dt; } }
  } else if (f.state === "alert") {
    f.t += dt; turn(Math.atan2(dx, dz), 8); if (f.tag) { f.tag.visible = true; f.tag.position.set(f.x, f.y + a.look.height + 0.75, f.z); } if (Math.hypot(p.x - f.home.x, p.z - f.home.z) > (f.hold ? f.hold.m + 14 : 30)) { f.state = "idle"; f.alert = false; f.t = 0; f.goal = { ...f.home }; }
    else if (d < 5.4 && !scene && f.t > 0.5 && !blocked(f.place, f, p) && Math.abs(dy(p, f)) < 2.5) return void meet(f, false); else if (f.t > 0.7 && d > 3 && !blocked(f.place, f, p)) { speed = 3.4; f.x += dx / d * speed * dt; f.z += dz / d * speed * dt; }
  }
  a.roam({ x: f.x, y: f.y, z: f.z }, f.yaw, speed, dt);
}
const dy = (p, f) => p.y - f.y;
function cross(g, a, b) { const c = Math.cos(g.yaw), s = Math.sin(g.yaw), side = (p) => (p.x - g.x) * s + (p.z - g.z) * c, u = side(a), v = side(b); if (busy || u * v > 0 || (u === 0 && v === 0) || Math.abs(u - v) > 4) return; const along = (b.x - g.x) * c - (b.z - g.z) * s; if (Math.abs(along) > g.w / 2) return; if (g.once) { if (g.used) return; g.used = true; } ui.veil(); if (g.x !== undefined) stage.burst({ x: g.x, y: b.y + 1.2, z: g.z }, 0xffc890, 40, { grav: 1, speed: 6 }); g.act(); }
function zone(pl, p, dt) { const z = pl.zone, d = Math.hypot(p.x - z.x, p.z - z.z); if (d > z.r) { z.t = Math.max(0, z.t - dt); return; } z.t += z.moving ? (walker.speed > 1 ? dt : 0) : dt; view.target({ label: `${Math.min(100, Math.round(z.t / z.need * 100))}%`, sub: "" }, Math.min(1, z.t / z.need)); if (z.t >= z.need) { pl.zone = null; z.act(); } }

// Hands. Look at a thing, hold, and it comes away.
function work(ctl, p, dt) {
  let best = null, score = 1.35; const free = document.pointerLockElement !== stage.canvas && input.pointer && !busy ? input.pointer : null, ndc = free ? { x: free.x / innerWidth * 2 - 1, y: 1 - free.y / innerHeight * 2 } : { x: 0, y: 0 }; ray.setFromCamera(ndc, stage.camera); const o = ray.ray.origin, r = ray.ray.direction;
  if (!busy && !overlay) for (const pl of ordered) for (const t of pl.things) { if (t.spin && t.mesh) t.mesh.rotation.y += dt * 0.8; const at = t.follow ? t.follow() : t; if (Math.hypot(at.x - p.x, at.y - p.y - 1.1, at.z - p.z) > t.reach || (t.enabled && !t.enabled())) continue; const x = at.x - o.x, y = at.y - o.y, z = at.z - o.z, l = x * r.x + y * r.y + z * r.z; if (l < 0) continue; const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - l * l)) / (t.r + 0.028 * l); if (off < score) { score = off; best = { t, pl }; } }
  if (!best && ordered.some((q) => q.zone && Math.hypot(p.x - q.zone.x, p.z - q.zone.z) < q.zone.r)) return;
  if (best?.t !== aimed) { if (aimed?.mesh && aimed.rest) aimed.mesh.position.copy(aimed.rest); aimed = best?.t || null; progress = 0; aimT = 0; spent = ctl.act && spent; if (aimed?.mesh) aimed.rest = aimed.mesh.position.clone(); }
  if (!aimed) { spent = ctl.act; return view.target(null, 0, free); } aimT += dt; if (aimed.strip) hint("look"); if (aimT > 0.75 && aimed.voice && !heard.has(aimed.voice) && !scene && !speech.busy) { heard.add(aimed.voice); say("vesper", aimed.voice, { idle: true }); }
  const auto = settings.dwell && !aimed.bench && !aimed.stall && aimT > 0.35, hold = (ctl.act && !spent) || auto; if (!ctl.act) spent = false; progress = Math.max(0, progress + (hold ? dt / aimed.hold : -dt * 2.5));
  if (hold) { const at = aimed.follow ? aimed.follow() : aimed; if ((workT -= dt) < 0) { workT = 0.13; if (aimed.strip) { ui.wrench(); stage.burst(at, 0xffb060, 7, { speed: 3.2, life: 0.3 }); } } if (aimed.mesh && aimed.strip) { const j = 0.02 + progress * 0.05; aimed.mesh.position.set(aimed.rest.x + (Math.random() - 0.5) * j, aimed.rest.y + (Math.random() - 0.5) * j, aimed.rest.z + (Math.random() - 0.5) * j); } let q = Math.atan2(at.x - p.x, at.z - p.z) - walker.yaw; q = Math.atan2(Math.sin(q), Math.cos(q)); if (walker.speed < 0.5) walker.yaw += q * Math.min(1, dt * 8); me.talk = 0; }
  if (progress >= 1) {
    const t = aimed, pl = best.pl; progress = 0; spent = true; if (t.strip || (t.mesh && !t.bench && !t.stall)) { pl.things = pl.things.filter((x) => x !== t); if (t.strip) ui.tear(); if (t.mesh) { t.mesh.position.copy(t.rest); stage.scene.attach(t.mesh); flying.push({ mesh: t.mesh, from: t.mesh.position.clone(), scale: t.mesh.scale.clone(), t: 0 }); } stage.burst(t.follow ? t.mesh.position : t, 0xffd090, 36, { speed: 6 }); } else ui.click(); aimed = null; t.act();
  }
  view.target(aimed, progress, free);
}

/* -------------------------------------------------------------- The story */
// Plays a scene while you walk about. Choices appear as arches to go through.
async function play(steps, flags, { place, body, choose }) {
  const mine = epoch, queue = [...steps]; while (queue.length) {
    const s = queue.shift(); if (mine !== epoch) return false; if (s.if) { queue.unshift(...(s.if(flags) ? s.then : s.else || [])); continue; } if (s.ending) continue;
    if (s.choices) { const k = await (choose || arches)(place, s.choices, body); if (mine !== epoch) return false; const c = s.choices[k]; Object.assign(flags, c.set || {}); if (c.spare || c.scrap) campaign.resolveGuardian(place.site.chapter, !!c.spare); await say("exile", c.text, { urgent: true }); queue.unshift(...(c.reply || [])); continue; }
    if (s.who === "exile" && me) me.talk = 2; const b = place?.boss; if (b?.actor && s.who === b.foe.id) b.actor.talk = 2; await say(s.who, fill(s.text, flags.trust || 0)); if (mine !== epoch) return false;
  } return true;
}
function arches(place, choices, body) {
  hintNow("arches"); return new Promise((done) => { const h = place.hall, made = [], pick = (k) => { for (const g of made) g.remove(); place.things = place.things.filter((t) => !t.fate); done(k); }; const gates = choices.map((c, k) => [c, k]).filter(([c]) => !(body && c.scrap)), z = h.z + 6 + (walker.pos.z > h.z + 4.5 && walker.pos.z < h.z + 7.5 ? -2.5 : 0);
    gates.forEach(([c, k], n) => made.push(place.arch(h.x + (n - (gates.length - 1) / 2) * 5.6, z, 0, c.text, () => pick(k), { sub: c.hint || "", color: body ? 0x7df0ae : 0xffb067 })));
    if (body) { const k = choices.findIndex((c) => c.scrap); let left = body.actor.parts.length; body.actor.parts.forEach((p) => part(body, p, { fate: true, label: p.name[0].toUpperCase() + p.name.slice(1), sub: choices[k].text, hold: 1.5, act: () => { if (--left <= 0) pick(k); else if (left === body.actor.parts.length - 1) for (const g of made) g.remove(); } })); } });
}
const hintNow = (k) => { if (campaign && !campaign.s.hints.includes(k)) { campaign.s.hints.push(k); say("vesper", HINTS[k]); } };
function story(p) {
  if (!campaign || busy || fight || scene) return; for (const pl of ordered) { const h = pl.hall, b = pl.boss; if (!h || !b?.actor || b.state === "down" || !campaign.open(pl.site.chapter)) continue; const inHall = Math.abs(p.x - h.x) < h.w / 2 - 1 && Math.abs(p.z - h.z) < h.h / 2 - 1; const c = CHAPTERS[pl.site.chapter], flags = campaign.s.flags;
    const printed = pl.site.chapter === 0 && !flags.met_scout && Math.hypot(p.x - pl.spawn.x, p.z - pl.spawn.z) < 30; if (!flags["met_" + c.id] && (inHall || printed)) return void intro(pl, c); if (flags["met_" + c.id] && inHall) { hint("ring"); if (Math.hypot(p.x - b.x, p.z - b.z) < 5.6 && performance.now() > (b.calmUntil || 0)) return void guardian(pl, c); } }
}
async function intro(pl, c) {
  scene = "intro"; const flags = campaign.s.flags; flags.trust = campaign.trust; if (pl.site.chapter) view.region("The " + c.name, c.blurb); score.set(c.enemy, 0.15);
  // The first scene starts at your cradle, so its arches stand near you there.
  const at = pl.site.chapter === 0 ? { ...pl.hall } : null; if (at) { pl.hall = { ...at, x: pl.site.x + pl.home.cx, z: pl.spawn.z - 9.8 }; } const mine = epoch, ok = await play(c.intro, flags, { place: pl }); if (at) pl.hall = at; if (mine !== epoch) return; scene = null; if (ok) { flags["met_" + c.id] = 1; save(); if (!pl.site.chapter) hint("walk"); }
}
async function guardian(pl, c) {
  const b = pl.boss, k = pl.site.chapter, token = epoch, stats = { ...b.foe.stats }; let weak = 1 - campaign.wearOn(k); if (k === 6) weak *= 1 - 0.04 * campaign.trust; for (const n of ["shield", "armor", "hull"]) stats[n] = Math.round(stats[n] * weak); hush(); const r = await duel(b, { statsB: stats }); if (token !== epoch) return;
  if (r.quit) { b.state = "idle"; b.calmUntil = performance.now() + 5000; return; } campaign.s.fights++;
  if (r.winner !== 0) { b.state = "idle"; b.x = b.home.x; b.z = b.home.z; if (r.winner === 1) { campaign.s.losses++; campaign.addWear(k); await reprint(c.enemy, r); if (campaign.wearOn(k)) toast(`The marks you left are still there. It starts ${Math.round(campaign.wearOn(k) * 100)}% weaker.`); } else { b.calmUntil = performance.now() + 4000; toast("Even, down to the last decimal. Again."); } return save(); }
  fell(b); if (pl.ring) pl.ring.visible = false; const scrip = campaign.reward(k, r.health, true); toast(`${scrip} scrip.`); save(); scene = "win"; if (c.id !== "chorus") hintNow("body"); const ok = await play(c.win, campaign.s.flags, { place: pl, body: c.id === "chorus" ? null : b }); if (!ok) return; scene = null; pl.finish("boss");
  if (k === 6) { campaign.clear?.(6); if (!campaign.s.cleared.includes(6)) campaign.s.cleared.push(6); save(); return ending(pl); } campaign.finishChapter(k); save(); refresh(); const got = campaign.s.owned.includes("t_" + c.id); toast(`Your frame can carry 9 more CPU and grid.${got ? ` You kept ${MODULES["t_" + c.id].name}.` : ""}`); say("vesper", coach({ ...r.tel, fights: 1 }), { idle: true }); score.set("map", 0.12);
}
async function ending(pl) {
  scene = "ending"; const mine = epoch, list = campaign.endings(), k = await arches(pl, list.map((id) => ({ text: ENDINGS[id].choice, hint: ENDINGS[id].hint }))); if (mine !== epoch) return; const id = list[k], e = ENDINGS[id]; await say("exile", e.choice); score.set("chorus", 0.4); let away = false;
  const leave = async () => { if (away) return; away = true; busy = true; await fade(true); stage.mode = "space"; view.show(false); $("#letterbox").classList.add("on"); stage.spaceEye.set(...(id === "fall" ? [0, 0.4, 4.2] : id === "vigil" ? [-3, 1.2, 9] : [-16, 7, 38])); stage.spaceAim.set(0, 0, 0); stage.spaceRoll = 0.1; stage.spaceNow.set(-3, 1.5, 10); await fade(false); };
  for (const s of e.text.flatMap((q) => (q.if ? (q.if(campaign.s.flags) ? q.then : []) : [q]))) { if (s.who === "narrator") await leave(); await say(s.who, s.text); if (mine !== epoch) return; } await leave();
  const s = campaign.s; s.ending = id; const kept = store.get("endings", []); if (!kept.includes(id)) store.set("endings", [...kept, id]); s.at = null; store.set("save3", s); score.set("title", 0.2); show(`<div class="ending"><div><h1>${e.title}</h1><p>${(7041 + s.losses).toLocaleString("en")} bodies. ${s.fights} fights. ${campaign.trust} guardians spared. ${(s.walked / 1000).toFixed(1)} km on foot. ${Math.round(s.outsideYears).toLocaleString("en")} years outside.</p><p class="dim">You've seen ${store.get("endings", []).length} of ${Object.keys(ENDINGS).length} endings. Press any key.</p></div></div>`);
  await sleep(1500); await new Promise((r) => { const go = () => { removeEventListener("keydown", go); removeEventListener("pointerdown", go); r(); }; addEventListener("keydown", go); addEventListener("pointerdown", go); }); await threshold();
}

/* ------------------------------------------------------ The Threshold: the menu */
async function threshold() { busy = true; await fade(true); await enter(null, true); await arrive(0, 4.6, 0); view.hint(""); const t = $("#logo"); t.classList.add("on"); await fade(false); hint("hub"); }
function dressHub(P) {
  const s = store.get("save3", null), ok = s?.version === 3, clear = () => { for (const g of [...P.gates]) g.remove(); }, ring = (list, r) => list.forEach(([t, sub, color, act], k) => { const a = (k - (list.length - 1) / 2) * (list.length > 5 ? 0.6 : 0.5); P.arch(Math.sin(a) * r, -Math.cos(a) * r, -a, t, act, { sub, color, once: false }); }), back = (r) => P.arch(0, r, 0, "Back", main, { color: 0x7fe3ff, once: false });
  const main = () => { clear(); ring([...(ok ? [["Continue", `${s.ending ? "The Drift, after the end" : "The " + CHAPTERS[s.chapter].name}, ${(s.walked / 1000).toFixed(1)} km walked`, 0x7df0ae, () => begin(new Campaign(s))]] : []), ["New descent", ok ? "Your old journey stays until you pick a door" : "Wake up", 0xffb067, fresh], ["Sparring", "Every guardian, any order", 0xb98cff, spar]], 11); };
  const fresh = () => { clear(); ring(Object.entries(DIFFICULTY).map(([k, d]) => [d.name, d.text + (ok ? " Replaces your journey." : ""), { story: 0x7df0ae, standard: 0xffb067, relentless: 0xff6a4c }[k], () => { telemetry = blankTelemetry(); store.set("telemetry", telemetry); begin(new Campaign(newCampaign(crypto.getRandomValues(new Uint32Array(1))[0] || 1, k))); }]), 18); back(8); };
  const spar = () => { clear(); const list = ["scout", "sentinel", "overseer", "arbiter", "revenant", "echo", "chorus"].map((id) => [CAST[id].name, ENEMIES[id].mind, 0xb98cff, () => bout(P, id)]); ring([...list, ["TRAINING", "It holds still and heals", 0x7fe3ff, () => bout(P, "dummy")], ["TWO PLAYERS", "On one keyboard", 0x7fe3ff, () => bout(P, "versus")]], 15); back(9); }; main();
  P.solid(5, 3, 0.7, 1.1, 0.5, 0x37424a); P.g.box([5, P.y + 1.15, 3], [0.5, 0.08, 0.3], 0xff9bd2, 0, { power: 1.8 }); const t = { x: 5, y: P.y + 1.15, z: 3, r: 0.45, reach: 4, hold: 1, voice: HINTS.share, get label() { return `Teach the Chorus: ${!fed.live ? "unavailable" : settings.share ? "on" : "off"}`; }, get sub() { return fed.live ? "After each fight your browser sends small, clipped, noised changes to its network, never your inputs. To stop abuse, the server keeps a scrambled form of your network address that changes daily. Hold to change." : "This copy of the game has no shared server, so nothing is sent."; }, act: () => { if (!fed.live) return ui.deny(); settings.share = !settings.share; settings.asked = true; saveSettings(); toast(settings.share ? "The Chorus will learn from you." : "Nothing will be sent."); } }; P.things.push(t); P.text("Teach the Chorus", 5, 1.9, 3, { size: 0.24 });
}
async function begin(c) { if (busy) return; busy = true; await fade(true); $("#logo").classList.remove("on"); chatLog = []; await enter(c, false); const at = c.s.at; if (at) await arrive(at[0], at[1], at[2]); else await toCradle(); save(); await fade(false); if (c.s.ending) hint("after"); }
async function bout(P, id) {
  if (fight || busy) return; busy = true; $("#logo").classList.remove("on"); const versus = id === "versus", training = id === "dummy", who = versus ? "echo" : training ? "husk" : id, d = DIFFICULTY.standard, seed = Date.now() >>> 0, G0 = { ...(await import("./story/foes.js")) }, foe = versus || training ? { id: who, stats: versus ? fitStats({ ...structuredClone(START_FIT), high: ["lance", "emp"], low: ["servo", "plating", null] }) : { ...enemyStats("husk", d), sp1: null }, look: {}, summary: "", name: "", mindName: "" } : G0.makeGuardian(who, seed, d);
  const f = await P.foe(walker.pos.x * 0.35, walker.pos.z * 0.35, foe, { friendly: true, boss: 0, name: CAST[who]?.name || "DUMMY", hold: { x: 0, z: 0, m: 6 } }); busy = false; const r = await duel(f, { versus, training, names: versus ? [["PLAYER 1", ""], ["PLAYER 2", ""]] : training ? [["EXILE", ""], ["DUMMY", ""]] : undefined }); f.actor.dispose(); P.foes = P.foes.filter((q) => q !== f); if (!r.quit) { toast(r.winner < 0 ? "A draw." : versus ? `Player ${r.winner + 1} wins.` : r.winner === 0 ? "You win." : `${CAST[who].name} wins.`); if (!versus) say("vesper", coach({ ...r.tel, fights: 1 }), { urgent: true }); }
}

/* -------------------------------------------------------- Panels and keys */
function openPanel(name, pause = false) { document.body.classList.add("panelled"); overlay = { name, pause }; input.reset(); input.active = false; if (document.pointerLockElement) { document.exitPointerLock(); } touchPads(); }
function closePanel() { document.body.classList.remove("panelled"); overlay = null; screen.replaceChildren(); input.reset(); input.active = true; last = performance.now(); touchPads(); }
function pauseMenu() {
  if (overlay && overlay.name !== "settings") return; if (!roaming || busy) return; openPanel("pause", true); hush.paused = true;
  show(`<div class="sheet"><div class="panel"><h2>${fight ? "Paused" : "EXODUS"}</h2><div class="row"><button class="main" id="go" autofocus>Resume</button><button id="set">Settings</button>${campaign && !fight ? `<button id="logs">Logs</button>` : ""}${fight ? `<button id="quit">Leave the fight</button>` : campaign ? `<button id="out">Save and return to the Threshold</button>` : ""}</div></div></div>`);
  on({ "#go": closePanel, "#set": () => { overlay = { name: "settings", pause: true }; settingsScreen(() => { overlay = { name: "settings", pause: true }; pauseMenu(); }); }, "#logs": logs, "#quit": () => { closePanel(); if (fight?.live) { fight.quit = true; fight.live = false; fight.finishAt = 0; fight.done(fight.w); } }, "#out": () => { save(); closePanel(); threshold(); } });
}
function logs() { const have = LOGS.filter((l) => campaign.s.logs.includes(l.id)); show(`<div class="sheet"><div class="panel"><h2>Logs</h2><p class="dim">${have.length} of ${LOGS.length} found</p><div class="logs">${have.map((l) => `<div><h3>${esc(l.title)}</h3><p>${esc(l.text)}</p></div>`).join("") || "<p>Nothing yet. People left things in the wrecks.</p>"}</div><div class="row"><button class="main" data-back autofocus>Back</button></div></div></div>`); on({ "[data-back]": () => { overlay = { name: "settings", pause: true }; pauseMenu(); } }); }
function mapPanel() { openPanel("map"); show(`<div class="sheet mapsheet"></div>`); $(".mapsheet").append(view.map(drift, campaign.s, walker.pos, walker.view)); }
let ear = null;
async function talk() { // hold V and speak
  if (!campaign || fight || busy || overlay || ear) return; if (!canListen) return chat(); hush(); view.say("exile", "Listening…"); let mic; try { mic = ear = listen((t) => view.say("exile", t || "Listening…")); } catch { ear = null; return chat(); }
  let text = ""; try { text = await mic.text; } catch (e) { toast(e.message === "not-allowed" ? "The microphone is blocked. Type to her instead." : "I couldn't hear you. Type to her instead."); ear = null; view.say(null); return chat(); } ear = null; view.say(null); if (!text) return; const mine = epoch, r = await reply(text, chatContext(campaign, telemetry, settings.share && fed.live), chatLog.slice(-6), settings.voice); if (mine !== epoch) return; chatLog.push({ role: "user", content: text }, { role: "assistant", content: r.text }); say("vesper", r.text, { urgent: true });
}
addEventListener("keydown", (e) => {
  if (e.repeat) return; const typing = e.target.closest?.("input, select");
  if (e.code === "Escape") { if (overlay?.name === "pause") closePanel(); else if (overlay?.name === "map" || overlay?.name === "chat") closePanel(); else if (overlay) screen.querySelector("[data-back]")?.click(); else pauseMenu(); return; }
  if (typing || input.capture) return; if (e.code === "Tab" && fight && !overlay) { e.preventDefault(); hud.showMind = settings.mind = !hud.showMind; saveSettings(); }
  if (e.code === "KeyF" && roaming && !fight && !overlay) skip(); if (!roaming || fight || busy) return; if (e.code === "KeyM" && campaign) { if (overlay?.name === "map") closePanel(); else if (!overlay) mapPanel(); } if (overlay) return; if (e.code === "KeyV") talk(); if (e.code === "KeyT" && campaign) { e.preventDefault(); chat(); }
});
addEventListener("keyup", (e) => { if (e.code === "KeyV") ear?.stop(); });
document.addEventListener("pointerlockchange", () => { const on = document.pointerLockElement === stage?.canvas; if (locked && !on && !overlay && !busy) pauseMenu(); locked = on; }); let locked = false;
document.addEventListener("visibilitychange", () => { if (document.hidden) { save(); pauseMenu(); } }); addEventListener("pagehide", save);
addEventListener("pointerdown", startAudio); addEventListener("keydown", startAudio);

/* Settings */
async function settingsScreen(back) {
  const opt = (v, list) => list.map(([k, n, off]) => `<option value="${k}" ${k === v ? "selected" : ""} ${off ? "disabled" : ""}>${n}</option>`).join(""), range = (k, n) => `<label class="set"><span>${n}</span><input type="range" min="0" max="1" step="0.05" value="${volume[k]}" data-v="${k}"></label>`;
  show(`<div class="sheet"><div class="panel"><h2>Settings</h2>
    <label class="set"><span>Graphics</span><select id="q">${opt(settings.quality, [["low", "Low"], ["medium", "Medium"], ["high", "High"]])}</select></label>
    <label class="set"><span>Calm effects</span><input type="checkbox" id="calm" ${settings.calm ? "checked" : ""}><small>Less screen shake, flash and distortion.</small></label>
    <label class="set"><span>Touch controls</span><input type="checkbox" id="touchOn" ${settings.touch ? "checked" : ""}></label>
    <label class="set"><span>Hover to work</span><input type="checkbox" id="dwell" ${settings.dwell ? "checked" : ""}><small>Look at a part to pull it free, without holding anything down.</small></label>
    <label class="set"><span>Look speed</span><input type="range" min="0.3" max="2.5" step="0.1" value="${settings.sense}" id="sense"></label>
    ${range("master", "Volume")}${range("voice", "Voices")}${range("music", "Music")}${range("sfx", "Effects")}
    <label class="set"><span>Vesper's answers</span><select id="voice"><option>Checking…</option></select><small id="voiceNote"></small></label>
    <label class="set"><span>Teach the Chorus</span><input type="checkbox" id="share" ${settings.share && fed.live ? "checked" : ""} ${fed.live ? "" : "disabled"}><small>Sends clipped, noised weight changes after fights, never your inputs. The server keeps a scrambled, daily-changing form of your network address to stop abuse. ${fed.live ? `Shared model round ${fed.round}, built from ${fed.players} updates.` : "This copy of the game has no shared server, so nothing is sent. The Echo still learns from you, on this device."}</small></label>
    <h3 style="font-size:1rem">Fighting keys</h3><p class="dim">Moving uses the same direction, block and dash keys. The others are fixed: space jumps, E works on things, V talks to Vesper, T types to her, M is the map and F skips a line. When you hold V, Chrome and Edge send what you say to their maker's speech service to turn it into text. Typing with T doesn't.</p><div class="keys">${Object.keys(DEFAULT_KEYS).map((k) => `<div>${KEY_LABELS[k]}<button data-key="${k}">${keyName(input.keys[k])}</button></div>`).join("")}</div>
    <div class="row"><button class="main" data-back>Done</button><button id="keysReset">Reset keys</button><button id="forget">Make the Echo and Overseer forget me</button></div></div></div>`);
  $("#q").onchange = (e) => { settings.quality = e.target.value; stage.scaleDown = 1; stage.setQuality(settings.quality); saveSettings(); };
  $("#calm").onchange = (e) => { settings.calm = stage.calm = e.target.checked; saveSettings(); }; $("#touchOn").onchange = (e) => { settings.touch = e.target.checked; saveSettings(); touchPads(); }; $("#dwell").onchange = (e) => { settings.dwell = e.target.checked; saveSettings(); }; $("#sense").oninput = (e) => { settings.sense = Number(e.target.value); saveSettings(); };
  $("#share").onchange = (e) => { settings.share = e.target.checked; settings.asked = true; saveSettings(); };
  screen.querySelectorAll("[data-v]").forEach((r) => { r.oninput = () => { volume[r.dataset.v] = Number(r.value); applyVolume(); saveSettings(); }; });
  on({ "[data-back]": back, "#keysReset": () => { input.keys = { ...DEFAULT_KEYS }; settings.keys = {}; saveSettings(); settingsScreen(back); }, "#forget": () => { fed.forget(); localStorage.removeItem("exodus.overseer"); toast("They've forgotten you."); },
    "[data-key]": (b) => { b.textContent = "press…"; input.capture = (code) => { if (code !== "Escape" && code !== "Tab") { const old = Object.keys(input.keys).find((k) => input.keys[k] === code); if (old) input.keys[old] = input.keys[b.dataset.key]; input.keys[b.dataset.key] = code; settings.keys = { ...input.keys }; saveSettings(); } settingsScreen(back); }; } });
  const sel = $("#voice"), st = await modelStatus(); if (!sel?.isConnected) return;
  sel.innerHTML = opt(settings.voice, [["written", "Written lines"], ["device", "On-device model", st.device === "unavailable"], ["server", "Local server model", !st.server]]);
  const note = () => { $("#voiceNote").textContent = { written: "Every line was written for her and works offline.", device: "Your browser's built-in language model. The first use may download it.", server: "A small language model on the game server." }[settings.voice]; }; note();
  sel.onchange = () => { settings.voice = sel.value; saveSettings(); note(); };
}

/* Vesper */
function chat() {
  openPanel("chat");
  show(`<div class="sheet"><div class="panel chat"><div class="row"><h2 style="color:var(--ice)">Vesper</h2><span class="grow"></span><button data-back>Close</button></div><div class="log" aria-live="polite"></div><div class="chips">${["How am I doing?", "What's next?", "What is the Maw?", "Are you lonely?"].map((q) => `<button data-q="${q}">${q}</button>`).join("")}</div><form><input maxlength="300" placeholder="Say something" aria-label="Message to Vesper" autocomplete="off" autofocus><button class="main">Send</button></form></div></div>`);
  const log = $(".log"), field = $(".chat input"); let busy = false;
  const draw = () => { log.innerHTML = chatLog.map((m) => `<div class="${m.role === "user" ? "me" : "them"}">${esc(m.content)}${m.source && m.source !== "written" ? `<small>${m.source}</small>` : ""}</div>`).join("") + (busy ? `<div class="them dim">…</div>` : ""); log.scrollTop = log.scrollHeight; };
  if (!chatLog.length) chatLog.push({ role: "assistant", content: "Channel's open. It's only me on it, so take your time." }); draw();
  const send = async (text) => { text = text.trim(); if (!text || busy) return; const history = chatLog.slice(1).map(({ role, content }) => ({ role, content })); chatLog.push({ role: "user", content: text }); busy = true; draw(); const r = await reply(text, chatContext(campaign, telemetry, settings.share && fed.live), history, settings.voice); if (settings.voice === "written") await sleep(350); busy = false; chatLog.push({ role: "assistant", content: r.text, source: r.source }); say("vesper", r.text, { urgent: true }); if (log.isConnected) draw(); };
  $(".chat form").addEventListener("submit", (e) => { e.preventDefault(); send(field.value); field.value = ""; }); on({ "[data-back]": closePanel, "[data-q]": (b) => send(b.dataset.q) });
}

async function start() {
  show(`<div class="ending"><p>Waking the fleet…</p></div>`);
  try {
    stage = new Stage($("#view"), settings.quality); stage.calm = settings.calm; input.attach(stage.canvas); input.buildTouch($("#touch")); input.buildRoamTouch($("#roamtouch"), [["KeyV", "Vesper"], ["KeyM", "Map"], ["KeyF", "Skip"], ["Escape", "Pause"]]);
    const [m] = await Promise.all([fetch("models/revenant.json").then((r) => { if (!r.ok) throw new Error("models/revenant.json"); return r.json(); }), fed.load(), loadVoices(), document.fonts?.ready]); pilot = new MLP(m.sizes, decodeWeights(m.weights));
    // Browsers only allow sound after a key or a click, so ask for one first.
    show(`<div class="ending"><div><h1>EXODUS</h1><p>Forty-one thousand people are asleep beside a black hole. Go down and wake them.</p><p class="dim">${settings.touch ? "Touch the screen to begin." : "Press any key or click to begin. It's better with sound."}</p></div></div>`); stage.mode = "space"; stage.spaceEye.set(-7, 2.3, 19); stage.spaceAim.set(-6.5, 1.2, 0); requestAnimationFrame(loop); fade(false); score.set("title", 0);
    window.exodus = { stage, walker, places, G, drive: { duel, fell, story, play, begin, threshold, arrive, enter, warpFar, pauseMenu, chat, ending, mapPanel }, get fight() { return fight; }, get campaign() { return campaign; }, get drift() { return drift; }, get scene() { return scene; }, get busy() { return busy; }, get overlay() { return overlay; }, Campaign, newCampaign };
    await new Promise((r) => { const go = () => { removeEventListener("keydown", go); removeEventListener("pointerup", go); r(); }; addEventListener("keydown", go); addEventListener("pointerup", go); }); startAudio(); if (!settings.touch) stage.canvas.requestPointerLock?.()?.catch?.(() => {}); await threshold();
  } catch (e) { console.error(e); $("#fade").style.opacity = 0; show(`<div class="sheet"><div class="panel"><h2>EXODUS could not start</h2><p>${esc(e.message)}</p><p class="dim">The game needs WebGL 2 and has to be opened through a web server.</p></div></div>`); }
}
start();
