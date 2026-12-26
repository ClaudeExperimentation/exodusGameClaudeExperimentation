// Music and effects are synthesised. The voices are recordings, played by voice.js.
let ctx = null, master, music, sfx, speech, reverb, noiseBuffer;
export const volume = { master: 0.8, music: 0.45, sfx: 0.9, voice: 1 };
export const audio = { get ctx() { return ctx; }, get speech() { return speech; } };

export function startAudio() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC(); master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; master.connect(comp).connect(ctx.destination);
  music = ctx.createGain(); sfx = ctx.createGain(); speech = ctx.createGain(); speech.connect(master); music.connect(master); sfx.connect(master);
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noiseBuffer.getChannelData(0); for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
  // Room response made of exponentially decaying noise.
  const ir = ctx.createBuffer(2, ctx.sampleRate * 2.8, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const a = ir.getChannelData(c); for (let k = 0; k < a.length; k++) a[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / a.length, 3.2); }
  reverb = ctx.createConvolver(); reverb.buffer = ir; const wet = ctx.createGain(); wet.gain.value = 0.22; reverb.connect(wet).connect(master); applyVolume(); score.start();
}
export function applyVolume() { if (!ctx) return; master.gain.value = volume.master; music.gain.value = volume.music * 0.5; sfx.gain.value = volume.sfx; speech.gain.value = volume.voice * 1.25; }

function tone({ type = "sine", f = 220, to = f, t = 0.2, g = 0.3, at = 0, pan = 0, wet = 0.3, attack = 0.002, out = sfx }) {
  const n = ctx.currentTime + at, o = ctx.createOscillator(), a = ctx.createGain(), p = ctx.createStereoPanner(); o.type = type;
  o.frequency.setValueAtTime(f, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), n + t); a.gain.setValueAtTime(0.0001, n); a.gain.exponentialRampToValueAtTime(g, n + attack); a.gain.exponentialRampToValueAtTime(0.0001, n + t); p.pan.value = pan;
  o.connect(a).connect(p).connect(out); if (wet) { const w = ctx.createGain(); w.gain.value = wet; p.connect(w).connect(reverb); } o.start(n); o.stop(n + t + 0.05);
}
function noise({ f = 1200, to = f, q = 1, t = 0.15, g = 0.4, at = 0, pan = 0, type = "bandpass", wet = 0.25 }) {
  const n = ctx.currentTime + at, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), a = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = noiseBuffer; s.loop = true; b.type = type; b.Q.value = q;
  b.frequency.setValueAtTime(f, n); b.frequency.exponentialRampToValueAtTime(Math.max(30, to), n + t); a.gain.setValueAtTime(g, n); a.gain.exponentialRampToValueAtTime(0.0001, n + t); p.pan.value = pan;
  s.connect(b).connect(a).connect(p).connect(sfx); const w = ctx.createGain(); w.gain.value = wet; p.connect(w).connect(reverb); s.start(n, Math.random()); s.stop(n + t + 0.05);
}
export const ui = {
  hover() { if (ctx) tone({ f: 1500, to: 1700, t: 0.04, g: 0.03, wet: 0 }); },
  click() { if (ctx) { tone({ f: 620, to: 930, t: 0.08, g: 0.1, type: "triangle" }); } },
  deny() { if (ctx) tone({ f: 190, to: 120, t: 0.18, g: 0.14, type: "square", wet: 0.1 }); },
  good() { if (ctx) [523, 659, 784].forEach((f, k) => tone({ f, t: 0.35, g: 0.09, at: k * 0.07, type: "triangle", wet: 0.6 })); },
  jump() { if (ctx) { noise({ f: 200, to: 3000, t: 0.9, g: 0.12, wet: 1 }); tone({ f: 60, to: 240, t: 1, g: 0.2, wet: 1 }); } },
  // Out in the world.
  step(kind) { if (ctx) noise(kind === "plate" ? { f: 420, to: 150, t: 0.09, g: 0.1, q: 2, wet: 0.35 } : { f: 900, to: 300, t: 0.08, g: 0.06, q: 0.7, wet: 0.1 }); },
  wrench() { if (ctx) { noise({ f: 2600 + Math.random() * 1500, to: 900, t: 0.07, g: 0.09, q: 5 }); tone({ type: "square", f: 90 + Math.random() * 60, to: 60, t: 0.06, g: 0.05 }); } },
  tear() { if (ctx) { noise({ f: 3200, to: 240, t: 0.34, g: 0.3, q: 0.8, wet: 0.5 }); tone({ type: "triangle", f: 210, to: 55, t: 0.3, g: 0.25 }); tone({ f: 980, to: 1480, t: 0.22, g: 0.07, at: 0.18, type: "triangle", wet: 0.6 }); } },
  door() { if (ctx) { noise({ f: 300, to: 900, t: 0.4, g: 0.12, q: 1.4, wet: 0.5 }); tone({ f: 95, to: 60, t: 0.35, g: 0.12 }); } },
  veil() { if (ctx) [392, 523, 698, 880].forEach((f, k) => tone({ f, to: f * 1.02, t: 1.1, g: 0.06, at: k * 0.05, wet: 1.3 })); }
};
export function fightSound(e, w) {
  if (!ctx) return; const f = e.who !== undefined ? w.f[e.who] : null, pan = Math.max(-0.7, Math.min(0.7, (e.x ?? f?.x ?? 0) / 9));
  if (e.type === "swing") noise({ f: 900, to: e.move === "H" || e.move === "AH" ? 250 : 2400, t: 0.13, g: 0.09, pan, q: 1.6 });
  else if (e.type === "hit") { const h = e.heavy; tone({ f: h ? 170 : 240, to: 42, t: h ? 0.34 : 0.15, g: h ? 0.75 : 0.42, pan }); noise({ f: h ? 1700 : 2700, to: 280, t: h ? 0.22 : 0.09, g: h ? 0.55 : 0.32, pan, q: 0.6 }); tone({ type: "triangle", f: 1450 + Math.random() * 500, to: 900, t: 0.16, g: 0.07, pan, wet: 0.7 }); }
  else if (e.type === "block") { tone({ type: "triangle", f: 430, to: 300, t: 0.13, g: 0.22, pan }); noise({ f: 3800, t: 0.06, g: 0.15, pan }); }
  else if (e.type === "parry") [1318, 1976, 2637].forEach((q, k) => tone({ type: "triangle", f: q, t: 0.65, g: 0.15 / (k + 1), pan, wet: 0.9 }));
  else if (e.type === "guardbreak") { noise({ f: 5000, to: 500, t: 0.55, g: 0.5, pan }); tone({ f: 320, to: 50, t: 0.5, g: 0.5, type: "sawtooth" }); }
  else if (e.type === "layer") tone({ type: "sawtooth", f: e.layer === "shield" ? 900 : 380, to: 90, t: 0.42, g: 0.14, pan, wet: 0.6 });
  else if (e.type === "dash") noise({ f: 500, to: 2600, t: 0.17, g: 0.2, pan });
  else if (e.type === "jump") tone({ f: 130, to: 270, t: 0.12, g: 0.12, pan });
  else if (e.type === "land") tone({ f: e.hard ? 95 : 130, to: 38, t: e.hard ? 0.3 : 0.08, g: e.hard ? 0.5 : 0.12, pan });
  else if (e.type === "tech") tone({ type: "square", f: 520, to: 260, t: 0.12, g: 0.14 });
  else if (e.type === "overdrive") { tone({ type: "sawtooth", f: 70, to: 560, t: 0.7, g: 0.3, wet: 0.8 }); noise({ f: 300, to: 5000, t: 0.7, g: 0.3 }); }
  else if (e.type === "special") { const m = { lance: [1500, 180], emp: [90, 1900], well: [260, 40], swarm: [500, 1200], blink: [300, 2100], repair: [440, 880], ward: [700, 740] }[e.move] || [300, 600]; tone({ type: "sawtooth", f: m[0], to: m[1], t: 0.4, g: 0.17, pan, wet: 0.8 }); }
  else if (e.type === "ko") { tone({ f: 120, to: 24, t: 1.7, g: 0.95, wet: 0.8 }); noise({ f: 2600, to: 70, t: 1.5, g: 0.6, wet: 1 }); }
}

// Generative score. Each hull has its own scale and tempo, and the drums and
// arpeggio come in as `intensity` rises.
const MOODS = {
  title: { root: 45, scale: [0, 3, 7, 10, 14], bpm: 58 }, map: { root: 43, scale: [0, 2, 7, 9, 14], bpm: 62 },
  scout: { root: 45, scale: [0, 3, 5, 7, 10], bpm: 112 }, sentinel: { root: 48, scale: [0, 2, 4, 7, 9], bpm: 104 }, overseer: { root: 42, scale: [0, 1, 5, 7, 8], bpm: 116 }, arbiter: { root: 38, scale: [0, 2, 3, 7, 8], bpm: 96 },
  revenant: { root: 40, scale: [0, 1, 3, 6, 7], bpm: 136 }, echo: { root: 47, scale: [0, 2, 3, 7, 11], bpm: 108 }, chorus: { root: 41, scale: [0, 2, 3, 7, 9], bpm: 124 }, husk: { root: 44, scale: [0, 3, 5, 6, 10], bpm: 120 }
};
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
export const score = {
  mood: MOODS.title, intensity: 0, step: 0, next: 0, timer: null,
  set(name, intensity) { this.mood = MOODS[name] || MOODS.husk; if (intensity !== undefined) this.intensity = intensity; },
  start() { this.next = ctx.currentTime + 0.1; this.timer = setInterval(() => { if (this.next < ctx.currentTime - 0.5) this.next = ctx.currentTime + 0.05; while (this.next < ctx.currentTime + 0.25) this.tick(this.next - ctx.currentTime); }, 80); },
  tick(at) {
    const m = this.mood, s = this.step++, I = this.intensity, beat = 60 / m.bpm / 4, bar = Math.floor(s / 16), chord = [0, 3, 1, 4][bar >> 1 & 3], n = (k) => m.root + m.scale[(k + chord) % 5] + 12 * Math.floor((k + chord) / 5);
    if (s % 32 === 0) for (const k of [0, 2, 4]) tone({ type: "sawtooth", f: hz(n(k)), t: beat * 34, g: 0.028, at, attack: beat * 10, wet: 1, pan: (k - 2) * 0.3, out: lowpass(), to: hz(n(k)) * 1.003 });
    if (I < 0.3 && s % 8 === 0 && Math.random() < 0.55) tone({ f: hz(n(Math.floor(Math.random() * 5)) + 24), t: 2.2, g: 0.035, at, wet: 1.4, out: music });
    if (I >= 0.3) {
      if (s % 4 === 0) tone({ f: 128, to: 38, t: 0.2, g: 0.5, at, out: music, wet: 0.05 });
      if (s % 2 === 0) tone({ type: "sawtooth", f: hz(n(0) - 12), t: beat * 1.7, g: 0.12, at, out: lowpass(), wet: 0 });
      if (s % 16 === 4 || s % 16 === 12) hat(at, 1700, 0.15, 0.11);
      if (I > 0.5 && s % 2) hat(at, 7800, 0.035, 0.05);
      if (I > 0.6) tone({ type: "triangle", f: hz(n([0, 2, 4, 1, 3, 2, 4, 3][s % 8]) + 24), t: beat * 1.4, g: 0.05, at, out: music, wet: 0.5, pan: Math.sin(s) * 0.4 });
    }
    this.next += beat;
  }
};
let lp = null;
function lowpass() { if (!lp) { lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 620; lp.connect(music); } lp.frequency.setTargetAtTime(520 + score.intensity * 1500, ctx.currentTime, 0.5); return lp; }
function hat(at, f, t, g) { const n = ctx.currentTime + at, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), a = ctx.createGain(); s.buffer = noiseBuffer; b.type = "highpass"; b.frequency.value = f; a.gain.setValueAtTime(g, n); a.gain.exponentialRampToValueAtTime(0.0001, n + t); s.connect(b).connect(a).connect(music); s.start(n, Math.random()); s.stop(n + t); }
