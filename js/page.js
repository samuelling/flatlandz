// Lineland and Flatland, drawn as figures on a page.
// Nothing here is a sprite. Every outline is a live cut through the same Blender
// mesh the painted view renders: a plane at the player's height gives the 2D figure,
// and a line through the player gives the 1D one.
import { clamp, lerp, smooth, TAU } from './util.js';
import { models } from './assets.js';
import { sliceMesh, cutLoops, loopsBounds } from './slice.js';
import { ground, propsNear, propScale, ARENA } from './terrain.js';
import { entScale, TYPES } from './world.js';

const INK = '#16140f', GREY = '#8d897e', FAINT = '#c9c5b8', RED = '#a8261d', PAPER = '#fffff8';
const F = (px, style = '') => `${style} ${px}px ETBook, "Palatino Linotype", Palatino, Georgia, serif`;

export const pageScale = (W, H) => clamp(Math.min(W, H) / 22, 13, 36);

export class Page {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.W = 1; this.H = 1; this.dpr = 1;
    this.retina = { fore: [], aft: [] };
    this.loops = []; this.iv = []; this.bb = [0, 0, 0, 0];
    this.near = [];
    this.cuts = [];
  }

  resize(W, H, dpr) {
    this.W = W; this.H = H; this.dpr = dpr;
    this.c.width = Math.round(W * dpr);
    this.c.height = Math.round(H * dpr);
    const mk = (sp, col, lw) => {
      const p = document.createElement('canvas');
      const s = Math.round(sp * dpr);
      p.width = p.height = s;
      const q = p.getContext('2d');
      q.strokeStyle = col;
      q.lineWidth = lw * dpr;
      q.beginPath();
      q.moveTo(-s * 0.25, s * 0.25); q.lineTo(s * 0.25, -s * 0.25);
      q.moveTo(0, s); q.lineTo(s, 0);
      q.moveTo(s * 0.75, s * 1.25); q.lineTo(s * 1.25, s * 0.75);
      q.stroke();
      return this.g.createPattern(p, 'repeat');
    };
    this.hatch = mk(5, '#a9a598', 0.6);
    this.hatchFine = mk(3.5, '#b9b5a8', 0.5);
  }

  draw(S, vd) {
    const g = this.g, W = this.W, H = this.H, dpr = this.dpr, P = S.player;
    const u = clamp(vd - 1, 0, 1);                 // 0 = Lineland, 1 = Flatland
    const S2 = pageScale(W, H), S1 = Math.min(S2, Math.max(8, W / 44));
    const sc = lerp(S1, S2, u);
    const cx = W / 2, cy = H / 2, camx = P.p[0], camy = P.p[1];
    const X = (x) => cx + (x - camx) * sc;
    const Y = (y) => cy - (y - camy) * sc * u;
    const ph = P.p[2], pw = P.p[3];
    const hw = W / 2 / sc + 3, hh = Math.min(u > 0.03 ? H / 2 / (sc * u) + 3 : 30, 30);
    const flat = u, line = 1 - u;
    const phone = W < 720;
    const mL = phone ? 30 : 46, mB = phone ? 118 : 46, mT = phone ? 150 : 138, mR = phone ? 12 : 22;

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.lineJoin = 'round';
    g.lineCap = 'butt';

    // ------------------------------------------------ gather the cuts
    const cuts = this.cuts;
    cuts.length = 0;
    const addCut = (model, px, py, pz, q, s, style, ent) => {
      if (Math.abs(px - camx) > hw + s || Math.abs(py - camy) > hh + s) return;
      const loops = sliceMesh(model, px, py, pz, q, s, ph, []);
      if (!loops.length) return;
      const iv = line > 0.01 ? cutLoops(loops, camy, []) : [];
      cuts.push({ loops, iv, style, ent });
    };
    propsNear(camx, camy, Math.max(hw, hh) + 6, this.near);
    for (const p of this.near) {
      const s = propScale(p, pw);
      if (s <= 0.02) continue;
      const q = [0, 0, Math.sin(p.yaw / 2), Math.cos(p.yaw / 2)];
      if (p.kind === 'rock') addCut(models[p.variant], p.x, p.y, p.g + 0.12 * s, q, s, 'rock');
      else {
        addCut(models.trunk, p.x, p.y, p.g, q, s, 'trunk');
        addCut(models[p.variant], p.x, p.y, p.g + (p.ch / p.scale) * s, q, (p.cr / p.scale) * s, 'canopy');
      }
    }
    for (const e of S.enemies) {
      const s = entScale(e, pw);
      if (s > 0) addCut(models[e.T.model], e.p[0], e.p[1], e.p[2], e.q, s, 'enemy', e);
    }
    for (const sp of S.spines) addCut(models.spine, sp.p[0], sp.p[1], sp.p[2], sp.q, sp.R * Math.max(0, 1 - Math.abs(sp.p[3] - pw) / sp.Rw), 'spine');
    const pl = { loops: sliceMesh(models.craft, P.p[0], P.p[1], ph, P.q, P.R, ph, []), iv: [], style: 'player' };
    if (line > 0.01) pl.iv = cutLoops(pl.loops, camy, []);

    // ------------------------------------------------ ground that reaches the slice
    if (flat > 0.03) this.terrain2D(g, X, Y, camx, camy, hw, hh, ph, flat, sc);
    if (line > 0.03) this.terrain1D(g, X, cy, camx, camy, hw, ph, line);

    // edge of the surveyed region
    if (flat > 0.03) {
      g.save();
      g.globalAlpha = flat;
      g.strokeStyle = GREY; g.lineWidth = 0.7; g.setLineDash([2, 4]);
      g.beginPath();
      g.ellipse(X(0), Y(0), ARENA * sc, ARENA * sc * u, 0, 0, TAU);
      g.stroke();
      g.restore();
    }

    // ------------------------------------------------ the 1D axis itself
    if (line > 0.02) {
      g.save();
      g.globalAlpha = line;
      g.strokeStyle = INK; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(mL, cy + 0.5); g.lineTo(W - mR, cy + 0.5); g.stroke();
      g.fillStyle = INK; g.font = F(11); g.textAlign = 'center'; g.textBaseline = 'top';
      const x0 = Math.ceil((camx - hw) / 5) * 5;
      for (let x = x0; x < camx + hw; x += 5) {
        const sx = X(x);
        if (sx < mL + 4 || sx > W - mR - 4) continue;
        g.beginPath(); g.moveTo(sx, cy + 0.5); g.lineTo(sx, cy + 6); g.stroke();
        g.fillText(String(x).replace('-', '−'), sx, cy + 9);
      }
      g.font = F(12, 'italic'); g.textAlign = 'right';
      g.fillText('x', W - mR, cy + 9);
      g.restore();
    }

    // ------------------------------------------------ outlines (Flatland)
    const tintOf = (c) => c.style === 'enemy' ? (c.ent.flash > 0.3 ? '#f2c9c2' : c.ent.T.tint)
      : c.style === 'canopy' ? '#eef0e2' : c.style === 'trunk' ? '#bdb8aa' : c.style === 'rock' ? '#e4e1d8' : c.style === 'spine' ? INK : '#fff';
    if (flat > 0.02) {
      g.save();
      g.globalAlpha = flat;
      for (const pass of ['canopy', 'rock', 'trunk', 'spine', 'enemy']) {
        for (const c of cuts) {
          if (c.style !== pass) continue;
          g.beginPath();
          for (const L of c.loops) {
            g.moveTo(X(L[0]), Y(L[1]));
            for (let i = 2; i < L.length; i += 2) g.lineTo(X(L[i]), Y(L[i + 1]));
            g.closePath();
          }
          g.fillStyle = tintOf(c);
          g.fill('evenodd');
          if (pass === 'enemy' && c.ent.type === 'ring') { g.fillStyle = this.hatchFine; g.fill('evenodd'); }
          g.strokeStyle = pass === 'canopy' ? '#9aa089' : INK;
          g.lineWidth = pass === 'enemy' ? 1.1 : pass === 'canopy' ? 0.7 : 0.8;
          g.stroke();
        }
      }
      g.restore();
    }

    // ------------------------------------------------ intervals (Lineland)
    if (line > 0.02) {
      g.save();
      g.globalAlpha = line;
      for (const c of cuts) {
        const hgt = c.style === 'enemy' ? 9 : c.style === 'spine' ? 5 : 7;
        g.fillStyle = c.style === 'enemy' ? (c.ent.flash > 0.3 ? RED : INK) : c.style === 'spine' ? INK : GREY;
        for (let i = 0; i < c.iv.length; i += 2) {
          const a = X(c.iv[i]), b = X(c.iv[i + 1]);
          g.fillRect(a, cy - hgt / 2, Math.max(1.2, b - a), hgt);
        }
      }
      g.restore();
    }

    // ------------------------------------------------ shots, sparks
    g.save();
    g.strokeStyle = RED; g.lineWidth = 1.6; g.lineCap = 'round';
    g.beginPath();
    for (const s of S.shots) {
      const sx = X(s.p[0]), sy = Y(s.p[1]);
      const l = 0.022;
      g.moveTo(sx, sy);
      g.lineTo(X(s.p[0] - s.v[0] * l), Y(s.p[1] - s.v[1] * l));
    }
    g.stroke();
    for (const f of S.fx) {
      if (Math.abs(f.p[2] - ph) > 0.9 || Math.abs(f.p[3] - pw) > 0.9) continue;
      if (line > 0.5 && Math.abs(f.p[1] - camy) > 0.6) continue;
      g.globalAlpha = clamp(f.life / f.max, 0, 1) * 0.9;
      g.fillStyle = f.col[0] > 0.9 && f.col[1] < 0.5 ? RED : INK;
      const r = Math.max(0.6, f.size * sc * 0.16);
      g.beginPath(); g.arc(X(f.p[0]), Y(f.p[1]), r, 0, TAU); g.fill();
    }
    g.restore();

    // ------------------------------------------------ the player
    const blink = P.inv > 0 && Math.floor(S.time * 14) % 2 === 0 && !S.shift;
    if (P.alive && !blink) {
      if (flat > 0.02) {
        g.save();
        g.globalAlpha = flat;
        g.beginPath();
        for (const L of pl.loops) {
          g.moveTo(X(L[0]), Y(L[1]));
          for (let i = 2; i < L.length; i += 2) g.lineTo(X(L[i]), Y(L[i + 1]));
          g.closePath();
        }
        g.fillStyle = '#fbe9e4'; g.fill('evenodd');
        g.strokeStyle = RED; g.lineWidth = 1.3; g.stroke();
        // heading
        g.lineWidth = 0.6; g.setLineDash([1, 3]);
        g.beginPath();
        g.moveTo(X(P.p[0] + Math.cos(P.aim) * 1.4), Y(P.p[1] + Math.sin(P.aim) * 1.4));
        g.lineTo(X(P.p[0] + Math.cos(P.aim) * 6), Y(P.p[1] + Math.sin(P.aim) * 6));
        g.stroke();
        g.restore();
      }
      if (line > 0.02) {
        g.save();
        g.globalAlpha = line;
        g.fillStyle = RED;
        for (let i = 0; i < pl.iv.length; i += 2) g.fillRect(X(pl.iv[i]), cy - 5.5, Math.max(1.5, X(pl.iv[i + 1]) - X(pl.iv[i])), 11);
        const dir = Math.cos(P.aim) >= 0 ? 1 : -1;
        g.beginPath();
        g.moveTo(cx + dir * (P.R * sc + 4), cy - 3.5); g.lineTo(cx + dir * (P.R * sc + 10), cy); g.lineTo(cx + dir * (P.R * sc + 4), cy + 3.5);
        g.fill();
        g.restore();
      }
    }

    // ------------------------------------------------ labels, drawn the way a figure is annotated
    const lab = [];
    for (const c of cuts) {
      if (c.style !== 'enemy') continue;
      const bb = loopsBounds(c.loops, this.bb);
      const e = c.ent;
      let wid = bb[1] - bb[0];
      if (line > 0.5) { if (!c.iv.length) continue; wid = c.iv[c.iv.length - 1] - c.iv[0]; }
      const d = Math.hypot(e.p[0] - P.p[0], (e.p[1] - P.p[1]) * u);
      lab.push({ e, d, x0: line > 0.5 ? c.iv[0] : bb[0], x1: line > 0.5 ? c.iv[c.iv.length - 1] : bb[1], y1: bb[3], wid, parts: line > 0.5 ? c.iv.length / 2 : c.loops.length });
    }
    lab.sort((a, b) => a.d - b.d);
    g.save();
    g.font = F(phone ? 11 : 12, 'italic');
    g.textBaseline = 'alphabetic';
    let n = 0;
    for (const L of lab) {
      if (n++ >= (phone ? 3 : 5)) break;
      const note = S.notes.find((q) => q.e === L.e);
      let txt = `${L.e.T.label}, ${L.wid.toFixed(1)} wide`;
      if (L.parts > 1 && L.e.type !== 'boss') txt = `${L.e.T.label} in ${L.parts} pieces`;
      if (note && note.t < 1.6) txt = note.text;
      const sx = X((L.x0 + L.x1) / 2), top = line > 0.5 ? cy - 8 : Y(L.y1) - 3;
      const ty = top - (line > 0.5 ? 12 + ((n - 1) % 3) * 13 : 9);
      g.strokeStyle = GREY; g.lineWidth = 0.5;
      g.beginPath(); g.moveTo(sx, top); g.lineTo(sx, ty + 3); g.stroke();
      g.fillStyle = note && note.t < 1.6 ? RED : '#55524a';
      g.textAlign = sx > W - 110 ? 'right' : sx < 110 ? 'left' : 'center';
      g.fillText(txt, sx, ty);
    }
    g.restore();

    // ------------------------------------------------ range-frame axes with a rug (Flatland)
    if (flat > 0.5) {
      g.save();
      g.globalAlpha = smooth(0.5, 1, flat);
      const ax = H - mB, ay = mL;
      g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = 0.8;
      let xa = camx, xb = camx, ya = camy, yb = camy;
      for (const L of lab) { xa = Math.min(xa, L.e.p[0]); xb = Math.max(xb, L.e.p[0]); ya = Math.min(ya, L.e.p[1]); yb = Math.max(yb, L.e.p[1]); }
      xa = Math.floor(xa / 5) * 5; xb = Math.ceil(xb / 5) * 5; ya = Math.floor(ya / 5) * 5; yb = Math.ceil(yb / 5) * 5;
      if (xb - xa < 10) { xa -= 5; xb += 5; }
      if (yb - ya < 10) { ya -= 5; yb += 5; }
      const cl = (v, a, b) => clamp(v, a, b);
      g.beginPath();
      g.moveTo(cl(X(xa), mL, W - mR), ax); g.lineTo(cl(X(xb), mL, W - mR), ax);
      g.moveTo(ay, cl(Y(yb), mT, H - mB)); g.lineTo(ay, cl(Y(ya), mT, H - mB));
      g.stroke();
      g.font = F(11); g.textAlign = 'center'; g.textBaseline = 'top';
      for (let x = xa; x <= xb; x += 5) {
        const sx = X(x);
        if (sx < mL + 8 || sx > W - mR - 4) continue;
        g.beginPath(); g.moveTo(sx, ax); g.lineTo(sx, ax + 4); g.stroke();
        g.fillText(String(x).replace('-', '−'), sx, ax + 6);
      }
      g.textAlign = 'right'; g.textBaseline = 'middle';
      for (let y = ya; y <= yb; y += 5) {
        const sy = Y(y);
        if (sy < mT + 4 || sy > H - mB - 8) continue;
        g.beginPath(); g.moveTo(ay, sy); g.lineTo(ay - 4, sy); g.stroke();
        g.fillText(String(y).replace('-', '−'), ay - 6, sy);
      }
      // rug: where each body falls on each axis
      g.lineWidth = 0.9;
      for (const L of lab) {
        const sx = X(L.e.p[0]), sy = Y(L.e.p[1]);
        g.beginPath();
        if (sx > mL && sx < W - mR) { g.moveTo(sx, ax - 5); g.lineTo(sx, ax); }
        if (sy > mT && sy < H - mB) { g.moveTo(ay, sy); g.lineTo(ay + 5, sy); }
        g.stroke();
      }
      g.strokeStyle = RED; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(cx, ax - 8); g.lineTo(cx, ax); g.moveTo(ay, cy); g.lineTo(ay + 8, cy); g.stroke();
      g.fillStyle = INK; g.font = F(12, 'italic'); g.textAlign = 'right'; g.textBaseline = 'top';
      g.fillText('x', W - mR, ax + 6);
      g.textAlign = 'left'; g.textBaseline = 'bottom';
      g.fillText('y', ay + 4, mT + 2);
      g.restore();
    }

    this.drawRetina(g, S, lab, u, mL, mR, mT, W, phone);
  }

  // What an inhabitant actually sees: a Flatlander's eye is a line, a Linelander's is two points.
  // Nearer bodies print darker, which is how Abbott's Flatlanders judged distance through fog.
  drawRetina(g, S, lab, u, mL, mR, mT, W, phone) {
    const P = S.player, y = mT - 18;
    g.save();
    g.font = F(10); g.fillStyle = GREY; g.textBaseline = 'middle'; g.textAlign = 'left';
    const x0 = mL + (phone ? 0 : 0), x1 = W - mR - (phone ? 0 : 0);
    if (u > 0.5) {
      const a = smooth(0.5, 1, u);
      g.globalAlpha = a;
      const N = phone ? 90 : 180, w = (x1 - x0) / N;
      for (let i = 0; i < N; i++) {
        const ang = P.aim + ((i + 0.5) / N - 0.5) * TAU * -1;
        const dx = Math.cos(ang), dy = Math.sin(ang);
        let best = 1e9;
        for (const L of lab) {
          const e = L.e, ex = e.p[0] - P.p[0], ey = e.p[1] - P.p[1];
          const r = Math.max(0.2, L.wid * 0.45);
          const t = ex * dx + ey * dy;
          if (t < 0) continue;
          const d2 = ex * ex + ey * ey - t * t;
          if (d2 < r * r) best = Math.min(best, t - Math.sqrt(r * r - d2));
        }
        if (best < 24) {
          g.globalAlpha = a * clamp(1 - best / 24, 0.08, 1);
          g.fillStyle = INK;
          g.fillRect(x0 + i * w, y - 2.5, w + 0.5, 5);
        }
      }
      g.globalAlpha = a;
      g.strokeStyle = FAINT; g.lineWidth = 0.6;
      g.beginPath(); g.moveTo(x0, y + 5.5); g.lineTo(x1, y + 5.5); g.stroke();
      g.strokeStyle = RED; g.lineWidth = 1;
      g.beginPath(); g.moveTo((x0 + x1) / 2, y + 2.5); g.lineTo((x0 + x1) / 2, y + 8.5); g.stroke();
      g.fillStyle = GREY;
      g.fillText('aft', x0, y + 14);
      g.textAlign = 'center'; g.fillText('what a Flatlander sees: one line', (x0 + x1) / 2, y + 14);
      g.textAlign = 'right'; g.fillText('aft', x1, y + 14);
    } else if (u < 0.5) {
      const a = 1 - smooth(0, 0.5, u);
      g.globalAlpha = a;
      const dir = Math.cos(P.aim) >= 0 ? 1 : -1;
      let fore = 30, aft = 30;
      for (const L of lab) {
        const df = dir > 0 ? L.x0 - P.p[0] : P.p[0] - L.x1;
        const db = dir > 0 ? P.p[0] - L.x1 : L.x0 - P.p[0];
        if (df > 0) fore = Math.min(fore, df);
        if (db > 0) aft = Math.min(aft, db);
      }
      const R = this.retina;
      R.fore.push(fore); R.aft.push(aft);
      if (R.fore.length > 240) { R.fore.shift(); R.aft.shift(); }
      const mid = (x0 + x1) / 2, sw = Math.min(150, (x1 - x0) / 2 - 34);
      const spark = (arr, xs, flip) => {
        g.strokeStyle = GREY; g.lineWidth = 0.8;
        g.beginPath();
        for (let i = 0; i < arr.length; i++) {
          const t = i / 239, v = clamp(1 - arr[i] / 24, 0, 1);
          const px = flip ? xs - t * sw : xs + t * sw;
          const py = y + 6 - v * 12;
          if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.stroke();
        const v = clamp(1 - arr[arr.length - 1] / 24, 0, 1);
        g.fillStyle = `rgba(22,20,15,${0.12 + 0.88 * v})`;
        g.beginPath(); g.arc(flip ? xs - sw - 9 : xs + sw + 9, y, 4.5, 0, TAU); g.fill();
      };
      spark(R.aft, mid - 22, true);
      spark(R.fore, mid + 22, false);
      g.fillStyle = GREY; g.textAlign = 'center';
      g.fillText('what a Linelander sees: two points', mid, y + 20);
      g.textAlign = 'right'; g.fillText(dir > 0 ? 'aft' : 'fore', mid - sw - 32, y);
      g.textAlign = 'left'; g.fillText(dir > 0 ? 'fore' : 'aft', mid + sw + 32, y);
    }
    g.restore();
  }

  terrain2D(g, X, Y, camx, camy, hw, hh, ph, alpha, sc) {
    const cell = 0.8;
    const i0 = Math.floor((camx - hw) / cell), i1 = Math.ceil((camx + hw) / cell);
    const j0 = Math.floor((camy - hh) / cell), j1 = Math.ceil((camy + hh) / cell);
    const nx = i1 - i0 + 1, ny = j1 - j0 + 1;
    if (!this.tg || this.tg.length < nx * ny) this.tg = new Float32Array(nx * ny);
    const tg = this.tg;
    let any = false, top = -1e9;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const v = ground((i0 + i) * cell, (j0 + j) * cell);
        tg[j * nx + i] = v;
        if (v > ph) any = true;
        if (v > top) top = v;
      }
    if (!any) return;
    g.save();
    g.globalAlpha = alpha;
    const levels = [ph];
    for (let l = ph + 1.5; l < top; l += 1.5) levels.push(l);
    const cxs = [0, 1, 1, 0], cys = [0, 0, 1, 1];
    for (let li = 0; li < levels.length; li++) {
      const lev = levels[li];
      const fillP = li === 0 ? new Path2D() : null;
      g.beginPath();
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const o = j * nx + i;
          const v = [tg[o] - lev, tg[o + 1] - lev, tg[o + nx + 1] - lev, tg[o + nx] - lev];
          const m = (v[0] > 0) + (v[1] > 0) + (v[2] > 0) + (v[3] > 0);
          if (m === 0) continue;
          const bx = (i0 + i) * cell, by = (j0 + j) * cell;
          if (m === 4) {
            if (fillP) { const px = X(bx), py = Y(by + cell); fillP.rect(px, py, X(bx + cell) - px + 0.4, Y(by) - py + 0.4); }
            continue;
          }
          const cross = [];
          let first = true;
          for (let k = 0; k < 4; k++) {
            const k2 = (k + 1) & 3;
            if (v[k] > 0 && fillP) {
              const px = X(bx + cxs[k] * cell), py = Y(by + cys[k] * cell);
              if (first) { fillP.moveTo(px, py); first = false; } else fillP.lineTo(px, py);
            }
            if ((v[k] > 0) !== (v[k2] > 0)) {
              const t = v[k] / (v[k] - v[k2]);
              const px = X(bx + (cxs[k] + (cxs[k2] - cxs[k]) * t) * cell), py = Y(by + (cys[k] + (cys[k2] - cys[k]) * t) * cell);
              cross.push(px, py);
              if (fillP) { if (first) { fillP.moveTo(px, py); first = false; } else fillP.lineTo(px, py); }
            }
          }
          if (fillP) fillP.closePath();
          for (let c = 0; c + 3 < cross.length; c += 4) { g.moveTo(cross[c], cross[c + 1]); g.lineTo(cross[c + 2], cross[c + 3]); }
        }
      if (fillP) {
        g.fillStyle = '#f1efe4'; g.fill(fillP);
        g.fillStyle = this.hatch; g.fill(fillP);
      }
      g.strokeStyle = li === 0 ? '#4b483f' : '#aaa698';
      g.lineWidth = li === 0 ? 0.9 : 0.5;
      g.stroke();
    }
    g.restore();
  }

  terrain1D(g, X, cy, camx, camy, hw, ph, alpha) {
    g.save();
    g.globalAlpha = alpha;
    const step = 0.2;
    let start = null;
    for (let x = camx - hw; x <= camx + hw + step; x += step) {
      const inside = ground(x, camy) > ph && x < camx + hw;
      if (inside && start === null) start = x;
      if (!inside && start !== null) {
        const a = X(start), b = X(x);
        g.fillStyle = '#f1efe4'; g.fillRect(a, cy - 6, b - a, 12);
        g.fillStyle = this.hatch; g.fillRect(a, cy - 6, b - a, 12);
        g.strokeStyle = '#4b483f'; g.lineWidth = 0.8; g.strokeRect(a, cy - 6, b - a, 12);
        start = null;
      }
    }
    g.restore();
  }
}
