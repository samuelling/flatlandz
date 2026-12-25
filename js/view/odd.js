// How the strange laws are drawn. Each law (js/laws.js) has a name; here are its pictures: bodies in the painting,
// strokes and marks on the page, and whatever has to be drawn with a pen over both.
import { clamp, lerp, smooth, TAU, qAxis, qMul, qMat } from '../core.js';
import { slice } from '../slice.js';
import { models } from './assets.js';
import { posed, place, along, CELL, HALF, WALL } from '../laws.js';
import { css, mixc, INK } from './overlay.js';
import { pageView } from './painter.js';
import { gon } from '../core.js';

const LAWS = {};
export function odd(G, what, ...rest) {
  const L = G.law && LAWS[G.law.kind]; if (!L || !L[what]) return;
  if (what === 'bodies') { const c = rest[0].cam.position, p = G.P.p; EYE[0] = c.x; EYE[1] = -c.z; EYE[2] = c.y; WAY[0] = p[0] - EYE[0]; WAY[1] = p[1] - EYE[1]; WAY[2] = p[2] - EYE[2]; WAY[3] = Math.max(1, WAY[0] ** 2 + WAY[1] ** 2 + WAY[2] ** 2); CLEAR.on = G.a[2] > 0.5; }
  L[what](G.law, G, ...rest);
}
// whatever would stand between your eye and your own craft thins out of the way, as the trees do
const EYE = [0, 0, 0], WAY = [0, 0, 1, 1], CLEAR = { on: false };
function thin(a, b, r) {
  if (!CLEAR.on) return 1; const x = (a[0] + b[0]) / 2 - EYE[0], y = (a[1] + b[1]) / 2 - EYE[1], z = (a[2] + b[2]) / 2 - EYE[2], t = clamp((x * WAY[0] + y * WAY[1] + z * WAY[2]) / WAY[3], 0, 0.9), d = Math.hypot(x - WAY[0] * t, y - WAY[1] * t, z - WAY[2] * t);
  return smooth(r * 1.1 + 0.5, r * 1.1 + 3.2, d);
}

// a rod from a to b
const _d = [0, 0, 0, 1];
export function rod(S, a, b, r0, r1, n, o = {}) {
  const k = thin(a, b, r0); if (k < 0.04) return; r0 *= k; r1 *= k;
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
    for (const f of L.knots) if (!f.dead && !f.gone && f.grow > 0.05) { const k = f.R * (0.9 + 0.12 * Math.sin(G.real * 6 + f.seed * 9)) * f.grow * lerp(0.3, 1, thin(f.p, f.p, f.R)); P.body.nucleus.add(f.p[0], f.p[1], f.p[2], k, k, k, f.q, Math.min(1, f.flash), f.seed * 9, 2, 1); }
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

// ---------------------------------------------------------------- Strangers
const _q = [0, 0, 0, 1], _r = [0, 0, 0, 1], _o = [0, 0, 0, 1], X = (a) => qAxis(1, 0, 0, a, _r);
LAWS.strangers = {
  bodies(L, G, P, add) {
    for (const B of L.herd) {
      const s = B.s, yaw = qAxis(0, 0, 1, -B.psi), up = B.at(0, 0, B.bob), T = P.body.twig, tone = L.known ? 1 : 0;
      const part = (m, p, q, hurt = 0) => add(m, p[0], p[1], p[2], q, s, 1, hurt > 0.3 ? 1 : 0, 1.3, hurt * 0.8, s * 3, 0.2); void tone;
      const flat = G.a[2] < 0.02, H = G.P.p[2];                      // the page only ever meets one length of a leg
      for (const g of B.legs) { if (flat ? H > g.knee[2] : G.a[2] > 0.5 || G.level < g.hip[2] - 0.7) part('ele_thigh', g.hip, qMul(yaw, X(g.t1)), g.hurt); if (!flat || H <= g.knee[2]) part('ele_shin', g.knee, qMul(yaw, X(g.t2)), g.hurt); }
      part('ele_body', up, yaw);
      const head = qMul(yaw, qMul(qAxis(0, 0, 1, -B.turn, _o), X(B.pitch))); part('ele_head', B.neck, head);
      const fl = 0.16 + 0.42 * Math.max(0, Math.sin(B.t * 1.25)) ** 2 + 0.5 * B.trunkUp;
      part('ele_earR', B.hp(1.5, 0.5, 1.5), qMul(head, qAxis(0, 0, 1, -fl, _q))); part('ele_earL', B.hp(-1.5, 0.5, 1.5), qMul(head, qAxis(0, 0, 1, fl, _q)));
      const tr = B.trunk; for (let i = 1; i < tr.length; i++) rod(T, tr[i - 1], tr[i], s * lerp(1.02, 0.42, (i - 1) / 9), s * lerp(1.02, 0.42, i / 9), 77, { style: 1 });
      const ta = B.tail; for (let i = 1; i < ta.length; i++) rod(T, ta[i - 1], ta[i], s * 0.2, s * (i === ta.length - 1 ? 0.34 : 0.17), 77, { style: 1 });
    }
  },
  marks(L, G, P, mark, H) {
    for (const B of L.herd) for (const [pts, a, b] of [[B.trunk, 1.02, 0.42], [B.tail, 0.2, 0.2]]) for (let i = 1; i < pts.length; i++) { const A = pts[i - 1], C = pts[i]; if ((A[2] - H) * (C[2] - H) > 0) continue; const k = (H - A[2]) / (C[2] - A[2] || 1); mark(lerp(A[0], C[0], k), lerp(A[1], C[1], k), B.s * lerp(a, b, (i - 1 + k) / 9) * 1.04, 0, 1, 0, 1, 4); }
  },
  // after that there is an elephant on every page
  over(L, G, O, P, u, tau) {
    if (!L.known || tau > 0.3 || u < 0.5) return;
    const g = O.g, page = tau < 0.03, al = (1 - smooth(0.05, 0.3, tau)) * L.known, H = G.P.p[2], line = (pts, w = 1.2, dash = [6, 4]) => { g.setLineDash(dash); g.lineWidth = w; g.beginPath(); let on = false; for (const p of pts) { const s = P.project(p[0], p[1], page ? H : p[2], page); if (!s) { on = false; continue; } if (on) g.lineTo(s[0], s[1]); else g.moveTo(s[0], s[1]); on = true; } g.stroke(); };
    for (const B of L.herd) {
      const ring = (fn, n = 28) => Array.from({ length: n + 1 }, (_, i) => fn((i / n) * TAU)); g.strokeStyle = css(mixc(INK, [141, 137, 126], 0.25), 0.78 * al);
      line(ring((a) => { const c = Math.cos(a), z = Math.sin(a); return B.at(3.75 * z * (1 - 0.13 * c), 0.4 + 6.6 * c, 11); }, 40));
      line(ring((a) => B.hp(2.1 * Math.sin(a), 1.7 + 2.9 * Math.cos(a), 1)));
      for (const e of [-1, 1]) { line(ring((a) => B.hp(e * (3.3 + 1.7 * Math.cos(a)), -0.9 + 1.9 * Math.sin(a) - 0.5 * Math.cos(a), 0.6), 18), 1); line([0, 1, 2, 3, 4, 5].map((i) => B.hp(e * (1 + 0.5 * Math.sin(i * 0.52)), 3 + 0.72 * i, -2)), 1.6, []); }
      line(B.trunk, 1.4); line(B.tail, 1);
      const c = P.project(...B.at(0, 0.6, 11).slice(0, 2), page ? H : 11, page); if (c && G.real - (L.at ||= G.real) < 9) { g.setLineDash([]); O.text(B.name, c[0], c[1] + 5, B.s > 0.7 ? 17 : 14, css(INK, 0.85 * al * (1 - smooth(7, 9, G.real - L.at))), { italic: true, align: 'center' }); }
    }
    g.setLineDash([]);
  },
};

// ---------------------------------------------------------------- The Thread
// Between the line and the page there is only how far it is folded. The strand is laid out from where you are, both ways,
// turning at every corner by a share k of a right angle: none of it on the line, all of it on the page.
LAWS.thread = {
  // the King, whole: a line with a front and a back, lying in the lanes of his own kingdom
  bodies(L, G, P) {
    const K = L.king, a = G.a[2]; if (!K || a < 0.01) return; const S = P.body.twig, n = 26, h = G.level, o = { style: 1, flash: Math.min(1, K.f.flash), glow: 0 }; let A = null;
    for (let i = 0; i <= n; i++) { const w = place(K.mid - K.dir * K.len * (0.5 - i / n)), k = i / n, r = 1.25 * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, 0.18 + k * 1.1))), B = [w[0], w[1], h + 0.25 * Math.sin(G.real * 5 - i * 0.7), r]; if (A) rod(S, A, B, A[3], r, 14, o); A = B; }
    const e = place(K.mid - (K.dir * K.len) / 2), q = [0, 0, 0, 1]; P.body.nucleus.add(e[0], e[1], h, 1.15, 1.15, 1.15, q, Math.min(1, K.f.flash), 3, 2, 1);
  },
  over(L, G, O, P, u, tau) {
    const K0 = L.king, pg = smooth(1.93, 1.99, G.vd) * (1 - smooth(0.05, 0.3, tau)); if (K0 && pg > 0.02) {
      const g = O.g, s1 = pageView(O.W, O.H).s, page = tau < 0.03, at = (s) => { const w = place(s); return P.project(w[0], w[1], G.level, page); }; g.save(); g.globalAlpha = pg; g.lineJoin = 'round';
      for (const [wd, col] of [[2.9, css(INK)], [2.45, css(K0.f.flash > 0.4 ? [200, 90, 70] : [196, 186, 192])]]) { g.strokeStyle = col; g.lineWidth = wd * s1; g.beginPath(); for (let i = 0; i <= 40; i++) { const p = at(K0.mid + K0.len * (i / 40 - 0.5)); if (!p) continue; if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } g.stroke(); }
      const n = at(K0.mid + (K0.dir * K0.len) / 2), t = at(K0.mid - (K0.dir * K0.len) / 2); if (n) { g.fillStyle = css(INK); g.beginPath(); g.arc(n[0], n[1], 1.7 * s1, 0, TAU); g.fill(); } if (t) { g.fillStyle = css([168, 38, 29]); g.beginPath(); g.arc(t[0], t[1], 1.1 * s1, 0, TAU); g.fill(); } g.restore();
    }
    const vis = 1 - smooth(1.93, 1.99, G.vd); L.spot = null; if (vis < 0.01 || G.point > 0.5) return;
    const g = O.g, k = L.k, S = L.S, sg = L.sg, s1 = pageView(O.W, O.H).s, C = P.project(G.P.p[0], G.P.p[1], G.P.p[2], true) || [O.W / 2, O.H / 2], cx = lerp(P.lineX || O.W / 2, C[0], smooth(0, 0.6, k)), cy = C[1], st = 0.75, reach = Math.min(S / 2 - 1, lerp(58, S / 2, smooth(0.1, 0.8, k))), N = Math.ceil(reach / st);
    const hd = (v) => place(L.s + sg * v)[2] + (sg < 0 ? Math.PI : 0), X = new Float32Array(2 * N + 1), Y = new Float32Array(2 * N + 1), H = new Float32Array(2 * N + 1), h0 = hd(0), t0 = Math.atan2(Math.sin(h0 - G.psi), Math.cos(h0 - G.psi)) * k; H[N] = t0;
    for (const z of [1, -1]) { let x = 0, y = 0, t = t0, p = h0; for (let i = 1; i <= N; i++) { const q = hd(z * i * st), d = Math.atan2(Math.sin(q - p), Math.cos(q - p)) * k, m = t + d / 2; x += z * st * Math.sin(m); y += z * st * Math.cos(m); t += d; p = q; X[N + z * i] = x; Y[N + z * i] = y; H[N + z * i] = t; } }
    const off = L.hop > 0 ? L.side * CELL * L.hop * L.hop : 0, at = (v, q = 0) => { const a = clamp(v / st + N, 0, 2 * N - 0.001), i = Math.floor(a), f = a - i, h = H[i]; q = q * sg + off * (1 - k); return [cx + (X[i] + (X[i + 1] - X[i]) * f + Math.cos(h) * q) * s1, cy - (Y[i] + (Y[i + 1] - Y[i]) * f - Math.sin(h) * q) * s1, h]; };
    const fade = (v) => lerp(1 - smooth(34, 56, Math.abs(v)), 1, smooth(0.35, 0.95, k)); g.save();
    L.spot = (p) => { const [s, q] = along(clamp(p[0], -HALF, HALF), clamp(p[1], -HALF, HALF)), v = L.u(s); if (Math.abs(v) > reach) return null; const o = at(v, q * k); return [o[0] + 24 * (1 - k), o[1]]; }; g.globalAlpha = vis; g.lineJoin = 'round';
    // the two hedges that keep everyone in his place; on the bare line there is nothing to be seen of them
    const w = CELL / 2 - 0.75, wall = smooth(0.02, 0.22, k) * 0.9 + 0.1 * L.known;
    for (const q of [-w, w]) { g.strokeStyle = css(INK, 0.85 * wall); g.lineWidth = 1.3; for (let a = -N; a < N; a += 24) { g.globalAlpha = vis * fade(a * st); g.beginPath(); for (let i = a; i <= Math.min(N, a + 24); i += 2) { const p = at(i * st, q); if (i === a) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]); } g.stroke(); } }
    if (wall > 0.3) { g.strokeStyle = css([110, 120, 84], 0.5 * wall); g.lineWidth = 1; g.globalAlpha = vis; g.beginPath(); for (let i = -N; i < N; i += 2) for (const q of [-1, 1]) { const a = at(i * st, q * w), b = at((i + 0.9) * st, q * (w + 0.72)); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } g.stroke(); }
    // the thread itself
    g.globalAlpha = vis; g.strokeStyle = css([168, 38, 29], lerp(0.10, 0.34, k)); g.lineWidth = 1; g.setLineDash([3, 5]); g.beginPath(); for (let i = -N; i <= N; i += 2) { const p = at(i * st); if (i === -N) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]); } g.stroke(); g.setLineDash([]);
    const body = (p, f, a, q = 0) => { const r = f.R * s1, rot = p[2] + (f.dirH !== undefined && f.dirOf < 0 ? Math.PI : 0), sq = lerp(0.42, 1, smooth(0, 0.3, k) + (q ? 1 : 0)); g.globalAlpha = vis * a; g.beginPath(); gon(f.n).forEach(([x, y], i) => { const X0 = x * r * sq, Y0 = y * r, c = Math.cos(rot), z = Math.sin(rot), px = p[0] + X0 * c + Y0 * z, py = p[1] + X0 * z - Y0 * c; if (i) g.lineTo(px, py); else g.moveTo(px, py); }); g.closePath(); g.fillStyle = f.flash > 0.4 ? css([168, 38, 29], 0.8) : css([222, 214, 218], 1); g.fill(); g.strokeStyle = css(INK, 0.95); g.lineWidth = 1.5; g.stroke(); g.fillStyle = css([60, 24, 20]); g.beginPath(); g.arc(p[0], p[1], r * 0.26, 0, TAU); g.fill(); };
    // what is on the other side of the hedge, once you know there is another side
    if (L.known && k < 0.5 && L.hop <= 0) {
      const a0 = (0.5 - k) * 0.95, seen = new Set(); for (let v = -44; v <= 44; v += CELL * 0.9) seen.add(place(L.s + sg * v)[3]);
      for (const c of seen) for (let e = 0; e < 4; e++) { if (!c.wall[e] || c[e] < 0) continue; for (const f of G.foes) { if (f.dead || f.ts === undefined || f.king || place(f.ts)[3].i !== c[e]) continue; const [s, q] = along(f.g[0], f.g[1], c), v = L.u(s); if (Math.abs(v) > 46 || Math.abs(q) > CELL * 1.5 || Math.abs(q) < CELL / 2) continue; body(at(v, q), f, a0, q); } }
      const K = L.king; if (K) { g.strokeStyle = css(INK, 0.35); g.lineWidth = 2.4 * s1 * 0.9; g.globalAlpha = vis * a0; for (const c of seen) for (let e = 0; e < 4; e++) { if (!c.wall[e] || c[e] < 0) continue; g.beginPath(); let on = false; for (let i = 0; i <= 4; i++) { const n = place(0) && c[e], M0 = CELLS(n), s = M0.s + (M0.len * i) / 4, inn = Math.abs(((s - K.mid + 1.5 * S) % S) - S / 2) < K.len / 2; const w0 = place(s), [z, q] = along(w0[0], w0[1], c), v = L.u(z); if (!inn || Math.abs(v) > 50 || Math.abs(q) > CELL * 1.6) { on = false; continue; } const p = at(v, q); if (on) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); on = true; } g.stroke(); } }
    }
    for (const f of G.foes) { if (f.dead || f.ts === undefined || f.grow < 0.05 || f.king) continue; const v = L.u(f.ts); if (Math.abs(v) > reach) continue; const a = fade(v) * f.grow; if (a < 0.03) continue; f.dirOf = Math.cos(f.dirH - place(f.ts)[2]) * sg; body(at(v, (f.lat || 0) * G.a[1]), f, a); }
    if (L.king) { const K = L.king, m = L.u(K.mid), h = K.len / 2, lo = Math.max(-reach, m - h), hi = Math.min(reach, m + h); if (hi > lo) { g.globalAlpha = vis; for (const [wd, col] of [[2.9, css(INK)], [2.45, css(K.f.flash > 0.4 ? [200, 90, 70] : [196, 186, 192])]]) { g.strokeStyle = col; g.lineWidth = wd * s1 * lerp(0.6, 1, k); g.lineCap = 'butt'; g.beginPath(); for (let v = lo; v <= hi; v += 1) { const p = at(v); if (v === lo) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]); } g.stroke(); }
      const nose = at(clamp(L.u(K.mid + K.dir * h), -reach, reach)), tail = at(clamp(L.u(K.mid - K.dir * h), -reach, reach)); g.fillStyle = css(INK); g.beginPath(); g.arc(nose[0], nose[1], 1.7 * s1, 0, TAU); g.fill(); g.fillStyle = css([168, 38, 29]); g.beginPath(); g.arc(tail[0], tail[1], 1.1 * s1, 0, TAU); g.fill(); } }
    g.globalAlpha = vis; g.strokeStyle = css([168, 38, 29]); g.lineWidth = 2; g.beginPath(); for (const s of G.shots) if (s.s !== undefined) { const v = L.u(s.s); if (Math.abs(v) > reach) continue; const a = at(v - 1), b = at(v + 1); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } g.stroke();
    // you
    if (G.P.alive && !(G.P.inv > 0 && Math.floor(G.real * 13) % 2 && G.P.dash <= 0 && L.hop <= 0 && !G.god)) { const p = [cx, cy], t = H[N] + (L.fwd === false ? Math.PI : 0), r = s1 * 1.5, pt = [[0, 1.25], [0.28, 0.2], [1.15, -0.5], [1.1, -0.72], [0.25, -0.42], [0.45, -1.1], [0, -0.8], [-0.45, -1.1], [-0.25, -0.42], [-1.1, -0.72], [-1.15, -0.5], [-0.28, 0.2]]; g.beginPath(); pt.forEach(([x, y], i) => { const X0 = x * r, Y0 = y * r, px = p[0] + X0 * Math.cos(t) + Y0 * Math.sin(t), py = p[1] + X0 * Math.sin(t) - Y0 * Math.cos(t); if (i) g.lineTo(px, py); else g.moveTo(px, py); }); g.closePath(); g.fillStyle = css([252, 230, 224]); g.fill(); g.strokeStyle = css([168, 38, 29]); g.lineWidth = 1.7; g.stroke(); g.beginPath(); g.arc(p[0], p[1], s1 * 2.1, 0, TAU); g.lineWidth = 1; g.stroke(); }
    g.restore();
  },
};
import { cellOf as CELLS } from '../laws.js';

// ---------------------------------------------------------------- Pointland
// The whole window is the one place there is. As it opens it draws in to a line.
const PAPER = [255, 255, 248], ROSE = [168, 38, 29];
LAWS.nought = {
  over(L, G, O, P) {
    const k = G.point; if (k < 0.002) return; const g = O.g, W = O.W, H = O.H, soft = O.calm ? 0.4 : 1, x = P.lineX || W / 2, w = lerp(5, W * 1.02, Math.pow(k, 0.8));
    let c = mixc(PAPER, INK, 0.9 * L.v * soft); c = mixc(c, ROSE, 0.86 * L.you * soft); c = mixc(c, [214, 96, 70], 0.5 * L.lit * (L.v > 0.3 ? 1 : 0.35)); L.dark = 1 - (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255;
    g.fillStyle = css(c, smooth(0, 0.25, k)); g.fillRect(x - w, 0, w * 2, H); const ink = L.dark > 0.45 ? PAPER : INK, sz = Math.min(W * 0.112, 58), a = smooth(0.7, 1, k), T = (s, y, size, al, o = {}) => O.text(s, W / 2, y, size, css(o.col || ink, al * a), { align: 'center', flat: true, ...o });
    if (L.title > 0) { const t = smooth(0, 0.5, L.title) * smooth(0, 0.6, L.t); T('Part II', H * 0.40, sz * 0.5, t); T('Other Worlds', H * 0.40 + sz * 1.1, sz * 1.12, t); for (const [i, s] of ['O brave new worlds,', 'that have such people in them!'].entries()) T(s, H * 0.40 + sz * (2.1 + i * 0.52), sz * 0.4, 0.85 * t, { italic: true }); return; }
    // what he takes for his own thoughts, one word to a blow
    const line = (ws, y0, al) => ws.forEach((s, i) => T(s, y0 + i * sz * 1.12, sz, al * (i === ws.length - 1 && al === 1 ? 1 : 0.86), { italic: true })); const y0 = H * 0.42;
    if (L.said.length) line(L.said, y0, 1);
    if (L.best && L.best.t < 0.5) T(String(L.best.pts), H * 0.8 - L.best.t * 26, L.best.q > 2 ? 26 : 18, 1 - L.best.t * 2);
  },
};

// ---------------------------------------------------------------- The One
LAWS.one = {
  bodies(L, G, P) {
    const a = G.a[2]; if (a < 0.004) return; const S = P.body.twig, q = L.pts, beat = (G.bar * 4) % 1, hot = L.list.length ? Math.min(1, L.list[0].f.flash) : 0;
    for (let i = 1; i < q.length; i++) { const A = q[i - 1], B = q[i], z = A[2] - G.level; if (Math.abs(z) > 46) continue; const run = ((i / 9 - G.bar * 4) % 1 + 1) % 1, r = 0.72 + 0.34 * Math.exp(-9 * run); rod(S, A, B, r, r, B[2] > A[2] ? 60 : 54, { style: 1, flash: hot * 0.7, glow: 0 }); } void beat;
  },
  marks(L, G, P, mark, H) {
    for (const q of L.list) { const f = q.f; if (!f.present || !f.fire) continue; if (f.fire.kind === 'in' && f.charge > 0) for (let i = 0; i < f.fire.n; i++) { const g = (i / f.fire.n) * TAU + f.seed * 6; mark(f.p[0] + Math.cos(g) * f.fire.r0, f.p[1] + Math.sin(g) * f.fire.r0, 0.45 * f.charge, 0, 1, 0, f.charge, 2); } }
    if (G.a[2] > 0.004 && G.a[2] < 0.6) for (let i = 1; i < L.pts.length; i++) { const A = L.pts[i - 1], B = L.pts[i]; if ((A[2] - H) * (B[2] - H) > 0) continue; const k = (H - A[2]) / (B[2] - A[2] || 1); mark(lerp(A[0], B[0], k), lerp(A[1], B[1], k), 1, 0, 26, 0, 1, 3); }
  },
  over(L, G, O, P, u, tau) {
    const g = O.g, page = tau < 0.03, k = 1 - smooth(0.1, 0.5, tau), s1 = pageView(O.W, O.H).s, at = (p) => P.project(p[0], p[1], page ? G.P.p[2] : p[2], page);
    // once you have seen it there is no not seeing it: solid above the page, dashed below
    if (L.known && k > 0.02 && u > 0.5) for (const above of [0, 1]) { g.setLineDash(above ? [] : [4.5, 3.5]); g.strokeStyle = css(above ? mixc(INK, [141, 137, 126], 0.2) : mixc(INK, [141, 137, 126], 0.5), 0.75 * k); g.lineWidth = above ? 1.3 : 1; g.beginPath(); for (let i = 1; i < L.pts.length; i++) { const A = L.pts[i - 1], B = L.pts[i]; if ((A[2] + B[2] > 2 * G.level ? 1 : 0) !== above || Math.abs(A[2] - G.level) > 40) continue; const a = at(A), b = at(B); if (a && b) { g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } } g.stroke(); g.setLineDash([]); }
    // how many sides he has left
    let f = null, bs = 1e9; for (const q of L.list) if (q.f.present) { const d = q.f.d + (q.f === L.tag ? -6 : 0); if (d < bs) { bs = d; f = q.f; } } if (!f || G.point > 0.3) return; L.tag = f; const s = page ? at(f.p) : P.project(f.p[0], f.p[1], f.p[2] + 0.5, false); if (!s) return;
    const n = Math.ceil(L.sides), off = f.R * s1 * (page ? 1 : 0.5) + 14, left = s[0] + off > O.W - (O.port ? 150 : 170); if (s[0] < -20 || s[0] > O.W + 20 || s[1] < 60) return; O.text(n + (n === 1 ? ' side' : ' sides'), s[0] + (left ? -off : off), s[1] + 5, O.phone ? 17 : 19, css(O.fg), { italic: true, align: left ? 'right' : 'left' });
  },
};

// ---------------------------------------------------------------- It Did Not Happen
LAWS.undone = {
  bodies(L, G, P, add) {
    const a = G.a[2], p = G.P.p;
    if (L.mode === 'back' && L.T > 0 && G.vd > 1.2) { const g = L.meAt(L.T); add('craft', g[0], g[1], p[2] - 0.02 * a, [0, 0, Math.sin(-g[2] / 2), Math.cos(-g[2] / 2)], 1, 0, L.here ? 1 : 2, 1, 0, 0, 0.5); }
    if (a < 0.004 || L.mode === 'rec') return; const S = P.body.twig, top = L.T + 0.05, z = (t) => L.zAt(t);
    for (const t of L.tracks) {
      if (t.fade >= 1 || (L.mode === 'back' && t.cut)) continue; const n = t.s.length / 3, r = 0.13 + 0.045 * Math.min(t.n, 8), o = { style: 1, flash: t.cut ? 1 - t.fade : 0 }, k = 1 - t.fade; let A = null;
      for (let i = 0; i < n + 3; i += 4) { const j = Math.min(i, n - 1), T = Math.min((t.i0 + j) * SAMPLE_, t.e); if (T > top) break; const B = [t.s[j * 3], t.s[j * 3 + 1], z(T) - 7 * t.fade * t.fade]; if (A && (Math.abs(A[2] - B[2]) > 0.01)) rod(S, A, B, r * k, r * k, t.n, o); A = B; if (j === n - 1) break; }
    }
    const M = L.me, m = M.length / 3; let A = null; for (let i = 0; i < m; i += 3) { const T = i * SAMPLE_; if (T > top) break; const B = [M[i * 3], M[i * 3 + 1], z(T)]; if (A) rod(S, A, B, 0.17, 0.17, 100, { style: 0 }); A = B; }
    L.rounds.slice(-170).forEach((b) => { if (b.t > top || b.e - b.t < 0.2) return; const e = Math.min(b.e, top); rod(S, [b.x, b.y, z(b.t)], [b.x + b.vx * (e - b.t), b.y + b.vy * (e - b.t), z(e)], 0.05, 0.05, 54, { style: 0 }); });
    L.mine.forEach((s, i) => { if (i % 2 || s.t > top || s.e - s.t < 0.05) return; const e = Math.min(s.e, top); rod(S, [s.x, s.y, z(s.t)], [s.x + s.vx * (e - s.t), s.y + s.vy * (e - s.t), z(e)], 0.032, 0.032, 60, { style: 0, glow: 1 }); });
    const b = L.ball; if (b && b.t < top) P.body.nucleus.add(b.x, b.y, z(b.t), b.R, b.R, b.R, [0, 0, 0, 1], 0, 3, 1, 0.6);
    for (const f of L.knots) if (!f.dead && !f.gone && f.t > 0 && f.grow > 0.05) { const k = f.R * (0.92 + 0.14 * Math.sin(G.real * 6 + f.seed * 9)) * f.grow * lerp(0.3, 1, thin(f.p, f.p, f.R)); P.body.nucleus.add(f.p[0], f.p[1], f.p[2], k, k, k, f.q, Math.min(1, f.flash), f.seed * 9, 2, 1); }
  },
  marks(L, G, P, mark, H) {
    if (L.mode !== 'back' || G.a[2] > 0.5) return; const T = L.T;
    for (const s of L.mine) if (!s.home && T <= s.e && T > s.t) { const k = T - s.t; mark(s.x + s.vx * k, s.y + s.vy * k, 0.95, -Math.atan2(-s.vx, -s.vy), 4, 1, 0.95, 3); }
    for (const w of L.wounds) if (!w.done && w.t < T && T - w.t < 4) { const k = (T - w.t) / 4; mark(w.p[0], w.p[1], 1.4 + 5 * k, 0, 1, 1, 1 - k * 0.6, 8); mark(w.p[0], w.p[1], 0.8, 0, 3, 1, 1 - k, 5); }
  },
  // Having seen all of it at once, you know where every one of them is going to have been
  over(L, G, O, P, u, tau) {
    if (L.mode !== 'back' || tau > 0.3 || u < 0.5) return; const g = O.g, page = tau < 0.03, k = 1 - smooth(0.05, 0.3, tau), at = (x, y) => P.project(x, y, page ? G.P.p[2] : G.level, page), T = L.T; g.setLineDash([4, 4]); g.lineWidth = 1; g.strokeStyle = css(mixc(INK, [141, 137, 126], 0.35), 0.6 * k); g.beginPath();
    for (const t of L.tracks) { if (!t.body || t.done) continue; for (let i = 0; i <= 5; i++) { const s = T - i * 0.3; if (s < t.a) break; const q = L.on(t, s), a = at(q[0], q[1]); if (!a) break; if (i) g.lineTo(a[0], a[1]); else g.moveTo(a[0], a[1]); } } g.stroke();
    g.strokeStyle = css([168, 38, 29], 0.75 * k); g.lineWidth = 1.4; g.beginPath(); for (let i = 0; i <= 16; i++) { const s = T - i * 0.2; if (s < 0) break; const q = L.meAt(s), a = at(q[0], q[1]); if (!a) break; if (i) g.lineTo(a[0], a[1]); else g.moveTo(a[0], a[1]); } g.stroke(); g.setLineDash([]);
  },
};
const SAMPLE_ = 0.1;

// ---------------------------------------------------------------- Inside Out
LAWS.cage = {
  bodies(L, G, P) {
    const a = G.a[2], q = L.pal, h = G.P.p[2], t = [0, 0, Math.sin(-q.a / 2), Math.cos(-q.a / 2)]; P.body.prism.add(q.p[0], q.p[1], h, 1.15, 1.15, 0.6, t, 0, 0, 0, 0.35, false, [4, 1, 0, 0]);
    if (a < 0.004 || (!L.on && L.fade <= 0 && L.known)) return; const S = P.body.twig, n = 30, top = G.level + 2.4, k = L.on ? 1 : L.known ? L.fade : 1; let A = null;
    for (let i = 0; i <= n * 2; i++) { const g = (i / n / 2) * TAU, x = L.c[0] + Math.cos(g) * L.r, y = L.c[1] + Math.sin(g) * L.r, z = Math.max(0, G.land.ground(x, y, G.P.p[3])); if (i < n * 2 && i % 2 === 0) rod(S, [x, y, z - 0.5], [x, y, top * k], 0.17, 0.17, 54, { style: 1 }); const B = [x, y, top * k]; if (A) { rod(S, A, B, 0.2, 0.2, 54, { style: 1 }); rod(S, [A[0], A[1], A[2] - 2.2], [B[0], B[1], B[2] - 2.2], 0.12, 0.12, 54, { style: 1 }); } A = B; }
  },
  ink(L, G, P, put, H) {
    const b = P.bag, q = L.pal, c = Math.cos(q.a), s = Math.sin(q.a); let f = b.n; void H;
    const sq = gon(4).map(([x, y]) => [q.p[0] + 1.15 * (x * c + y * s), q.p[1] + 1.15 * (-x * s + y * c)]); for (let i = 3; i >= 0; i--) b.push(sq[(i + 1) % 4][0], sq[(i + 1) % 4][1], sq[i][0], sq[i][1]); put(2, b, f, b.n, 3.4, 1);
    if (!L.on || G.a[2] > 0.5) return; f = b.n; const n = 96; for (const r of [L.r, L.r + 0.42]) for (let i = 0; i < n; i++) { const g = (i / n) * TAU, e = ((i + 1) / n) * TAU; b.push(L.c[0] + Math.cos(g) * r, L.c[1] + Math.sin(g) * r, L.c[0] + Math.cos(e) * r, L.c[1] + Math.sin(e) * r); } put(1, b, f, b.n, 1.5, 0);
    f = b.n; for (let i = 0; i < 30; i++) { const g = (i / 30) * TAU, x = Math.cos(g), y = Math.sin(g); b.push(L.c[0] + x * (L.r - 0.12), L.c[1] + y * (L.r - 0.12), L.c[0] + x * (L.r + 0.54), L.c[1] + y * (L.r + 0.54)); } put(1, b, f, b.n, 3.4, 0);
  },
  over(L, G, O, P, u, tau) {
    if (tau > 0.03 || u < 0.9) return; const g = O.g, s = P.project(L.c[0], L.c[1], G.P.p[2], true); if (!s) return;
    // how many of them there would be, if it were the other way out
    if (L.known && L.on && L.shut >= 1) { const n = L.out(G), s1 = pageView(O.W, O.H).s; if (n > 0) { O.text(String(n), s[0], s[1] - (WALL + 1.6) * s1, Math.min(58, 20 + n * 0.8), css(n > 12 ? [168, 38, 29] : [141, 137, 126]), { align: 'center' }); O.text('outside', s[0], s[1] - (WALL + 1.6) * s1 + 17, 15, css([141, 137, 126]), { align: 'center', italic: true }); } }
    void g;
  },
};

// ---------------------------------------------------------------- The Old Order
LAWS.old = {
  // what he was and what he will be, once you know that he is all of them
  bodies(L, G, P) {
    if (!L.known || G.a[2] < 0.5) return; const B = P.body.glome; if (!B.gg) return;
    for (const f of G.foes) { if (f.type !== 'glome' || f.dead || f.t < 0 || f.grow < 0.5) continue; const g = 0.30 * f.grow, y = f.R0 * 0.44, o = f.R0 * 1.02; if (f.stage >= 0) B.add(f.p[0], f.p[1], f.p[2], y, y, y, f.q, -1, f.seed * 10, 0, g, true); if (f.stage < 0) B.add(f.p[0], f.p[1], f.p[2], o, o, o, f.q, 1, f.seed * 10, 0, g * 0.7, true); }
  },
  over(L, G, O, P, u, tau) {
    const f = L.king; if (!f || f.dead || f.t < 0) return; const page = tau < 0.03, s = P.project(f.p[0], f.p[1], page ? G.P.p[2] : f.p[2] + f.R + 0.9, page); if (!s || s[1] < 40) return; const a = f.age, t = a < -0.66 ? 'a boy' : a < -0.36 ? 'the heir' : a < 0.36 ? 'the King' : a < 0.66 ? 'an old man' : 'a very old man'; O.text(t, s[0], s[1] - (page ? f.R * pageView(O.W, O.H).s + 6 : 4), O.phone ? 17 : 20, css(O.fg), { italic: true, align: 'center' });
  },
};
