// A small multilayer perceptron with tanh hidden layers and manual backprop.
// All weights sit in one flat array, which makes averaging, clipping and
// sending them trivial.
export class MLP {
  constructor(sizes, weights = null) {
    this.sizes = sizes;
    this.count = 0;
    this.offsets = [];
    for (let l = 0; l + 1 < sizes.length; l++) {
      this.offsets.push(this.count);
      this.count += (sizes[l] + 1) * sizes[l + 1];
    }
    this.w = weights || new Float32Array(this.count);
    this.a = sizes.map((n) => new Float32Array(n));
    this.d = sizes.map((n) => new Float32Array(n));
  }
  init(rng, lastScale = 1) {
    for (let l = 0; l + 1 < this.sizes.length; l++) {
      const n = this.sizes[l], m = this.sizes[l + 1], o = this.offsets[l];
      const scale = (l + 2 === this.sizes.length ? lastScale : 1) / Math.sqrt(n);
      for (let j = 0; j < m; j++) {
        for (let i = 0; i < n; i++) this.w[o + j * (n + 1) + i] = rng.gauss() * scale;
        this.w[o + j * (n + 1) + n] = 0;
      }
    }
    return this;
  }
  forward(x) {
    const { sizes, w, a } = this, last = sizes.length - 1;
    a[0].set(x);
    for (let l = 0; l < last; l++) {
      const n = sizes[l], m = sizes[l + 1], input = a[l], output = a[l + 1];
      let k = this.offsets[l];
      for (let j = 0; j < m; j++) {
        let s = 0;
        for (let i = 0; i < n; i++) s += w[k++] * input[i];
        s += w[k++];
        output[j] = l + 1 < last ? Math.tanh(s) : s;
      }
    }
    return a[last];
  }
  // Adds dLoss/dw to `grad`, given dLoss/dOutput for the last forward pass.
  backward(gradOut, grad) {
    const { sizes, w, a, d } = this, last = sizes.length - 1;
    d[last].set(gradOut);
    for (let l = last - 1; l >= 0; l--) {
      const n = sizes[l], m = sizes[l + 1], input = a[l], below = d[l];
      below.fill(0);
      let k = this.offsets[l];
      for (let j = 0; j < m; j++) {
        const g = d[l + 1][j];
        if (g === 0) { k += n + 1; continue; }
        for (let i = 0; i < n; i++, k++) { grad[k] += g * input[i]; below[i] += g * w[k]; }
        grad[k++] += g;
      }
      if (l > 0) for (let i = 0; i < n; i++) below[i] *= 1 - input[i] * input[i];
    }
  }
}

export function softmax(logits, mask = null, out = new Float32Array(logits.length), temperature = 1) {
  let max = -Infinity;
  for (let i = 0; i < logits.length; i++) if (!mask || mask[i]) max = Math.max(max, logits[i]);
  let total = 0;
  for (let i = 0; i < logits.length; i++) {
    out[i] = !mask || mask[i] ? Math.exp((logits[i] - max) / temperature) : 0;
    total += out[i];
  }
  for (let i = 0; i < logits.length; i++) out[i] /= total;
  return out;
}

export function encodeWeights(w) {
  const bytes = new Uint8Array(new Float32Array(w).buffer);
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
export function decodeWeights(text) {
  const s = atob(text), bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}
