// Loading, the one button, and the loop.
import { Game, load } from "./game.js";
import { Hero } from "./render/heroes.js";
import { loadKit } from "./render/kit.js";
import { Stage } from "./render/stage.js";
import { decodeWeights } from "./sim/net.js";
import { Hud } from "./ui/hud.js";
import { Input } from "./ui/input.js";
import { Sound } from "./audio.js";

const $ = (id) => document.getElementById(id), stage = new Stage($("view")), input = new Input(stage.canvas), sound = new Sound(), hud = new Hud(), body = document.body; let game = null, playing = false, last = 0, begun = false;
const options = (() => { try { return { volume: 0.7, speed: 1, story: "voice", ...JSON.parse(localStorage.getItem("exodus.options")) }; } catch { return { volume: 0.7, speed: 1, story: "voice" }; } })();
const keep = () => { try { localStorage.setItem("exodus.options", JSON.stringify(options)); } catch {} };
const tally = () => { const s = game.save; $("story").textContent = s.ruins || s.kills ? game.story.goal() : ""; $("tally").textContent = s.ruins || s.kills ? `${Object.keys(s.seen).length} planets  ·  ${s.ruins} ruins  ·  ${s.kills} beaten` : ""; };
function play() { if (!game) return; playing = true; body.className = "play"; input.on = true; input.lock(); sound.start(); if (!begun) { begun = true; game.time = 0; game.greet(); game.story.start(); } }
function rest() { if (!playing) return; playing = false; input.on = false; body.className = "rest"; game.radio.hush(); $("go").textContent = "Continue"; tally(); game.store(); sound.state({ air: 0, engine: 0, jet: 0, fight: 0 }); }
input.onfree = rest; $("go").onclick = play; document.addEventListener("visibilitychange", () => { if (document.hidden) rest(); });
$("volume").value = options.volume; sound.volume(options.volume); $("volume").oninput = (e) => { sound.volume((options.volume = +e.target.value)); keep(); }; $("speed").value = options.speed; input.speed = options.speed; $("speed").oninput = (e) => { input.speed = options.speed = +e.target.value; keep(); };
const tell = (v) => { $("tell").value = options.story = v; if (!game) return; game.story.on = v !== "off"; game.radio.mode = v; if (v === "off") game.radio.hush(); }; $("tell").onchange = (e) => { tell(e.target.value); keep(); tally(); if (begun) game.story.start(); };
$("fresh").onclick = () => { const b = $("fresh"); if (b.dataset.sure) { localStorage.removeItem("exodus.v4"); game.store = () => {}; location.reload(); } else { b.dataset.sure = 1; b.textContent = "Lose this one? Press again"; setTimeout(() => { delete b.dataset.sure; b.textContent = "New universe"; }, 3500); } };
function frame(now) { requestAnimationFrame(frame); const dt = Math.max(0.001, Math.min(0.25, (now - last) / 1000)); last = now; if (playing) { stage.pace(dt); game.update(dt); } else if (!begun) drift(dt); else return; stage.render(Math.min(dt, 0.05)); }
// Behind the title, the camera turns slowly around you and the ship.
let angle = 0.5; function drift(dt) { angle += dt * 0.05; game.drift(Math.min(dt, 0.05), angle); }

try {
  const [, bot] = await Promise.all([loadKit(), fetch(new URL("models/bot.json", import.meta.url)).then((r) => r.json()), document.fonts.load("700 16px Rajdhani"), document.fonts.load("700 16px Orbitron")]), hero = new Hero(); const save = load(); game = new Game({ stage, input, sound, hud, hero, weights: decodeWeights(bot.weights), save: save || { seed: (crypto.getRandomValues(new Uint32Array(1))[0] >>> 1) + 1 } }); window.exodus = game; tell(options.story); $("go").textContent = save?.ruins ? "Continue" : "Play"; tally(); body.className = "title"; last = performance.now(); requestAnimationFrame(frame);
  // The physics engine is large, so it loads while you look at the title.
  import("../vendor/rapier/rapier.js").then(async ({ default: R }) => { await R.init(); game.engine(R); }).catch((e) => console.warn("No physics:", e));
} catch (e) { console.error(e); $("go").textContent = "Could not start"; $("tally").textContent = /webgl/i.test(e.message) ? "This browser needs WebGL 2." : "Reload the page to try again."; }
