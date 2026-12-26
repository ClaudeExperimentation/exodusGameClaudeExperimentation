// Vesper's conversation. By default a retrieval model answers from lines
// written for her, matched with TF-IDF over words and character trigrams, with
// answers that read your campaign and fight statistics. If you turn it on, a
// small language model phrases the reply instead, grounded in the same notes.
import { CHAPTERS } from "./script.js";
import { ENEMIES } from "./enemies.js";
import { usage } from "./modules.js";

// Whole sentences, so that each one can be recorded.
export const TIPS = {
  none: "I've nothing to go on yet. Go and hit something and I'll take notes.",
  grab: "Grabs are what's hurting you most. Blocking can't stop a grab. Press grab yourself as it lands, or jump.",
  heavy: "You're eating heavies. The windup is about a third of a second, so block late, or step in and hit first.",
  light: "Quick strings are doing most of the damage to you. Block the first hit and don't let go until the third.",
  turtle: "You spend an awful lot of your time blocking. Guard breaks, and anything clever will start grabbing you.",
  open: "You hardly ever block. Tap it just before a hit lands and you'll parry, which gives you charge and a free opening.",
  jump: "You jump a lot. Landing leaves you open, and the good ones will wait for it.",
  grabless: "You almost never grab. Anyone who turtles up is asking for it.",
  hoard: "Use your abilities. Your capacitor refills fastest at around a quarter charge, so sitting on a full one is a waste.",
  guard: "Your guard keeps breaking. Let go of block between strings and it recovers.",
  parry: "Your parries are lovely, by the way. I don't say that to all of you.",
  even: "Honestly, you're balanced. That's hard to teach and harder to predict. Keep mixing it up."
};
export function coach(t) {
  if (!t || !t.fights) return TIPS.none;
  const tips = [], a = t.actions, total = Object.values(a).reduce((x, y) => x + y, 0) || 1, share = (...k) => k.reduce((s, x) => s + (a[x] || 0), 0) / total, hurt = Object.entries(t.takenBy).sort((x, y) => y[1] - x[1])[0];
  if (hurt && hurt[0] === "G") tips.push("grab"); else if (hurt && (hurt[0] === "H" || hurt[0] === "AH")) tips.push("heavy"); else if (hurt && hurt[0][0] === "L") tips.push("light");
  if (share("block") > 0.4) tips.push("turtle"); if (share("block") < 0.06) tips.push("open"); if (share("jumpForward", "jumpBack") > 0.12) tips.push("jump");
  if (share("grab") < 0.02) tips.push("grabless"); if (share("special1", "special2") < 0.015) tips.push("hoard"); if (t.guardBreaks > t.fights) tips.push("guard"); if (t.parries > t.fights * 2) tips.push("parry");
  return tips.slice(0, 2).map((k) => TIPS[k]).join(" ") || TIPS.even;
}

// `from` hides an entry until that chapter is reached.
export const NOTES = [
  { q: "hello hi hey good morning are you there", a: ["Hello, you. Still here. Still steering nothing.", "I'm here. I'm always here. It's most of my personality."] },
  { q: "who are you what are you vesper your name", a: "I'm Vesper. I was the fleet's navigator. When there was nowhere left to navigate to, I got into conversation." },
  { q: "who am i what am i exile whats my name my body number", a: (c) => c.chapter < 6 ? "You're the Exile. You're a body off a printer, with somebody's stubbornness in it. I'll tell you whose when we get to the Glass." : "You were printed from Ilse Marrow. What you are now is a longer answer, and I'd say you're writing it." },
  { q: "black hole maw what is it outside the ring of fire", a: "The Maw's a black hole, spinning about as fast as physics allows. The ring is gas on its way in, and it looks folded because light from the far side bends up and over the top to reach you." },
  { q: "time dilation years outside how long have we been here how much time has passed clock slow date", a: (c) => `By our clocks it's been ${Math.round(c.shipDays)} days. Outside it's been about ${Math.round(c.outsideYears).toLocaleString("en")} years. The deeper we go the worse the exchange rate gets. Down at the Exodus a day costs more than two and a half years.` },
  { q: "why are we here why did we stop hide park fleet reason", a: (c) => c.chapter < 3 ? "Someone parked us here on purpose. I'd rather the Assize told you why. It'll be fairer about it than I will." : "We were hunted, so Marrow hid us in time. She meant to outlive a war by letting it get old without us." },
  { q: "reclamation war enemy hunted who burned", a: "They called themselves the Reclamation. They thought every world was already theirs and we were standing on it. I haven't heard a word from them in nine hundred years.", from: 3 },
  { q: "sleepers people crew how many asleep wake", a: "Forty-one thousand. One of them snores loudly enough to register on hull sensors. I've never told him." },
  { q: "chorus final guardian last boss what is it exodus flagship", a: (c) => c.chapter < 3 ? "The last one? Let's get you past this one first." : "The Chorus is what the others taught it. Every one of you who fell down there left something behind, and it kept all of it. It isn't cruel. That's what makes it hard." },
  { q: "previous exiles other bodies before me seven thousand copies died", a: "You're the seven thousand and forty-first. I remember them all. I used to say that as though it excused something.", from: 2 },
  { q: "marrow captain ilse who was she", a: (c) => c.chapter < 5 ? "Ilse Marrow was the captain. She was funny and stubborn and awful before coffee. The rest can wait." : "She was my friend. She made a decision nobody should have to make alone, and then she made it alone. You've got her hands. You use them differently." },
  { q: "did you lie to me trust you why didn't you tell me angry sorry", a: (c) => c.flags.vesperForgiven ? "You've already been kinder about it than I'd earned. I won't waste that." : "I left things out, and I chose which ones. That's lying with better manners. I am sorry.", from: 2 },
  { q: "signal lullaby singing humming radio", a: "Forty years ago, outside time, somebody was humming into an open band. They get the second line wrong. I've listened to it eleven thousand times.", from: 6 },
  { q: "penrose energy escape how do we leave get out ergosphere fuel", a: "Spinning black holes can be robbed. Drop some mass in backward from just the right place and it arrives owing energy, so the hole pays for our climb. In theory you can take up to about a fifth more than you threw in." },
  { q: "are you lonely sad feelings conscious alive", a: "I've thought about it for about two thousand years and I've got as far as “sometimes.” Ask me after breakfast. I don't have breakfast. That's part of it." },
  { q: "are you an ai real language model chatgpt computer program", a: "In here I'm a ship's navigator. Outside of here I'm a character in a game, and what I say is either written down in advance or phrased by a small language model, if you've switched one on. No person is typing this." },
  { q: "joke funny make me laugh", a: ["A photon checks into a hotel. “Any luggage?” “No, I'm travelling light.” I've had a very long time to find a better one and I haven't.", "How many Exiles does it take to change a light bulb? Seven thousand and forty-one so far."] },
  { q: "thank you thanks good job love you", a: ["You're welcome. Go on, before I get sentimental and print something.", "That's a nice thing to hear from the winning end of a conversation."] },
  { q: "what should i do next where do i go now objective", a: (c) => `The ${c.next.name} is next. Follow the lamps inward. If you've scrip to spare, stop at a trader on the way, and don't walk past the small wrecks. They're where people left things.` },
  { q: "help i am stuck too hard losing tips how do i beat win advice coach how am i doing", a: (c) => coach(c.telemetry) + " " + tactic(c.next.enemy) },
  { q: "scout how to beat the lantern", a: () => tactic("scout") }, { q: "sentinel how to beat halcyon garden", a: () => tactic("sentinel") }, { q: "overseer how to beat meridian archive", a: () => tactic("overseer") },
  { q: "arbiter how to beat assize court nash equilibrium", a: () => tactic("arbiter") }, { q: "revenant how to beat crucible practice", a: () => tactic("revenant") }, { q: "echo how to beat glass copy mirror", a: () => tactic("echo") }, { q: "beat the chorus strategy predict", a: () => tactic("chorus") },
  { q: "how do i parry parries parrying block timing perfect", a: "Tap block just before the hit lands. You get about a tenth of a second. A clean parry staggers them and pays you in charge. Mashing it doesn't work, because it needs a moment to reset." },
  { q: "grab throw break guard", a: "Grab beats block, a strike beats a grab, and block beats a strike. If someone grabs you, press grab at the same moment and you'll shove each other off." },
  { q: "combo cancel string attack launcher riser juggle", a: "Light, light, light is your bread and butter. You can swap the second or third for a heavy, or cancel into an ability. Hold block and press heavy for a riser, which launches, and then jump after them." },
  { q: "dash dodge evade invincible", a: "A dash passes clean through attacks and through people. It costs capacitor, so it's a decision and not a habit." },
  { q: "overdrive meter burst", a: "Overdrive fills when you hurt things and faster when they hurt you. It shoves everything off you, even in the middle of a combo, so it's an exit as well as an engine." },
  { q: "shield armor hull damage type em thermal kinetic resist", a: "Shields go first, then armor, then hull. EM tears shields, kinetic cracks armor and thermal is decent at both. Shields grow back if you can go three seconds without being hit." },
  { q: "capacitor energy recharge cap", a: "The capacitor recharges fastest at about a quarter full. So spend it. A full one is just a heavy box." },
  { q: "fitting modules slots cpu power grid equip loadout build", a: (c) => { const u = usage(c.fit); return `You're using ${u.cpu} of ${c.cpu} CPU and ${u.grid} of ${c.grid} grid. ${c.cpu - u.cpu > 14 && c.grid - u.grid > 14 ? "There's room for something else." : "That's snug."} Two of the same kind of bonus are worth less than one of each.`; } },
  { q: "market trader buy sell price scrip money shop", a: `Traders are the ones with the green lamps. Prices creep up when you buy a lot of one kind and settle again after a few fights, so spread it about.` },
  { q: "spare scrap mercy guardians choice trust", a: (c) => `You've spared ${c.trust} so far. Scrapping one gets you a good part. Sparing one gets you somebody who remembers that you did. I know which I'd want at the bottom of a hole, but I'm sentimental.` },
  { q: "ending endings how does it end", a: "I've seen it go wrong seven thousand ways. I'd rather not put any of them in your head." },
  { q: "federated learning share my data privacy how does the chorus learn", a: (c) => `Your browser fits a small network to how you fight. ${c.sharing ? "You've agreed to share, so after a fight a clipped and noised change to its weights goes to the server. Your inputs never do." : "It stays on your machine unless you turn sharing on in the settings."}` },
  { q: "tomatoes garden food", a: "Sentinel grows them for forty-one thousand people. I've done the sums, and it's composted about nine hundred million." },
  { q: "drift world map how big is it edge infinite explore where am i lost", a: "I've never found the edge. The printers are still at it, so there's more of it now than when you asked. The Maw is always inward. If you get lost, put it ahead of you and walk." },
  { q: "strip salvage take apart parts wreck loot how do i get modules", a: "Look at a part, hold on, and don't let go until it does. Gold ones are whole modules. If something was using a part on you, you can have that part." },
  { q: "cradle respawn die death what happens when i lose", a: "I print you again at the last cradle you stood in. You keep what you were carrying. I've never worked out how to make you keep the bruises." },
  { q: "guards enemies husks different printed random", a: "The foundries improvise now. New body, new parts, new temper. Look before you walk in. Big arms hit slowly, long legs don't let you leave, and the ones that glow violet have been thinking." },
  { q: "bye goodbye later see you", a: ["Mind how you go. Left hand first.", "I'll be here. Obviously."] }
];
export function tactic(id) {
  return {
    scout: "Scout blocks the moment you swing at it. So don't swing, grab.", sentinel: "Sentinel's dice are loaded by what you're doing. Bait it into a heavy and punish the recovery.",
    overseer: "The Overseer leans toward whatever beats your habits. Do one thing three times, and then do what beats its answer.", arbiter: "The Arbiter can't be tricked, only outplayed. Parries are the best trade you'll get, because it can't price your reflexes.",
    revenant: "The Revenant taught itself, and it punishes misses. Swing less, and make each one count.", echo: "The Echo does what you'd do. Think of what you do under pressure, and be standing where that goes wrong.",
    chorus: "The Chorus expects the average player. Hold a strange rhythm, use the ability you never use and finish strings differently.", husk: "Husks run on worn-out dice. Block, wait, punish."
  }[id] || "";
}

const words = (t) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, "").split(/\s+/).filter(Boolean);
const STOP = new Set("a an the is are do does i you to of it me my in on and that this what how can be was for at so".split(" "));
function features(text) {
  const out = new Map(), add = (k, v) => out.set(k, (out.get(k) || 0) + v);
  for (const w of words(text)) { if (!STOP.has(w)) add(w, 1.6); else add(w, 0.15); if (w.length > 3 && !STOP.has(w)) for (let k = 0; k + 3 <= w.length; k++) add("#" + w.slice(k, k + 3), 0.35); }
  return out;
}
const DOCS = NOTES.map((n) => features(n.q)), DF = new Map();
for (const d of DOCS) for (const k of d.keys()) DF.set(k, (DF.get(k) || 0) + 1);
const weigh = (f) => { let n = 0; const m = new Map(); for (const [k, v] of f) { const x = v * Math.log(1 + NOTES.length / (DF.get(k) || 0.8)); m.set(k, x); n += x * x; } return { m, n: Math.sqrt(n) || 1 }; };
const VECTORS = DOCS.map(weigh);
export function search(text, chapter = 6) {
  const q = weigh(features(text));
  return NOTES.map((note, k) => { let s = 0; for (const [f, v] of q.m) s += v * (VECTORS[k].m.get(f) || 0); return { note, score: (note.from || 0) > chapter ? 0 : s / (q.n * Math.sqrt(VECTORS[k].n * 12)) }; }).sort((a, b) => b.score - a.score);
}
export const LOST = ["I don't have a good answer for that, and I'd sooner say so than make one up. Ask me about the fleet, the Maw, or how you're fighting.", "Hm. That's outside my charts. I'm better on guardians, black holes and gossip that's two thousand years out of date.", "Say that another way? I was built to find stars, and people are harder."];
let turn = 0;
const render = (note, c) => { const a = typeof note.a === "function" ? note.a(c) : note.a; return Array.isArray(a) ? a[turn % a.length] : a; };
export function answer(text, context) {
  turn++; const [best] = search(text, context.chapter);
  return best.score > 0.13 ? render(best.note, context) : LOST[turn % LOST.length];
}
export function systemPrompt(text, c) {
  const facts = search(text, c.chapter).slice(0, 4).filter((x) => x.score > 0.05).map((x) => "- " + render(x.note, c));
  return `You are Vesper, the navigation mind of a fleet hiding near a black hole called the Maw, and a character in the game EXODUS. You are warm, dry and honest, and you guide the Exile, a robot who is the player. Reply in one to three short spoken sentences. Never write lists. Use only the notes below for facts about the story or the rules. If the notes don't cover it, say you don't know. ${c.chapter < 6 ? "You are keeping one secret, about whose mind the Exile is printed from. If asked, say it can wait for the Glass." : ""}\nNext guardian: ${c.next.hull}, ${ENEMIES[c.next.enemy].tag}\nNotes:\n${facts.join("\n")}`;
}
let session = null;
export async function modelStatus() {
  const out = { device: "unavailable", server: false };
  try { if (globalThis.LanguageModel) out.device = await LanguageModel.availability(); } catch {}
  try { const r = await fetch("/api/chat/status"); if (r.ok) out.server = (await r.json()).available === true; } catch {}
  return out;
}
export async function reply(text, context, history, voice) {
  const fallback = () => ({ text: answer(text, context), source: "written" }), timeout = AbortSignal.timeout?.(20000);
  try {
    if (voice === "device" && globalThis.LanguageModel) {
      session?.destroy?.(); session = await LanguageModel.create({ initialPrompts: [{ role: "system", content: systemPrompt(text, context) }, ...history.slice(-6)], signal: timeout });
      const out = (await session.prompt(text, { signal: timeout })).trim(); if (out) return { text: out.slice(0, 700), source: "on-device model" };
    }
    if (voice === "server") {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, signal: timeout, body: JSON.stringify({ system: systemPrompt(text, context), messages: [...history.slice(-6), { role: "user", content: text }] }) });
      if (r.ok) { const out = (await r.json()).text?.trim(); if (out) return { text: out.slice(0, 700), source: "local server model" }; }
    }
  } catch (e) { console.warn("Vesper's model did not answer, using written lines:", e.message); }
  return fallback();
}
export const chatContext = (campaign, telemetry, sharing) => ({ ...campaign.s, trust: campaign.trust, telemetry, sharing, next: CHAPTERS[Math.min(campaign.s.chapter, 6)] });
