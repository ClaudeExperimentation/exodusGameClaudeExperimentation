import { SPECIALS } from "../sim/data.js";
import { MODULES } from "../story/modules.js";
import { specialReady } from "../sim/world.js";
import { CAST } from "../story/script.js";
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const $ = (id) => document.getElementById(id);

export class HUD {
  constructor() { this.el = $("hud"); this.mind = $("mind"); this.showMind = false; this.mindT = 0; }
  open(w, names, keys, hint) {
    const abil = (f, i) => [f.stats.sp1, f.stats.sp2].map((s, k) => (s ? `<span id="ab${i}${k}">${i === 0 && keys ? keys[k] + " " : ""}${esc(MODULES[s].name)}</span>` : "")).join("");
    const side = (f, i) => { const t = f.stats.shield + f.stats.armor + f.stats.hull; return `<div class="side${i}"><div class="fname">${i ? `<small>${esc(names[i][1])}</small>${esc(names[i][0])}` : `${esc(names[i][0])}<small>${esc(names[i][1])}</small>`}</div>
      <div class="hp" role="img" aria-label="Health">${["shield", "armor", "hull"].map((l) => `<div class="${l}" style="flex:${f.stats[l] / t}"><u id="u${i}${l}"></u><i id="h${i}${l}"></i></div>`).join("")}</div>
      <div class="sub"><div class="cap"><i id="cap${i}"></i></div><div class="guard"><i id="guard${i}"></i></div><div class="over" id="overbox${i}"><i id="over${i}"></i></div></div>${i ? "" : `<div class="sublabels">capacitor, guard, overdrive</div>`}<div class="abil">${abil(f, i)}</div></div>`; };
    this.el.innerHTML = side(w.f[0], 0) + side(w.f[1], 1) + `<div id="clock"></div><div id="combo0" class="combo"></div><div id="combo1" class="combo"></div><div id="call"></div><div id="hint">${hint || ""}</div>`;
    this.el.hidden = false; this.c = [0, 0]; this.cd = [0, 0]; this.n = {}; for (const e of this.el.querySelectorAll("[id]")) this.n[e.id] = e; this.names = names;
  }
  close() { this.el.hidden = true; this.mind.hidden = true; }
  call(text) { const c = $("call"); if (!c) return; c.textContent = text; c.classList.remove("on"); void c.offsetWidth; c.classList.add("on"); }
  event(e) {
    if (e.type === "hit" && e.combo > 1) { const s = 1 - e.who; this.c[s] = e.combo; this.cd[s] = 1.1; this.n["combo" + s].innerHTML = `${e.combo} HITS`; }
    if (e.type === "hit" && e.counter && e.combo === 1) { const s = 1 - e.who; this.cd[s] = 0.7; this.n["combo" + s].innerHTML = "<small>Counter hit</small>"; }
    if (e.type === "parry") { this.cd[e.who] = 0.8; this.n["combo" + e.who].innerHTML = "<small>Parry</small>"; }
    if (e.type === "guardbreak") { const s = 1 - e.who; this.cd[s] = 0.9; this.n["combo" + s].innerHTML = "<small>Guard broken</small>"; }
  }
  update(w, dt, policy, label) {
    const n = this.n, set = (id, v) => { n[id].style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`; };
    w.f.forEach((f, i) => {
      for (const l of ["shield", "armor", "hull"]) { set(`h${i}${l}`, f[l] / f.stats[l]); set(`u${i}${l}`, f[l] / f.stats[l]); }
      set("cap" + i, f.cap / f.stats.cap); set("guard" + i, f.guard / f.stats.guard); set("over" + i, f.overT > 0 ? f.overT / 360 : f.over / 100); n["overbox" + i].classList.toggle("full", f.over >= 100 || f.overT > 0);
      for (const k of [0, 1]) n[`ab${i}${k}`]?.classList.toggle("ok", specialReady(f, k + 1));
      this.cd[i] -= dt; n["combo" + i].classList.toggle("on", this.cd[i] > 0);
    });
    n.clock.textContent = w.limit > 1e6 ? "∞" : Math.ceil((w.limit - w.frame) / 60);
    this.mind.hidden = !this.showMind || !policy;
    if (!this.mind.hidden && (this.mindT -= dt) <= 0) { this.mindT = 0.12; this.drawMind(policy.insight, label); }
  }
  drawMind(s, label) {
    if (!s) return; let h = `<h3>${esc(label)}</h3>`;
    if (s.kind === "rule") h += esc(s.text);
    else if (s.kind === "matrix" && s.M?.length) {
      const flat = s.M.flat(), m = Math.max(0.03, ...flat.map(Math.abs)); h += `<div class="dim">Payoffs, its options by yours</div><div class="mx" style="grid-template-columns:repeat(${s.cols.length},1fr)">${flat.map((v) => `<b style="background:${v >= 0 ? `rgba(255,150,80,${Math.min(1, v / m)})` : `rgba(90,180,255,${Math.min(1, -v / m)})`}"></b>`).join("")}</div>` + bars(s.rows, s.row) + `<div class="dim">${esc(s.note)}</div>`;
    } else if (s.values?.length) h += `<div class="dim">${esc(s.title)}</div>` + bars(s.labels, s.values) + (s.note ? `<div class="dim">${esc(s.note)}</div>` : "");
    this.mind.className = "panel"; this.mind.innerHTML = h;
  }
}
const pretty = (s) => s.replace(/([A-Z1-2])/g, " $1").toLowerCase();
function bars(labels, values) { return labels.map((l, k) => [l, values[k] || 0]).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([l, v]) => `<div class="mb"><span>${esc(pretty(l))}</span><i style="transform:scaleX(${v.toFixed(3)})"></i></div>`).join(""); }
