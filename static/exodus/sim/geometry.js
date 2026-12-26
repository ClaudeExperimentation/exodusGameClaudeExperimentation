// Computational geometry shared by the star map and the shatter effect.

// Bowyer-Watson Delaunay triangulation (1981). Returns index triples.
export function delaunay(points) {
  const n = points.length, big = 1e4;
  const p = [...points, { x: -big, y: -big }, { x: big, y: -big }, { x: 0, y: big }];
  let triangles = [[n, n + 1, n + 2]];
  const inCircle = (t, q) => {
    const [a, b, c] = t.map((k) => ({ x: p[k].x - q.x, y: p[k].y - q.y }));
    const det = (a.x * a.x + a.y * a.y) * (b.x * c.y - c.x * b.y) - (b.x * b.x + b.y * b.y) * (a.x * c.y - c.x * a.y) + (c.x * c.x + c.y * c.y) * (a.x * b.y - b.x * a.y);
    const [u, v, w] = t.map((k) => p[k]);
    return (v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x) > 0 ? det > 0 : det < 0;
  };
  for (let k = 0; k < n; k++) {
    const bad = triangles.filter((t) => inCircle(t, p[k])), edges = new Map();
    for (const t of bad) for (let e = 0; e < 3; e++) {
      const a = t[e], b = t[(e + 1) % 3], key = a < b ? a + "," + b : b + "," + a;
      if (edges.has(key)) edges.set(key, null); else edges.set(key, [a, b]);
    }
    triangles = triangles.filter((t) => !bad.includes(t));
    for (const e of edges.values()) if (e) triangles.push([e[0], e[1], k]);
  }
  return triangles.filter((t) => t.every((k) => k < n));
}

// The Urquhart graph (1980) drops the longest edge of every triangle. It stays
// connected and looks like a road map, so the gates use it.
export function urquhart(points) {
  const all = new Set(), drop = new Set(), key = (a, b) => (a < b ? a + "-" + b : b + "-" + a);
  const len = (a, b) => (points[a].x - points[b].x) ** 2 + (points[a].y - points[b].y) ** 2;
  for (const [a, b, c] of delaunay(points)) {
    const e = [[a, b], [b, c], [c, a]].sort((u, v) => len(...v) - len(...u));
    e.forEach((x) => all.add(key(...x)));
    drop.add(key(...e[0]));
  }
  return [...all].filter((k) => !drop.has(k)).map((k) => k.split("-").map(Number));
}

// Clip a convex polyhedron (a list of polygon faces) by the plane n.x <= d.
export function clipConvex(faces, n, d) {
  const out = [], cut = [];
  for (const face of faces) {
    const next = [];
    for (let k = 0; k < face.length; k++) {
      const a = face[k], b = face[(k + 1) % face.length];
      const da = a[0] * n[0] + a[1] * n[1] + a[2] * n[2] - d, db = b[0] * n[0] + b[1] * n[1] + b[2] * n[2] - d;
      if (da <= 1e-9) next.push(a);
      if (da < -1e-9 !== db < -1e-9 && Math.abs(da - db) > 1e-9) {
        const t = da / (da - db), c = [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
        next.push(c); cut.push(c);
      }
    }
    if (next.length > 2) out.push(next);
  }
  if (cut.length > 2) {
    // Order the new face's corners by angle around the cut.
    const c = [0, 1, 2].map((i) => cut.reduce((s, p) => s + p[i], 0) / cut.length);
    const u0 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const u = cross(n, u0), v = cross(n, u), angle = (p) => { const q = p.map((x, i) => x - c[i]); return Math.atan2(dot(q, v) / Math.hypot(...v), dot(q, u) / Math.hypot(...u)); };
    const ring = [...cut].sort((p, q) => angle(p) - angle(q)).filter((p, k, all) => k === 0 || Math.hypot(...p.map((x, i) => x - all[k - 1][i])) > 1e-6);
    if (ring.length > 2) out.push(ring);
  }
  return out;
}

// Splits a box into the 3-D Voronoi cells of random seed points. Every cell is
// convex, and together they fill the box exactly.
export function shatterBox(size, count, rng) {
  const h = size.map((s) => s / 2), P = (x, y, z) => [x * h[0], y * h[1], z * h[2]];
  const box = [
    [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], [P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1)],
    [P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1)], [P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)],
    [P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)], [P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)]
  ];
  const seeds = Array.from({ length: count }, () => h.map((x) => rng.range(-x, x)));
  return seeds.map((s, k) => {
    let faces = box;
    for (let j = 0; j < count && faces.length; j++) {
      if (j === k) continue;
      const n = seeds[j].map((x, i) => x - s[i]), len = Math.hypot(...n) || 1, unit = n.map((x) => x / len);
      faces = clipConvex(faces, unit, unit.reduce((t, x, i) => t + x * (seeds[j][i] + s[i]) / 2, 0));
    }
    return { seed: s, faces };
  }).filter((c) => c.faces.length > 3);
}
export function polyVolume(faces, o) {
  let v = 0;
  for (const f of faces) for (let k = 1; k + 1 < f.length; k++) {
    const [a, b, c] = [f[0], f[k], f[k + 1]].map((p) => p.map((x, i) => x - o[i]));
    v += Math.abs(a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v;
}
