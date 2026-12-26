// Every line that has a recording, and the key it is stored under. The recorder
// in training/record_voices.py reads the same list.
import { hashString } from "../sim/rng.js";
import { CHAPTERS, ENDINGS, EVENTS, LOGS, DEFEAT_LINES } from "./script.js";
import { HINTS, BIOME_LINES, SIGNALS, BARKS, DOOR_LINES } from "./lines.js";
import { NOTES, LOST, TIPS, tactic } from "./vesper.js";
import { MODULES, START_FIT } from "./modules.js";

export const lineKey = (who, text) => hashString(who + "|" + text).toString(36);
export const moduleLine = (id) => `${MODULES[id].name}. ${MODULES[id].text}`;
export const fill = (text, trust) => text.replace("{trust}", trust).replace("{s}", trust === 1 ? "" : "s");
// Captains' and crews' logs are read by whoever wrote them.
export const logVoice = (log) => (/^Marrow/.test(log.title) ? "marrow" : /^Vesper/.test(log.title) ? "vesper" : /^Overseer/.test(log.title) ? "overseer" : /^Design/.test(log.title) ? "marrow" : "narrator");
export function allLines() {
  const out = new Map(), add = (who, text) => { if (text) out.set(lineKey(who, text), { who, text }); };
  const walk = (steps) => { for (const s of steps) {
    if (s.text && s.who) { if (s.text.includes("{trust}")) for (let k = 1; k < 7; k++) add(s.who, fill(s.text, k)); else add(s.who, s.text); }
    for (const c of s.choices || []) { add("exile", c.text); walk(c.reply || []); } if (s.if) { walk(s.then); walk(s.else || []); } } };
  for (const c of CHAPTERS) { walk(c.intro); walk(c.win); add("narrator", c.blurb); }
  for (const e of Object.values(ENDINGS)) { add("exile", e.choice); walk(e.text); }
  for (const e of EVENTS) { add("narrator", e.text); for (const c of e.choices) for (const o of c.outcomes) add("narrator", o.text); }
  for (const l of LOGS) add(logVoice(l), l.text);
  for (const list of [Object.values(HINTS), Object.values(BIOME_LINES), Object.values(DEFEAT_LINES).flat(), Object.values(TIPS), LOST, ["scout", "sentinel", "overseer", "arbiter", "revenant", "echo", "chorus", "husk"].map(tactic), Object.keys(MODULES).map(moduleLine)]) for (const t of list) add("vesper", t);
  for (const t of SIGNALS) add("signal", t); for (const t of Object.values(BARKS).flat()) add("foe", t); for (const t of Object.values(DOOR_LINES)) add("narrator", t);
  // Answers that depend on where you are but not on your numbers.
  const context = (chapter, k) => ({ chapter, shipDays: 900 + k, outsideYears: 3000 + k, flags: k & 2 ? { vesperForgiven: 1 } : {}, scrip: 100 + k, trust: k, cpu: 90 + k * 9, grid: 90 + k * 9, fit: START_FIT, telemetry: null, sharing: !!(k & 2), next: CHAPTERS[Math.min(6, chapter)] });
  for (const n of NOTES) { if (typeof n.a !== "function") { for (const t of [n.a].flat()) add("vesper", t); continue; }
    for (let ch = 0; ch < 7; ch++) for (const k of [0, 2]) { const t = n.a(context(ch, k)); if (t === n.a(context(ch, k + 4))) add("vesper", t); } }
  return out;
}
