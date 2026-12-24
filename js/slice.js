// Live plane cuts. A level plane through a posed Blender mesh gives a bag of short directed
// segments: the outline of its section. No loops are needed: the page draws the segments as
// they come, and counts crossings where it has to know inside from outside.
import { qMat } from './core.js';

const M = new Float32Array(9);
let D = new Float32Array(4096), PX = new Float32Array(4096), PY = new Float32Array(4096);

export class Bag {
  constructor(cap = 4096) { this.a = new Float32Array(cap * 4); this.n = 0; }
  clear() { this.n = 0; return this; }
  push(ax, ay, bx, by) {
    if ((this.n + 1) * 4 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    const o = this.n++ * 4; this.a[o] = ax; this.a[o + 1] = ay; this.a[o + 2] = bx; this.a[o + 3] = by;
  }
}

/** Cut `m`, placed at (px, py, ph) with turn q and scale s, by the plane h = H. Appends to `bag`; returns how many segments. */
export function slice(m, px, py, ph, q, s, H, bag) {
  if (s <= 0.001) return 0;
  const dz = (H - ph) / s;
  if (dz > m.radius || dz < -m.radius) return 0;
  qMat(q, M);
  const n = m.nv, P = m.pos;
  if (D.length < n) { D = new Float32Array(n * 1.5); PX = new Float32Array(n * 1.5); PY = new Float32Array(n * 1.5); }
  const a = M[6], b = M[7], c = M[8];
  let up = false, dn = false;
  for (let i = 0, o = 0; i < n; i++, o += 3) { let d = a * P[o] + b * P[o + 1] + c * P[o + 2] - dz; if (d === 0) d = 1e-7; D[i] = d; if (d > 0) up = true; else dn = true; }
  if (!up || !dn) return 0;
  const I = m.idx, T = I.length, n0 = bag.n;
  for (let t = 0; t < T; t += 3) {
    const i = I[t], j = I[t + 1], k = I[t + 2], A = D[i] > 0, B = D[j] > 0, C = D[k] > 0;
    if (A === B && B === C) continue;
    // leaves through the edge going down, enters through the edge going up
    let u, v, p, r;
    if (A && !B) { u = i; v = j; } else if (B && !C) { u = j; v = k; } else { u = k; v = i; }
    if (!A && B) { p = i; r = j; } else if (!B && C) { p = j; r = k; } else { p = k; r = i; }
    const e = cross(P, u, v), ex = QX, ey = QY; cross(P, p, r);
    bag.push(px + s * ex, py + s * ey, px + s * QX, py + s * QY);
  }
  return bag.n - n0;
}
let QX = 0, QY = 0;
function cross(P, u, v) {
  const t = D[u] / (D[u] - D[v]), a = u * 3, b = v * 3, x = P[a] + (P[b] - P[a]) * t, y = P[a + 1] + (P[b + 1] - P[a + 1]) * t, z = P[a + 2] + (P[b + 2] - P[a + 2]) * t;
  QX = M[0] * x + M[1] * y + M[2] * z; QY = M[3] * x + M[4] * y + M[5] * z;
}

/** Where the line through (px, py) along F runs through a run of segments: sorted intervals inside the solid, measured along F from that point. */
export function lineCut(bag, from, to, px, py, F, out) {
  out.length = 0;
  const c = [], A = bag.a, fx = F[0], fy = F[1];
  for (let i = from * 4; i < to * 4; i += 4) {
    const ax = A[i] - px, ay = A[i + 1] - py, bx = A[i + 2] - px, by = A[i + 3] - py, x0 = ax * fy - ay * fx, x1 = bx * fy - by * fx;
    if ((x0 > 0) === (x1 > 0)) continue;
    const y0 = ax * fx + ay * fy, y1 = bx * fx + by * fy;
    c.push([y0 - (x0 / (x1 - x0)) * (y1 - y0), x1 > x0 ? 1 : -1]);
  }
  c.sort((p, q) => p[0] - q[0]);
  let w = 0, s = 0;
  for (const [y, k] of c) { if (w === 0) s = y; w += k; if (w === 0) out.push(s, y); }
  return out;
}
