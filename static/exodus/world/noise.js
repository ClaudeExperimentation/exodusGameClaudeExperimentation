// Deterministic hashing and value noise. The same seed always gives the same
// world, so nothing about the terrain needs to be saved.
export function hash2(x, z, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 2147483647 - 58);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 2246822519); return (h ^ (h >>> 13)) >>> 0;
}
export const unit = (x, z, seed) => hash2(x, z, seed) / 4294967296;
export function noise(x, z, seed) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const p = unit(i, j, seed), q = unit(i + 1, j, seed), r = unit(i, j + 1, seed), s = unit(i + 1, j + 1, seed);
  return p + (q - p) * a + (r - p) * b + (p - q - r + s) * a * b;
}
export function fbm(x, z, seed, octaves = 4) { let s = 0, a = 0.5, t = 0; for (let k = 0; k < octaves; k++) { s += a * noise(x, z, seed + k * 101); t += a; a *= 0.5; x = x * 2.03 + 11.3; z = z * 2.03 - 7.7; } return s / t; }
export const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
