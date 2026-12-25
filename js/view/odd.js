// How the strange laws are drawn. Each law (js/laws.js) has a name; here are its pictures: bodies in the painting,
// strokes and marks on the page, and whatever has to be drawn with a pen over both.
import { clamp, lerp, smooth, TAU, qAxis, qMul, qMat } from '../core.js';
import { slice } from '../slice.js';
import { models } from './assets.js';
import { posed } from '../laws.js';
import { css, mixc, INK } from './overlay.js';

const LAWS = {};
export function odd(G, what, ...rest) { const L = G.law && LAWS[G.law.kind]; if (L && L[what]) L[what](G.law, G, ...rest); }

// a rod from a to b
const _d = [0, 0, 0, 1];
export function rod(S, a, b, r0, r1, n, o = {}) {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.hypot(x, y, z) || 1e-3, w = 1 + z / l;
  if (w < 1e-3) { _d[0] = 1; _d[1] = _d[2] = _d[3] = 0; } else { const m = Math.hypot(-y / l, x / l, w); _d[0] = -y / l / m; _d[1] = x / l / m; _d[2] = 0; _d[3] = w / m; }
  S.add((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r0, r0, l * 1.03, _d, o.flash || 0, o.phase || 0, o.style ?? 1, o.glow || 0, false, [n, r1 / r0, 0, 0]);
}
const M = new Float32Array(9), EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

// ---------------------------------------------------------------- The Ranks
LAWS.ranks = {
  bodies(L, G, P) {
    const p = G.P.p, a = G.a[2], s = L.size, h = p[2] + L.H * 0.9;
    if (a > 0.02 && G.P.alive) {
      qMat(L.q, M); const c = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const x = i & 1 ? s : -s, y = i & 2 ? s : -s, z = i & 4 ? s : -s; return [p[0] + M[0] * x + M[1] * y + M[2] * z, p[1] + M[3] * x + M[4] * y + M[5] * z, h + M[6] * x + M[7] * y + M[8] * z]; });
      for (const [i, j] of EDGES) rod(P.body.twig, c[i], c[j], 0.075, 0.075, 12, { style: 0, glow: 0 });
    }
    // a Circle is a cube going round too fast to count
    const q = [0, 0, 0, 1];
    for (const f of G.foes) if (f.type === 'cube' && f.n > 24 && f.t >= 0 && f.grow > 0.1 && f.whirl > 0.4) for (let i = 1; i < 4; i++) { posed(f.tl, f.yw + i * 0.39, q); P.body.cube.add(f.p[0], f.p[1], f.p[2], f.R / 1.2, f.R / 1.2, f.R / 1.2, q, 1, 0, 0, 0.5 * f.whirl, true); }
  },
  ink(L, G, P, put, H) {
    if (!G.P.alive) return; const p = G.P.p, b = P.bag, f = b.n;
    slice(models.cube, p[0], p[1], p[2] + L.H, L.q, L.size, H, b); if (b.n > f) { put(2, b, f, b.n, 4.4, 1); }
  },
};

// ---------------------------------------------------------------- The Great Families
const limb = (L, b) => (b === b.tree.root ? 0.72 : 0.34) + 0.17 * Math.sqrt(Math.min(40, b.kids.length ? L.leaves(b) : 1));
LAWS.families = {
  bodies(L, G, P) {
    const a = G.a[2]; if (a < 0.004) return; const S = P.body.twig;
    for (const t of L.trees) for (const b of t.all) {
      const q = b.pts, z = b.dead ? Math.max(0, 1 - b.fade) : 1; if (z < 0.02) continue; const r = limb(L, b) * (0.3 + 0.7 * z), r2 = b.kids.length ? Math.max(...b.kids.map((k) => limb(L, k))) * (0.3 + 0.7 * z) : r * 0.8, o = { flash: b.dead ? 0.6 : t.ahead ? 0.22 : 0, style: 1, glow: 0 };
      const up = b.dead ? 5 * b.fade * b.fade : 0, end = !t.ahead && !b.over && b.foe && !b.dead ? [b.foe.g[0], b.foe.g[1], G.level] : null, n = Math.min(b.n, 12), m = q.length - 1 + (end ? 1 : 0);
      for (let i = 0; i < m; i++) { const A = q[i], B = q[i + 1] || end; if (Math.abs(A[2] - B[2]) + Math.abs(A[0] - B[0]) < 0.02) continue; const k0 = lerp(r, r2, i / m), k1 = lerp(r, r2, (i + 1) / m); rod(S, up ? [A[0], A[1], A[2] - up] : A, up ? [B[0], B[1], B[2] - up] : B, k0, k1, n, o); }
    }
    // the red thread is you
    const w = L.path; for (let i = 1; i < w.length; i++) if (w[i][2] > w[i - 1][2]) rod(S, w[i - 1], w[i], 0.13, 0.13, 100, { style: 0 });
    for (const f of L.knots) if (!f.dead && !f.gone && f.grow > 0.05) { const k = f.R * (0.9 + 0.12 * Math.sin(G.real * 6 + f.seed * 9)) * f.grow; P.body.nucleus.add(f.p[0], f.p[1], f.p[2], k, k, k, f.q, Math.min(1, f.flash), f.seed * 9, 2, 1); }
  },
  // where the sheet cuts the trees, as it sinks through them
  marks(L, G, P, mark, H) {
    if (G.a[2] < 0.004) return;
    for (const t of L.trees) if (!t.gone) for (const b of t.all) { const q = b.pts, r = limb(L, b); for (let i = 1; i < q.length; i++) { const A = q[i - 1], B = q[i]; if ((A[2] - H) * (B[2] - H) > 0) continue; const k = (H - A[2]) / (B[2] - A[2] || 1); mark(lerp(A[0], B[0], k), lerp(A[1], B[1], k), r * 1.05, 0, 10 + Math.min(16, b.n), 0, 1, 3); } }
  },
  // back on the page you see who is whose
  over(L, G, O, P, u, tau) {
    if (!L.known || tau > 0.3) return; const g = O.g, page = tau < 0.03, at = (p) => P.project(p[0], p[1], page ? G.P.p[2] : p[2], page), a = 1 - smooth(0.05, 0.3, tau);
    const hot = L.shock && (L.shock.t -= 1 / 60) > 0 ? L.shock.f.data && L.shock.f.data.tree : null; g.setLineDash([5, 3.5]);
    for (const t of L.trees) { if (t.gone) continue; g.strokeStyle = css(t === hot ? [168, 38, 29] : mixc(INK, [141, 137, 126], 0.3), (t === hot ? 0.95 : 0.6) * a); g.lineWidth = t === hot ? 1.8 : 1.1; g.beginPath();
      for (const b of t.all) { if (b.dead || (!b.kids.length && !(b.foe && b.foe.data === b && !b.foe.dead)) || !L.leaves(b)) continue; const live = b.foe && b.foe.data === b, S = b.pts[0], E = live ? b.foe.p : b.pts[b.pts.length - 1], s = at(S), e = at(E); if (s && e) { g.moveTo(s[0], s[1]); g.lineTo(e[0], e[1]); } }
      g.stroke(); }
    g.setLineDash([]);
  },
};
