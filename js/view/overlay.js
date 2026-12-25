// Everything drawn with a pen over the picture: the dimension dial and its trace, labels,
// the history of the line, what an inhabitant of the page sees, the gun-sight.
import { clamp, lerp, smooth, TAU, W_MAX, qMat } from '../core.js';
import { RIM } from '../land.js';
import { pageView } from './painter.js';
import { lineCut } from '../slice.js';
import { odd } from './odd.js';

export const INK = [22, 20, 15], CREAM = [255, 249, 232], RED = [168, 38, 29], HOT = [255, 112, 84], GREY = [141, 137, 126];
export const mixc = (a, b, k) => [0, 1, 2].map((i) => Math.round(lerp(a[i], b[i], k)));
export const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
export const FONT = 'ETBook, "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';

export class Overlay {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d');
    this.trace = []; this.tT = 0; this.strip = document.createElement('canvas'); this.sg = this.strip.getContext('2d'); this.head = 0; this.carry = 0; this.tickY = 0;
    this.iv = []; this.k = 0; this.lockA = 0;
  }

  resize(W, H, dpr, safe = { t: 0, r: 0, b: 0, l: 0 }) {
    this.safe = safe;
    this.W = W; this.H = H; this.dpr = dpr; this.c.width = Math.round(W * dpr); this.c.height = Math.round(H * dpr);
    this.port = H > W; this.phone = Math.min(W, H) < 520;
    this.cols = Math.round(Math.max(120, W * 0.5 - (this.port ? 14 : 40)) * dpr);
    this.strip.width = this.cols; this.strip.height = this.c.height; this.head = 0; this.filled = 0;
    const p = this.phone;
    this.rail = { x: W - Math.max(safe.r, p ? 4 : 0) - (p ? 32 : 56), y0: this.port ? H * 0.60 : H * 0.78, y1: this.port ? H * 0.29 : H * 0.30, w: p ? 64 : 150 };
  }

  text(s, x, y, size, col, o = {}) {
    const g = this.g;
    g.font = `${o.italic ? 'italic ' : ''}${o.bold ? '600 ' : ''}${size}px ${FONT}`; g.textAlign = o.align || 'left'; g.textBaseline = o.base || 'alphabetic';
    if (this.k > 0.02 && !o.flat) { g.shadowColor = `rgba(20,14,24,${0.75 * this.k})`; g.shadowBlur = 7 * this.dpr; } 
    g.fillStyle = col; g.fillText(s, x, y); g.shadowBlur = 0;
  }

  draw(G, painter, fx, ui, dtr) {
    const g = this.g, W = this.W, H = this.H, tau = clamp(G.vd - 2, 0, 1), u = clamp(G.vd - 1, 0, 1), e = painter.e || 0;
    this.painter = painter; this.G = G; this.fx = fx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, W, H); g.lineJoin = 'round'; g.lineCap = 'butt';
    const k = (this.k = smooth(0.40, 0.66, tau)), fg = (this.fg = mixc(INK, CREAM, k)), red = (this.red = mixc(RED, HOT, k)), soft = (this.soft = mixc(GREY, [228, 222, 206], k));
    const own = G.law && G.law.strip;
    if (u < 0.6 && !own && G.point < 0.98 && !(G.law && G.law.hides && G.law.hides(G))) this.lineland(G, painter, fx, u, dtr, 1 - e);
    if (!G.quiet && (own || !(G.law && G.law.hides && G.law.hides(G)))) {
      if (u < 0.6 && !this.port) this.marey(G, painter, u, dtr, (1 - e) * smooth(3, 9, G.real)); else this.filled = 0;
      if (tau < 0.4 && e < 0.99 && !own) this.pageNotes(G, painter, u, tau, e);
      if (e > 0.01 && tau < 0.16) this.eye(G, painter, e * (1 - smooth(0.05, 0.16, tau)));
    } else this.filled = 0;
    if (G.quiet) return;
    if (G.law && G.law.phi > 0 && tau < 0.02) { this.dial(G, ui, dtr); return; }                  // nothing is where it says it is
    if (u > 0.6 && tau < 0.3) this.hidden(G, painter, u, tau, e);
    odd(G, 'over', this, painter, u, tau, dtr);
    if (G.point > 0.001) { if (!(G.law && G.law.kind === 'nought')) this.point(G, painter); else this.dial(G, ui, dtr); return; }
    this.pops(G, painter, fx, tau);
    this.offers(G, painter, ui, tau);
    this.edges(G, painter, u, tau, e);
    this.sight(G, painter, ui, tau, dtr);
    this.dial(G, ui, dtr);
    this.teach(G, painter, ui, dtr);
    if (ui.bars) this.bars(ui.bars());
  }

  // ================================================================ what to do with your thumbs, shown where they go
  // A stroke that shows the stroke: on a phone a ghost of the thumb, with keys a picture of the key.
  teach(G, painter, ui, dtr) {
    const k = G.teach; if (k !== this.tk) { this.tk = k; if (k) { this.ta = 0; this.tw = k; } } this.ta = clamp((this.ta || 0) + (k ? 1 : -2) * dtr * 3, 0, 1); if (this.ta < 0.01) return;
    const g = this.g, W = this.W, H = this.H, S = this.safe, w = this.tw, q = (G.bar * 2) % 1, A = this.ta, touch = ui.touch, red = this.red, up = w === 'up' || w === 'flick' ? -1 : 1; g.save(); g.globalAlpha = A;
    if (touch) {
      const left = w === 'down' || w === 'up' || w === 'side', x = left ? Math.max(66, W * 0.2) + S.l : W - S.r - Math.max(62, W * 0.17), y = H - S.b - (this.port ? Math.max(110, H * 0.17) : 86), r = 38, e = (t) => 1 - (1 - t) ** 3;
      const dot = (px, py, z, a) => { g.fillStyle = css(red, a); g.beginPath(); g.arc(px, py, z, 0, TAU); g.fill(); }, head = (px, py, dx, dy, z, a) => { g.fillStyle = css(red, a); g.beginPath(); g.moveTo(px + dx * z, py + dy * z); g.lineTo(px - dx * z * 0.5 - dy * z * 0.9, py - dy * z * 0.5 + dx * z * 0.9); g.lineTo(px - dx * z * 0.5 + dy * z * 0.9, py - dy * z * 0.5 - dx * z * 0.9); g.fill(); };
      g.lineWidth = 1.6;
      if (left) {
        const t = e(clamp(q / 0.45, 0, 1)) * (1 - smooth(0.8, 1, q)), dx = w === 'side' ? 1 : 0, dy = w === 'side' ? 0 : up; g.strokeStyle = css(red, 0.5); g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
        for (const z of [-1, 1]) head(x + dx * z * (r + 15), y + dy * z * (r + 15), dx * z, dy * z, 9, w === 'side' || z > 0 ? 0.55 + 0.45 * t : 0.18); const z = w === 'side' && G.bar * 2 % 2 >= 1 ? -1 : 1; dot(x + dx * z * t * 24, y + dy * t * 24, 17, 0.9);
      } else if (w === 'tap') { const t = clamp(q / 0.7, 0, 1); dot(x, y, 19 - 5 * (1 - smooth(0, 0.16, q)), 0.9); g.strokeStyle = css(red, 0.8 * (1 - t)); g.lineWidth = 2.4; g.beginPath(); g.arc(x, y, 19 + 34 * e(t), 0, TAU); g.stroke(); }
      else { const l = 104, t = e(clamp(q / 0.42, 0, 1)), a = 1 - smooth(0.6, 0.95, q), y0 = y + 34 * -up * -1, yy = y0 + up * l * t; const gr = g.createLinearGradient(0, y0, 0, yy); gr.addColorStop(0, css(red, 0)); gr.addColorStop(1, css(red, 0.75 * a)); g.strokeStyle = gr; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, yy); g.stroke(); dot(x, yy, 17, 0.9 * a); head(x, y0 + up * (l + 30), 0, up, 11, 0.4 + 0.6 * a); }
      if (this.k < 0.3) this.text({ down: 'left thumb', up: 'left thumb', side: 'left thumb', tap: 'tap', flick: 'flick up' }[w], x, y + (w === 'flick' ? 74 : r + 42), 15, css(red, 0.9), { align: 'center', italic: true, flat: true });
    } else {
      const s = painter.project(G.P.p[0], G.P.p[1], G.P.p[2], true) || [W / 2, H / 2], name = { down: 'S', up: 'W', side: 'D', tap: 'space', flick: '2' }[w], tw = name.length > 1 ? 76 : 38, x = s[0] - painter.band - 46 - tw / 2, y = s[1] + (w === 'down' ? 60 : w === 'up' ? -60 : 0), t = smooth(0, 0.1, q) * (1 - smooth(0.3, 0.5, q));
      g.strokeStyle = css(red, 0.9); g.lineWidth = 1.5; g.fillStyle = css([255, 255, 248], 0.95); g.beginPath(); g.roundRect(x - tw / 2, y - 19 + 3 * t, tw, 38, 6); g.fill(); g.stroke(); if (t < 0.9) { g.globalAlpha = A * (1 - t); g.beginPath(); g.moveTo(x - tw / 2 + 4, y + 23); g.lineTo(x + tw / 2 - 4, y + 23); g.stroke(); g.globalAlpha = A; } this.text(name, x, y + 7 + 3 * t, 20, css(red), { align: 'center', italic: true, flat: true });
    }
    g.restore();
  }

  // ================================================================ the dial, and the trace it writes
  dial(G, ui, dtr) {
    const bare = G.law && G.law.bare; this.shown = bare && G.real < 0.5 ? 0 : clamp((this.shown ?? 1) + (bare ? -1 : 1) * dtr * 1.6, 0, 1); if (this.shown <= 0) return; this.g.globalAlpha = this.shown; this.dial_(G, ui, dtr); this.g.globalAlpha = 1;
  }
  dial_(G, ui, dtr) {
    // the scale itself can grow a nought, or a five
    const S = (this.span ||= G.span.slice()), sk = Math.min(1, dtr * 1.6); S[0] += (G.span[0] - S[0]) * sk; S[1] += (G.span[1] - S[1]) * sk;
    const g = this.g, R = this.rail, y = (v) => lerp(R.y0, R.y1, (v - S[0]) / (S[1] - S[0])), fg = this.fg, red = this.red, soft = this.soft, x = R.x, sz = this.phone ? 15 : 18;
    this.tT += dtr; const span = 14;
    if (this.tT > 0.05) { this.tT = 0; this.trace.unshift([G.vd, G.tide]); if (this.trace.length > span * 20) this.trace.pop(); }
    // over the painting the axis is printed on a slip of paper, and the trace runs out of it
    const kp = Math.max(smooth(0.12, 0.45, clamp(G.vd - 2, 0, 1)), G.law && G.law.kind === 'nought' ? smooth(0, 0.3, G.point) : 0), ink = INK, r_ = RED, pad = this.phone ? 15 : 24, wd = this.phone ? 27 : 36;
    if (this.k > 0.02) { g.shadowColor = `rgba(20,14,24,${0.7 * this.k})`; g.shadowBlur = 5 * this.dpr; }
    for (const [i, col, w] of [[1, css(soft, 0.9), 1], [0, css(red, 0.95), 1.4]]) {
      g.beginPath(); g.moveTo(x - 9, y(i ? G.tide : G.vd));
      for (let j = 0; j < this.trace.length; j++) g.lineTo(x - 9 - ((j + this.tT * 20) / (span * 20)) * R.w, y(this.trace[j][i]));
      const gr = g.createLinearGradient(x - 9 - R.w, 0, x - 9, 0); gr.addColorStop(0, css(i ? soft : red, 0)); gr.addColorStop(0.35, col); gr.addColorStop(1, col);
      g.strokeStyle = gr; g.lineWidth = w; g.stroke();
    }
    g.shadowBlur = 0;
    if (kp > 0.01) { g.shadowColor = `rgba(30,20,30,${0.28 * kp})`; g.shadowBlur = 10 * this.dpr; g.fillStyle = `rgba(255,255,248,${0.93 * kp})`; g.fillRect(x - 13, R.y1 - pad, 13 + wd, R.y0 - R.y1 + pad * 2); g.shadowBlur = 0; }
    const T = (s, px, py, size, col, o = {}) => this.text(s, px, py, size, col, { ...o, flat: true });
    // a range frame: the axis is only drawn where you can go
    const [lo, hi] = G.reach;
    g.strokeStyle = css(ink, 0.9); g.lineWidth = 1; g.beginPath(); g.moveTo(x, y(lo)); g.lineTo(x, y(hi)); g.stroke();
    for (let d = Math.ceil(S[0] - 0.6); d <= Math.floor(S[1] + 0.6); d++) {
      const can = d >= lo && d <= hi, on = G.dim === d;
      g.strokeStyle = css(ink, can ? 0.9 : 0.3); g.beginPath(); g.moveTo(x, y(d)); g.lineTo(x + 5, y(d)); g.stroke();
      T(String(d), x + 11, y(d) + sz * 0.3, on ? sz * 1.25 : sz, css(on ? r_ : ink, can ? 1 : 0.32));
    }
    if (ui.markD) { const q = y(ui.markD), b = 0.6 + 0.4 * Math.sin(G.real * 5); g.strokeStyle = css(r_, b); g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - 26, q); g.lineTo(x + 8, q); g.stroke(); this.text(ui.markD.toFixed(2), x - 30, q + 5, sz, css(red), { align: 'right', italic: true }); }
    // the tide, a spring from it to you, and a ring that empties as you hold
    const ty = y(G.tide), vy = y(G.vd), pull = G.tide + G.pull, py = y(pull), off = Math.abs(vy - ty) > 3;
    g.fillStyle = css(GREY); g.beginPath(); g.arc(x, ty, 3.4, 0, TAU); g.fill();
    if (off) {
      const n = 9, low = G.tension < 0.3 && Math.sin(G.real * 22) > 0;
      g.strokeStyle = css(low ? ink : r_, 0.95); g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, ty);
      for (let i = 0; i <= n * 2; i++) g.lineTo(x + (i % 2 ? 4 : -4) * (i > 0 && i < n * 2 ? 1 : 0), lerp(ty, vy, i / (n * 2))); g.stroke();
      if (Math.abs(py - vy) > 4) { g.setLineDash([2, 3]); g.beginPath(); g.moveTo(x - 7, py); g.lineTo(x + 7, py); g.stroke(); g.setLineDash([]); }
    }
    g.fillStyle = css(r_); g.beginPath(); g.arc(x, vy, 4.4, 0, TAU); g.fill();
    if (hi > lo) { g.strokeStyle = css(r_, 0.25); g.lineWidth = 2.6; g.beginPath(); g.arc(x, vy, 9.5, 0, TAU); g.stroke(); g.strokeStyle = css(r_); g.beginPath(); g.arc(x, vy, 9.5, -Math.PI / 2, -Math.PI / 2 + TAU * G.tension); g.stroke(); }
    const between = Math.abs(G.vd - Math.round(G.vd)) > 0.04;
    if (between && Math.abs(G.vd - (ui.markD || 9)) > 0.12) this.text(G.vd.toFixed(2), x - 20, vy - 9, sz, css(red), { align: 'right' });
    if (G.snap > 0) this.text('the tide takes you back', x - 22, vy + 20, sz * 0.95, css(red, Math.min(1, G.snap * 2)), { italic: true, align: 'right' });
    // the fourth axis gets its own little ruler, once it is open
    const a = G.a[3];
    if (a > 0.05) {
      const cx = this.port ? W2(this) : this.W / 2, w = this.phone ? 78 : 120, yy = this.H - this.safe.b - (this.port ? 34 : 26), px = cx + (G.P.p[3] / W_MAX) * w;
      const m = this.phone ? 52 : 66; g.shadowColor = `rgba(30,20,30,${0.28 * a})`; g.shadowBlur = 10 * this.dpr; g.fillStyle = `rgba(255,255,248,${0.93 * a})`; g.fillRect(cx - w - m, yy - 19, (w + m) * 2, 33); g.shadowBlur = 0;
      g.strokeStyle = css(INK, 0.9 * a); g.lineWidth = 1; g.beginPath(); g.moveTo(cx - w, yy); g.lineTo(cx + w, yy); for (const t of [-1, 0, 1]) { g.moveTo(cx + t * w, yy); g.lineTo(cx + t * w, yy - 5); } g.stroke();
      g.fillStyle = css(RED, a); g.beginPath(); g.moveTo(px, yy - 2); g.lineTo(px - 5, yy - 11); g.lineTo(px + 5, yy - 11); g.fill(); g.shadowBlur = 0;
      T('winter', cx - w - 9, yy + 4, sz * 0.92, css(INK, a), { italic: true, align: 'right' }); T('autumn', cx + w + 9, yy + 4, sz * 0.92, css(INK, a), { italic: true });
      for (const f of G.foes) if (f.t > 0 && f.type !== 'gate' && Math.abs(f.p[3]) < 7) { const q = cx + (clamp(f.p[3], -6, 6) / W_MAX) * w; g.strokeStyle = css(INK, 0.7 * a); g.beginPath(); g.moveTo(q, yy + 2); g.lineTo(q, yy + 7); g.stroke(); }
    }
  }

  // ================================================================ what you cannot unsee
  // A body you have once seen whole you go on seeing whole. On the page the rest of it is dashed in, as a draughtsman
  // puts in what lies behind the cut.
  hidden(G, painter, u, tau, e) {
    const g = this.g, al = (1 - smooth(0.04, 0.26, tau)) * smooth(0.6, 1, u) * (1 - smooth(0, 0.4, e)); if (al < 0.02) return;
    const s1 = pageView(this.W, this.H).s, P = G.P.p, page = tau < 0.03, at = (x, y) => painter.project(x, y, P[2], page), M = (this._m ||= new Float32Array(9));
    // above the page the pen is whole, below it the pen lifts: z is measured from the cut
    const over = [], under = [], edge = (p, q) => { if (p[2] >= 0 && q[2] >= 0) { over.push([p, q]); return; } if (p[2] < 0 && q[2] < 0) { under.push([p, q]); return; } const t = p[2] / (p[2] - q[2]), m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 0]; (p[2] >= 0 ? over : under).push([p, m]); (p[2] >= 0 ? under : over).push([m, q]); };
    const line = (pts, shut) => { let on = false; for (const p of shut ? [...pts, pts[0]] : pts) { const s = at(p[0], p[1]); if (!s) { on = false; continue; } if (on) g.lineTo(s[0], s[1]); else g.moveTo(s[0], s[1]); on = true; } };
    g.lineWidth = 1; g.setLineDash([4.5, 3.5]); let last = null;
    for (const f of G.foes) {
      const k = (G.knows[f.type] || 0) * al * f.grow; if (f.dead || f.t < 0 || f.leaving || k < 0.05 || (!f.present && f.type !== 'bead')) { if (f.type !== 'bead') last = null; continue; }
      const [x, y] = f.p, r = f.R, z0 = f.p[2] - P[2]; qMat(f.q, M); const X = (a, b, c) => [x + M[0] * a + M[1] * b + M[2] * c, y + M[3] * a + M[4] * b + M[5] * c, z0 + M[6] * a + M[7] * b + M[8] * c]; over.length = under.length = 0;
      g.strokeStyle = css(mixc(INK, GREY, 0.35), 0.62 * k); g.beginPath();
      if (f.type === 'ring') { let a = X(0.82 * r, 0, 0); for (let i = 1; i <= 30; i++) { const b = X(0.82 * r * Math.cos((i * TAU) / 30), 0, 0.82 * r * Math.sin((i * TAU) / 30)); edge(a, b); a = b; } }
      else if (f.type === 'cube') { const a = r / 1.2, c = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => X(i & 1 ? a : -a, i & 2 ? a : -a, i & 4 ? a : -a)); for (const [i, j] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) edge(c[i], c[j]); }
      else if (f.type === 'shard') line([X(0, -1.5 * r, 0), X(0, 0.9 * r, 0)]);
      else if (f.type === 'bead') { if (last && Math.hypot(last[0] - x, last[1] - y) < 5) line([last, [x, y]]); last = [x, y]; }
      else if (f.type === 'poly' || f.type === 'knot' || f.type === 'limb' || f.type === 'heart' || f.type === 'gate') continue;
      else { const s = at(x, y); if (s) { const q = r * s1 * (f.type === 'keep' ? 0.98 : f.type === 'urchin' ? 1.25 : 1); g.moveTo(s[0] + q, s[1]); g.arc(s[0], s[1], q, 0, TAU); } }
      for (const e of under) line(e); g.stroke();
      if (over.length) { g.setLineDash([]); g.strokeStyle = css(mixc(INK, GREY, 0.2), 0.8 * k); g.beginPath(); for (const e of over) line(e); g.stroke(); g.setLineDash([4.5, 3.5]); }
    }
    g.setLineDash([]);
  }

  // ================================================================ labels on the page
  pageNotes(G, painter, u, tau, e) {
    const g = this.g, fg = this.fg, al = (1 - smooth(0.12, 0.4, tau)) * (1 - smooth(0, 0.5, e)), page = tau < 0.03, sz = this.phone ? 14 : 16, P = G.P.p, v = pageView(this.W, this.H);
    if (al < 0.02) return;
    const at = (x, y, h) => painter.project(x, y, page ? P[2] : h, page);
    // the quarters of the compass, outside the neat line, and how far across it is
    const open = smooth(0.8, 1, u) * (1 - smooth(0, 0.1, tau));
    if (open > 0.02) for (const [c, x, y] of [['N', 0, 1], ['E', 1, 0], ['S', 0, -1], ['W', -1, 0]]) { const s = at(x * (RIM + 5.4), y * (RIM + 5.4), P[2]); if (s) this.text(c, s[0], s[1] + 6, sz * 1.1, css(GREY, open * al), { align: 'center', italic: true }); }
    // what has just come into the slice, and from where
    const said = [];
    for (const n of G.notes) {
      const f = n.f; if (f.dead || !f.present || !f.wave || said.length > 2) continue;
      const s = at(f.p[0], f.p[1], f.p[2]); if (!s || s[1] < 60 || s[1] > this.H - 40 || said.some((q) => Math.abs(q[1] - s[1]) < 34 || q[0] === n.text)) continue; said.push([n.text, s[1]]);
      const a = al * smooth(0, 0.2, n.t) * (1 - smooth(1.7, 2.4, n.t)), r = f.R * v.s + 8, side = s[0] > this.W * 0.56 && u > 0.3 ? -1 : 1;
      g.strokeStyle = css(fg, 0.5 * a); g.lineWidth = 0.8; g.beginPath(); g.moveTo(s[0] + side * (r - 6), s[1]); g.lineTo(s[0] + side * (r + 12), s[1]); g.stroke();
      this.text(n.text, s[0] + side * (r + 16), s[1] + 5, sz, css(fg, a), { italic: true, align: side < 0 ? 'right' : 'left' });
    }
    // the edges of the slit while it is opening
    if (u > 0.004 && u < 0.995 && tau <= 0) {
      const cx = painter.lineX, w = painter.slitPx, a = smooth(0, 0.06, u) * al;
      g.strokeStyle = css(GREY, 0.8 * a); g.lineWidth = 0.8; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(cx + s * w, 0); g.lineTo(cx + s * w, this.H); } g.stroke();
    }
  }

  // ================================================================ Lineland
  // A line has no width. It is drawn out sideways until you can see it, as a printer pulls a proof of a rule, and whatever is on
  // it is a bar as long as the stretch it takes up. Red is you. Past your two neighbours the light goes: nobody on a line can see
  // beyond the next one along. And when the line opens into a page, each bar draws in to the outline it was a cut through.
  lineland(G, painter, fx, u, dtr, vis) {
    const al = vis * (1 - smooth(0.17, 0.36, u)) * (1 - smooth(0.02, 0.5, G.point)); if (al < 0.01) { this.room = null; return; }
    const g = this.g, P = G.P.p, F = G.F, s = pageView(this.W, this.H).s, w = painter.band, o = painter.project(P[0], P[1], P[2], true); if (!o) return;
    const cx = o[0], H = this.H, Y = (v) => o[1] - v * s, on = (p) => (p[0] - P[0]) * F[0] + (p[1] - P[1]) * F[1], m = smooth(0.015, 0.25, u), ext = H / s;
    // who is where
    const all = new Map(); let hi = ext, lo = -ext;
    for (const [part, f, t] of painter.runs || []) {
      if (part[0] === 'gyro' || !part.who) continue; const iv = lineCut(painter.bag, f, t, P[0], P[1], F, this.iv); if (!iv.length) continue;
      let q = all.get(part.who); if (!q) all.set(part.who, (q = { bars: [], core: [] })); for (let i = 0; i < iv.length; i += 2) (part[0] === 'nucleus' ? q.core : q.bars).push([iv[i], iv[i + 1]]);
    }
    for (const [f, q] of all) if (!['ring', 'keep', 'shell', 'mantle', 'shard', 'sponge'].includes(f.type)) { const z = on(f.p), x = (f.p[0] - P[0]) * G.R[0] + (f.p[1] - P[1]) * G.R[1], r = f.R * f.s * 0.94, h = Math.sqrt(Math.max(0.02, r * r - x * x)); q.bars = [[z - h, z + h]]; q.core = [[z - h * 0.42, z + h * 0.42]]; }
    const walls = (G.law && G.law.spans && G.law.spans(G)) || [];
    for (const [f, q] of all) if (!f.leaving && f.grow > 0.5) for (const [a, b] of q.bars.length ? q.bars : q.core) if (a + b > 0) hi = Math.min(hi, a); else lo = Math.max(lo, b);
    for (const [a, b] of walls) if (a + b > 0) hi = Math.min(hi, a); else lo = Math.max(lo, b);
    const R = (this.room ||= [hi, lo]), ease = (q, to, out) => q + (to - q) * (1 - Math.exp(-dtr * (out ? 11 : 60))); R[0] = ease(R[0], hi, hi > R[0]); R[1] = ease(R[1], lo, lo < R[1]);
    g.save(); if (this.win) { const [x0, y0, x1, y1] = this.win; g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip(); }
    g.globalAlpha = al;
    // the line is drawn from you outwards, the first time
    const grown = G.quiet ? 1 : smooth(0, 0.7, G.real), top = Math.max(0, o[1] - H * grown), bot = Math.min(H, o[1] + H * grown);
    g.fillStyle = '#e6e2d2'; g.fillRect(cx - w, top, w * 2, bot - top);
    const yh = Math.max(top, Y(R[0])), yl = Math.min(bot, Y(R[1])); g.fillStyle = '#fffff8'; g.fillRect(cx - w, yh, w * 2, Math.max(0, yl - yh));
    // the ground, which goes by as you move
    const here = P[0] * F[0] + P[1] * F[1]; for (let y = Math.ceil((here - ext) / 2) * 2; y < here + ext; y += 2) { const q = Y(y - here); if (q < top || q > bot) continue; const five = Math.round(y / 2) % 5 === 0; g.fillStyle = css(GREY, five ? 0.42 : 0.26); if (five) g.fillRect(cx - w, q, w * 2, 0.8); else { g.fillRect(cx - w, q, 7, 0.8); g.fillRect(cx + w - 7, q, 7, 0.8); } }
    // where something is about to throw itself
    for (const f of G.foes) if (f.warn > 0 && f.present && !f.dead) { const z = on(f.p), a = Math.min(z, 0), b = Math.max(z, 0), k = 1 - ((G.bar * 4) % 1); g.fillStyle = css([236, 150, 40], (0.20 + 0.34 * f.warn) * (0.55 + 0.45 * k)); g.fillRect(cx - w, Y(b), w * 2, (b - a) * s); const d = z > 0 ? -1 : 1, n = Math.abs(z), x = w * 0.62; g.strokeStyle = css(INK, 0.30 + 0.5 * f.warn); g.lineWidth = Math.max(2, 0.15 * s); g.lineJoin = 'miter'; g.beginPath(); for (let i = 0; i < n; i += 3.2) { const v = ((i + G.real * 15) % n) * d + z, y = Y(v); if (Math.abs(v) < 1.6) continue; g.moveTo(cx - x, y + 0.55 * s * d); g.lineTo(cx, y); g.lineTo(cx + x, y + 0.55 * s * d); } g.stroke(); }
    // your fire: smaller arrows, out of the large one
    for (const q of G.shots) { const z = on([q.x, q.y]), d = Math.sign(q.vx * F[0] + q.vy * F[1]) || 1, x = w * 0.46, k = 0.5 * s * d; if (Math.abs(z) > ext) continue; g.lineJoin = 'miter'; for (const [i, a] of [[0, 1], [1, 0.45], [2, 0.18]]) { const y = Y(z - d * i * 0.62); g.strokeStyle = css(RED, a); g.lineWidth = Math.max(2, 0.17 * s); g.beginPath(); g.moveTo(cx - x, y + k); g.lineTo(cx, y); g.lineTo(cx + x, y + k); g.stroke(); } }
    // them
    for (const [f, q] of all) {
      const z = on(f.p), L_ = q.bars.length ? q.bars : q.core, past = z > 0 ? Math.min(...L_.map((e) => e[0])) > R[0] + 0.25 : Math.max(...L_.map((e) => e[1])) < R[1] - 0.25, hot = Math.min(1, f.flash), lat = f.R * (f.type === 'shard' ? 0.42 : 1) * s, shake = f.warn > 0 ? Math.sin(G.real * 61 + f.id) * 2.4 * f.warn : 0;
      g.globalAlpha = al * f.grow * (past ? 0.4 : 1); const col = mixc(mixc(INK, [214, 208, 210], m), [150, 143, 128], hot * 0.6);
      for (const [a, b] of q.bars) { this.bar(cx + shake, Y(b), Y(a), w, lat, m); g.fillStyle = css(f.ping > 0.1 ? mixc(col, [150, 146, 134], f.ping) : col); g.fill(); if (m > 0.05) { g.strokeStyle = css(INK, m); g.lineWidth = 1.8; g.stroke(); } }
      for (const [a, b] of q.core) { const y = (Y(a) + Y(b)) / 2, h = Math.abs(Y(a) - Y(b)); if (m < 0.98) { g.fillStyle = css(CREAM, 1 - m); g.fillRect(cx - w * 0.66 + shake, y - Math.max(1.4, h * 0.13), w * 1.32, Math.max(2.8, h * 0.26)); } if (m > 0.02) { g.fillStyle = css(INK, m); g.beginPath(); g.arc(cx + shake, y, h / 2, 0, TAU); g.fill(); } }
    }
    g.globalAlpha = al;
    for (const [a, b, o2 = {}] of walls) { const y0 = Math.max(-20, Y(b)), y1 = Math.min(H + 20, Y(a)); g.fillStyle = css(mixc(INK, [214, 70, 40], o2.hot || 0)); g.fillRect(cx - w, y0, w * 2, y1 - y0); g.save(); g.beginPath(); g.rect(cx - w, y0, w * 2, y1 - y0); g.clip(); g.strokeStyle = css(CREAM, 0.26); g.lineWidth = 1.2; g.beginPath(); const e0 = a + b > 0 ? y1 : y0; for (let i = -2 * w; i < y1 - y0 + 2 * w; i += 9) { const y = a + b > 0 ? e0 - i : e0 + i; g.moveTo(cx - w, y); g.lineTo(cx + w, y - 2 * w); } g.stroke(); g.restore(); }
    // what they throw
    for (const b of G.bolts) { if (Math.abs((b.x - P[0]) * G.R[0] + (b.y - P[1]) * G.R[1]) > 1.2) continue; const z = on([b.x, b.y]), d = Math.sign(b.vx * F[0] + b.vy * F[1]) || 1, y = Y(z); g.fillStyle = css(INK, 0.14); g.fillRect(cx - w, Math.min(y, Y(z - d * 1.1)), w * 2, 1.1 * s); g.fillStyle = css(INK); g.fillRect(cx - w, y - 5, w * 2, 3); g.fillRect(cx - w, y + 2, w * 2, 3); }
    // what is left of the last one
    for (const q of fx.slivers) { const z = on(q.p) + q.at, k = 1 - q.t / q.life; g.fillStyle = css(q.tone ? RED : INK, k); g.fillRect(cx - w * (0.4 + 0.6 * k), Y(z) - (q.h * s * k) / 2, w * 2 * (0.4 + 0.6 * k), q.h * s * k); }
    // you
    const me = G.P; this.turn = (this.turn ?? 1) + ((me.fwd || Math.sign(Math.cos(me.head - G.psi)) || 1) - (this.turn ?? 1)) * (1 - Math.exp(-dtr * 26));
    if (me.alive && !(me.inv > 0 && me.dash <= 0 && Math.floor(G.real * 13) % 2 && !G.god)) {
      const k = this.turn * s, x = w * (1 - 0.12 * Math.max(0, me.dash / 0.42)), body = (z, a) => { const y = Y(z); g.globalAlpha = al * (1 - m) * a; g.fillStyle = css(RED); g.beginPath(); g.moveTo(cx - x, y + 0.95 * k); g.lineTo(cx - x, y - 0.1 * k); g.lineTo(cx, y - 1.15 * k); g.lineTo(cx + x, y - 0.1 * k); g.lineTo(cx + x, y + 0.95 * k); g.lineTo(cx, y + 0.35 * k); g.closePath(); g.fill(); };
      if (me.dash > 0) for (const i of [3, 2, 1]) body(-me.dashDir[1] * i * 1.7, 0.30 - i * 0.07); body(0, 1);
    }
    if (G.law && G.law.tags) for (const q of G.law.tags) { const z = q.f ? on(q.f.p) : 0; if (Math.abs(z) > ext) continue; const y = Y(z), a = smooth(0.1, 0.5, q.t) * (1 - smooth(q.secs - 0.5, q.secs, q.t)) * (q.f && this.port ? smooth(this.safe.t + 96, this.safe.t + 130, y) : 1), sz = this.phone ? 20 : 24, d = q.f ? 1 : -1; g.globalAlpha = al * a; g.strokeStyle = css(q.f ? INK : RED, 0.8); g.lineWidth = 1; g.beginPath(); g.moveTo(cx + d * (w + 5), y); g.lineTo(cx + d * (w + 20), y); g.stroke(); this.text(q.text, cx + d * (w + 25), y + sz * 0.3, sz, css(q.f ? INK : RED), { italic: true, align: d > 0 ? 'left' : 'right', flat: true }); }
    g.globalAlpha = al; if (fx.hurt > 0.02) { g.fillStyle = css(RED, 0.42 * fx.hurt); g.fillRect(cx - w, top, w * 2, bot - top); }
    g.strokeStyle = css(INK, 0.75 * (1 - m)); g.lineWidth = 1.2; g.beginPath(); for (const z of [-1, 1]) { g.moveTo(cx + z * w, top); g.lineTo(cx + z * w, bot); } g.stroke();
    g.restore();
  }
  // a bar the width of the line, or (m = 1) the round thing it was a cut through, or anything between
  bar(cx, y0, y1, w, lat, m) {
    const g = this.g, h = (y1 - y0) / 2, yc = (y0 + y1) / 2, r = Math.min(lat, Math.max(h, 1)); g.beginPath(); if (m < 0.01) { g.rect(cx - w, y0, w * 2, y1 - y0); return; }
    for (let i = 0; i <= 28; i++) { const a = (i / 28) * TAU, c = Math.cos(a), z = Math.sin(a), q = Math.max(Math.abs(c), Math.abs(z)), x = cx + lerp((c / q) * w, c * r, m), y = yc + h * lerp(z / q, z, m); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath();
  }

  // ================================================================ beside it, after E. J. Marey's train timetable: the line now, and beside it every place its contents have been
  marey(G, painter, u, dtr, vis) {
    const g = this.g, v = pageView(this.W, this.H), P = G.P.p, a = (1 - smooth(0.02, 0.5, u)) * vis, d = this.dpr, sp = this.port ? 34 : 62, H = this.c.height;
    const F = G.F, R = G.R, C = painter.centre(), cx = painter.lineX || this.W / 2, off = (P[0] - C[0]) * F[0] + (P[1] - C[1]) * F[1], yOf = (y) => (this.H / 2 - (y + off) * v.s) * d, al = (x, y) => (x - P[0]) * F[0] + (y - P[1]) * F[1], here = G.law && G.law.strip ? G.law.sg * G.law.s : P[0] * F[0] + P[1] * F[1], ext = this.H / v.s;      // places along the line are measured from you
    if (G.dtLast > 0 && painter.runs) {
      this.carry += dtr * sp * d; const n = Math.min(24, Math.floor(this.carry)); this.carry -= n;
      if (n > 0) {
        const q = this.sg, h0 = this.head;
        for (const x of h0 + n > this.cols ? [h0, h0 - this.cols] : [h0]) {
          q.clearRect(x, 0, n, H);
          // the ground slides by as you move, in tens, as it does on the line itself
          q.fillStyle = 'rgba(150,146,134,0.42)'; for (let y = Math.ceil((here - ext) / 10) * 10; y < here + ext; y += 10) q.fillRect(x, yOf(y - here), n, (y % 50 === 0 ? 1.6 : 0.8) * d);
          if (G.law && G.law.spans) { q.fillStyle = 'rgba(22,20,15,0.86)'; for (const [a, b] of G.law.spans(G)) { const y0 = Math.max(0, yOf(b)), y1 = Math.min(H, yOf(a)); if (y1 > y0) q.fillRect(x, y0, n, y1 - y0); } }
          const own = G.law && G.law.strip ? G.law.strip(G) : null;
          if (own) for (const [a, b, k] of own) { q.fillStyle = `rgba(22,20,15,${k})`; q.fillRect(x, yOf(b), n, Math.max(d, yOf(a) - yOf(b))); }
          else for (const [part, f, t] of painter.runs) {
            const iv = lineCut(painter.bag, f, t, P[0], P[1], F, this.iv), red = part[6] === 1, core = part[0] === 'nucleus'; if (part[0] === 'gyro') continue;
            q.fillStyle = red ? 'rgba(168,38,29,0.8)' : core ? 'rgba(22,20,15,0.92)' : 'rgba(22,20,15,0.42)';
            for (let i = 0; i < iv.length; i += 2) { const y0 = yOf(iv[i + 1]), y1 = yOf(iv[i]); if (red) q.fillRect(x, (y0 + y1) / 2 - 1.1 * d, n, 2.2 * d); else q.fillRect(x, y0, n, Math.max(d, y1 - y0)); }
          }
          if (own) { q.fillStyle = 'rgba(168,38,29,0.8)'; q.fillRect(x, yOf(0) - 1.1 * d, n, 2.2 * d); continue; }
          q.fillStyle = 'rgba(168,38,29,0.55)'; for (const s of G.shots) q.fillRect(x, yOf(al(s.x, s.y)) - 0.6 * d, n, 1.2 * d);
          q.fillStyle = 'rgba(22,20,15,0.95)'; for (const b of G.bolts) if (Math.abs((b.x - P[0]) * R[0] + (b.y - P[1]) * R[1]) < 1.2) q.fillRect(x, yOf(al(b.x, b.y)) - 1.4 * d, n, 2.8 * d);
        }
        this.head = (h0 + n) % this.cols; this.filled = Math.min(this.cols, (this.filled || 0) + n);
      }
    }
    if (a < 0.02) return;
    g.save(); g.globalAlpha = a; g.setTransform(1, 0, 0, 1, 0, 0);
    const right = Math.round((cx - painter.band - 1) * d), older = this.cols - this.head;
    g.drawImage(this.strip, 0, 0, Math.max(1, this.head), H, right - this.head, 0, Math.max(1, this.head), H);
    if (older > 0) g.drawImage(this.strip, this.head, 0, older, H, right - this.cols, 0, older, H);
    // it fades with age
    const gr = g.createLinearGradient(right - this.cols, 0, right, 0); gr.addColorStop(0, 'rgba(255,255,248,1)'); gr.addColorStop(0.5, 'rgba(255,255,248,0.5)'); gr.addColorStop(1, 'rgba(255,255,248,0)');
    g.globalAlpha = 1; g.fillStyle = gr; g.fillRect(right - this.cols - 1, 0, this.cols + 1, H);
    g.restore();
    if (G.point > 0) return;
    const sz = this.phone ? 13 : 15, yb = this.H - (this.port ? this.H * 0.30 : 22), A = a * smooth(2, 5, G.real);
    g.fillStyle = css([255, 255, 248], 0.85 * a);
    const cap = 'the line, now'; this.text(cap, cx + painter.band + 12, yb, sz, css(INK, 0.8 * A), { italic: true, flat: true });
    for (let s = 4; s * sp < this.cols / d - 30; s += 4) { const x = cx - painter.band - s * sp; g.strokeStyle = css(INK, 0.4 * A); g.beginPath(); g.moveTo(x, yb + 7); g.lineTo(x, yb + 12); g.stroke(); this.text(s === 4 ? '4 seconds ago' : String(s), x, yb, sz * 0.93, css(GREY, A), { align: 'center', flat: true, italic: s === 4 }); }
  }

  // ================================================================ what an inhabitant of the page sees: one line, brighter where it is nearer
  eye(G, painter, a) {
    const g = this.g, W = this.W, P = G.P.p, F = G.F, R = G.R, N = Math.min(420, Math.round(W / 3)), fov = 1.75, z = (this.zb ||= new Float32Array(512)).fill(1e9), id = (this.id ||= new Uint8Array(512)).fill(0), T = Math.tan(fov / 2);
    const put = (bag, f, t, tone) => {
      const A = bag.a;
      for (let i = f * 4; i < t * 4; i += 4) {
        const ax = A[i] - P[0], ay = A[i + 1] - P[1], bx = A[i + 2] - P[0], by = A[i + 3] - P[1], y0 = ax * F[0] + ay * F[1], y1 = bx * F[0] + by * F[1]; if (y0 < 0.7 || y1 < 0.7) continue;
        let c0 = ((ax * R[0] + ay * R[1]) / y0 / T * 0.5 + 0.5) * N, c1 = ((bx * R[0] + by * R[1]) / y1 / T * 0.5 + 0.5) * N, d0 = y0, d1 = y1;
        if (c0 > c1) { [c0, c1, d0, d1] = [c1, c0, d1, d0]; } if (c1 < 0 || c0 > N) continue;
        for (let c = Math.max(0, Math.floor(c0)), e = Math.min(N - 1, Math.ceil(c1)); c <= e; c++) { const d = lerp(d0, d1, clamp((c - c0) / Math.max(1e-3, c1 - c0), 0, 1)); if (d < z[c]) { z[c] = d; id[c] = tone; } }
      }
    };
    for (const sl of painter.slots) if (sl.s && sl.runs) for (const [li, f, t] of sl.runs) put(sl.segs, f, t, li === 0 ? 1 : 2);
    for (const [part, f, t] of painter.runs || []) if (part[6] !== 1) put(painter.bag, f, t, part[0] === 'nucleus' ? 4 : 3);
    // land that stands above the page, by marching
    for (let c = 0; c < N; c++) { const s = ((c / N) * 2 - 1) * T; for (let y = 2; y < Math.min(60, z[c]); y += 2.2) if (G.land.ground(P[0] + F[0] * y + R[0] * s * y, P[1] + F[1] * y + R[1] * s * y, P[3]) > P[2]) { z[c] = y; id[c] = 5; break; } }
    for (const b of G.bolts) { const bx = b.x - P[0], by = b.y - P[1], y = bx * F[0] + by * F[1]; if (Math.abs(b.h - P[2]) > 0.8 || y < 0.8) continue; const c = ((bx * R[0] + by * R[1]) / y / T * 0.5 + 0.5) * N, r = Math.max(0.7, (b.r / y / T) * 0.5 * N); for (let i = Math.max(0, Math.floor(c - r)); i <= Math.min(N - 1, c + r); i++) if (y < z[i]) { z[i] = y; id[i] = 6; } }
    const hh = this.port ? 30 : 34, y0 = this.H * lerp(0.5, this.port ? 0.365 : 0.36, 1 - smooth(0, 0.10, clamp(G.vd - 2, 0, 1))), cw = W / N, COL = [0, [120, 140, 84], [120, 88, 62], [96, 40, 104], [226, 110, 30], [120, 114, 100], [200, 26, 74]];
    g.globalAlpha = a; g.fillStyle = '#f3f1e6'; g.fillRect(0, y0 - hh, W, hh * 2);
    for (let c = 0; c < N; c++) if (id[c]) { const f = Math.exp(-z[c] / 34); g.fillStyle = css(mixc([243, 241, 230], COL[id[c]], Math.min(1, f * 1.25))); g.fillRect(c * cw, y0 - hh, cw + 0.6, hh * 2); }
    g.strokeStyle = css(INK, 0.7); g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, y0 - hh); g.lineTo(W, y0 - hh); g.moveTo(0, y0 + hh); g.lineTo(W, y0 + hh); g.stroke();
    g.strokeStyle = css(RED); g.lineWidth = 1.2; g.beginPath(); g.moveTo(W / 2, y0 + hh + 3); g.lineTo(W / 2, y0 + hh + 12); g.moveTo(W / 2, y0 - hh - 3); g.lineTo(W / 2, y0 - hh - 12); g.stroke();
    const sz = this.phone ? 14 : 16;
    this.text('What you see from inside the page: one line. Nearer is stronger.', this.port ? W / 2 : 40, y0 - hh - 14, sz, css(INK, 0.85), { italic: true, flat: true, align: this.port ? 'center' : 'left' });
    if (painter.inset) this.text('The same moment, from above', W / 2, painter.inset.y - 8, sz, css(INK, 0.7), { italic: true, flat: true, align: 'center' });
    g.globalAlpha = 1;
  }

  // ================================================================ in the picture
  pops(G, painter, fx, tau) {
    for (const q of fx.pops) { if (q.me) q.p = G.P.p.slice(); const s = G.law && G.law.spot ? G.law.spot(q.p) : painter.project(q.p[0], q.p[1], q.p[2], tau < 0.03); if (!s) continue; const a = 1 - smooth(q.life * 0.5, q.life, q.t), on = 1 - smooth(1.12, 1.4, G.vd); if (on > 0.5) { const z = q.text.length > 7 ? -1 : 1; this.text(q.text, painter.lineX + z * (painter.band + 9 + 10 * Math.min(1, q.t * 5)), s[1] + 6, q.big ? 24 : 18, css(q.tone ? this.red : this.fg, a), { align: z > 0 ? 'left' : 'right' }); continue; } this.text(q.text, s[0], s[1] - 10 - q.t * 18, q.big ? 24 : 16, css(q.tone ? this.red : this.fg, a), { align: 'center' }); }
  }

  offers(G, painter, ui, tau) {
    if (!ui.gates) return;
    const page = tau < 0.03, h = page ? G.P.p[2] : 0;
    for (const f of ui.gates) {
      if (f.dead || f.gone || f.leaving || f.t < 0.4) continue;
      const s = painter.project(f.p[0], f.p[1], h || f.p[2], page), t = painter.project(f.p[0], f.p[1], h || f.p[2] + f.R, page); if (!s || !t) continue;
      const r = page ? 40 : Math.abs(s[1] - t[1]), z = clamp(r * 0.36, 13, 26);
      const half = f.tool.name.length * z * 0.24 + 10; if (r > 24) this.text(f.tool.name, clamp(s[0], half, this.rail.x - 16 - half), s[1] + r * 1.1 + z, z, css(this.fg, smooth(24, 34, r) * f.grow), { align: 'center', italic: true });
    }
  }

  // what is off the picture, and which way it is: an arrowhead at the edge, larger the nearer
  edges(G, painter, u, tau, e) {
    if (u < 0.6 || G.point > 0 || (e > 0.5 && tau < 0.1)) return;
    const g = this.g, page = tau < 0.03, P = G.P.p, S = this.safe, l = S.l + 15, r = this.W - S.r - 15, t = S.t + 15, b = this.H - S.b - 15, list = [];
    for (const f of G.foes) {
      if (!f.present || f.dead || f.t < 0 || f.leaving || (f.type === 'bead' && !(f.R > 1.2)) || f.type === 'heart') continue;
      const s = painter.project(f.p[0], f.p[1], page ? P[2] : f.p[2], page); if (s && s[0] > l - 10 && s[0] < r + 10 && s[1] > t - 10 && s[1] < b + 10) continue;
      const x = f.p[0] - P[0], y = f.p[1] - P[1]; list.push([Math.hypot(x, y), Math.atan2(x * G.R[0] + y * G.R[1], x * G.F[0] + y * G.F[1]), f]);
    }
    list.sort((p, q) => p[0] - q[0]);
    const c = painter.project(P[0], P[1], P[2], page) || [this.W / 2, this.H / 2], cx = clamp(c[0], l + 20, r - 20), cy = clamp(c[1], t + 20, b - 20), taken = [];
    for (const [d, th, f] of list) {
      if (taken.length > 9) break; if (taken.some((q) => Math.abs(Math.atan2(Math.sin(q - th), Math.cos(q - th))) < 0.09)) continue; taken.push(th);
      const dx = Math.sin(th), dy = -Math.cos(th), k = Math.min(dx > 0 ? (r - cx) / dx : dx < 0 ? (l - cx) / dx : 1e9, dy > 0 ? (b - cy) / dy : dy < 0 ? (t - cy) / dy : 1e9), x = cx + dx * k, y = cy + dy * k, z = lerp(5.5, 11, smooth(42, 10, d)), hot = f.warn > 0 || f.charge > 0.2 || f.type === 'gate';
      if (this.k > 0.02) { g.shadowColor = `rgba(20,14,24,${0.8 * this.k})`; g.shadowBlur = 5 * this.dpr; }
      g.fillStyle = css(hot || d < 13 ? this.red : this.fg, lerp(0.45, 0.95, smooth(46, 14, d)) * f.grow); g.beginPath(); g.moveTo(x + dx * z, y + dy * z); g.lineTo(x - dx * z * 0.6 - dy * z * 0.72, y - dy * z * 0.6 + dx * z * 0.72); g.lineTo(x - dx * z * 0.6 + dy * z * 0.72, y - dy * z * 0.6 - dx * z * 0.72); g.fill(); g.shadowBlur = 0;
    }
  }

  sight(G, painter, ui, tau, dtr) {
    const g = this.g, red = this.red, f = G.lock, on = f && !f.dead && f.present && G.real - G.lockT < 0.2 && G.P.alive;
    this.lockA += ((on ? 1 : 0) - this.lockA) * Math.min(1, dtr * 12);
    if (on) { const s = painter.project(f.p[0], f.p[1], tau < 0.03 ? G.P.p[2] : f.p[2] + G.lift(f), tau < 0.03); if (s) this.lockP = s; }
    if (this.lockA > 0.05 && this.lockP && G.a[1] > 0.3 && !(this.painter.e > 0.3 && tau < 0.1)) {
      const [x, y] = this.lockP, r = 15 + 6 * (1 - this.lockA), w = f && G.walled(f);
      g.strokeStyle = css(w ? this.soft : red, 0.9 * this.lockA); g.lineWidth = 1.5; for (let i = 0; i < 4; i++) { const b = i * Math.PI / 2 + 0.785; g.beginPath(); g.arc(x, y, r, b - 0.32, b + 0.32); g.stroke(); }
      if (w) { g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); }
    }
    const m = ui.mouse;
    if (m && ui.aiming && !ui.touch && G.P.alive && G.a[1] > 0.2) {
      g.strokeStyle = css(this.fg, 0.9); g.lineWidth = 1.2; if (this.k > 0.02) { g.shadowColor = 'rgba(20,14,24,.8)'; g.shadowBlur = 4 * this.dpr; }
      g.beginPath(); g.arc(m.x, m.y, 9, 0, TAU); g.moveTo(m.x - 14, m.y); g.lineTo(m.x - 5, m.y); g.moveTo(m.x + 5, m.y); g.lineTo(m.x + 14, m.y); g.moveTo(m.x, m.y - 14); g.lineTo(m.x, m.y - 5); g.moveTo(m.x, m.y + 5); g.lineTo(m.x, m.y + 14); g.stroke(); g.shadowBlur = 0;
    }
  }

  point(G, painter) {
    const g = this.g, s = painter.project(G.P.p[0], G.P.p[1], G.P.p[2], true) || [this.W / 2, this.H * 0.8], k = G.point, h = lerp(this.H, 2.4, Math.pow(k, 0.45)), a = smooth(0, 0.08, k);
    g.fillStyle = `rgba(255,255,248,${a})`; g.fillRect(0, 0, this.W, Math.max(0, s[1] - h)); g.fillRect(0, s[1] + h, this.W, this.H); g.globalAlpha = smooth(0.75, 1, k); g.fillRect(s[0] - 40, s[1] - 40, 80, 80); g.fillStyle = css(RED); g.beginPath(); g.arc(s[0], s[1], 2.6, 0, TAU); g.fill(); g.globalAlpha = 1;
  }

  // how much is left of the big ones
  bars(list) {
    if (!list || !list.length) return;
    const ln = this.port ? 1 - smooth(1.05, 1.3, this.G.vd) : 0, g = this.g, n = list.length, w = this.port ? lerp(this.W - 164 - this.safe.l - this.safe.r, this.painter.lineX - this.painter.band - 34 - this.safe.l, ln) : Math.min(this.W * 0.36, 460), gap = 6, bw = (w - gap * (n - 1)) / n, x0 = this.port ? this.safe.l + lerp(22, 14, ln) : this.W / 2 - w / 2, y = this.safe.t + (this.port ? lerp(77, 236, ln) : 44), kp = smooth(0.12, 0.45, clamp(this.G.vd - 2, 0, 1));
    if (kp > 0.01) { g.shadowColor = `rgba(30,20,30,${0.28 * kp})`; g.shadowBlur = 10 * this.dpr; g.fillStyle = `rgba(255,255,248,${0.93 * kp})`; g.fillRect(x0 - 14, y - 29, w + 28, 40); g.shadowBlur = 0; }
    this.text(list.label || 'the Bulge', x0 + w / 2, y - 11, 16, css(INK), { align: 'center', italic: true, flat: true });
    list.forEach((f, i) => { const q = f.dead ? 0 : clamp(f.hp / f.hpMax, 0, 1), x = x0 + i * (bw + gap); g.strokeStyle = css(INK, 0.4); g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + bw, y); g.stroke(); g.strokeStyle = css(RED); g.lineWidth = 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + bw * q, y); g.stroke(); });
  }
}
const W2 = (o) => o.W / 2;
