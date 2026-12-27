// The story. It rides on what you already do: take cores and fly on. A voice on
// the radio, Rae, asks you to find her, and each of three marked planets gives
// up one old recording. Nothing here can stop you, fail, or ask a question.
import { dist } from "./vec.js";

// Everyone who ever speaks.
export const VOICES = { rae: { name: "Rae", pitch: 1.2, rate: 1.04 }, tape: { name: "Old recording", pitch: 0.55, rate: 0.92 } };
const R = (text) => ["rae", text], T = (text) => ["tape", text];

// The thread, in order. A function is given what it needs to know.
export const BEATS = {
  wake: [R("You're awake! I'm Rae. I can see your light, but my radio is weak."), R("There's a power core under that beam. Bring it up and you'll hear me better.")],
  first: ({ name }) => [R("Much better. I've been out here alone for six years, so forgive me if I talk."), R(`I'm on ${name}. I've marked it in your sky. Come and find me.`)],
  camp: [R("You came! I had to run, there are too many bots here. Take a core and I'll tell you where I went.")],
  one: ({ name }) => [T("This is the Exodus. We are breaking apart. Everyone aboard is asleep."), R("That was in the core. The Exodus was our ship. I was on it."), R(`I'm on ${name} now. If the cores remember, we need another one.`)],
  trail: [R("I was here yesterday. Then more bots came. Take a core and we'll listen to it together.")],
  two: ({ name }) => [T("Bots, take one core each. Guard it. Let nobody near until I come back."), R("So that's why they shoot at us. They're still following an order."), R(`But who gave it? I've stopped running. I'm on ${name}, and I'll wait for you.`)],
  close: [R("I can see your ship from here! Take one more core. I'll meet you where you landed.")],
  three: [R("That's the one. Come back to your ship. I'm standing next to it.")],
  meet: ({ people }) => [R("There you are. You're taller than I expected."), R("Listen to the last recording. I think it's for you."), T("I can save them if I let go. I will put one piece of myself in every core."), T("A yellow robot will wake up. It won't remember. It will be me."), R("You were never looking for the Exodus. You are the Exodus."), R("And every core you took woke the people asleep beneath it. That's " + people + " so far."), R("There are thousands more out there. I'm coming with you.")]
};
// Small things she says once, when something happens for the first time.
export const ASIDES = {
  fly: "Point at any planet you like. The gold mark is me.", fall: "Your ship built you again. It never did that for anyone else.", fall3: "You keep getting up. I like that about you.",
  nest: "The aliens were here first. They sleep around the cores because they're warm.", queen: "That was a big one. Are you all right?",
  light: "Careful, there's hardly any gravity down there.", heavy: "You'll feel heavy on this one. Your jetpack will too.", giant: "Look at the size of those plants!", meteors: "Rocks are falling. Watch for the rings on the ground.", night: "The sun never comes up here. Stay near the lights.", wild: "Listen to that. This whole planet is alive.",
  moon: "No air, no wind. I don't like how quiet it is.", ember: "That red stuff is lava. Please don't stand in it.", ring: "This one has a ring. I used to draw those.",
  far: "We're a long way from where you woke up. The bots get tougher out here."
};
// What she says over the ordinary cores in between, one each, then no more.
export const BETWEEN = ["I tried to use a core once. It did nothing for me. You just pick them up.", "I looked at a broken bot today. It has the same maker's mark as you.", "The people who built these ruins left long ago. The bots only moved in.", "I was nine when I went to sleep on the ship. I woke up here.", "You don't say much. That's fine. I say enough for two."];
// After she joins you, one of these for every third core.
export const AFTER = ["More people are waking up. One of them asked for breakfast.", "They want to know who woke them. I said a yellow robot. They didn't believe me.", "They've started a garden back where you woke up.", "Somebody down there remembers you. They say you used to sing to them.", "The bots put their guns down once the core is out. They look relieved.", "They've named a street after you. It's a short street.", "I counted the lights at home from here. I ran out of fingers.", "You remembered something just now, didn't you? I can tell."];

// How many people have woken, if `n` ruins are open.
export const people = (n) => n * 21 + (n * 7) % 13;
export const fresh = () => ({ step: 0, signal: null, cores: 0, falls: 0, between: 0, after: 0, said: {}, queue: [] });

export class Story {
  constructor(save, universe) { this.save = save; const s = save.story, f = fresh(); this.s = save.story = { ...f, ...(s && typeof s === "object" ? s : {}) }; if (!Array.isArray(this.s.queue)) this.s.queue = []; this.universe = universe; this.on = true; this.quiet = 0; }
  get met() { return this.s.step >= 5; }
  // The planet Rae is on, while there is one to find.
  get signal() { return this.on && this.s.signal && this.s.step < 4 ? this.universe.get(this.s.signal) : null; }
  // Rae stands by your ship once you have found her, and from then on.
  here(p) { return this.on && (this.met || (this.s.step === 4 && this.s.signal === p.id)); }
  say(name, facts = {}) { const b = BEATS[name]; this.s.queue.push(...(typeof b === "function" ? b(facts) : b)); }
  aside(id) { if (!this.on || !this.s.step || this.s.said[id] || this.s.queue.length || this.quiet > 0 || !ASIDES[id]) return false; this.s.said[id] = 1; this.s.queue.push(R(ASIDES[id])); this.quiet = 45; return true; }
  // The nearest planet you have not been to that is about as dangerous as asked,
  // and never easier than where you are now, so that it always lies onward.
  pick(from, want) { const level = Math.max(want, from.level); for (let reach = 2; reach < 6; reach++) { let best = null, m = 1e12; for (const { q } of this.universe.near(from.at, reach)) { if (this.save.seen[q.id] || q === from) continue; const v = dist(q.at, from.at) + Math.abs(q.level - level) * 7000; if (v < m) { m = v; best = q; } } if (best) return best; } return null; }
  move(from, want) { const q = this.pick(from, want); this.s.signal = q.id; return q; }

  start() { if (this.on && !this.s.said.wake) { this.s.said.wake = 1; this.say("wake"); } }
  land(p) {
    if (!this.on) return; const s = this.s;
    if (s.step > 0 && s.step < 4) {
      if (s.signal === p.id) { const b = ["", "camp", "trail", "close"][s.step]; if (!s.said[b]) { s.said[b] = 1; this.say(b); } return; }
      // She keeps ahead of you, so wandering off never leaves her far behind.
      const q = this.universe.get(s.signal); if (!q || dist(q.at, p.at) > 24000) this.move(p, s.step);
    }
    this.aside(p.level >= 5 && !s.said.far ? "far" : p.quirk !== "none" ? p.quirk : p.ring && !s.said.ring ? "ring" : p.kind);
  }
  core(p) {
    if (!this.on) return; const s = this.s; s.cores++;
    if (s.step === 0) { s.said.wake = 1; s.queue = []; s.step = 1; this.say("first", this.move(p, 1)); }
    else if (s.step < 4 && s.signal === p.id) { s.queue = s.queue.filter((q) => q[0] === "tape"); s.step++; if (s.step === 4) this.say("three"); else this.say(s.step === 2 ? "one" : "two", this.move(p, s.step)); }
    else if (s.step < 4 && s.between < BETWEEN.length) { if (!s.queue.length) s.queue.push(R(BETWEEN[s.between++])); }
    else if (this.met && s.cores % 3 === 0 && !s.queue.length) { const n = s.after++; s.queue.push(R(n % 3 === 2 ? `That makes ${people(this.save.ruins)} people awake. All because of you.` : AFTER[(n - Math.floor(n / 3)) % AFTER.length])); }
  }
  launch() { this.aside("fly"); }
  fall() { if (!this.on) return; const n = ++this.s.falls; this.aside(n >= 3 ? "fall3" : "fall"); }
  meet() { if (this.on && this.s.step === 4) { this.s.step = 5; this.s.queue = []; this.say("meet", { people: people(this.save.ruins) }); } }
  // One line for the menu: what is going on, for someone who has been away.
  goal() {
    if (!this.on) return ""; const s = this.s, name = s.signal && this.universe.get(s.signal)?.name, there = this.save.planet === s.signal;
    return ["Someone is calling on a weak radio. A core would help.", there ? "Rae was here. Take a core to learn where she went." : `Rae is calling from ${name}.`, there ? "Rae was here. Take a core to learn where she went." : `The Exodus broke apart. Rae has moved to ${name}.`, there ? "Rae is close. Take one more core." : `Someone ordered the bots to guard the cores. Rae is waiting on ${name}.`, "Rae is waiting at your ship.", `You are the Exodus. ${people(this.save.ruins)} people are awake, and Rae flies with you.`][Math.min(5, s.step)];
  }
}
