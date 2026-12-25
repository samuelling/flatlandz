// The valley: a round one, with hills all about it and a river running through. You may fly
// anywhere inside the ring of stakes. It is a landscape over (x, y, w): every point of ground
// has three heights, one for each season, and sliding along w blends between them.
import { clamp, lerp, smooth, rng, makeNoise, W_MAX } from './core.js';
import { HEDGES } from './laws.js';

export const L = 32;                               // the ground is kept in strips this deep along y
export const HALFN = 5;                            // strips on each side of the middle
export const CORE = 64;                            // columns are 1 apart out to here, then widen
export const COLS = (() => {
  const right = [];
  let d = 1, x = CORE;
  while (x < 152) { d *= 1.19; x += d; right.push(x); }
  const c = right.slice().reverse().map((v) => -v);
  for (let i = -CORE; i <= CORE; i++) c.push(i);
  return new Float32Array([...c, ...right]);
})();
export const NC = COLS.length;
const C0 = COLS.indexOf(-CORE), XMAX = COLS[NC - 1] - 0.01;
export const RIM = 52;                             // how far from the middle you can fly
export const STAKES = 36;

// What a valley is made of.
export const RECIPES = {
  meadow:   { river: 6, bed: 2.2, rough: 1.5, wall: 45, rise: 23, hills: 10, kh: 9.5, trees: 26, side: 640, pine: 0.15, birch: 0.35, rocks: 34 },
  forest:   { river: 4, bed: 1.8, rough: 1.8, wall: 44, rise: 26, hills: 7, kh: 9.5, trees: 46, side: 900, pine: 0.45, birch: 0.25, rocks: 40 },
  pinewood: { river: 5, bed: 2.0, rough: 1.8, wall: 44, rise: 32, hills: 9, kh: 11, trees: 40, side: 900, pine: 0.85, birch: 0.1, rocks: 46 },
  stacks:   { river: 90, bed: 3.6, rough: 1.0, wall: 47, rise: 30, hills: 15, kh: 14.5, trees: 0, side: 380, pine: 0.5, birch: 0.2, rocks: 40 },
  lawn:     { river: 4, bed: 1.6, rough: 1.0, wall: 46, rise: 25, hills: 4, kh: 8.5, inner: 27, trees: 12, side: 680, pine: 0.2, birch: 0.45, rocks: 16 },
  maze:     { river: 0, bed: -1.5, rough: 0.35, wall: 54, rise: 26, hills: 0, kh: 1, trees: 0, side: 720, pine: 0.3, birch: 0.3, rocks: 0, hedges: true },
  orchard:  { river: 4, bed: 1.6, rough: 1.0, wall: 46, rise: 25, hills: 2, kh: 8.5, inner: 30, trees: 42, side: 760, pine: 0.0, birch: 0.35, rocks: 14, still: true },
  open:     { river: 9, bed: 2.4, rough: 1.2, wall: 46, rise: 28, hills: 6, kh: 10, inner: 31, trees: 12, side: 620, pine: 0.4, birch: 0.3, rocks: 26 },
};

export class Land {
  constructor(seed = 1884, recipe = 'meadow', o = {}) {
    this.seed = seed;
    this.nz = makeNoise(seed);
    this.strips = new Map();
    this.version = 0;
    this.job = null;                               // a valley being made while you fly in this one
    this.ready = false;
    this.plan(recipe, o); this.work(1e9); this.swap();
  }

  river(y) { return 9 * Math.sin(y * 0.021 + 0.7) + 5 * Math.sin(y * 0.047 + 2.1); }

  height(x, y, P) {
    const nz = this.nz, d = Math.abs(x - this.river(y)), rho = Math.hypot(x, y);
    const bank = smooth(P.river * 0.55, P.river + 7, d);
    let h = lerp(-P.bed, 1.5, bank) + bank * P.rough * (nz.fbm(x * 0.045 + 40, y * 0.045 + 11, 3) - 0.42) * 2.4;
    // the hills stand back where the river comes in and goes out
    const s = smooth(P.wall, P.wall + 46, rho) * (1 - 0.9 * Math.exp(-((d / 27) ** 2)) * smooth(40, 78, Math.abs(y)));
    if (s > 0.002) {
      const r = nz.fbm(x * 0.019 + 7, y * 0.019 + 3, 4), ridge = 1 - Math.abs(2 * nz.fbm(x * 0.034 + 31, y * 0.034 + 77, 3) - 1);
      h = Math.max(h, lerp(h, 1.2, smooth(0, 0.12, s))) + s * P.rise * (0.35 + 1.1 * r) + s * s * P.rise * 0.75 * ridge * ridge;
    }
    return h;
  }

  // Lay out a valley. Nothing is computed yet.
  plan(name, o = {}) {
    const P = RECIPES[name] || RECIPES.meadow, r = rng(this.seed * 131 + (o.no || 0) * 7919 + 17), hills = [], J = (this.job = { P, r, name, hills, crater: null, arch: null, solids: [], strips: [], i: -HALFN, row: 0 });
    this.ready = false;
    if (o.crater) J.crater = { x: o.crater[0], y: o.crater[1], r: 10.5, h: 14 };
    if (o.arch) J.arch = { x: o.arch[0], y: o.arch[1] };
    for (let n = P.hills, t = 0; n > 0 && t < 900; t++) {
      const rad = 2.5 + r() * 3.4, a = r() * 6.283, q = lerp(P.inner || 12, 43, Math.sqrt(r())), x = q * Math.sin(a), y = q * Math.cos(a);
      if (Math.abs(x) < 2.6 + rad * 1.3) continue;                                            // one straight way through stays open: the first line runs along it
      if (hills.some((k) => Math.hypot(k.x - x, k.y - y) < (k.r + rad) * 1.25 + 6)) continue;
      if (J.crater && Math.hypot(J.crater.x - x, J.crater.y - y) < J.crater.r + rad * 1.3 + 8) continue;
      if (J.arch && Math.hypot(J.arch.x - x, J.arch.y - y) < 21 + rad) continue;
      // some hills belong to one season and are gone from another
      const m = r(), s = m < 0.5 ? [1, 1, 1] : m < 0.72 ? [0.15, 1, 1] : m < 0.9 ? [1, 1, 0.15] : [1, 0.6, 0.2];
      hills.push({ x, y, r: rad, h: P.kh * (0.75 + r() * 0.6), a: s }); n--;
    }
    return this;
  }

  // Work on the planned valley, a few rows at a time. True once it can be moved into.
  work(budget = 6) {
    const J = this.job;
    if (!J || this.ready) return this.ready;
    while (budget > 0 && J.i < HALFN) {
      if (!J.cur) J.cur = { i: J.i, y0: J.i * L, H: [0, 1, 2].map(() => new Float32Array((L + 3) * NC)), inst: {}, solids: [] };
      const s = J.cur, n = Math.min(budget, L + 3 - J.row);
      for (let k = 0; k < n; k++) this.row(J, s, J.row++);
      budget -= n;
      if (J.row >= L + 3) { J.strips.push(s); J.cur = null; J.row = 0; J.i++; }
    }
    if (J.i >= HALFN) { this.plant(J); this.ready = true; }
    return this.ready;
  }

  row(J, s, j) {
    const y = s.y0 + j - 1, C = J.crater;
    const hs = J.hills.filter((k) => Math.abs(k.y - y) < k.r * 1.9);
    for (let c = 0; c < NC; c++) {
      const x = COLS[c], b = this.height(x, y, J.P);
      let h0 = b, h1 = b, h2 = b;
      for (const k of hs) {
        const q = ((x - k.x) ** 2 + (y - k.y) ** 2) / (k.r * k.r);
        if (q > 3.2) continue;
        const e = k.h * Math.exp(-q * q) * (1 + 0.12 * (this.nz.n2(x * 0.6, y * 0.6) - 0.5));
        h0 += e * k.a[0]; h1 += e * k.a[1]; h2 += e * k.a[2];
      }
      // a wall with no gate in it, there in winter and in summer
      if (C) { const q = (Math.hypot(x - C.x, y - C.y) - C.r + 0.8 * Math.sin(Math.atan2(y - C.y, x - C.x) * 5)) / 2.9; if (q < 2 && q > -2) { const e = C.h * Math.exp(-(q ** 4)) * (0.9 + 0.22 * this.nz.n2(x * 0.4 + 5, y * 0.4)); h0 += e; h1 += e; } }
      const o = j * NC + c;
      // winter silts the river up a little; autumn is wetter
      if (J.P.still) s.H[0][o] = s.H[1][o] = s.H[2][o] = h1; else { s.H[0][o] = h0 + (h0 < 1 ? 0.5 : 0.15); s.H[1][o] = h1; s.H[2][o] = h2 - (h2 < 1 ? 0.35 : 0); }
    }
  }

  plant(J) {
    const r = J.r, P = J.P, of = (y) => J.strips[clamp(Math.floor(y / L) + HALFN, 0, 2 * HALFN - 1)];
    const put = (kind, x, y, scale, solid) => {
      const s = of(y), p = { kind, x, y, g: this.ground3(s, x, y), yaw: r() * 6.283, s: scale, seed: r() };
      (s.inst[kind] ||= []).push(p);
      if (solid) { p.r = solid.r * scale; p.top = solid.top * scale; s.solids.push(p); J.solids.push(p); }
      return p;
    };
    const G = (x, y) => this.ground3(of(y), x, y)[1];
    const clear = (x, y, d) => J.hills.every((k) => Math.hypot(k.x - x, k.y - y) > k.r * 1.15 + d) && !(J.crater && Math.abs(Math.hypot(J.crater.x - x, J.crater.y - y) - J.crater.r) < 4.5 + d) && !(J.arch && Math.hypot(J.arch.x - x, J.arch.y - y) < 18);
    const tree = (x, y, solid) => {
      const m = r();
      if (m < P.pine) put('pine', x, y, 0.78 + r() * 0.5, solid && { r: 0.34, top: 15 });
      else if (m < P.pine + P.birch) put('birch', x, y, 0.8 + r() * 0.4, solid && { r: 0.24, top: 10 });
      else put(r() < 0.5 ? 'oak_a' : 'oak_b', x, y, 0.8 + r() * 0.42, solid && { r: 0.46, top: 8.6 });
    };
    if (J.arch) { const A = put('arch', J.arch.x, J.arch.y, 1); A.yaw = 0; A.g = [0, 0, 0]; J.archAt = A; }
    // trees you can fly among
    for (let n = P.trees, t = 0; n > 0 && t < 800; t++) {
      const a = r() * 6.283, q = 9 + 38 * Math.sqrt(r()), x = q * Math.sin(a), y = q * Math.cos(a);
      if (Math.abs(x) < 2.2 || G(x, y) < 0.7 || !clear(x, y, 1.6) || J.solids.some((k) => Math.hypot(k.x - x, k.y - y) < 7.5)) continue;
      tree(x, y, true); n--;
    }
    // and the woods on the slopes
    for (let n = P.side, t = 0; n > 0 && t < P.side * 4; t++) {
      const a = r() * 6.283, q = RIM + 4 + 96 * Math.pow(r(), 0.8), x = q * Math.sin(a), y = q * Math.cos(a);
      if (Math.abs(x) > 146 || Math.abs(y) > 156 || G(x, y) < 0.8) continue;
      if (r() < 0.2) put('bush', x, y, 0.8 + r() * 1.4); else tree(x, y, false);
      n--;
    }
    for (let n = P.rocks, t = 0; n > 0 && t < 400; t++) {
      const a = r() * 6.283, q = 62 * Math.sqrt(r()), x = q * Math.sin(a), y = q * Math.cos(a);
      if (G(x, y) < -1.4 || Math.abs(x) < 2 || !clear(x, y, 1)) continue;
      put(['rock_a', 'rock_b', 'rock_c'][(r() * 3) | 0], x, y, 0.7 + r() * r() * 2.2); n--;
    }
    if (P.hedges) for (const [x, y, a] of HEDGES) put('hedge', x, y, 1).yaw = a;
    for (let n = P.hedges ? 0 : 46, t = 0; n > 0 && t < 300; t++) { const a = r() * 6.283, q = 54 * Math.sqrt(r()), x = q * Math.sin(a), y = q * Math.cos(a); if (G(x, y) > 0.8 && clear(x, y, 1)) { put('bush', x, y, 0.6 + r() * 0.9); n--; } }
    // survey stakes round the rim: the ticks of the map's edge, standing in the valley
    for (let i = 0; i < STAKES; i++) { const a = (i / STAKES) * 2 * Math.PI; put('stake', (RIM + 2) * Math.sin(a), (RIM + 2) * Math.cos(a), i % 9 === 0 ? 1.5 : 1).yaw = -a; }
  }

  // Move into it.
  swap() {
    const J = this.job; if (!J || !this.ready) return false;
    this.strips = new Map(J.strips.map((s) => [s.i, s])); this.name = J.name; this.hills = J.hills; this.crater = J.crater; this.archAt = J.archAt || null;
    this.job = null; this.ready = false; this.version++;
    return true;
  }

  ground3(s, x, y) {
    const fx = clamp(x, -XMAX, XMAX);
    let c;
    if (Math.abs(fx) <= CORE) c = C0 + Math.min(Math.floor(fx + CORE), 2 * CORE - 1);
    else { c = fx < 0 ? 0 : C0 + 2 * CORE; while (c < NC - 2 && COLS[c + 1] < fx) c++; }
    const tx = clamp((fx - COLS[c]) / (COLS[c + 1] - COLS[c]), 0, 1);
    const fy = clamp(y - s.y0 + 1, 0, L + 1.999), j = Math.floor(fy), ty = fy - j, o = j * NC + c, out = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const H = s.H[k], a = H[o], b = H[o + 1], d = H[o + NC], e = H[o + NC + 1];
      out[k] = a + (b - a) * tx + (d - a) * ty + (a - b - d + e) * tx * ty;
    }
    return out;
  }

  // Height of the ground at (x, y) in the slice w.
  ground(x, y, w) {
    const s = this.strips.get(Math.floor(y / L));
    if (!s) return 1.5;
    const g = this.ground3(s, x, y), t = Math.min(1, Math.abs(w) / W_MAX);
    return g[1] + ((w < 0 ? g[0] : g[2]) - g[1]) * t;
  }
  // which way it rises, and how steeply
  slope(x, y, w, out) { out[0] = (this.ground(x + 0.7, y, w) - this.ground(x - 0.7, y, w)) / 1.4; out[1] = (this.ground(x, y + 0.7, w) - this.ground(x, y - 0.7, w)) / 1.4; return out; }
  // does the ground stand between two points?
  between(ax, ay, ah, bx, by, bh, w) {
    const d = Math.hypot(bx - ax, by - ay), n = Math.min(14, Math.floor(d / 2.4));
    for (let i = 1; i < n; i++) { const t = i / n; if (this.ground(ax + (bx - ax) * t, ay + (by - ay) * t, w) > ah + (bh - ah) * t) return true; }
    return false;
  }

  // Trunks near a point.
  near(x, y, rad, out) {
    out.length = 0;
    for (let i = Math.floor((y - rad) / L), e = Math.floor((y + rad) / L); i <= e; i++) {
      const s = this.strips.get(i);
      if (s) for (const p of s.solids) if (Math.abs(p.x - x) < rad && Math.abs(p.y - y) < rad) out.push(p);
    }
    return out;
  }
}

export const baseOf = (p, w) => { const t = Math.min(1, Math.abs(w) / W_MAX); return p.g[1] + ((w < 0 ? p.g[0] : p.g[2]) - p.g[1]) * t; };

// Signed distance to a trunk.
export function trunkSdf(p, x, y, h, w) {
  const b = baseOf(p, w), z = clamp(h, b - 1, b + p.top), k = clamp((z - b) / p.top, 0, 1);
  return Math.hypot(x - p.x, y - p.y, h - z) - p.r * (1.25 - 0.95 * k);
}
