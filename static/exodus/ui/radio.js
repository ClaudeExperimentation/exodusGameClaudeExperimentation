// Puts the story's lines on screen, one at a time, and speaks them if the
// browser has a voice. It waits its turn: never in a fight, never over a title.
import { VOICES } from "../sim/story.js";
const $ = (id) => document.getElementById(id);
export const reading = (text) => 1.7 + text.length * 0.058;
export class Radio {
  constructor(sound) { this.sound = sound; this.mode = "voice"; this.gap = this.tries = 0; this.calm = 9; this.now = null; const pick = () => { const all = globalThis.speechSynthesis?.getVoices?.().filter((v) => /^en/i.test(v.lang)) || []; this.voice = all.find((v) => /natural|google us|samantha|aria|jenny/i.test(v.name)) || all.find((v) => v.localService) || null; }; pick(); globalThis.speechSynthesis?.addEventListener?.("voiceschanged", pick); }
  update(dt, story, { fight, busy }) {
    story.quiet = Math.max(0, story.quiet - dt); this.calm = fight ? 0 : this.calm + dt; const q = story.s.queue;
    if (this.now) {
      if (q[0] !== this.now) return this.hush(); if (fight || busy) { if (this.age > reading(this.now[1]) * 0.55 || this.tries > 1) { q.shift(); this.tries = 0; } return this.hush(); } this.left -= dt; this.age += dt;
      if (this.left <= 0 && (!this.speaking || this.age > reading(this.now[1]) + 6)) { q.shift(); this.tries = 0; this.hush(); this.gap = q.length ? 0.45 : 1.5; } return;
    }
    this.gap -= dt; if (story.on && q.length && this.gap <= 0 && !busy && this.calm > 1.6) this.show(q[0]);
  }
  show(line) {
    const [who, text] = line, v = VOICES[who] || VOICES.rae, box = $("radio"); this.tries = this.last === line ? this.tries + 1 : 0; this.last = line; this.now = line; this.left = reading(text); this.age = 0; box.dataset.who = who; $("who").textContent = v.name; $("line").textContent = text; box.classList.add("on"); this.sound.play(who === "tape" ? "tape" : "radio");
    if (this.mode === "voice" && this.voice && this.sound.level > 0) { const u = new SpeechSynthesisUtterance(text); Object.assign(u, { voice: this.voice, lang: this.voice.lang, pitch: v.pitch, rate: v.rate, volume: this.sound.level }); this.speaking = u; u.onend = u.onerror = () => { if (this.speaking === u) this.speaking = null; }; speechSynthesis.speak(u); }
  }
  // Put a line away. If you had not read half of it, it comes
  // back later, but never more than twice.
  hush() { if (this.speaking) { this.speaking = null; speechSynthesis.cancel(); } this.now = null; this.gap = Math.max(this.gap, 0.4); $("radio").classList.remove("on"); }
}
