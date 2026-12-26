// Keyboard, gamepad and touch, all reduced to the simulation's button mask.
import { IN } from "../sim/data.js";
export const DEFAULT_KEYS = { LEFT: "KeyA", RIGHT: "KeyD", UP: "KeyW", BLOCK: "KeyS", LIGHT: "KeyJ", HEAVY: "KeyK", GRAB: "KeyL", DASH: "ShiftLeft", SP1: "KeyU", SP2: "KeyI", OVER: "KeyO" };
export const KEY_LABELS = { LEFT: "Move left", RIGHT: "Move right", UP: "Jump", BLOCK: "Block / parry", LIGHT: "Light attack", HEAVY: "Heavy attack", GRAB: "Grab", DASH: "Dash", SP1: "Ability 1", SP2: "Ability 2", OVER: "Overdrive" };
const SECOND = { ArrowLeft: "LEFT", ArrowRight: "RIGHT", ArrowUp: "UP", ArrowDown: "BLOCK", Numpad1: "LIGHT", Numpad2: "HEAVY", Numpad3: "GRAB", Numpad0: "DASH", Numpad4: "SP1", Numpad5: "SP2", Numpad6: "OVER", Comma: "LIGHT", Period: "HEAVY", Slash: "GRAB", ShiftRight: "DASH" };
const PAD = [[0, "UP"], [2, "LIGHT"], [3, "HEAVY"], [1, "GRAB"], [4, "BLOCK"], [5, "DASH"], [6, "SP1"], [7, "SP2"], [11, "OVER"], [14, "LEFT"], [15, "RIGHT"], [12, "UP"], [13, "BLOCK"]];
export const keyName = (code) => code.replace(/^Key|^Digit/, "").replace("ShiftLeft", "Shift").replace("ShiftRight", "R Shift").replace("Arrow", "").replace("Numpad", "Num ");
export class Input {
  constructor(keys) {
    this.keys = { ...DEFAULT_KEYS, ...keys }; this.down = new Set(); this.tapped = new Set(); this.touch = 0; this.touchTap = 0; this.active = false; this.capture = null; this.usedPad = false;
    addEventListener("keydown", (e) => {
      if (this.capture) { e.preventDefault(); e.stopImmediatePropagation(); const c = this.capture; this.capture = null; c(e.code); return; }
      if (!this.active || e.target.closest?.("input, select")) return;
      if (Object.values(this.keys).includes(e.code) || SECOND[e.code]) e.preventDefault();
      if (!e.repeat) { this.down.add(e.code); this.tapped.add(e.code); }
    }, true);
    addEventListener("keyup", (e) => this.down.delete(e.code)); addEventListener("blur", () => this.reset());
  }
  reset() { this.down.clear(); this.tapped.clear(); this.touch = this.touchTap = 0; }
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
