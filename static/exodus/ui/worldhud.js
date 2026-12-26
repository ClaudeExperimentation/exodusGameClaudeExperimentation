// What you see while walking: captions, a compass, a reticle, and what your
// hands could do. None of it is clickable.
import { esc } from "./hud.js";
import { CAST, CHAPTERS } from "../story/script.js";
import { CHUNK } from "../world/drift.js";
const $ = (id) => document.getElementById(id);
export const MARK = { hull: ["◆", "#ffb067"], trader: ["$", "#7df0ae"], relay: ["Y", "#7fe3ff"], gate: ["∩", "#b98cff"], doors: ["∏", "#b98cff"], wreck: ["▦", "#c8d2da"], camp: ["×", "#ff7d6b"], derelict: ["▱", "#c8d2da"], event: ["?", "#ffe2bd"] };
export class WorldHUD {
  constructor() { this.el = $("world"); this.el.innerHTML = `<div id="compass"><div id="marks"></div></div><div id="purse"></div><div id="region"></div><div id="reticle"><svg viewBox="0 0 44 44"><circle r="19" cx="22" cy="22" class="track"/><circle r="19" cx="22" cy="22" class="fill" pathLength="1"/></svg></div><div id="aim"><b></b><span></span></div><div id="bench" hidden></div><div id="keys"></div>`; this.caption = $("caption"); this.fill = this.el.querySelector(".fill"); this.aim = $("aim"); this.marks = []; }
  show(on) { this.el.hidden = !on; }
  say(who, text) { const c = this.caption; if (!who) { c.hidden = true; return; } const k = CAST[who] || (who === "signal" ? { name: "ON THE WIRE", color: "#b9c9d6" } : { name: who === "foe" ? this.foeName || "GUARD" : "", color: "#ffc9a0" }); c.hidden = false; c.innerHTML = `${k.name ? `<b style="color:${k.color}">${esc(k.name)}</b>` : ""}<span class="${who === "narrator" || who === "marrow" || who === "signal" ? "narr" : ""}">${esc(text)}</span>`; }
  target(thing, progress, at) { const r = $("reticle"); r.classList.toggle("on", !!thing); if (at) { r.style.left = at.x + "px"; r.style.top = at.y + "px"; } else { r.style.left = "50%"; r.style.top = "50%"; } this.fill.style.strokeDashoffset = 1 - progress; const key = thing ? thing.label + thing.sub : ""; if (key !== this.shown) { this.shown = key; this.aim.hidden = !thing; if (thing) { this.aim.children[0].textContent = thing.label; this.aim.children[1].textContent = thing.sub || ""; } } }
  region(name, note) { const e = $("region"); e.innerHTML = `<b>${esc(name)}</b><span>${esc(note || "")}</span>`; e.classList.remove("on"); void e.offsetWidth; e.classList.add("on"); }
  purse(html) { if (html !== this.purseHtml) $("purse").innerHTML = this.purseHtml = html; }
  hint(html) { if (html !== this.hintHtml) $("keys").innerHTML = this.hintHtml = html; }
  bench(html) { const b = $("bench"); b.hidden = !html; if (html && html !== this.benchHtml) b.innerHTML = this.benchHtml = html; }
  compass(p, view, list) {
    const box = $("marks"), wide = 78; while (this.marks.length < list.length) { const d = document.createElement("div"); box.append(d); this.marks.push(d); }
    this.marks.forEach((d, k) => { const m = list[k]; if (!m) { d.hidden = true; return; } let a = Math.atan2(-(m.x - p.x), -(m.z - p.z)) - view; a = Math.atan2(Math.sin(a), Math.cos(a)) * -57.3; const edge = Math.abs(a) > wide; if ((edge && !m.keep) || (m.bare && list.some((o) => { if (o === m) return false; let q = Math.atan2(-(o.x - p.x), -(o.z - p.z)) - view; q = Math.atan2(Math.sin(q), Math.cos(q)) * -57.3; return Math.abs(q - a) < 13; }))) { d.hidden = true; return; } d.hidden = false; d.style.left = 50 + Math.max(-wide, Math.min(wide, a)) / wide * 49 + "%"; const far = Math.hypot(m.x - p.x, m.z - p.z), t = `${m.sign}|${m.text || ""}|${Math.round(far / 5)}`; if (d.t !== t) { d.t = t; d.style.color = m.color; d.innerHTML = m.bare ? m.sign : `${m.sign}<small>${m.text ? esc(m.text) + " " : ""}${far > 995 ? (far / 1000).toFixed(1) + " km" : Math.round(far / 5) * 5 + " m"}</small>`; } d.classList.toggle("big", !!m.keep); });
  }
  // Drawn from memory: only what you have come near shows up.
  map(drift, s, p, view) {
    const c = document.createElement("canvas"), W = c.width = 1100, H = c.height = 700, g = c.getContext("2d"), k = 0.42, X = (x) => W / 2 + (x - p.x) * k, Y = (z) => H / 2 + (z - p.z) * k; g.fillStyle = "#070b10"; g.fillRect(0, 0, W, H);
    for (const key in s.walkedOn || {}) { const [i, j] = key.split(",").map(Number); g.fillStyle = "#ffffff0d"; g.fillRect(X(i * CHUNK * 2) - 1, Y(j * CHUNK * 2) - 1, CHUNK * 2 * k + 2, CHUNK * 2 * k + 2); }
    g.strokeStyle = "#ffb06766"; g.lineWidth = 2; g.setLineDash([5, 6]); g.beginPath(); drift.hulls.slice(0, s.chapter + 1).forEach((h, n) => { if (n) for (let t = 0.05; t <= 1; t += 0.05) { const a = drift.hulls[n - 1], w = Math.sin(t * Math.PI * 3) * 14 * Math.sin(t * Math.PI); g.lineTo(X(a.x + (h.x - a.x) * t + w), Y(a.z + (h.z - a.z) * t)); } else g.moveTo(X(h.x), Y(h.z)); }); g.stroke(); g.setLineDash([]);
    g.textAlign = "center"; for (const id in s.seen) { const [x, z, kind] = s.seen[id], m = MARK[kind]; if (!m) continue; g.fillStyle = m[1]; g.globalAlpha = s.done[id + ":yard"] || s.done[id + ":pack"] || s.done[id + ":event"] || s.done[id + ":chosen"] ? 0.4 : 1; g.font = "700 17px Rajdhani"; g.fillText(m[0], X(x), Y(z) + 5); } g.globalAlpha = 1; drift.hulls.slice(0, s.chapter + 1).forEach((h, n) => { g.fillStyle = "#ffb067"; g.font = "700 14px Orbitron"; g.fillText(CHAPTERS[n].hull, X(h.x), Y(h.z) - 16); g.font = "700 20px Rajdhani"; g.fillText("◆", X(h.x), Y(h.z) + 6); });
    g.save(); g.translate(W / 2, H / 2); g.rotate(-view); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(0, -11); g.lineTo(7, 8); g.lineTo(-7, 8); g.fill(); g.restore(); g.fillStyle = "#a3b3c2"; g.font = "600 16px Rajdhani"; g.fillText("The Maw is this way", W / 2, 24); return c;
  }
}
