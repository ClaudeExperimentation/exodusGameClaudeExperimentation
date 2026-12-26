import * as THREE from "three";
import { Stage, QUALITY } from "./render/stage.js";
import { THEMES } from "./render/arena.js";
import { makeWorld, step, healthFraction } from "./sim/world.js";
import { RNG, hashString } from "./sim/rng.js";
import { FPS, SPECIALS, TYPES } from "./sim/data.js";
import * as P from "./ai/policies.js";
import { ACTIONS } from "./ai/actions.js";
import { MLP, decodeWeights } from "./ai/net.js";
import { Recorder } from "./ai/player_model.js";
import { FederatedClient } from "./ai/federated.js";
import { CHAPTERS, ENDINGS, LOGS, CAST, DEFEAT_LINES } from "./story/script.js";
import { Campaign, DIFFICULTY, newCampaign, mapPoint, timeRate, orbitRadius } from "./story/campaign.js";
import { MODULES, SLOTS, SLOT_NAMES, START_FIT, fitStats, usage } from "./story/modules.js";
import { ENEMIES, enemyStats, softness } from "./story/enemies.js";
import { chatContext, coach, modelStatus, reply, tactic } from "./story/vesper.js";
import { Input, DEFAULT_KEYS, KEY_LABELS, keyName } from "./ui/input.js";
import { HUD, esc } from "./ui/hud.js";
import { playScene, choose } from "./ui/dialogue.js";
import { startAudio, applyVolume, volume, ui, fightSound, score } from "./audio.js";

const $ = (s) => document.querySelector(s), screen = $("#screen");
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("exodus." + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem("exodus." + k, JSON.stringify(v)); } catch {} } };
const touchDevice = matchMedia("(pointer: coarse)").matches;
const settings = { quality: touchDevice ? "low" : "medium", calm: matchMedia("(prefers-reduced-motion: reduce)").matches, share: false, asked: false, voice: "written", keys: {}, volume: { ...volume }, mind: false, touch: touchDevice, ...store.get("settings", {}) };
Object.assign(volume, settings.volume);
const saveSettings = () => { settings.volume = { ...volume }; store.set("settings", settings); };
const blankTelemetry = () => ({ fights: 0, wins: 0, actions: {}, takenBy: {}, parries: 0, guardBreaks: 0 });
let telemetry = { ...blankTelemetry(), ...store.get("telemetry", {}) };

const input = new Input(settings.keys), hud = new HUD(), fed = new FederatedClient(localStorage);
let stage, campaign = null, pilot = null, fight = null, paused = false, chatLog = [];
hud.showMind = settings.mind;
if (!QUALITY[settings.quality]) settings.quality = "medium";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Clicks are ignored while the screen is black, so a double click cannot start a scene twice.
let moving = false;
const fade = async (on) => { moving = on; $("#fade").style.opacity = on ? 1 : 0; await sleep(on ? 420 : 60); };
let toastTimer; function toast(text) { const t = $("#toast"); t.textContent = text; t.classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 2600); }
function show(html) { screen.innerHTML = html; screen.scrollTop = 0; screen.querySelector("[autofocus]")?.focus({ preventScroll: true }); return screen; }
const on = (map) => { for (const s in map) screen.querySelectorAll(s).forEach((e) => e.addEventListener("click", (ev) => { if (moving) return; ui.click(); map[s](e, ev); })); };
const save = () => campaign && store.set("save", campaign.s);

/* Main loop. The fight runs at a fixed 60 Hz whatever the display does. */
let last = performance.now(), slow = 0, fpsTime = 0, fpsFrames = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const real = Math.max(0, (now - last) / 1000), dt = Math.min(0.1, real); last = now;
  if (fight && !paused) {
    fight.time += dt * fight.speed; fight.acc += dt * fight.speed; let n = 0;
    while (fight && fight.acc >= 1 / FPS && n++ < 7) { fight.acc -= 1 / FPS; tick(fight); }
    if (fight && fight.acc > 0.1) fight.acc = 0;
    if (fight) hud.update(fight.w, dt, fight.ai?.policy, fight.mindLabel);
    fpsTime += real; fpsFrames++;
    // Give up resolution before giving up frame rate.
    if (fpsTime > 3) { const fps = fpsFrames / fpsTime; if (fps < 42 && (stage.scaleDown || 1) > 0.5) { stage.scaleDown = (stage.scaleDown || 1) * 0.82; stage.resize(); } fpsTime = fpsFrames = 0; }
  }
  if (!paused || !fight) stage.frame(dt, fight?.w || stage.idleWorld, fight ? fight.acc * FPS : 1, fight?.prev);
}
function tick(F) {
  const w = F.w; F.prev = w.f.map((f) => ({ x: f.x, y: f.y }));
  let a = 0, b = 0;
  if (F.live) { a = input.read(0, F.versus); b = F.ai ? F.ai.input(w, 1) : F.versus ? input.read(1, true) : 0; F.rec.see(w, a); }
  step(w, a, b); input.flush();
  if (F.training) for (const f of w.f) if (f.sinceHit > 90 && f.hull > 0) { f.shield = f.stats.shield; f.armor = f.stats.armor; f.hull = f.stats.hull; f.cap = f.stats.cap; f.over = Math.max(f.over, 60); }
  for (const e of w.events) {
    stage.event(e, w); hud.event(e); fightSound(e, w);
    if (e.type === "hit" && e.who === 0) F.tel.takenBy[e.move] = (F.tel.takenBy[e.move] || 0) + e.dmg;
    if (e.type === "parry" && e.who === 0) F.tel.parries++;
    if (e.type === "guardbreak" && e.who === 0) F.tel.guardBreaks++;
    if (e.type === "ko") { F.speed = 0.28; stage.setShot("ko"); }
  }
  w.events.length = 0;
  score.intensity = 0.62 + 0.38 * (1 - Math.min(healthFraction(w.f[0]), healthFraction(w.f[1])));
  if (w.done && F.live) { F.live = false; F.finishAt = F.time + (w.f.some((f) => f.state === "dead") ? 0.95 : 0.6); hud.call(w.winner < 0 ? "DRAW" : F.versus ? `PLAYER ${w.winner + 1} WINS` : w.winner === 0 ? "GUARDIAN DOWN" : "BODY LOST"); }
  if (!F.live && F.finishAt && F.time > F.finishAt) { const done = F.done; F.finishAt = 0; done(w); }
}

/* Fights */
function mind(id, seed) {
  if (id === "scout") return new P.DeterministicPolicy();
  if (id === "overseer") return new P.AdaptivePolicy(seed, store.get("overseer", null));
  if (id === "arbiter") return new P.RegretPolicy(seed);
  if (id === "revenant") return new P.NeuralPolicy(pilot, seed, 1);
  if (id === "echo") return new P.EchoPolicy(fed.local, pilot, seed);
  if (id === "chorus") return new P.ChorusPolicy(fed.global, pilot, seed);
  if (id === "dummy") return new P.DummyPolicy();
  return new P.MarkovPolicy(seed);
}
async function setupFight({ enemy, theme = enemy, statsA, statsB, seed = 1, looks }) {
  await stage.loadFight(theme, looks || ["exile", enemy], seed);
  const w = makeWorld(statsA, statsB, { gravity: (THEMES[theme] || THEMES.husk).gravity }); w.events = [];
  stage.idleWorld = w; return w;
}
function runFight(w, { enemy, difficulty, versus = false, training = false, names, seed = 1, label }) {
  const d = difficulty || DIFFICULTY.standard;
  const ai = versus ? null : new P.Controller(mind(enemy, seed), { delay: d.delay, slip: Math.min(0.5, d.slip * softness(enemy)), seed });
  const rec = new Recorder(0), tel = { actions: {}, takenBy: {}, parries: 0, guardBreaks: 0 };
  rec.onAction = (a) => { tel.actions[ACTIONS[a]] = (tel.actions[ACTIONS[a]] || 0) + 1; ai?.policy.watch?.(a); };
  screen.replaceChildren(); $("#letterbox").classList.remove("on"); stage.setShot("fight"); score.set(enemy, 0.62);
  const k = input.keys, key = (n) => keyName(k[n]);
  if (training) w.limit = 1e9;
  hud.open(w, names, [key("SP1"), key("SP2")], versus ? "Player 2 uses the arrow keys with , . / or the number pad" : settings.touch ? "" : `<kbd>${key("LEFT")}</kbd> <kbd>${key("RIGHT")}</kbd> move  <kbd>${key("UP")}</kbd> jump  <kbd>${key("BLOCK")}</kbd> block  <kbd>${key("LIGHT")}</kbd> light  <kbd>${key("HEAVY")}</kbd> heavy  <kbd>${key("GRAB")}</kbd> grab  <kbd>${key("DASH")}</kbd> dash  <kbd>${key("OVER")}</kbd> overdrive  <kbd>Tab</kbd> read its mind`);
  $("#touch").hidden = !settings.touch; input.reset(); input.active = true; hud.call("FIGHT");
  return new Promise((resolve) => {
    fight = { w, ai, rec, tel, versus, training, live: true, time: 0, acc: 0, speed: 1, prev: null, finishAt: 0, mindLabel: label || (ENEMIES[enemy]?.mind ?? ""), done: async (world) => {
      const F = fight; fight = null; paused = false; input.active = false; $("#touch").hidden = true; hud.close(); stage.idleWorld = world; score.intensity = 0.15;
      if (F.quit) return resolve({ quit: true });
      let learned = { shared: false };
      if (!versus && !training) {
        telemetry.fights++; if (world.winner === 0) telemetry.wins++;
        for (const g of ["actions", "takenBy"]) for (const q in tel[g]) telemetry[g][q] = (telemetry[g][q] || 0) * 1 + tel[g][q];
        telemetry.parries += tel.parries; telemetry.guardBreaks += tel.guardBreaks; store.set("telemetry", telemetry);
        if (ai.policy.counts) store.set("overseer", ai.policy.counts);
        learned = await fed.learn(rec.samples, settings.share);
      }
      resolve({ winner: world.winner, health: healthFraction(world.f[0]), seconds: world.frame / 60, tel, learned, world });
    } };
  });
}
function pauseMenu() {
  if (!fight || paused || !fight.live) return;
  paused = true; input.reset();
  show(`<div class="sheet"><div class="panel"><h2>Paused</h2><div class="row"><button class="main" id="go" autofocus>Resume</button><button id="set">Settings</button><button id="quit">Leave the fight</button></div></div></div>`);
  const resume = () => { screen.replaceChildren(); paused = false; last = performance.now(); };
  on({ "#go": resume, "#set": () => settingsScreen(() => { paused = false; pauseMenu(); }), "#quit": () => { screen.replaceChildren(); paused = false; fight.quit = true; fight.live = false; fight.done(fight.w); } });
}
addEventListener("keydown", (e) => {
  if (e.repeat) return;
  if (e.code === "Escape") { if (fight && !paused) pauseMenu(); else if (paused) $("#go")?.click(); else screen.querySelector("[data-back]")?.click(); }
  if (e.code === "Tab" && fight && !paused) { e.preventDefault(); hud.showMind = settings.mind = !hud.showMind; saveSettings(); }
});
document.addEventListener("visibilitychange", () => { if (document.hidden) pauseMenu(); });
addEventListener("pointerdown", startAudio); addEventListener("keydown", startAudio);

/* Title */
function spaceView(eye, aim = [0, 0, 0], roll = 0.12, light = 1) { stage.mode = "space"; stage.spaceLight = light; stage.spaceEye.set(...eye); stage.spaceAim.set(...aim); stage.spaceRoll = roll; }
function title() {
  fight = null; stage.clearFight(); stage.idleWorld = null; $("#letterbox").classList.remove("on"); spaceView([-7, 2.3, 19], [-6.5, 1.2, 0], 0.16); score.set("title", 0);
  const s = store.get("save", null), ok = s?.version === 1 && !s.ending;
  show(`<div class="title"><h1>EXODUS</h1><p>Forty-one thousand people are asleep beside a black hole. Go down and wake them.</p><nav>
    ${ok ? `<button class="main" id="cont" autofocus>Continue, ${CHAPTERS[s.chapter].hull.toLowerCase().replace(/^./, (c) => c.toUpperCase())}</button>` : ""}<button class="${ok ? "" : "main"}" id="new" ${ok ? "" : "autofocus"}>New descent</button><button id="spar">Sparring</button><button id="set">Settings</button><button id="about">How it works</button></nav></div>`);
  on({ "#cont": () => { campaign = new Campaign(s); chatLog = []; map(); }, "#new": () => newGame(ok), "#spar": sparring, "#set": () => settingsScreen(title), "#about": about });
}
function newGame(overwrite) {
  let pick = "standard";
  show(`<div class="sheet"><div class="panel"><h2>New descent</h2>${overwrite ? "<p>This replaces your saved campaign.</p>" : ""}<div class="options">${Object.entries(DIFFICULTY).map(([k, d]) => `<button data-d="${k}" aria-pressed="${k === pick}"><b>${d.name}</b><small>${d.text}</small></button>`).join("")}</div>
    ${settings.asked || !fed.live ? "" : `<label class="set"><span>Teach the Chorus</span><input type="checkbox" id="share"><small>The last guardian learns from everyone who plays. If you tick this, your browser sends small, clipped and noised changes to its network after each fight. Your inputs are never sent. To stop abuse, the server also keeps a scrambled form of your network address that changes daily. You can change this later.</small></label>`}
    <div class="row"><button class="main" id="go">Wake up</button><button data-back>Back</button></div></div></div>`);
  on({ "[data-d]": (e) => { pick = e.dataset.d; screen.querySelectorAll("[data-d]").forEach((b) => b.setAttribute("aria-pressed", b === e)); }, "[data-back]": title,
    "#go": async () => { const c = $("#share"); if (c) { settings.share = c.checked; settings.asked = true; saveSettings(); } campaign = new Campaign(newCampaign(crypto.getRandomValues(new Uint32Array(1))[0] || 1, pick)); chatLog = []; telemetry = blankTelemetry(); store.set("telemetry", telemetry); save(); await storyNode(0); } });
}
function about() {
  show(`<div class="sheet"><div class="panel"><h2>How it works</h2><p>Every guardian makes decisions in a different way. Press Tab in a fight to watch one think.</p>
    <div class="logs">${["scout", "sentinel", "overseer", "arbiter", "revenant", "echo", "chorus"].map((id) => `<div><h3>${CAST[id].name}, ${ENEMIES[id].mind.replace(/^(?!Markov)./, (c) => c.toLowerCase())}</h3><p>${ENEMIES[id].tag}</p></div>`).join("")}
    <div><h3>Fighting</h3><p>Strikes beat grabs, grabs beat blocks and blocks beat strikes. Tap block just before a hit to parry. Hold block and press heavy for a rising launcher. Connected light attacks can be cancelled into heavies, abilities and dashes.</p></div>
    <div><h3>The Maw</h3><p>The black hole is ray-marched along real photon paths, and the clock on the map uses the time dilation of a spinning hole. The picture leaves out frame dragging.</p></div>
    <div><h3>Before all this</h3><p>EXODUS began as a 15-112 term project. If you're running the Python server, <a href="/classic" style="color:var(--ice)">the original is still playable</a>.</p></div></div><div class="row"><button data-back autofocus>Back</button></div></div></div>`);
  on({ "[data-back]": title });
}

/* Settings */
async function settingsScreen(back) {
  const opt = (v, list) => list.map(([k, n, off]) => `<option value="${k}" ${k === v ? "selected" : ""} ${off ? "disabled" : ""}>${n}</option>`).join(""), range = (k, n) => `<label class="set"><span>${n}</span><input type="range" min="0" max="1" step="0.05" value="${volume[k]}" data-v="${k}"></label>`;
  show(`<div class="sheet"><div class="panel"><h2>Settings</h2>
    <label class="set"><span>Graphics</span><select id="q">${opt(settings.quality, [["low", "Low"], ["medium", "Medium"], ["high", "High"]])}</select></label>
    <label class="set"><span>Calm effects</span><input type="checkbox" id="calm" ${settings.calm ? "checked" : ""}><small>Less screen shake, flash and distortion.</small></label>
    <label class="set"><span>Touch controls</span><input type="checkbox" id="touchOn" ${settings.touch ? "checked" : ""}></label>
    ${range("master", "Volume")}${range("music", "Music")}${range("sfx", "Effects")}
    <label class="set"><span>Vesper's voice</span><select id="voice"><option>Checking…</option></select><small id="voiceNote"></small></label>
    <label class="set"><span>Teach the Chorus</span><input type="checkbox" id="share" ${settings.share && fed.live ? "checked" : ""} ${fed.live ? "" : "disabled"}><small>Sends clipped, noised weight changes after fights, never your inputs. The server keeps a scrambled, daily-changing form of your network address to stop abuse. ${fed.live ? `Shared model round ${fed.round}, built from ${fed.players} updates.` : "This copy of the game has no shared server, so nothing is sent. The Echo still learns from you, on this device."}</small></label>
    <h3 style="font-size:1rem">Keys</h3><div class="keys">${Object.keys(DEFAULT_KEYS).map((k) => `<div>${KEY_LABELS[k]}<button data-key="${k}">${keyName(input.keys[k])}</button></div>`).join("")}</div>
    <div class="row"><button class="main" data-back>Done</button><button id="keysReset">Reset keys</button><button id="forget">Make the Echo and Overseer forget me</button></div></div></div>`);
  $("#q").onchange = (e) => { settings.quality = e.target.value; stage.scaleDown = 1; stage.setQuality(settings.quality); saveSettings(); };
  $("#calm").onchange = (e) => { settings.calm = stage.calm = e.target.checked; saveSettings(); }; $("#touchOn").onchange = (e) => { settings.touch = e.target.checked; if (fight) $("#touch").hidden = !settings.touch; saveSettings(); };
  $("#share").onchange = (e) => { settings.share = e.target.checked; settings.asked = true; saveSettings(); };
  screen.querySelectorAll("[data-v]").forEach((r) => { r.oninput = () => { volume[r.dataset.v] = Number(r.value); applyVolume(); saveSettings(); }; });
  on({ "[data-back]": back, "#keysReset": () => { input.keys = { ...DEFAULT_KEYS }; settings.keys = {}; saveSettings(); settingsScreen(back); }, "#forget": () => { fed.forget(); localStorage.removeItem("exodus.overseer"); toast("They've forgotten you."); },
    "[data-key]": (b) => { b.textContent = "press…"; input.capture = (code) => { if (code !== "Escape" && code !== "Tab") { const old = Object.keys(input.keys).find((k) => input.keys[k] === code); if (old) input.keys[old] = input.keys[b.dataset.key]; input.keys[b.dataset.key] = code; settings.keys = { ...input.keys }; saveSettings(); } settingsScreen(back); }; } });
  const sel = $("#voice"), st = await modelStatus(); if (!sel?.isConnected) return;
  sel.innerHTML = opt(settings.voice, [["written", "Written lines"], ["device", "On-device model", st.device === "unavailable"], ["server", "Local server model", !st.server]]);
  const note = () => { $("#voiceNote").textContent = { written: "Every line was written for her and works offline.", device: "Your browser's built-in language model. The first use may download it.", server: "A small language model on the game server." }[settings.voice]; }; note();
  sel.onchange = () => { settings.voice = sel.value; saveSettings(); note(); };
}

/* Sparring */
function sparring() {
  let enemy = "scout", level = "standard"; const list = ["scout", "sentinel", "overseer", "arbiter", "revenant", "echo", "chorus"];
  const draw = () => {
    show(`<div class="sheet"><div class="panel"><h2>Sparring</h2><div class="options">${list.map((id) => `<button data-e="${id}" aria-pressed="${id === enemy}"><b>${CAST[id].name}</b><small>${ENEMIES[id].mind}</small></button>`).join("")}<button data-e="dummy" aria-pressed="${enemy === "dummy"}"><b>TRAINING</b><small>It holds still and heals</small></button><button data-e="versus" aria-pressed="${enemy === "versus"}"><b>TWO PLAYERS</b><small>On one machine</small></button></div>
      <div class="options">${Object.entries(DIFFICULTY).map(([k, d]) => `<button data-d="${k}" aria-pressed="${k === level}"><b>${d.name}</b></button>`).join("")}</div><div class="row"><button class="main" id="go" autofocus>Fight</button><button data-back>Back</button></div></div></div>`);
    on({ "[data-e]": (e) => { enemy = e.dataset.e; draw(); }, "[data-d]": (e) => { level = e.dataset.d; draw(); }, "[data-back]": title, "#go": start });
  };
  const start = async () => {
    await fade(true); const versus = enemy === "versus", training = enemy === "dummy", d = DIFFICULTY[level], fit = { ...structuredClone(START_FIT), high: ["lance", "emp"], low: ["servo", "plating", null] }, mine = fitStats(fit), seed = Date.now() >>> 0;
    const themes = Object.keys(THEMES), theme = versus || training ? themes[seed % themes.length] : enemy;
    const w = await setupFight({ enemy, theme, statsA: mine, statsB: versus ? fitStats(fit) : training ? { ...enemyStats("husk", d), sp1: null } : enemyStats(enemy, d), seed, looks: ["exile", versus ? "echo" : training ? "husk" : enemy] });
    stage.setShot("fight", true); await fade(false);
    const r = await runFight(w, { enemy, difficulty: d, versus, training, seed, names: versus ? [["PLAYER 1", ""], ["PLAYER 2", ""]] : [["EXILE", ""], training ? ["DUMMY", ""] : [CAST[enemy].name, ENEMIES[enemy].mind]] });
    if (r.quit) return title();
    show(`<div class="sheet"><div class="panel"><h2>${r.winner < 0 ? "A draw" : versus ? `Player ${r.winner + 1} wins` : r.winner === 0 ? "You win" : CAST[enemy].name + " wins"}</h2>${versus ? "" : `<p>${esc(coach({ ...r.tel, fights: 1 }))}</p>`}<div class="row"><button class="main" id="again" autofocus>Again</button><button id="pick">Change opponent</button><button data-back>Main menu</button></div></div></div>`);
    on({ "#again": start, "#pick": draw, "[data-back]": title });
  };
  draw();
}

/* Map */
const GLYPH = { skirmish: "×", event: "?", market: "$", anomaly: "!", story: "" }, KIND = { skirmish: "Husks aboard", event: "Something here", market: "Market", anomaly: "Tidal anomaly", story: "Guardian" };
function map() {
  save(); stage.clearFight(); stage.idleWorld = null; $("#letterbox").classList.remove("on"); score.set("map", 0);
  const s = campaign.s, depth = campaign.node.depth; spaceView([4 - depth, 9.5 - depth * 0.55, 17 - depth * 1.25], [3.2, 0, 0], 0, 0.22);
  const node = campaign.node, W = 1000, H = 640, at = (n) => { const p = mapPoint(n); return [W / 2 + p.x * 460, H / 2 + p.y * 275]; }, near = new Set(campaign.neighbours().filter((n) => campaign.open(n)));
  const cleared = campaign.isCleared(s.at), rate = 1 / timeRate(orbitRadius(node.r)) / 365.25;
  const gates = campaign.map.edges.map(([a, b]) => { const p = at(campaign.map.nodes[a]), q = at(campaign.map.nodes[b]), live = (a === s.at && near.has(b)) || (b === s.at && near.has(a)); return `<line class="gate ${live ? "live" : ""}" x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}"/>`; }).join("");
  const nodes = campaign.map.nodes.map((n) => { const [x, y] = at(n), open = near.has(n.id), locked = !campaign.open(n.id), known = n.kind !== "story" || n.chapter <= s.chapter; return `<g class="node ${n.kind} ${open ? "open" : ""} ${locked ? "locked" : ""} ${campaign.isCleared(n.id) ? "done" : ""} ${n.id === s.at ? "here" : ""}" data-n="${n.id}" ${open ? `tabindex="0" role="button" aria-label="Travel to ${esc(n.name)}"` : ""} transform="translate(${x} ${y})"><circle r="24" fill="transparent"/><circle class="ring" r="${n.kind === "story" ? 19 : 15}"/><circle class="dot" r="${n.kind === "story" ? 13 : 9}"/><text class="glyph" y="4">${campaign.isCleared(n.id) ? "" : GLYPH[n.kind]}</text><text y="${n.kind === "story" ? 32 : 25}">${known ? esc(n.name) : "?"}</text></g>`; }).join("");
  const acts = [];
  if (node.kind === "story" && !cleared) acts.push(`<button class="main" id="enter">Face the ${CHAPTERS[node.chapter].hull === "EXODUS" ? "Chorus" : "guardian"}</button>`);
  if ((node.kind === "skirmish" || node.kind === "anomaly") && !cleared) acts.push(`<button class="main" id="husk">Clear the hull</button>`);
  if (node.kind === "event" && !cleared) acts.push(`<button class="main" id="event">Look around</button>`);
  if (node.kind === "market") acts.push(`<button class="main" id="market">Open the market</button>`);
  if (node.kind === "skirmish" && cleared) acts.push(`<button id="husk">Fight the husks again for scrip</button>`);
  show(`<div class="map"><header><h2>THE FLEET</h2><span>Scrip <b>${s.scrip}</b></span><span>Ship time <b>${s.shipDays.toFixed(1)}</b> days</span><span>Outside <b>${s.outsideYears.toFixed(2)}</b> years</span><span class="grow"></span><button data-back>Main menu</button></header>
    <div id="chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${CHAPTERS.map((c) => { const p = mapPoint({ r: c.radius, angle: 0 }).x; return `<ellipse class="orbit" cx="${W / 2}" cy="${H / 2}" rx="${p * 460}" ry="${p * 275}"/>`; }).join("")}${gates}${nodes}</svg></div>
    <aside class="side panel"><div><h3>${esc(node.name)}</h3><p class="dim">${cleared && node.kind !== "market" ? "Quiet now" : KIND[node.kind]}. A day here is ${rate < 0.05 ? (rate * 365.25).toFixed(1) + " days" : rate.toFixed(2) + " years"} outside.</p></div>${node.kind === "story" ? `<p>${esc(CHAPTERS[node.chapter].blurb)}</p>` : ""}
      ${node.kind === "story" && !cleared ? `<p class="dim">${esc(ENEMIES[CHAPTERS[node.chapter].enemy].mind)}. ${esc(ENEMIES[CHAPTERS[node.chapter].enemy].tag)}</p>` : ""}
      <div class="acts">${acts.join("")}</div><p class="dim">${near.size ? "Choose a lit hull to travel." : ""} ${CHAPTERS[s.chapter].hull === node.name ? "" : `Next guardian: ${CHAPTERS[s.chapter].hull}.`}</p>
      <div class="bar2"><button id="fit">Fitting</button><button id="chat">Vesper</button><button id="logs">Logs</button><button id="set">Settings</button></div></aside></div>`);
  const travel = async (id) => { const t = campaign.travel(id); if (!t) return; ui.jump(); save(); map(); toast(`Half a day passed. Outside it was ${t.years > 0.1 ? t.years.toFixed(2) + " years" : (t.years * 365.25).toFixed(1) + " days"}.`); };
  screen.querySelectorAll(".node.open").forEach((g) => { g.addEventListener("click", () => travel(Number(g.dataset.n))); g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); travel(Number(g.dataset.n)); } }); });
  on({ "[data-back]": title, "#enter": () => storyNode(node.chapter), "#husk": () => huskFight(!cleared), "#event": () => eventNode(), "#market": () => fitting(true), "#fit": () => fitting(false), "#chat": chat, "#logs": logs, "#set": () => settingsScreen(map) });
}

/* Story */
async function storyNode(chapter) {
  const c = CHAPTERS[chapter], flags = campaign.s.flags; flags.trust = campaign.trust;
  await fade(true); screen.replaceChildren();
  const d = DIFFICULTY[campaign.s.difficulty], statsB = enemyStats(c.enemy, d), seed = campaign.s.seed + chapter;
  // Guardians you spared weaken the last one before you reach it.
  if (chapter === 6) for (const k of ["shield", "armor", "hull"]) statsB[k] = Math.round(statsB[k] * (1 - 0.04 * campaign.trust));
  const worn = () => { const k = 1 - campaign.wearOn(chapter), t = { ...statsB }; for (const n of ["shield", "armor", "hull"]) t[n] = Math.round(t[n] * k); return t; };
  const setup = () => setupFight({ enemy: c.enemy, statsA: fitStats(campaign.s.fit), statsB: worn(), seed });
  let w = await setup(); const speak = (who) => { $("#letterbox").classList.add("on"); if (who === "exile") stage.setShot("left"); else if (who === c.enemy) stage.setShot("right"); else stage.setShot(who === "narrator" ? "wide" : "window"); if (who === c.enemy && stage.actors[1]) stage.actors[1].talk = 1.6; if (who === "exile" && stage.actors[0]) stage.actors[0].talk = 1.6; };
  score.set(c.enemy, 0.15); stage.setShot("wide", true); await fade(false);
  const met = "met_" + c.id;
  if (!flags[met]) { hudTitle(c); await sleep(1500); await playScene(screen, c.intro, flags, { speaker: speak }); flags[met] = 1; save(); }
  while (true) {
    const r = await runFight(w, { enemy: c.enemy, difficulty: d, seed: seed + campaign.s.fights * 31, names: [["EXILE", "body " + (7041 + campaign.s.losses).toLocaleString("en")], [CAST[c.enemy].name, ENEMIES[c.enemy].mind]] });
    if (r.quit) return map();
    campaign.s.fights++;
    if (r.winner === 0) {
      const scrip = campaign.reward("story", r.health), log = campaign.nextLog(); save(); stage.setShot("wide");
      await playScene(screen, c.win, flags, { speaker: speak, fate: (spare) => campaign.resolveGuardian(chapter, spare) });
      if (chapter === 6) { campaign.clear(6); save(); return ending(); }
      campaign.finishChapter(chapter); save();
      const trophy = MODULES["t_" + c.id], got = campaign.s.owned.includes("t_" + c.id);
      show(`<div class="sheet"><div class="panel"><h2>${c.hull} is clear</h2><p>${scrip} scrip, and your frame can now carry 9 more CPU and grid.${got ? ` You kept ${esc(trophy.name)}.` : ""}</p>${log ? `<div><h3 style="font-size:1rem;color:var(--fire)">${esc(log.title)}</h3><p>${esc(log.text)}</p></div>` : ""}<p class="dim">${esc(coach({ ...r.tel, fights: 1 }))}${r.learned.shared ? " The Chorus learned a little from that." : ""}</p><div class="row"><button class="main" id="go" autofocus>To the map</button></div></div></div>`);
      $("#letterbox").classList.remove("on"); return on({ "#go": map });
    }
    if (r.winner === 1) { campaign.s.losses++; campaign.addWear(chapter); } save();
    const lines = DEFEAT_LINES[c.enemy], line = r.winner < 0 ? "Even, down to the last decimal. Again." : lines[campaign.s.losses % lines.length];
    const next = await new Promise((done) => { show(`<div class="sheet"><div class="panel"><h2>${r.winner < 0 ? "Stalemate" : "Body lost"}</h2><p style="color:var(--ice)">${esc(line)}</p>${campaign.wearOn(chapter) ? `<p>The marks you left are still there. It starts the next fight ${Math.round(campaign.wearOn(chapter) * 100)}% weaker.</p>` : ""}<p class="dim">${esc(coach({ ...r.tel, fights: 1 }))}</p><div class="row"><button class="main" id="again" autofocus>Print another body</button><button id="fit">Change fitting</button><button id="leave">Back to the map</button></div></div></div>`); on({ "#again": () => done("again"), "#fit": () => fitting(false, () => done("again")), "#leave": () => done("leave") }); });
    if (next === "leave") return map();
    await fade(true); screen.replaceChildren(); w = await setup(); stage.setShot("fight", true); await fade(false);
  }
}
function hudTitle(c) { show(`<div class="ending"><div><h1>${c.hull}</h1></div></div>`); }

async function huskFight(first, after) {
  await fade(true); screen.replaceChildren(); const node = campaign.node, d = DIFFICULTY[campaign.s.difficulty], seed = campaign.s.seed + node.id * 17 + campaign.s.fights, stats = enemyStats("husk", d, node.depth), rng = new RNG(seed), sp = Object.keys(SPECIALS).filter((x) => x !== "repair");
  stats.sp1 = rng.pick(sp); if (node.depth > 2) stats.sp2 = rng.pick(sp.filter((x) => x !== stats.sp1)); stats.type = rng.int(3);
  const w = await setupFight({ enemy: "husk", statsA: fitStats(campaign.s.fit), statsB: stats, seed });
  if (node.kind === "anomaly") { w.gravity = rng.pick([14, 40]); toast(w.gravity < 20 ? "Tidal anomaly. Everything weighs half as much." : "Tidal anomaly. Everything weighs too much."); }
  stage.setShot("fight", true); await fade(false);
  const r = await runFight(w, { enemy: "husk", difficulty: d, seed, names: [["EXILE", "body " + (7041 + campaign.s.losses).toLocaleString("en")], ["HUSK", "salvage"]] });
  if (r.quit) return map();
  campaign.s.fights++; const won = r.winner === 0; let scrip = 0, log = null;
  if (won) { scrip = campaign.reward(first ? "husk" : "again", r.health); if (!first) { campaign.s.scrip -= Math.round(scrip / 2); scrip -= Math.round(scrip / 2); } else { campaign.clear(); if (node.kind === "anomaly") log = campaign.nextLog(); } } else if (r.winner === 1) campaign.s.losses++;
  save(); if (won && after) after();
  show(`<div class="sheet"><div class="panel"><h2>${won ? "Hull clear" : "Body lost"}</h2><p>${won ? `You pick ${scrip} scrip out of the wreck.` : esc(DEFEAT_LINES.husk[0])}</p>${log ? `<div><h3 style="font-size:1rem;color:var(--fire)">${esc(log.title)}</h3><p>${esc(log.text)}</p></div>` : ""}<p class="dim">${esc(coach({ ...r.tel, fights: 1 }))}</p><div class="row">${won ? "" : `<button class="main" id="again" autofocus>Print another body</button>`}<button class="${won ? "main" : ""}" id="go" ${won ? "autofocus" : ""}>To the map</button></div></div></div>`); on({ "#go": map, "#again": () => huskFight(first, after) });
}
async function eventNode() {
  const node = campaign.node, e = campaign.eventFor(node), rng = new RNG(campaign.s.seed ^ hashString(node.name) ^ campaign.s.fights);
  if (!e) { const log = campaign.nextLog(); if (!log) campaign.s.scrip += 80; campaign.clear(); save(); show(`<div class="sheet"><div class="panel"><h2>${esc(log ? log.title : "Empty hull")}</h2><p>${esc(log ? log.text : "Nobody's home. Somebody left 80 scrip in a tin.")}</p><button class="main" id="go" autofocus>To the map</button></div></div>`); return on({ "#go": map }); }
  show(`<div class="sheet"><div class="panel"><h2>${esc(e.title)}</h2><p>${esc(e.text)}</p><div class="choices">${e.choices.map((c, k) => `<button data-c="${k}" ${c.cost > campaign.s.scrip ? "disabled" : ""}>${esc(c.text)}</button>`).join("")}</div></div></div>`);
  on({ "[data-c]": (b) => {
    const got = campaign.resolveEvent(e, e.choices[Number(b.dataset.c)], rng); if (!got) return; if (!got.fight) campaign.clear(); save();
    show(`<div class="sheet"><div class="panel"><h2>${esc(e.title)}</h2><p>${esc(got.text)}</p>${got.scrip ? `<p>You gain ${got.scrip} scrip.</p>` : ""}${got.module ? `<p>You gain ${esc(MODULES[got.module].name)}. ${esc(MODULES[got.module].text)}</p>` : ""}${got.log ? `<div><h3 style="font-size:1rem;color:var(--fire)">${esc(got.log.title)}</h3><p>${esc(got.log.text)}</p></div>` : ""}<div class="row">${got.fight ? `<button class="main" id="fight" autofocus>Fight</button>` : `<button class="main" id="go" autofocus>To the map</button>`}</div></div></div>`);
    on({ "#go": map, "#fight": () => huskFight(true) }); } });
}
async function ending() {
  const list = campaign.endings(); stage.setShot("window"); $("#letterbox").classList.add("on");
  const k = await choose(screen, list.map((id) => ({ text: ENDINGS[id].choice, hint: ENDINGS[id].hint }))), e = ENDINGS[list[k]]; ui.click();
  const leave = () => { if (stage.mode === "space") return; spaceView(list[k] === "fall" ? [0, 0.4, 4.2] : list[k] === "vigil" ? [-3, 1.2, 9] : [-16, 7, 38], [0, 0, 0], 0.1); stage.spaceNow.set(-3, 1.5, 10); };
  if (list[k] !== "vigil") { score.set("chorus", 0.4); }
  await playScene(screen, e.text, campaign.s.flags, { speaker: (who) => { if (who === "narrator") leave(); } });
  leave();
  campaign.s.ending = list[k]; const s = campaign.s, kept = store.get("endings", []); if (!kept.includes(list[k])) store.set("endings", [...kept, list[k]]); save(); $("#letterbox").classList.remove("on"); score.set("title", 0.2);
  show(`<div class="ending"><div><h1>${e.title}</h1><p>${(7041 + s.losses).toLocaleString("en")} bodies. ${s.fights} fights. ${campaign.trust} guardians spared. ${Math.round(s.outsideYears).toLocaleString("en")} years outside.</p><p class="dim">You've seen ${store.get("endings", []).length} of ${Object.keys(ENDINGS).length} endings.</p><button class="main" id="go" autofocus>Main menu</button></div></div>`); on({ "#go": title });
}

/* Fitting and market */
function fitting(market, back = map) {
  const c = campaign, s = c.s, u = usage(s.fit), st = fitStats(s.fit), fitted = Object.values(s.fit).flat();
  const card = (id, extra, cls = "", attr = "") => { const m = MODULES[id]; return `<button class="mod ${cls}" ${attr}><b>${esc(m.name)}</b><span>${extra}</span><small>${esc(m.text)}</small><small>${m.cpu} CPU, ${m.grid} grid</small></button>`; };
  const slots = Object.keys(SLOTS).map((slot) => `<div class="slotrow"><h3>${SLOT_NAMES[slot]}</h3>${s.fit[slot].map((id, k) => (id ? card(id, slot === "core" ? "" : "Remove", "on", `data-out="${id}"`) : `<button class="mod empty" disabled>Empty</button>`)).join("")}</div>`).join("");
  const right = market ? `<h3 style="font-size:1.05rem">For sale</h3><div class="list">${c.stock().map((id) => card(id, c.price(id) + " scrip", "", `data-buy="${id}" ${c.price(id) > s.scrip ? "disabled" : ""}`)).join("") || "<p>Sold out.</p>"}</div><h3 style="font-size:1.05rem;margin-top:1rem">Sell</h3><div class="list">${s.owned.filter((id) => !fitted.includes(id) && !MODULES[id].trophy).map((id) => card(id, "Sell for " + Math.round(c.price(id) * 0.6), "", `data-sell="${id}"`)).join("") || `<p class="dim">Take a module out of its slot to sell it.</p>`}</div>`
    : `<h3 style="font-size:1.05rem">In storage</h3><div class="list">${s.owned.filter((id) => !fitted.includes(id)).map((id) => card(id, "Fit", "", `data-in="${id}"`)).join("") || `<p class="dim">Nothing spare. Markets are marked $ on the map.</p>`}</div>
      <h3 style="font-size:1.05rem;margin-top:1rem">Result</h3><div class="stat"><span>Shield, armor, hull</span><b>${Math.round(st.shield)}, ${Math.round(st.armor)}, ${Math.round(st.hull)}</b></div><div class="stat"><span>Damage</span><b>×${st.damage.toFixed(2)} ${TYPES[st.type]}</b></div><div class="stat"><span>Speed</span><b>${st.speed.toFixed(2)} m/s</b></div><div class="stat"><span>Peak capacitor recharge</span><b>${(2.5 * st.cap / st.capTau).toFixed(1)} per second</b></div><div class="stat"><span>Parry window</span><b>${st.parry} frames</b></div>
      <table class="res"><tr><th>Resistance</th><th>EM</th><th>Thermal</th><th>Kinetic</th></tr>${["shield", "armor", "hull"].map((l) => `<tr><th>${l}</th>${st.resist[l].map((v) => `<td>${Math.round(v * 100)}%</td>`).join("")}</tr>`).join("")}</table>`;
  const meter = (n, a, b) => `<div><span>${n} <b>${a} / ${b}</b></span><div class="meter"><i style="width:${Math.min(100, a / b * 100)}%"></i></div></div>`;
  show(`<div class="fit"><header><h2>${market ? "Market" : "Fitting"}</h2>${meter("CPU", u.cpu, s.cpu)}${meter("Grid", u.grid, s.grid)}<span>Scrip <b>${s.scrip}</b></span><span class="grow"></span>${market ? `<button id="swap">Fitting</button>` : c.node.kind === "market" && back === map ? `<button id="swap">Market</button>` : ""}<button class="main" data-back>Done</button></header><div class="cols"><div class="panel">${slots}</div><div class="panel">${right}</div></div></div>`);
  const again = () => { save(); const y = screen.scrollTop; fitting(market, back); screen.scrollTop = y; };
  on({ "[data-back]": back, "#swap": () => fitting(!market), "[data-out]": (b) => { if (MODULES[b.dataset.out].slot === "core") return toast("Fit another core to replace this one."); c.unfit(b.dataset.out); again(); }, "[data-in]": (b) => { const e = c.fitModule(b.dataset.in); if (e) { ui.deny(); toast(e); } else again(); }, "[data-buy]": (b) => { if (c.buy(b.dataset.buy)) { ui.good(); const e = c.s.fit[MODULES[b.dataset.buy].slot].includes(null) ? c.fitModule(b.dataset.buy) : "full"; toast(e ? "Bought and stored." : "Bought and fitted."); again(); } }, "[data-sell]": (b) => { if (c.sell(b.dataset.sell)) again(); } });
}
function logs() {
  const have = LOGS.filter((l) => campaign.s.logs.includes(l.id));
  show(`<div class="sheet"><div class="panel"><h2>Logs</h2><p class="dim">${have.length} of ${LOGS.length} found</p><div class="logs">${have.map((l) => `<div><h3>${esc(l.title)}</h3><p>${esc(l.text)}</p></div>`).join("") || "<p>Nothing yet. People left things on the smaller hulls.</p>"}</div><div class="row"><button class="main" data-back autofocus>Back</button></div></div></div>`); on({ "[data-back]": map });
}

/* Vesper */
function chat() {
  show(`<div class="sheet"><div class="panel chat"><div class="row"><h2 style="color:var(--ice)">Vesper</h2><span class="grow"></span><button data-back>Close</button></div><div class="log" aria-live="polite"></div><div class="chips">${["How am I doing?", "What's next?", "What is the Maw?", "Are you lonely?"].map((q) => `<button data-q="${q}">${q}</button>`).join("")}</div><form><input maxlength="300" placeholder="Say something" aria-label="Message to Vesper" autocomplete="off" autofocus><button class="main">Send</button></form></div></div>`);
  const log = $(".log"), field = $(".chat input"); let busy = false;
  const draw = () => { log.innerHTML = chatLog.map((m) => `<div class="${m.role === "user" ? "me" : "them"}">${esc(m.content)}${m.source && m.source !== "written" ? `<small>${m.source}</small>` : ""}</div>`).join("") + (busy ? `<div class="them dim">…</div>` : ""); log.scrollTop = log.scrollHeight; };
  if (!chatLog.length) chatLog.push({ role: "assistant", content: "Channel's open. It's only me on it, so take your time." }); draw();
  const send = async (text) => { text = text.trim(); if (!text || busy) return; const history = chatLog.slice(1).map(({ role, content }) => ({ role, content })); chatLog.push({ role: "user", content: text }); busy = true; draw(); const r = await reply(text, chatContext(campaign, telemetry, settings.share && fed.live), history, settings.voice); if (settings.voice === "written") await sleep(350); busy = false; chatLog.push({ role: "assistant", content: r.text, source: r.source }); ui.voice("vesper"); if (log.isConnected) draw(); };
  $(".chat form").addEventListener("submit", (e) => { e.preventDefault(); send(field.value); field.value = ""; }); on({ "[data-back]": map, "[data-q]": (b) => send(b.dataset.q) });
}

async function start() {
  show(`<div class="ending"><p>Waking the fleet…</p></div>`);
  try {
    stage = new Stage($("#view"), settings.quality); stage.calm = settings.calm; input.buildTouch($("#touch"));
    const [m] = await Promise.all([fetch("models/revenant.json").then((r) => { if (!r.ok) throw new Error("models/revenant.json"); return r.json(); }), fed.load(), document.fonts?.ready]);
    pilot = new MLP(m.sizes, decodeWeights(m.weights)); requestAnimationFrame(loop); title(); fade(false);
    window.exodus = { stage, get fight() { return fight; }, get campaign() { return campaign; }, title, storyNode, map, fitting, set campaign(c) { campaign = c; }, Campaign, newCampaign };
  } catch (e) { console.error(e); $("#fade").style.opacity = 0; show(`<div class="sheet"><div class="panel"><h2>EXODUS could not start</h2><p>${esc(e.message)}</p><p class="dim">The game needs WebGL 2 and has to be opened through a web server.</p></div></div>`); }
}
start();
