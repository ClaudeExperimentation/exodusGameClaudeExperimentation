// Keyboard, gamepad and touch, all reduced to the simulation's button mask.
import { IN } from "../sim/data.js";
export const DEFAULT_KEYS = { LEFT: "KeyA", RIGHT: "KeyD", UP: "KeyW", BLOCK: "KeyS", LIGHT: "KeyJ", HEAVY: "KeyK", GRAB: "KeyL", DASH: "ShiftLeft", SP1: "KeyU", SP2: "KeyI", OVER: "KeyO" };
export const KEY_LABELS = { LEFT: "Move left", RIGHT: "Move right", UP: "Jump", BLOCK: "Block / parry", LIGHT: "Light attack", HEAVY: "Heavy attack", GRAB: "Grab", DASH: "Dash", SP1: "Ability 1", SP2: "Ability 2", OVER: "Overdrive" };
const SECOND = { ArrowLeft: "LEFT", ArrowRight: "RIGHT", ArrowUp: "UP", ArrowDown: "BLOCK", Numpad1: "LIGHT", Numpad2: "HEAVY", Numpad3: "GRAB", Numpad0: "DASH", Numpad4: "SP1", Numpad5: "SP2", Numpad6: "OVER", Comma: "LIGHT", Period: "HEAVY", Slash: "GRAB", ShiftRight: "DASH", Space: "UP" };
const PAD = [[0, "UP"], [2, "LIGHT"], [3, "HEAVY"], [1, "GRAB"], [4, "BLOCK"], [5, "DASH"], [6, "SP1"], [7, "SP2"], [11, "OVER"], [14, "LEFT"], [15, "RIGHT"], [12, "UP"], [13, "BLOCK"]];
export const keyName = (code) => code.replace(/^Key|^Digit/, "").replace("ShiftLeft", "Shift").replace("ShiftRight", "R Shift").replace("Arrow", "").replace("Numpad", "Num ");
export class Input {
  constructor(keys) {
    this.keys = { ...DEFAULT_KEYS, ...keys }; this.down = new Set(); this.tapped = new Set(); this.touch = 0; this.touchTap = 0; this.active = false; this.capture = null; this.usedPad = false; this.look = { x: 0, y: 0 }; this.stick = { x: 0, y: 0 }; this.act = false; this.pointer = null; this.touchJump = false; this.touchSprint = false;
    addEventListener("keydown", (e) => {
      if (this.capture) { e.preventDefault(); e.stopImmediatePropagation(); const c = this.capture; this.capture = null; c(e.code); return; }
      if (!this.active || e.target.closest?.("input, select")) return;
      if (Object.values(this.keys).includes(e.code) || SECOND[e.code] || e.code === "KeyE") e.preventDefault();
      if (!e.repeat) { this.down.add(e.code); this.tapped.add(e.code); }
    }, true);
    addEventListener("keyup", (e) => this.down.delete(e.code)); addEventListener("blur", () => this.reset());
  }
  reset() { this.down.clear(); this.tapped.clear(); this.touch = this.touchTap = 0; this.act = false; this.stick.x = this.stick.y = 0; this.touchJump = this.touchSprint = false; }
  // Looking and reaching. With the mouse captured you aim with the middle of
  // the screen. Without it you drag to look, and aim with the pointer itself.
  attach(canvas) {
    this.canvas = canvas; let drag = null, fingers = new Map();
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, left: e.clientX < innerWidth * 0.42 }); if (e.clientX >= innerWidth * 0.42) { this.pointer = { x: e.clientX, y: e.clientY }; this.act = true; } return; }
      this.act = true; if (this.free && document.pointerLockElement !== canvas) { canvas.requestPointerLock?.()?.catch?.(() => {}); drag = { x: e.clientX, y: e.clientY }; }
    });
    addEventListener("pointermove", (e) => {
      const f = fingers.get(e.pointerId); if (f) { if (f.left) { const dx = e.clientX - f.x0, dy = e.clientY - f.y0, l = Math.hypot(dx, dy), k = Math.min(1, l / 56) / (l || 1); this.stick.x = dx * k; this.stick.y = dy * k; } else { this.look.x += (e.clientX - f.x) * 1.7; this.look.y += (e.clientY - f.y) * 1.7; if (Math.hypot(e.clientX - f.x0, e.clientY - f.y0) > 14) this.act = false; this.pointer = { x: e.clientX, y: e.clientY }; } f.x = e.clientX; f.y = e.clientY; return; }
      if (document.pointerLockElement === canvas) { this.look.x += e.movementX; this.look.y += e.movementY; this.pointer = null; } else if (e.pointerType !== "touch") { this.pointer = { x: e.clientX, y: e.clientY }; if (drag && this.free) { this.look.x += e.clientX - drag.x; this.look.y += e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY }; } }
    });
    const up = (e) => { const f = fingers.get(e.pointerId); if (f) { fingers.delete(e.pointerId); if (f.left) this.stick.x = this.stick.y = 0; else { this.act = false; this.pointer = null; } } else { this.act = false; drag = null; } }; addEventListener("pointerup", up); addEventListener("pointercancel", up);
  }
  held(...codes) { return codes.some((c) => this.down.has(c) || this.tapped.has(c)); }
  // How you want to move, for the open world.
  roam() {
    const k = this.keys, pad = [...(navigator.getGamepads?.() || [])].find(Boolean), dead = (v) => (Math.abs(v || 0) < 0.16 ? 0 : v); let x = this.stick.x, y = this.stick.y;
    x += this.held(k.RIGHT, "ArrowRight") - this.held(k.LEFT, "ArrowLeft"); y += this.held(k.BLOCK, "ArrowDown") - this.held(k.UP, "ArrowUp");
    if (pad) { x += dead(pad.axes[0]); y += dead(pad.axes[1]); this.look.x += dead(pad.axes[2]) * 15; this.look.y += dead(pad.axes[3]) * 11; } const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    return { x, y, sprint: this.held(k.DASH, "ShiftRight") || this.touchSprint || Math.hypot(this.stick.x, this.stick.y) > 0.97 || !!pad?.buttons[5]?.pressed || !!pad?.buttons[10]?.pressed, jump: this.held("Space") || this.touchJump || !!pad?.buttons[0]?.pressed, act: this.act || this.held("KeyE") || !!pad?.buttons[2]?.pressed };
  }
  buildRoamTouch(root, codes) {
    root.innerHTML = `<div class="note">Drag on the left to walk and on the right to look. Press on a thing to work on it.</div><div class="pads">${codes.map(([c, t]) => `<button data-code="${c}">${t}</button>`).join("")}<button data-j>Jump</button></div>`; const j = root.querySelector("[data-j]"); j.addEventListener("pointerdown", (e) => { e.preventDefault(); this.touchJump = true; }); for (const n of ["pointerup", "pointercancel", "pointerleave"]) j.addEventListener(n, () => { this.touchJump = false; });
    root.querySelectorAll("[data-code]").forEach((b) => { b.tabIndex = -1; b.addEventListener("click", () => dispatchEvent(new KeyboardEvent("keydown", { code: b.dataset.code, cancelable: true }))); });
  }
  // `tapped` keeps a press that began and ended between two frames.
  read(player, versus) {
    let m = 0; const held = (c) => this.down.has(c) || this.tapped.has(c);
    if (player === 0) { for (const k in this.keys) if (held(this.keys[k])) m |= IN[k]; m |= this.touch | this.touchTap; }
    if (player === 1 || !versus) for (const c in SECOND) if (held(c)) m |= IN[SECOND[c]];
    const pads = [...(navigator.getGamepads?.() || [])].filter(Boolean), pad = pads[versus && pads.length > 1 ? player : versus ? 1 - player : 0];
    if (pad && !(versus && pads.length === 1 && player === 0)) { for (const [b, k] of PAD) if (pad.buttons[b]?.pressed) { m |= IN[k]; this.usedPad = true; } if (pad.axes[0] < -0.4) m |= IN.LEFT; if (pad.axes[0] > 0.4) m |= IN.RIGHT; }
    return m;
  }
  flush() { this.tapped.clear(); this.touchTap = 0; }
  buildTouch(root) {
    const pad = (names) => names.map((n) => (n ? `<button data-k="${n[0]}" aria-label="${KEY_LABELS[n[0]]}">${n[1]}</button>` : "<span></span>")).join("");
    root.innerHTML = `<div>${pad([null, ["UP", "Jump"], null, ["LEFT", "◀"], ["BLOCK", "Block"], ["RIGHT", "▶"]])}</div><div class="pads">${pad([["SP1", "A1"], ["SP2", "A2"], ["OVER", "Over"], ["DASH", "Dash"], ["LIGHT", "Light"], ["HEAVY", "Heavy"], ["GRAB", "Grab"], null])}</div><div class="tools"><button data-code="Escape">Pause</button><button data-code="Tab">Mind</button></div>`;
    root.querySelectorAll("[data-code]").forEach((b) => { b.tabIndex = -1; b.addEventListener("click", () => dispatchEvent(new KeyboardEvent("keydown", { code: b.dataset.code, cancelable: true }))); });
    root.querySelectorAll("[data-k]").forEach((b) => { const bit = IN[b.dataset.k]; b.tabIndex = -1;
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.touch |= bit; this.touchTap |= bit; b.classList.add("down"); });
      for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(n, () => { this.touch &= ~bit; b.classList.remove("down"); }); });
  }
}
