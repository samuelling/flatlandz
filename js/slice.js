// Live plane cuts through the Blender meshes.
// A horizontal plane at height H cuts a posed mesh into closed outlines (the 2D view).
// A line cuts those outlines into intervals (the 1D view).
import { qMat } from './util.js';

const M = new Float32Array(9);
let nxt = new Int32Array(0), SX = new Float32Array(0), SY = new Float32Array(0);
const touched = [];

function prepare(model) {
  if (model.triE) return;
  const n = model.wn, tri = model.wtri, T = tri.length / 3;
  const ids = new Map();
  const triE = new Uint32Array(T * 3);
  let ne = 0;
  for (let t = 0; t < T; t++)
    for (let k = 0; k < 3; k++) {
      const u = tri[t * 3 + k], v = tri[t * 3 + ((k + 1) % 3)];
      const key = u < v ? u * n + v : v * n + u;
      let id = ids.get(key);
      if (id === undefined) { id = ne++; ids.set(key, id); }
      triE[t * 3 + k] = id;
    }
  model.triE = triE;
  model.ne = ne;
}

/**
 * Cut `model`, placed at (px,py,ph) with rotation q and uniform scale s, by the plane h = H.
 * Returns loops: arrays [x0,y0,x1,y1,...] in world x,y. Every loop is closed and consistently wound.
 */
export function sliceMesh(model, px, py, ph, q, s, H, out) {
  out.length = 0;
  if (s <= 0) return out;
  const dz = (H - ph) / s;
  if (Math.abs(dz) >= model.radius) return out;
  prepare(model);
  qMat(q, M);
  const wp = model.wpos, n = model.wn, dist = model.dist;
  const a = M[6], b = M[7], c = M[8];
  let pos = false, neg = false;
  for (let i = 0, o = 0; i < n; i++, o += 3) {
    let d = a * wp[o] + b * wp[o + 1] + c * wp[o + 2] - dz;
    if (d === 0) d = 1e-7;
    dist[i] = d;
    if (d > 0) pos = true; else neg = true;
  }
  if (!pos || !neg) return out;
  if (nxt.length < model.ne) {
    nxt = new Int32Array(model.ne).fill(-1);
    SX = new Float32Array(model.ne);
    SY = new Float32Array(model.ne);
  }
  const tri = model.wtri, triE = model.triE, T = tri.length / 3;
  touched.length = 0;
  for (let t = 0, o = 0; t < T; t++, o += 3) {
    const i0 = tri[o], i1 = tri[o + 1], i2 = tri[o + 2];
    const d0 = dist[i0], d1 = dist[i1], d2 = dist[i2];
    const s0 = d0 > 0, s1 = d1 > 0, s2 = d2 > 0;
    if (s0 === s1 && s1 === s2) continue;
    // Walk 0 -> 1 -> 2 -> 0. The cut leaves this triangle through the edge that goes
    // above -> below and enters through the one going below -> above.
    let ke, kn;
    if (s0 && !s1) ke = 0; else if (s1 && !s2) ke = 1; else ke = 2;
    if (!s0 && s1) kn = 0; else if (!s1 && s2) kn = 1; else kn = 2;
    const u = tri[o + ke], v = tri[o + ((ke + 1) % 3)];
    const du = dist[u], dv = dist[v], tt = du / (du - dv);
    const lx = wp[u * 3] + (wp[v * 3] - wp[u * 3]) * tt;
    const ly = wp[u * 3 + 1] + (wp[v * 3 + 1] - wp[u * 3 + 1]) * tt;
    const lz = wp[u * 3 + 2] + (wp[v * 3 + 2] - wp[u * 3 + 2]) * tt;
    const e = triE[o + ke];
    nxt[e] = triE[o + kn];
    SX[e] = px + s * (M[0] * lx + M[1] * ly + M[2] * lz);
    SY[e] = py + s * (M[3] * lx + M[4] * ly + M[5] * lz);
    touched.push(e);
  }
  for (let i = 0; i < touched.length; i++) {
    let k = touched[i];
    if (nxt[k] < 0) continue;
    const loop = [];
    let guard = 0;
    while (k >= 0 && nxt[k] >= 0 && guard++ < 20000) {
      loop.push(SX[k], SY[k]);
      const k2 = nxt[k];
      nxt[k] = -1;
      k = k2;
    }
    if (loop.length >= 6) out.push(loop);
  }
  return out;
}

/** Cut a set of loops by the line y = Y. Returns sorted x pairs [a0,b0,a1,b1,...]. */
export function cutLoops(loops, Y, out) {
  out.length = 0;
  for (const L of loops) {
    const n = L.length;
    let x0 = L[n - 2], y0 = L[n - 1];
    for (let i = 0; i < n; i += 2) {
      const x1 = L[i], y1 = L[i + 1];
      if ((y0 > Y) !== (y1 > Y)) out.push(x0 + ((Y - y0) / (y1 - y0)) * (x1 - x0));
      x0 = x1; y0 = y1;
    }
  }
  out.sort((p, q) => p - q);
  if (out.length & 1) out.pop();
  return out;
}

export function loopsBounds(loops, bb) {
  bb[0] = 1e9; bb[1] = -1e9; bb[2] = 1e9; bb[3] = -1e9;
  for (const L of loops)
    for (let i = 0; i < L.length; i += 2) {
      if (L[i] < bb[0]) bb[0] = L[i];
      if (L[i] > bb[1]) bb[1] = L[i];
      if (L[i + 1] < bb[2]) bb[2] = L[i + 1];
      if (L[i + 1] > bb[3]) bb[3] = L[i + 1];
    }
  return bb;
}
