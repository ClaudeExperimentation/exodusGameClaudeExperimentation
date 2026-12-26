// Mouse and keyboard, or thumbs. Both end up as the same few wishes.
const TOUCH = matchMedia("(pointer: coarse)").matches;
export class Input {
  constructor(canvas) {
    this.keys = new Set(); this.taps = new Set(); this.mx = 0; this.my = 0; this.fire = false; this.touch = TOUCH; this.canvas = canvas; this.on = false; this.stick = [0, 0]; this.speed = 1;
    addEventListener("keydown", (e) => { if (!this.on) return; if (["Space", "Tab", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault(); if (!e.repeat) { this.keys.add(e.code); this.taps.add(e.code); } }); addEventListener("keyup", (e) => this.keys.delete(e.code)); addEventListener("blur", () => { this.keys.clear(); this.fire = false; });
    addEventListener("mousemove", (e) => { if (document.pointerLockElement === canvas) { this.mx += Math.max(-250, Math.min(250, e.movementX)); this.my += Math.max(-250, Math.min(250, e.movementY)); } });
    addEventListener("mousedown", (e) => { if (this.on && !TOUCH && e.button === 0) this.fire = true; }); addEventListener("mouseup", () => { if (!TOUCH) this.fire = false; }); document.addEventListener("pointerlockchange", () => { if (!TOUCH && document.pointerLockElement !== canvas) { this.keys.clear(); this.fire = false; this.onfree?.(); } });
    if (TOUCH) this.thumbs(document.getElementById("touch"));
  }
  lock() { if (TOUCH) return; try { this.canvas.requestPointerLock()?.catch?.(() => {}); } catch {} }
  thumbs(root) {
    root.innerHTML = '<div id="stick"><i></i></div><button data-k="Space">Jump</button><button data-k="ShiftLeft">Dash</button><button data-k="KeyE" id="use">Use</button><button data-k="Escape" id="stop" aria-label="Pause">II</button>'; const knob = root.querySelector("#stick"), dot = knob.firstChild; let move = null, look = null;
    root.addEventListener("pointerdown", (e) => { if (e.target.dataset.k) { this.keys.add(e.target.dataset.k); this.taps.add(e.target.dataset.k); if (e.target.id === "stop") this.onfree?.(); return; } if (e.clientX < innerWidth * 0.42) { move = { id: e.pointerId, x: e.clientX, y: e.clientY }; knob.style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`; } else look = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    root.addEventListener("pointermove", (e) => { if (move?.id === e.pointerId) { const x = (e.clientX - move.x) / 55, y = (e.clientY - move.y) / 55, l = Math.max(1, Math.hypot(x, y)); this.stick = [x / l, -y / l]; dot.style.transform = `translate(${x / l * 38}px, ${y / l * 38}px)`; } else if (look?.id === e.pointerId) { this.mx += (e.clientX - look.x) * 2.4; this.my += (e.clientY - look.y) * 2.4; look.x = e.clientX; look.y = e.clientY; } });
    const end = (e) => { if (e.target.dataset?.k) this.keys.delete(e.target.dataset.k); if (move?.id === e.pointerId) { move = null; this.stick = [0, 0]; knob.style.display = "none"; } if (look?.id === e.pointerId) look = null; }; root.addEventListener("pointerup", end); root.addEventListener("pointercancel", end);
  }
  has(...k) { return k.some((q) => this.keys.has(q)); }
  tap(...k) { return k.some((q) => this.taps.has(q)); }
  axes() { const x = (this.has("KeyD", "ArrowRight") ? 1 : 0) - (this.has("KeyA", "ArrowLeft") ? 1 : 0) + this.stick[0], y = (this.has("KeyW", "ArrowUp") ? 1 : 0) - (this.has("KeyS", "ArrowDown") ? 1 : 0) + this.stick[1]; const l = Math.max(1, Math.hypot(x, y)); return [x / l, y / l]; }
  look() { const r = [this.mx * 0.0021 * this.speed, this.my * 0.0021 * this.speed]; this.mx = this.my = 0; return r; }
  end() { this.taps.clear(); }
}
