// Small maths kit shared by every module. No DOM, so the rules also run in Node.
export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const smoother = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
export const easeOut = (t) => { t = 1 - clamp(t, 0, 1); return 1 - t * t * t; };
export const damp = (k, dt) => 1 - Math.exp(-k * dt);
export const wrap = (a) => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };        // an angle between -pi and pi

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeNoise(seed) {
  const r = rng(seed), g = new Float32Array(65536);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const at = (x, y) => g[((y & 255) << 8) | (x & 255)];
  function n2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function fbm(x, y, oct = 4) {
    let v = 0, amp = 0.5, tot = 0;
    for (let i = 0; i < oct; i++) { v += amp * n2(x, y); tot += amp; amp *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; }
    return v / tot;
  }
  return { n2, fbm };
}

// Quaternions are [x, y, z, w].
export function qAxis(ax, ay, az, ang, out = [0, 0, 0, 1]) {
  const l = Math.hypot(ax, ay, az) || 1, s = Math.sin(ang / 2) / l;
  out[0] = ax * s; out[1] = ay * s; out[2] = az * s; out[3] = Math.cos(ang / 2);
  return out;
}
export function qMul(a, b, out = [0, 0, 0, 1]) {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}
export function qNorm(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l; return q; }
export function qMat(q, m) {                       // row-major 3x3
  const x = q[0], y = q[1], z = q[2], w = q[3];
  m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y - z * w); m[2] = 2 * (x * z + y * w);
  m[3] = 2 * (x * y + z * w); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z - x * w);
  m[6] = 2 * (x * z - y * w); m[7] = 2 * (y * z + x * w); m[8] = 1 - 2 * (x * x + y * y);
  return m;
}

// How much of a body of half-width Rw along w reaches a slice dw away from its middle:
// exactly how a ball's cross-section shrinks as the cutting plane leaves its centre.
export const profile = (dw, Rw) => { const t = dw / Rw; return t * t >= 1 ? 0 : Math.sqrt(1 - t * t); };

// A figure with n sides: a point a share u of the way round it. Knocked crooked by irr. (The shader has the same sum: POLYFN.)
const cornerOf = (k, n, irr, seed) => { const a = TAU * k / n, h = (k % n) * 0.618034 + seed * 7.13, r = 1 + irr * (h - Math.floor(h) - 0.55) * 1.1; return [Math.sin(a) * r, Math.cos(a) * r]; };
const walk = (u, n, irr, seed) => { const t = u * n, k = Math.floor(t), a = cornerOf(k, n, irr, seed), b = cornerOf(k + 1, n, irr, seed); return [a[0] + (b[0] - a[0]) * (t - k), a[1] + (b[1] - a[1]) * (t - k)]; };
export function gon(n, irr = 0, seed = 0) {
  const n0 = Math.floor(n), f = n - n0, out = [];
  if (f < 0.001 && n0 < 13) { for (let k = 0; k < n0; k++) out.push(cornerOf(k, n0, irr, seed)); return out; }
  for (let i = 0; i < 60; i++) { const a = walk(i / 60, n0, irr, seed), b = f < 0.001 ? a : walk(i / 60, n0 + 1, irr, seed); out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); }
  return out;
}

export const NAMES = ['', 'Lineland', 'Flatland', 'Spaceland', 'Hyperland'];
export const W_MAX = 6;                            // kata -6 (winter) ... home 0 (summer) ... ana +6 (autumn)
