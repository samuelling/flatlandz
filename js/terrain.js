// The island. One height function feeds everything: the painted mesh, the contour
// lines on the page, and collisions. Trees and rocks are 4D bodies too: each has a
// centre and half-width along w, so sliding through w makes the forest breathe.
import { makeNoise, rng, smooth, profile, clamp } from './util.js';

export const ARENA = 52;          // radius of the playable region
export const SEA = -0.35;
export const H_MAX = 12;
export const W_MAX = 6;

const nz = makeNoise(1884);
const r = rng(404);

const hills = [];
for (let i = 0; i < 11; i++) {
  const a = (i / 11) * Math.PI * 2 + r() * 0.5;
  const d = 17 + r() * 27;
  hills.push([Math.cos(a) * d, Math.sin(a) * d, 3.6 + r() * 5.2, 4.5 + r() * 4.5]);
}

function groundExact(x, y) {
  const rr = Math.hypot(x, y);
  let h = 0.5 + 1.5 * nz.fbm(x * 0.05 + 40, y * 0.05 + 40, 4);
  let hill = 0;
  for (const [cx, cy, hh, rad] of hills) {
    const dx = x - cx, dy = y - cy;
    hill += hh * Math.exp(-(dx * dx + dy * dy) / (rad * rad));
  }
  const open = smooth(5, 15, rr);
  h = 0.55 + (h - 0.55) * (0.35 + 0.65 * open) + hill * open;
  h -= smooth(ARENA - 3, ARENA + 12, rr) * 7.5;
  return h;
}

// Height map: 0.5 units a cell, bilinear lookups everywhere at run time.
export const HM_HALF = 72, HM_N = 289, HM_CELL = (HM_HALF * 2) / (HM_N - 1);
export const heightmap = new Float32Array(HM_N * HM_N);
for (let j = 0; j < HM_N; j++)
  for (let i = 0; i < HM_N; i++)
    heightmap[j * HM_N + i] = groundExact(-HM_HALF + i * HM_CELL, -HM_HALF + j * HM_CELL);

export function ground(x, y) {
  const fx = clamp((x + HM_HALF) / HM_CELL, 0, HM_N - 1.001), fy = clamp((y + HM_HALF) / HM_CELL, 0, HM_N - 1.001);
  const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, o = j * HM_N + i;
  const a = heightmap[o], b = heightmap[o + 1], c = heightmap[o + HM_N], d = heightmap[o + HM_N + 1];
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

export function groundNormal(x, y, out) {
  const e = 0.6;
  const dx = ground(x + e, y) - ground(x - e, y), dy = ground(x, y + e) - ground(x, y - e);
  const l = Math.hypot(dx, dy, 2 * e);
  out[0] = -dx / l; out[1] = -dy / l; out[2] = (2 * e) / l;
  return out;
}

// ---- props
export const props = [];
{
  const pr = rng(77);
  let tries = 0;
  const ok = (x, y, min) => {
    for (const p of props) if (Math.hypot(p.x - x, p.y - y) < min + p.clear) return false;
    return true;
  };
  while (props.filter((p) => p.kind === 'tree').length < 74 && tries++ < 4000) {
    const a = pr() * Math.PI * 2, d = 7 + Math.sqrt(pr()) * (ARENA - 9);
    const x = Math.cos(a) * d, y = Math.sin(a) * d, g = ground(x, y);
    if (g < 0.3 || g > 5.2) continue;
    const e = 0.8;
    if (Math.abs(ground(x + e, y) - ground(x - e, y)) + Math.abs(ground(x, y + e) - ground(x, y - e)) > 1.5) continue;
    const scale = 0.72 + pr() * 0.62;
    if (!ok(x, y, 2.6 * scale)) continue;
    const variant = pr() < 0.2 ? 'canopy_c' : pr() < 0.5 ? 'canopy_a' : 'canopy_b';
    props.push({
      kind: 'tree', x, y, g, yaw: pr() * 6.283, scale, variant, clear: 2.2 * scale,
      wc: (pr() * 2 - 1) * 4.6, Rw: 4.2 + pr() * 4.2,
      cr: (2.5 + pr() * 0.5) * scale,          // canopy radius
      ch: 4.25 * scale,                         // canopy centre above the ground
    });
  }
  tries = 0;
  while (props.filter((p) => p.kind === 'rock').length < 46 && tries++ < 4000) {
    const a = pr() * Math.PI * 2, d = 6 + Math.sqrt(pr()) * (ARENA - 4);
    const x = Math.cos(a) * d, y = Math.sin(a) * d, g = ground(x, y);
    if (g < -0.1) continue;
    const scale = 0.7 + pr() * pr() * 2.4;
    if (!ok(x, y, scale)) continue;
    props.push({
      kind: 'rock', x, y, g, yaw: pr() * 6.283, scale, clear: scale,
      variant: ['rock_a', 'rock_b', 'rock_c'][(pr() * 3) | 0],
      wc: (pr() * 2 - 1) * 4.6, Rw: 4.5 + pr() * 5,
    });
  }
}

// Spatial hash so nothing loops over all the props.
const CELL = 8;
const grid = new Map();
const gk = (i, j) => i * 1000 + j;
props.forEach((p, n) => {
  p.id = n;
  const i = Math.floor(p.x / CELL), j = Math.floor(p.y / CELL);
  const k = gk(i, j);
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(p);
});
export function propsNear(x, y, rad, out) {
  out.length = 0;
  const i0 = Math.floor((x - rad) / CELL), i1 = Math.floor((x + rad) / CELL);
  const j0 = Math.floor((y - rad) / CELL), j1 = Math.floor((y + rad) / CELL);
  for (let i = i0; i <= i1; i++)
    for (let j = j0; j <= j1; j++) {
      const c = grid.get(gk(i, j));
      if (c) for (const p of c) out.push(p);
    }
  return out;
}

export const propScale = (p, w) => p.scale * profile(w - p.wc, p.Rw);

// Signed distance from a 3D point to a prop, as it exists at hyper-position w.
export function propSdf(p, x, y, h, w) {
  const k = profile(w - p.wc, p.Rw);
  if (k <= 0) return 1e9;
  const s = p.scale * k;
  const dx = x - p.x, dy = y - p.y;
  if (p.kind === 'rock') {
    const dz = h - (p.g + 0.12 * s);
    return Math.hypot(dx, dy, dz / 0.8) - 0.8 * s;
  }
  // trunk: a vertical capsule; canopy: a ball
  const top = p.g + 4.4 * s;
  const hz = clamp(h, p.g - 0.4, top);
  const trunk = Math.hypot(dx, dy, h - hz) - 0.25 * s * (1.25 - 0.6 * clamp((h - p.g) / (4.4 * s), 0, 1));
  const cr = (p.cr / p.scale) * s;
  const can = Math.hypot(dx, dy, (h - (p.g + (p.ch / p.scale) * s)) * 1.25) - cr * 0.82;
  return Math.min(trunk, can);
}
