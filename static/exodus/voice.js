// Speech, both ways. Every written line has a recording. A line that depends on
// your numbers has none, so the browser's own voice reads it if there is one.
import { audio, volume } from "./audio.js";
import { lineKey } from "./story/spoken.js";
import { CAST } from "./story/script.js";

let index = {}, playing = null, waiting = []; const buffers = new Map();
export const loadVoices = async () => { try { const r = await fetch("voice/index.json"); if (r.ok) index = await r.json(); } catch {} };
export const speech = { on: true, onCaption: () => {}, get busy() { return !!playing || waiting.length > 0; } };
// Split a joined-up answer into the sentences that were recorded.
export function segments(who, text) {
  if (index[lineKey(who, text)]) return [text]; const s = text.match(/[^.!?…]+(?:[.!?…]+["”]?|$)\s*/g) || [text], out = [];
  for (let k = 0; k < s.length;) { let n = s.length; for (; n > k; n--) if (index[lineKey(who, s.slice(k, n).join("").trim())]) break; if (n === k) return null; out.push(s.slice(k, n).join("").trim()); k = n; } return out;
}
async function clip(key) { if (!buffers.has(key)) { if (buffers.size > 60) buffers.delete(buffers.keys().next().value); buffers.set(key, fetch(`voice/${key}.mp3`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => audio.ctx.decodeAudioData(b))); } return buffers.get(key); }
export const readingTime = (text) => 900 + text.length * 48;
const wait = (ms, job) => new Promise((r) => { const t = setTimeout(r, ms); job.stop = () => { clearTimeout(t); r(); }; });
async function perform(job) {
  const { who, text } = job; speech.onCaption(who, text); const parts = speech.on && audio.ctx?.state === "running" ? segments(who, text) : null;
  try {
    if (parts) { for (const p of parts) { if (job.stopped) break; const b = await clip(lineKey(who, p)); if (job.stopped) break; const s = audio.ctx.createBufferSource(); s.buffer = b; s.connect(audio.speech); await new Promise((r) => { s.onended = r; job.stop = () => { try { s.stop(); } catch {} r(); }; s.start(); }); } }
    else if (speech.on && globalThis.speechSynthesis && audio.ctx && who === "vesper") { const u = new SpeechSynthesisUtterance(text), v = speechSynthesis.getVoices(); u.voice = v.find((x) => /en-GB/.test(x.lang) && /female|Sonia|Libby|Kate|Serena|Hazel/i.test(x.name)) || v.find((x) => /en-GB/.test(x.lang)) || null; u.volume = volume.master * volume.voice; await Promise.race([new Promise((r) => { u.onend = u.onerror = r; job.stop = () => { speechSynthesis.cancel(); r(); }; speechSynthesis.speak(u); }), new Promise((r) => setTimeout(r, readingTime(text) * 1.8))]); }
    else await wait(readingTime(text), job);
  } catch { if (!job.stopped) await wait(readingTime(text), job); }
  if (!job.stopped) await wait(job.gap ?? 220, job);
}
async function pump() {
  if (playing) return; while ((playing = waiting.shift())) { await perform(playing); playing.done(!playing.stopped); } playing = null; speech.onCaption(null);
}
// Resolves with true if the line was heard to its end.
export function say(who, text, { urgent = false, idle = false, gap } = {}) {
  if (!text || (idle && speech.busy)) return Promise.resolve(false);
  return new Promise((done) => { const job = { who, text, gap, done }; if (urgent) { hush(); } waiting.push(job); pump(); });
}
export function skip() { if (playing) { playing.stopped = true; playing.stop?.(); } }
export function hush() { for (const j of waiting.splice(0)) j.done(false); skip(); }
export const nameOf = (who) => CAST[who]?.name || "";

// Hearing you. Chrome and Edge send the sound to their makers' speech service,
// so this never starts unless you hold the key.
const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const canListen = !!Recognition;
export function listen(onText) {
  const r = new Recognition(); let last = "", ended = false; r.lang = "en"; r.interimResults = true; r.continuous = true; const finish = new Promise((done, fail) => { r.onresult = (e) => { last = [...e.results].map((x) => x[0].transcript).join(" ").trim(); onText(last); }; r.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") { ended = true; fail(new Error(e.error)); } }; r.onend = () => { if (!ended) done(last); }; });
  r.start(); return { stop: () => r.stop(), text: finish };
}
