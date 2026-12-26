// A small network that predicts a player's next macro-action. It learns by
// plain SGD in the browser during your fights. Two enemies read it, the Echo
// (your copy) and the Chorus (the copy averaged over everyone).
import { MLP, softmax } from "./net.js";
import { N_OBS, observe } from "./observe.js";
import { DECISION, N_ACTIONS, actionMask, labelWindow } from "./actions.js";
import { RNG } from "../sim/rng.js";
import { cloneWorld } from "../sim/world.js";

export const PLAYER_SIZES = [N_OBS, 32, N_ACTIONS];
export const CLIP_NORM = 1.0;

export class PlayerModel {
  constructor(weights) { this.net = new MLP(PLAYER_SIZES, weights ? new Float32Array(weights) : null); this.grad = new Float32Array(this.net.count); }
  probabilities(obs, mask, out) { return softmax(this.net.forward(obs), mask, out); }
  // One SGD pass over [obs, mask, action] samples. `anchor` adds FedProx's
  // proximal pull toward the global model (Li et al. 2020).
  train(samples, { lr = 0.05, epochs = 1, batch = 16, seed = 1, anchor = null, mu = 0.01 } = {}) {
    const rng = new RNG(seed), order = samples.map((_, k) => k), p = new Float32Array(N_ACTIONS), g = new Float32Array(N_ACTIONS), w = this.net.w;
    for (let e = 0; e < epochs; e++) {
      for (let k = order.length - 1; k > 0; k--) { const j = rng.int(k + 1); [order[k], order[j]] = [order[j], order[k]]; }
      for (let b = 0; b < order.length; b += batch) {
        const n = Math.min(batch, order.length - b);
        this.grad.fill(0);
        for (let q = b; q < b + n; q++) {
          const s = samples[order[q]];
          this.probabilities(s.obs, s.mask, p);
          for (let j = 0; j < N_ACTIONS; j++) g[j] = s.mask[j] ? (p[j] - (j === s.action)) * (s.weight ?? 1) / n : 0;
          this.net.backward(g, this.grad);
        }
        let norm = 0;
        for (const x of this.grad) norm += x * x;
        const scale = lr * Math.min(1, 2 / (Math.sqrt(norm) + 1e-9));
        for (let k = 0; k < w.length; k++) w[k] -= scale * this.grad[k] + (anchor ? lr * mu * (w[k] - anchor[k]) : 0);
      }
    }
  }
  score(samples) {
    let hit = 0, loss = 0;
    const p = new Float32Array(N_ACTIONS);
    for (const s of samples) {
      this.probabilities(s.obs, s.mask, p);
      let top = 0;
      for (let j = 1; j < N_ACTIONS; j++) if (p[j] > p[top]) top = j;
      hit += top === s.action; loss -= Math.log(p[s.action] + 1e-6);
    }
    return { accuracy: hit / Math.max(1, samples.length), loss: loss / Math.max(1, samples.length) };
  }
}

// Clips a client's weight change to a fixed norm and adds Gaussian noise before
// it leaves the device. This limits what one update can reveal or distort.
// There is no privacy accounting, so no formal epsilon is claimed.
export function privatise(before, after, rng, { clip = CLIP_NORM, sigma = 0.002 } = {}) {
  const delta = new Float32Array(before.length);
  let norm = 0;
  for (let k = 0; k < delta.length; k++) { delta[k] = after[k] - before[k]; norm += delta[k] ** 2; }
  const scale = Math.min(1, clip / (Math.sqrt(norm) + 1e-9));
  for (let k = 0; k < delta.length; k++) delta[k] = delta[k] * scale + sigma * clip * rng.gauss();
  return delta;
}

// Watches a fight and records what the player did in each decision window.
export class Recorder {
  constructor(side = 0) { this.side = side; this.samples = []; this.frame = -1; this.prev = 0; this.open(null); this.onAction = null; }
  open(w) { this.pressed = 0; this.held = 0; this.ref = w ? cloneWorld(w) : null; this.from = w ? w.frame : 0; }
  see(w, input) {
    if (w.done) return;
    if (!this.ref) this.open(w);
    this.pressed |= input & ~this.prev; this.held |= input; this.prev = input;
    if (w.frame - this.from < DECISION) return;
    const me = this.ref.f[this.side], op = this.ref.f[1 - this.side];
    const action = labelWindow(this.pressed, this.held, me, op), mask = actionMask(me);
    if (this.onAction) this.onAction(action);
    if (mask[action]) this.samples.push({ obs: observe(this.ref, this.side), mask, action });
    this.open(w);
  }
}
