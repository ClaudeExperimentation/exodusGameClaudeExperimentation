import { CAST } from "../story/script.js";
import { ui } from "../audio.js";
import { esc } from "./hud.js";
// Plays a scene and resolves with the choices made. `hooks` apply effects.
export async function playScene(root, steps, flags, hooks = {}) {
  const queue = [...steps], fill = (t) => t.replace("{trust}", flags.trust || 0).replace("{s}", flags.trust === 1 ? "" : "s");
  let skip = false;
  while (queue.length) {
    const s = queue.shift();
    if (s.if) { queue.unshift(...(s.if(flags) ? s.then : s.else || [])); continue; }
    if (s.ending) { hooks.ending?.(); continue; }
    if (s.choices) {
      const k = await choose(root, s.choices), c = s.choices[k]; ui.click(); skip = false;
      Object.assign(flags, c.set || {}); if (c.spare || c.scrap) hooks.fate?.(!!c.spare);
      queue.unshift(...(c.reply || [])); continue;
    }
    if (skip) continue;
    hooks.speaker?.(s.who); skip = await line(root, s.who, fill(s.text));
  }
  root.replaceChildren();
}
function frame(root, who) {
  const c = CAST[who]; root.innerHTML = `<div class="talk"><div class="card panel">${c.name ? `<div class="who" style="color:${c.color}">${esc(c.name)}<span>${esc(c.role)}</span></div>` : ""}<div class="line ${who === "narrator" || who === "marrow" ? "narr" : ""}" aria-live="polite"></div><div class="foot"><button class="skip">Skip scene</button><button class="next main">Continue</button></div></div></div>`;
  return root.querySelector(".line");
}
function line(root, who, text) {
  return new Promise((done) => {
    const el = frame(root, who); let shown = 0, timer; const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finish = () => { shown = text.length; el.textContent = text; clearInterval(timer); };
    const end = (skip) => { clearInterval(timer); removeEventListener("keydown", key); done(skip); };
    const go = () => { if (shown < text.length) finish(); else { ui.click(); end(false); } };
    const key = (e) => { if (e.repeat) return; if (["Space", "Enter", "KeyJ"].includes(e.code) && !e.target.closest?.(".skip")) { e.preventDefault(); go(); } };
    if (reduce) finish(); else timer = setInterval(() => { shown = Math.min(text.length, shown + 2); el.textContent = text.slice(0, shown); if (shown % 6 === 0) ui.voice(who); if (shown >= text.length) clearInterval(timer); }, 28);
    root.querySelector(".talk").addEventListener("click", (e) => { if (e.target.closest(".skip")) end(true); else go(); });
    addEventListener("keydown", key);
  });
}
export function choose(root, choices) {
  return new Promise((done) => {
    let card = root.querySelector(".card"); if (!card) { frame(root, "narrator"); card = root.querySelector(".card"); }
    card.querySelector(".foot").remove(); const box = document.createElement("div"); box.className = "choices";
    box.innerHTML = choices.map((c, k) => `<button data-k="${k}" ${c.disabled ? "disabled" : ""}>${k + 1}. ${esc(c.text)}${c.hint ? `<small>${esc(c.hint)}</small>` : ""}</button>`).join(""); card.append(box);
    const pick = (k) => { removeEventListener("keydown", key); done(k); }, key = (e) => { const k = Number(e.key) - 1; if (choices[k] && !choices[k].disabled) { e.preventDefault(); pick(k); } };
    box.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) pick(Number(b.dataset.k)); }); addEventListener("keydown", key);
  });
}
