// The browser's half of federated learning. Fights are learned from locally.
// If the player opts in, only a clipped, noised weight change is ever sent.
import { PlayerModel, privatise } from "./player_model.js";
import { decodeWeights, encodeWeights } from "./net.js";
import { RNG } from "../sim/rng.js";

// A shared model that is damaged must not stop the game from starting.
const usable = (m) => { try { const w = decodeWeights(m.weights); return w.length === new PlayerModel().net.count && w.every(Number.isFinite); } catch { return false; } };

export class FederatedClient {
  constructor(storage) { this.storage = storage; this.global = null; this.local = null; this.round = 0; this.live = false; this.players = 0; this.seen = 0; }
  async load() {
    let data = null;
    try { const r = await fetch("/api/fed/model"); if (r.ok) { const m = await r.json(); if (usable(m)) { data = m; this.live = true; } } } catch {}
    if (!data?.weights) data = await (await fetch(new URL("../models/chorus.json", import.meta.url))).json();
    this.global = new PlayerModel(decodeWeights(data.weights)); this.round = data.round || 0; this.players = data.updates || 0;
    let own = null; try { own = JSON.parse(this.storage.getItem("exodus.habits") || "null"); } catch {}
    const w = own && decodeWeights(own.weights), ok = w && w.length === this.global.net.count && w.every(Number.isFinite);
    this.local = new PlayerModel(ok ? w : this.global.net.w); this.seen = ok ? own.seen : 0;
  }
  // Fit your own model a little, then send an update if sharing is on.
  async learn(samples, share) {
    if (samples.length < 24) return { shared: false };
    this.local.train(samples, { lr: 0.08, epochs: 6, seed: samples.length });
    this.seen += samples.length;
    try { this.storage.setItem("exodus.habits", JSON.stringify({ weights: encodeWeights(this.local.net.w), seen: this.seen })); } catch {}
    if (!share || !this.live) return { shared: false };
    const before = this.global.net.w, client = new PlayerModel(before), seed = crypto.getRandomValues(new Uint32Array(1))[0];
    client.train(samples, { lr: 0.12, epochs: 2, seed, anchor: before });
    const delta = privatise(before, client.net.w, new RNG(seed ^ 0x5bd1e995));
    try {
      const r = await fetch("/api/fed/update", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ round: this.round, delta: encodeWeights(delta) }) });
      if (r.ok) { const s = await r.json(); this.players = s.updates; return { shared: true, pending: s.pending }; }
    } catch {}
    return { shared: false };
  }
  forget() { this.storage.removeItem("exodus.habits"); this.local = new PlayerModel(this.global.net.w); this.seen = 0; }
}
