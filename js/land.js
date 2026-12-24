// The valley. It is a landscape over (x, y, w): every point of ground has three heights,
// one for each season, and sliding along w blends between them. Built in strips as you fly.
import { clamp, lerp, smooth, rng, makeNoise, W_MAX } from './core.js';

export const L = 32;                               // strip length along y
export const CORE = 36;                            // columns are 1 apart out to here, then widen
export const COLS = (() => {
  const right = [];
  let d = 1, x = CORE;
  while (x < 150) { d *= 1.165; x += d; right.push(x); }
  const c = right.slice().reverse().map((v) => -v);
  for (let i = -CORE; i <= CORE; i++) c.push(i);
  return new Float32Array([...c, ...right]);
})();
export const NC = COLS.length;
const C0 = COLS.indexOf(-CORE);
export const SEA = 0;
export const HALF = 17;                            // half-width of the flyway

// What the strips ahead are made of. The script changes the recipe; strips blend into it.
export const RECIPES = {
  shallows: { river: 9, bed: 2.4, rough: 1.1, wall: 26, rise: 17, knolls: 0.9, kh: 8, trees: 1, side: 46, pine: 0.15, birch: 0.3, rocks: 3 },
  meadow:   { river: 6, bed: 2.2, rough: 1.6, wall: 24, rise: 20, knolls: 0.8, kh: 9, trees: 3, side: 60, pine: 0.15, birch: 0.35, rocks: 3 },
  forest:   { river: 4, bed: 1.8, rough: 1.8, wall: 21, rise: 24, knolls: 0.4, kh: 8, trees: 6, side: 92, pine: 0.45, birch: 0.25, rocks: 4 },
  pinewood: { river: 5, bed: 2.0, rough: 1.8, wall: 20, rise: 30, knolls: 0.6, kh: 10, trees: 5, side: 96, pine: 0.85, birch: 0.1, rocks: 5 },
  stacks:   { river: 40, bed: 4.0, rough: 1.0, wall: 40, rise: 26, knolls: 2.4, kh: 13, trees: 0, side: 30, pine: 0.5, birch: 0.2, rocks: 4 },
  open:     { river: 10, bed: 2.6, rough: 1.2, wall: 27, rise: 26, knolls: 0, kh: 8, trees: 0, side: 60, pine: 0.4, birch: 0.3, rocks: 2 },
};

export class Land {
  constructor(seed = 1884) {
    this.seed = seed;
    this.nz = makeNoise(seed);
    this.strips = new Map();
    this.order = [];                               // strip indices, oldest first
    this.from = { ...RECIPES.shallows };
    this.recipe = RECIPES.shallows;
    this.queue = [];                               // features asked for by the script
    this.next = -2;
    this.job = null;
    this.version = 0;
  }

  river(y) { return 8 * Math.sin(y * 0.0131 + 0.7) + 5 * Math.sin(y * 0.0307 + 2.1); }

  height(x, y, P) {
    const nz = this.nz, d = Math.abs(x - this.river(y)), ax = Math.abs(x);
    const bank = smooth(P.river * 0.55, P.river + 7, d);
    let h = lerp(-P.bed, 1.5, bank) + bank * P.rough * (nz.fbm(x * 0.045 + 40, y * 0.045 + 11, 3) - 0.42) * 2.4;
    const s = smooth(P.wall, P.wall + 48, ax);
    if (s > 0) {
      const r = nz.fbm(x * 0.019 + 7, y * 0.019 + 3, 4), ridge = 1 - Math.abs(2 * nz.fbm(x * 0.034 + 31, y * 0.034 + 77, 3) - 1);
      h += s * P.rise * (0.35 + 1.1 * r) + s * s * P.rise * 0.75 * ridge * ridge;
    }
    return h;
  }

  // Work on strips until everything up to y is built. budget is how many rows to compute now.
  ensure(y, budget = 1e9) {
    while (budget > 0 && (this.job || (this.next + 1) * L < y + L)) {
      if (!this.job) this.begin(this.next++);
      const n = Math.min(budget, L + 3 - this.job.row);
      this.rows(this.job, n);
      budget -= n;
      if (this.job.row >= L + 3) { this.finish(this.job); this.job = null; }
    }
  }

  begin(i) {
    const r = rng(this.seed * 131 + i * 7919 + 17), P = this.recipe, y0 = i * L;
    const s = { i, y0, H: [0, 1, 2].map(() => new Float32Array((L + 3) * NC)), P0: this.from, P1: P, row: 0, r, knolls: [], solids: [], inst: {}, arch: null, wall: null };
    this.from = { ...P };
    const f = this.queue.length ? this.queue.shift() : null;
    if (f && f.kind === 'arch') s.arch = f;
    else if (f && f.kind === 'wall') s.wall = { y: y0 + L / 2, a: f.a || [1, 1, 0], h: f.h || 19 };
    else if (i > 1) {
      let n = Math.floor(P.knolls + r());
      for (let tries = 0; n > 0 && tries < 20; tries++) {
        const rad = 2.4 + r() * 3.4, x = (r() * 2 - 1) * 15, y = y0 + rad * 1.55 + r() * (L - rad * 3.1);
        if (s.knolls.some((k) => Math.hypot(k.x - x, k.y - y) < k.r + rad + 7)) continue;
        // some hills belong to one season and are gone from another
        const m = r(), a = m < 0.55 ? [1, 1, 1] : m < 0.75 ? [0.15, 1, 1] : m < 0.9 ? [1, 1, 0.15] : [1, 0.6, 0.2];
        s.knolls.push({ x, y, r: rad, h: P.kh * (0.75 + r() * 0.6), a });
        n--;
      }
    }
    this.job = s;
  }

  rows(s, n) {
    for (; n > 0; n--, s.row++) {
      const y = s.y0 + s.row - 1, t = smooth(0, 1, clamp((s.row - 1) / L, 0, 1)), P = {};
      for (const k in s.P1) P[k] = lerp(s.P0[k], s.P1[k], t);
      for (let c = 0; c < NC; c++) {
        const x = COLS[c], b = this.height(x, y, P);
        let h0 = b, h1 = b, h2 = b;
        for (const k of s.knolls) {
          const q = ((x - k.x) ** 2 + (y - k.y) ** 2) / (k.r * k.r);
          if (q > 3.2) continue;
          const e = k.h * Math.exp(-q * q) * (1 + 0.12 * (this.nz.n2(x * 0.6, y * 0.6) - 0.5));
          h0 += e * k.a[0]; h1 += e * k.a[1]; h2 += e * k.a[2];
        }
        if (s.wall) {
          const q = (y - s.wall.y + 2.5 * Math.sin(x * 0.21)) / 6.5, e = s.wall.h * Math.exp(-(q ** 4)) * (0.92 + 0.2 * this.nz.n2(x * 0.3 + 5, y * 0.3)) * (1 - smooth(26, 44, Math.abs(x)));
          h0 += e * s.wall.a[0]; h1 += e * s.wall.a[1]; h2 += e * s.wall.a[2];
        }
        const o = s.row * NC + c;
        // winter silts the river up a little; autumn is wetter
        s.H[0][o] = h0 + (h0 < 1 ? 0.5 : 0.15); s.H[1][o] = h1; s.H[2][o] = h2 - (h2 < 1 ? 0.35 : 0);
      }
    }
  }

  finish(s) {
    const r = s.r, P = s.P1, put = (kind, x, y, scale, solid) => {
      const g = this.ground3(s, x, y);
      const p = { kind, x, y, g, yaw: r() * 6.283, s: scale, seed: r() };
      (s.inst[kind] ||= []).push(p);
      if (solid) { p.r = solid.r * scale; p.top = solid.top * scale; s.solids.push(p); }
      return p;
    };
    const clear = (x, y, d) => s.knolls.every((k) => Math.hypot(k.x - x, k.y - y) > k.r * 1.15 + d) && !(s.wall && Math.abs(y - s.wall.y) < 11);
    const tree = (x, y, solid) => {
      const m = r();
      if (m < P.pine) put('pine', x, y, 0.78 + r() * 0.5, solid && { r: 0.34, top: 15 });
      else if (m < P.pine + P.birch) put('birch', x, y, 0.8 + r() * 0.4, solid && { r: 0.24, top: 10 });
      else put(r() < 0.5 ? 'oak_a' : 'oak_b', x, y, 0.8 + r() * 0.42, solid && { r: 0.46, top: 8.6 });
    };
    if (s.arch) {
      const x = this.river(s.y0 + L / 2) * 0.35;
      s.archAt = put('arch', x, s.y0 + L / 2, 1);
      s.archAt.yaw = (r() - 0.5) * 0.3; s.archAt.g = [0, 0, 0];
    }
    if (s.i > 1) for (let n = Math.floor(P.trees + r()), t = 0; n > 0 && t < 60; t++) {
      const x = (r() < 0.5 ? -1 : 1) * (4 + 17 * Math.sqrt(r())), y = s.y0 + r() * L, g = this.ground3(s, x, y)[1];
      if (g < 0.7 || !clear(x, y, 1.5) || (s.arch && Math.abs(y - s.y0 - L / 2) < 8)) continue;
      if (s.solids.some((q) => Math.hypot(q.x - x, q.y - y) < 6.5)) continue;
      tree(x, y, true); n--;
    }
    for (let n = P.side, t = 0; n > 0 && t < P.side * 3; t++) {
      const u = Math.pow(r(), 0.72), x = (r() < 0.5 ? -1 : 1) * (22 + u * 92), y = s.y0 + r() * L, g = this.ground3(s, x, y)[1];
      if (g < 0.7 || (s.inst.arch && Math.abs(x) < 27)) continue;
      if (r() < 0.22) put('bush', x, y, 0.8 + r() * 1.4); else tree(x, y, false);
      n--;
    }
    for (let n = Math.floor(P.rocks + r()), t = 0; n > 0 && t < 30; t++) {
      const x = (r() * 2 - 1) * 30, y = s.y0 + r() * L, g = this.ground3(s, x, y)[1];
      if (g < -1.4 || !clear(x, y, 1)) continue;
      put(['rock_a', 'rock_b', 'rock_c'][(r() * 3) | 0], x, y, 0.7 + r() * r() * 2.4); n--;
    }
    for (let n = 5; n > 0; n--) { const x = (r() * 2 - 1) * 24, y = s.y0 + r() * L; if (this.ground3(s, x, y)[1] > 0.8 && clear(x, y, 1)) put('bush', x, y, 0.6 + r() * 0.9); }
    // survey stakes every 64 units: the ticks of the page's axis, standing in the valley
    if (s.i % 2 === 0 && !s.wall) for (const sx of [-1, 1]) { const x = sx * (HALF + 2); put('stake', x, s.y0 + 0.5, 1).yaw = 0; }
    this.strips.set(s.i, s);
    this.order.push(s.i);
    this.version++;
  }

  forget(y) {
    while (this.order.length && (this.order[0] + 1) * L < y) { this.strips.delete(this.order.shift()); this.version++; }
  }

  ground3(s, x, y) {
    const fx = clamp(x, -149, 149);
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
