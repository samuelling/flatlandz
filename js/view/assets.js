// Loads the Blender-built models, grows the fractal, and paints the atlas of dabs.
import { rng } from '../core.js';

export const models = {};

export async function loadModels(base = 'assets/') {
  const get = (n) => Promise.all([fetch(base + n + '.json').then((r) => r.json()), fetch(base + n + '.bin').then((r) => r.arrayBuffer())]), [a, b] = await Promise.all([get('models'), get('herd')]);
  unpack(...b); return unpack(...a);
}

export function unpack(toc, buf) {
  const st = toc.stride, f = new Float32Array(buf, 0, (toc.nv * st) / 4), i8 = new Int8Array(buf), u8 = new Uint8Array(buf), I = new Uint32Array(buf, toc.nv * st, toc.ni);
  for (const [name, m] of Object.entries(toc.models)) {
    const n = m.nv, pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), col = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const b = (m.v0 + i) * st, o = b / 4;
      pos[i * 3] = f[o]; pos[i * 3 + 1] = f[o + 1]; pos[i * 3 + 2] = f[o + 2];
      for (let k = 0; k < 4; k++) { nor[i * 4 + k] = i8[b + 12 + k]; col[i * 4 + k] = u8[b + 16 + k]; }
    }
    models[name] = { ...m, name, pos, nor, col, idx: new Uint16Array(I.subarray(m.i0, m.i0 + m.ni)), nv: n };
  }
  models.sponge = sponge(3); models.cube = cube(); models.hedge = models.hedge_lo = hedge(); models.prism = prism(60); models.twig = prism(12, 0);
  return models;
}

// A Menger sponge, three levels deep, with only its outside faces.
function sponge(level) {
  const N = 3 ** level, solid = (x, y, z) => {
    if (x < 0 || y < 0 || z < 0 || x >= N || y >= N || z >= N) return false;
    for (let k = 0; k < level; k++) { if ((x % 3 === 1) + (y % 3 === 1) + (z % 3 === 1) >= 2) return false; x = (x / 3) | 0; y = (y / 3) | 0; z = (z / 3) | 0; }
    return true;
  };
  const pos = [], nor = [], col = [], idx = [], s = 2 / N;
  const dirs = [[1, 0, 0, 0, 1, 0, 0, 0, 1], [-1, 0, 0, 0, 0, 1, 0, 1, 0], [0, 1, 0, 0, 0, 1, 1, 0, 0], [0, -1, 0, 1, 0, 0, 0, 0, 1], [0, 0, 1, 1, 0, 0, 0, 1, 0], [0, 0, -1, 0, 1, 0, 1, 0, 0]];
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) {
    if (!solid(x, y, z)) continue;
    for (const d of dirs) {
      if (solid(x + d[0], y + d[1], z + d[2])) continue;
      const b = pos.length / 3, c = [(x + 0.5) * s - 1 + d[0] * s / 2, (y + 0.5) * s - 1 + d[1] * s / 2, (z + 0.5) * s - 1 + d[2] * s / 2];
      const r = Math.max(Math.abs(c[0]), Math.abs(c[1]), Math.abs(c[2])), deep = Math.min(1, (1 - r) * 1.7);
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        for (let k = 0; k < 3; k++) pos.push(c[k] + (d[3 + k] * u + d[6 + k] * v) * s / 2);
        nor.push(d[0] * 127, d[1] * 127, d[2] * 127, 127 * (1 - 0.75 * deep));
        col.push(70 + 175 * deep, 34 + 96 * deep, 96 - 40 * deep, 200 * Math.max(0, deep - 0.25));
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  return { name: 'sponge', pos: new Float32Array(pos), nor: new Int8Array(nor), col: new Uint8Array(col), idx: new Uint32Array(idx), nv: pos.length / 3, radius: 1.75 };
}

// What everybody in Flatland turns out to be: a painted wooden block, two across.
function cube(r = 0.17) {
  const pos = [], nor = [], col = [], idx = [], K = 1 - r, U = [-1, -1 + r * 0.45, -K, -0.35, 0.35, K, 1 - r * 0.45, 1], n = U.length, cl = (v) => Math.max(-K, Math.min(K, v));
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
    const b = pos.length / 3;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const p = [0, 0, 0]; p[ax] = s; p[(ax + 1) % 3] = U[i]; p[(ax + 2) % 3] = U[j];
      const q = p.map(cl), d = p.map((v, k) => v - q[k]), l = Math.hypot(...d) || 1, e = Math.max(Math.abs(U[i]), Math.abs(U[j])), g = e > 0.8 ? 1 : 0, t = 0.86 + 0.14 * Math.sin(ax * 2.1 + s + i * 0.7) * Math.cos(j * 1.3);
      for (let k = 0; k < 3; k++) pos.push(q[k] + (d[k] / l) * r); nor.push(...d.map((v) => Math.round((v / l) * 127)), g ? 127 : 96);
      col.push(...(g ? [246, 226, 188] : [[74, 26, 96], [92, 30, 92], [60, 28, 104]][ax].map((v) => v * t)), g ? 26 : 0);
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const a = b + i * n + j, c = a + n; if (s > 0) idx.push(a, c, c + 1, a, c + 1, a + 1); else idx.push(a, c + 1, c, a, a + 1, c + 1); }
  }
  return { name: 'cube', pos: new Float32Array(pos), nor: new Int8Array(nor), col: new Uint8Array(col), idx: new Uint16Array(idx), nv: pos.length / 3, radius: 1.74 };
}

// A length of clipped hedge, one cell long.
function hedge() {
  const pos = [], nor = [], col = [], idx = [], L = 5.35, W = 0.78, H = 5.9, r = 0.45, U = [-1, -0.94, -0.6, -0.2, 0.2, 0.6, 0.94, 1], V = [-1, -0.45, 0.45, 1], Z = [-0.4, 0.4, 1.6, 3.2, 4.8, H - 0.45, H];
  const wob = (x, z) => 0.13 * Math.sin(x * 2.3 + z * 1.7) + 0.10 * Math.sin(x * 5.1 - z * 2.9), put = (x, y, z, n) => { const l = Math.hypot(...n) || 1; pos.push(x, y, z); nor.push(...n.map((v) => Math.round((v / l) * 127)), Math.round(127 * (0.5 + 0.5 * Math.min(1, z / 4)))); col.push(120 + 60 * wob(x + y, z), 128, 90, 0); return pos.length / 3 - 1; };
  const round_ = (z) => (z > H - 0.2 ? 0.80 : 1);
  const ring = Z.map((z) => { const k = round_(z), o = []; for (const u of U) o.push(put(u * L * (k > 0.9 ? 1 : 0.97), -(W + wob(u * L, z)) * k, z, [0, -1, k < 0.9 ? 1 : 0.1])); for (const u of U.slice().reverse()) o.push(put(u * L * (k > 0.9 ? 1 : 0.97), (W + wob(u * L + 3, z)) * k, z, [0, 1, k < 0.9 ? 1 : 0.1])); return o; }), n = ring[0].length; void r; void V;
  for (let i = 0; i < Z.length - 1; i++) for (let j = 0; j < n; j++) { const a = ring[i][j], b = ring[i][(j + 1) % n], c = ring[i + 1][j], d = ring[i + 1][(j + 1) % n]; idx.push(a, b, d, a, d, c); }
  const m = U.length, T = ring[Z.length - 1], B = ring[0]; for (let j = 0; j < m - 1; j++) { const k = n - 1 - j; idx.push(T[j], T[j + 1], T[k - 1], T[j], T[k - 1], T[k]); idx.push(B[j], B[k - 1], B[j + 1], B[j], B[k], B[k - 1]); }
  return { name: 'hedge', pos: new Float32Array(pos), nor: new Int8Array(nor), col: new Uint8Array(col), idx: new Uint16Array(idx), nv: pos.length / 3, radius: 8, h: 0 };
}

// A slab or a limb with any number of sides; the shader decides how many (see POLY in glsl.js).
// Here a corner is only (how far round, how far out, which end), with the facet it belongs to beside it.
function prism(N, rim = 255) {
  const pos = [], u = [], col = [], idx = [], put = (a, r, z, m, k, c) => { pos.push(a, r, z); u.push(m, k); col.push(c, 0, 0, 0); return pos.length / 3 - 1; };
  for (let j = 0; j < N; j++) {
    const a = j / N, b = (j + 1) / N, m = (j + 0.5) / N, q = [put(a, 1, 0, m, 0, rim), put(b, 1, 0, m, 0, rim), put(b, 1, 1, m, 0, rim), put(a, 1, 1, m, 0, rim)];
    idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    for (const [z, k] of [[1, 1], [0, -1]]) { const o = [put(a, 1, z, m, k, 255), put(b, 1, z, m, k, 255), put(b, 0.83, z, m, k, 255), put(a, 0.83, z, m, k, 255), put(b, 0.83, z, m, k, 0), put(a, 0.83, z, m, k, 0), put(0, 0, z, m, k, 40)], t = k > 0 ? [0, 2, 1, 0, 3, 2, 5, 6, 4] : [0, 1, 2, 0, 2, 3, 5, 4, 6]; for (const i of t) idx.push(o[i]); }
  }
  const nv = pos.length / 3;
  return { name: 'prism', pos: new Float32Array(pos), nor: new Int8Array(nv * 4).fill(127), col: new Uint8Array(col), idx: new Uint16Array(idx), aU: new Float32Array(u), nv, radius: 1.6 };
}

export const loadImage = (src) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; });

// The brush: three grey fields stacked in one picture, folded back into red, green and blue.
export async function loadBrush(src) {
  const im = await loadImage(src), n = im.width, c = document.createElement('canvas'); c.width = n; c.height = n * 3;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  const a = g.getImageData(0, 0, n, n * 3).data, o = new Uint8Array(n * n * 4), N = n * n;
  for (let i = 0; i < N; i++) { o[i * 4] = a[i * 4]; o[i * 4 + 1] = a[(N + i) * 4]; o[i * 4 + 2] = a[(2 * N + i) * 4]; o[i * 4 + 3] = 255; }
  return { data: o, n };
}

// Sixteen painted marks. Red is the shape, green is how light the paint lies.
// 0-3 broad leaves, 4-5 small leaves, 6-7 needles, 8-9 grass, 10 flower, 11 long dab, 12-13 splashes, 14 broad dab, 15 round dab
export function atlas() {
  const C = 256, c = document.createElement('canvas');
  c.width = c.height = C * 4;
  const g = c.getContext('2d'), r = rng(77);
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  const at = (k, fn) => { g.save(); g.beginPath(); g.rect((k % 4) * C + 2, (3 - (k >> 2)) * C + 2, C - 4, C - 4); g.clip(); g.translate((k % 4) * C + C / 2, (3 - (k >> 2)) * C + C / 2); fn(); g.restore(); };
  const tone = (t) => { g.fillStyle = g.strokeStyle = `rgb(255,${Math.round(255 * t)},0)`; };
  const leaf = (x, y, a, l, w, t) => { tone(t); g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.45, -w, l, 0); g.quadraticCurveTo(l * 0.45, w, 0, 0); g.fill(); g.restore(); };
  const blade = (x0, y0, x1, y1, bx, w, t) => { tone(t); g.beginPath(); g.moveTo(x0 - w, y0); g.quadraticCurveTo(x0 + bx - w * 0.4, (y0 + y1) / 2, x1, y1); g.quadraticCurveTo(x0 + bx + w, (y0 + y1) / 2, x0 + w, y0); g.fill(); };
  for (let k = 0; k < 4; k++) at(k, () => { for (let i = 0; i < 15; i++) { const a = r() * 6.28, d = 6 + r() * 58; leaf(Math.cos(a) * d - 14, Math.sin(a) * d, a + (r() - 0.5) * 1.6, 48 + r() * 34, 17 + r() * 12, 0.18 + 0.82 * Math.pow(i / 14, 1.2)); } });
  for (let k = 4; k < 6; k++) at(k, () => { for (let i = 0; i < 30; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 96; leaf(Math.cos(a) * d - 12, Math.sin(a) * d, r() * 6.28, 24 + r() * 16, 11 + r() * 7, 0.2 + 0.8 * r()); } });
  for (let k = 6; k < 8; k++) at(k, () => { for (let j = 0; j < 3; j++) { const ox = (j - 1) * 50 + (r() - 0.5) * 20; for (let i = 0; i < 26; i++) { const u = i / 25, y = -92 + u * 176, l = (30 + 34 * u) * (0.8 + 0.4 * r()); for (const s of [-1, 1]) leaf(ox + (r() - 0.5) * 8, y, s > 0 ? 0.75 + r() * 0.3 : Math.PI - 0.75 - r() * 0.3, l, 6.5, 0.2 + 0.75 * r() * (1 - u * 0.3)); } } });
  for (let k = 8; k < 10; k++) at(k, () => { for (let i = 0; i < 17; i++) { const x = (r() - 0.5) * 120; blade(x, 128, x + (r() - 0.5) * 130, 128 - 110 - r() * 130, (r() - 0.5) * 30, 6 + r() * 6, 0.15 + 0.85 * r()); } });
  at(10, () => { for (let i = 0; i < 5; i++) blade((i - 2) * 16, 128, (i - 2) * 34 + (r() - 0.5) * 16, -40 - r() * 40, 0, 4.5, 0.3); for (let j = 0; j < 5; j++) { const x = (j - 2) * 38 + (r() - 0.5) * 14, y = -56 - r() * 44; for (let i = 0; i < 7; i++) leaf(x, y, i * 0.9, 30, 14, 0.5 + 0.5 * r()); } });
  at(11, () => { for (let i = 0; i < 46; i++) { const t = i / 45 - 0.5, h = Math.sqrt(Math.max(0, 0.25 - t * t)) * 2; tone(0.35 + 0.65 * r()); g.lineWidth = 4 + r() * 5; g.beginPath(); g.moveTo(-104 * h * (0.8 + 0.3 * r()), t * 96); g.lineTo(108 * h * (0.65 + 0.5 * r()), t * 96 + (r() - 0.5) * 8); g.stroke(); } });
  for (let k = 12; k < 14; k++) at(k, () => { tone(0.75); g.beginPath(); for (let i = 0; i <= 60; i++) { const a = (i / 60) * 6.283, R = 46 + 16 * Math.sin(a * 5 + k) + 30 * Math.pow(Math.max(0, Math.sin(a * 9 + k * 2)), 6) + r() * 8; g.lineTo(Math.cos(a) * R, Math.sin(a) * R); } g.fill(); for (let i = 0; i < 20; i++) { const a = r() * 6.28, d = 62 + r() * 58, s = 3 + r() * 9; tone(0.4 + 0.6 * r()); g.beginPath(); g.ellipse(Math.cos(a) * d, Math.sin(a) * d, s * 1.7, s * 0.8, a, 0, 7); g.fill(); } for (let i = 0; i < 14; i++) { tone(0.4 + 0.6 * r()); g.beginPath(); g.ellipse((r() - 0.5) * 60, (r() - 0.5) * 60, 6 + r() * 16, 4 + r() * 6, r() * 3, 0, 7); g.fill(); } });
  at(14, () => { for (let i = 0; i < 60; i++) { const t = i / 59 - 0.5, h = Math.sqrt(Math.max(0, 0.25 - t * t)) * 2; tone(0.3 + 0.7 * r()); g.lineWidth = 5 + r() * 5; g.beginPath(); g.moveTo(-96 * h * (0.85 + 0.25 * r()), t * 184); g.quadraticCurveTo(0, t * 184 - 12, 98 * h * (0.75 + 0.35 * r()), t * 184); g.stroke(); } });
  at(15, () => { tone(0.9); g.beginPath(); g.arc(0, 0, 74, 0, 7); g.fill(); for (let i = 0; i < 26; i++) { tone(0.55 + 0.45 * r()); const a = r() * 6.28, d = r() * 54; g.beginPath(); g.ellipse(Math.cos(a) * d, Math.sin(a) * d, 8 + r() * 18, 5 + r() * 6, -0.5, 0, 7); g.fill(); } });
  return c;
}
