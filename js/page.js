// Lineland and Flatland, drawn as figures on a page.
// Nothing here is a sprite. Every outline is a live cut through the same Blender
// mesh the painted view renders: a plane at the player's height gives the 2D figure.
//
// Lineland is not a separate drawing. It is that same figure seen through a slit:
// the slice of the plane you inhabit has a width, and at one dimension the width
// is nothing. Between one and two dimensions the slit simply opens, so a stroke on
// the line grows into the outline it always was.
import { clamp, lerp, smooth, TAU, eyeFov, eyeBand } from './util.js';
import { models } from './assets.js';
import { sliceMesh, cutLoops, loopsBounds } from './slice.js';
import { ground, propsNear, propScale, ARENA } from './terrain.js';
import { entScale } from './world.js';

const INK = '#16140f', GREY = '#8d897e', FAINT = '#c9c5b8', RED = '#a8261d';
const F = (px, style = '') => `${style} ${px}px ETBook, "Palatino Linotype", Palatino, Georgia, serif`;

export const pageScale = (W, H) => clamp(Math.min(W, H) / 22, 13, 36);

export class Page {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.W = 1; this.H = 1; this.dpr = 1;
    this.retina = { fore: [], aft: [] };
    this.bb = [0, 0, 0, 0];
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

  // `furn` fades the figure's furniture (axes, labels, retina strip), leaving the outlines:
  // used while the page is a sheet lying in the painted world.
  // `fp` is how far the view has dropped into the craft: the plan shrinks to an inset and
  // the inhabitant's own eye takes the page. `tau` is the position between two and three
  // dimensions, when this canvas is laid over the painted first-person view.
  draw(S, vd, furn = 1, fp = 0, tau = 0) {
    const g = this.g, W = this.W, H = this.H, dpr = this.dpr, P = S.player;
    const u = clamp(vd - 1, 0, 1);                 // 0 = Lineland, 1 = Flatland
    const e = smooth(0, 0.75, fp);                 // the plan steps aside first, then the eye opens
    furn *= 1 - e;
    const S2 = pageScale(W, H), S1 = Math.min(S2, Math.max(8, W / 44));
    const sc = lerp(S1, S2, smooth(0, 1, u));
    const cx = W / 2, cy = H / 2, camx = P.p[0], camy = P.p[1];
    const X = (x) => cx + (x - camx) * sc;
    const Y = (y) => cy - (y - camy) * sc;
    const ph = P.p[2], pw = P.p[3];
    // Half-width of the slit, in pixels. It opens slowly at first and is past the
    // edge of the page by about three quarters of the way to Flatland.
    const Tpx = u >= 0.999 ? 1e6 : 4.5 + (H / 2) * 0.36 * (u / (1 - u));
    const slit = Tpx < H / 2 + 12;
    const reach = e > 0.001 ? 28 : 0;              // the eye sees further than the page shows
    const hw = Math.max(W / 2 / sc + 3, reach), hh = Math.min(Tpx / sc + 0.3, Math.max(H / 2 / sc + 3, reach));
    const lineK = 1 - smooth(0, 0.55, u);          // how much of the Lineland furniture remains
    const inkK = (1 - u) * (1 - u);                // strokes on the line are solid ink; outlines are tinted
    const flatK = smooth(0.72, 1, u) * furn;       // the axes and rug of the full figure
    const phone = W < 720;
    const mL = phone ? 30 : 46, mB = phone ? 118 : 46, mT = phone ? 150 : 138, mR = phone ? 12 : 22;

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.lineJoin = 'round';
    g.lineCap = 'butt';
    if (e > 0.001) {
      // the plan becomes an inset under the eye's band
      const sI = lerp(1, phone ? 0.42 : 0.36, e), cyI = lerp(H / 2, H * (phone ? 0.75 : 0.8), e);
      g.save();
      g.translate(W / 2 - (W / 2) * sI, cyI - (H / 2) * sI);
      g.scale(sI, sI);
      g.beginPath(); g.rect(0, 0, W, H); g.clip();
    }

    // ------------------------------------------------ gather the cuts
    const cuts = this.cuts;
    cuts.length = 0;
    const addCut = (model, px, py, pz, q, s, style, ent) => {
      if (Math.abs(px - camx) > hw + s || Math.abs(py - camy) > hh + s) return;
      const loops = sliceMesh(model, px, py, pz, q, s, ph, []);
      if (!loops.length) return;
      cuts.push({ loops, iv: u < 0.6 ? cutLoops(loops, camy, []) : [], style, ent });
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
    const plLoops = sliceMesh(models.craft, P.p[0], P.p[1], ph, P.q, P.R, ph, []);

    // ------------------------------------------------ everything inside the slit
    g.save();
    if (slit) { g.beginPath(); g.rect(0, cy - Tpx, W, Tpx * 2); g.clip(); }

    this.terrain2D(g, X, Y, camx, camy, hw, hh, ph);

    g.strokeStyle = GREY; g.lineWidth = 0.7; g.setLineDash([2, 4]);
    g.beginPath(); g.arc(X(0), Y(0), ARENA * sc, 0, TAU); g.stroke();
    g.setLineDash([]);

    const tintOf = (c) => c.style === 'enemy' ? (c.ent.flash > 0.3 ? '#f2c9c2' : c.ent.T.tint)
      : c.style === 'canopy' ? '#eef0e2' : c.style === 'trunk' ? '#bdb8aa' : c.style === 'rock' ? '#e4e1d8' : c.style === 'spine' ? INK : '#fff';
    const path = (loops) => {
      g.beginPath();
      for (const L of loops) {
        g.moveTo(X(L[0]), Y(L[1]));
        for (let i = 2; i < L.length; i += 2) g.lineTo(X(L[i]), Y(L[i + 1]));
        g.closePath();
      }
    };
    for (const pass of ['canopy', 'rock', 'trunk', 'spine', 'enemy']) {
      for (const c of cuts) {
        if (c.style !== pass) continue;
        path(c.loops);
        g.fillStyle = tintOf(c);
        g.fill('evenodd');
        if (pass === 'enemy' && c.ent.type === 'ring') { g.fillStyle = this.hatchFine; g.fill('evenodd'); }
        if (inkK > 0.01) {
          g.globalAlpha = inkK;
          g.fillStyle = pass === 'enemy' ? (c.ent.flash > 0.3 ? RED : INK) : pass === 'spine' ? INK : GREY;
          g.fill('evenodd');
          g.globalAlpha = 1;
        }
        g.strokeStyle = pass === 'canopy' ? '#9aa089' : INK;
        g.lineWidth = pass === 'enemy' ? 1.1 : pass === 'canopy' ? 0.7 : 0.8;
        g.stroke();
      }
    }

    // shots and sparks
    g.strokeStyle = RED; g.lineWidth = 1.6; g.lineCap = 'round';
    g.beginPath();
    for (const s of S.shots) {
      g.moveTo(X(s.p[0]), Y(s.p[1]));
      g.lineTo(X(s.p[0] - s.v[0] * 0.022), Y(s.p[1] - s.v[1] * 0.022));
    }
    g.stroke();
    g.lineCap = 'butt';
    for (const f of S.fx) {
      if (Math.abs(f.p[2] - ph) > 0.9 || Math.abs(f.p[3] - pw) > 0.9) continue;
      g.globalAlpha = clamp(f.life / f.max, 0, 1) * 0.9;
      g.fillStyle = f.col[0] > 0.9 && f.col[1] < 0.5 ? RED : INK;
      g.beginPath(); g.arc(X(f.p[0]), Y(f.p[1]), Math.max(0.6, f.size * sc * 0.16), 0, TAU); g.fill();
    }
    g.globalAlpha = 1;

    // the player
    const blink = P.inv > 0 && Math.floor(S.time * 14) % 2 === 0 && !S.shift;
    if (P.alive && !blink) {
      path(plLoops);
      g.fillStyle = '#fbe9e4'; g.fill('evenodd');
      if (inkK > 0.01) { g.globalAlpha = inkK; g.fillStyle = RED; g.fill('evenodd'); g.globalAlpha = 1; }
      g.strokeStyle = RED; g.lineWidth = 1.3; g.stroke();
      if (u > 0.25) {
        g.globalAlpha = smooth(0.25, 0.7, u);
        g.lineWidth = 0.6; g.setLineDash([1, 3]);
        g.beginPath();
        g.moveTo(X(P.p[0] + Math.cos(P.aim) * 1.4), Y(P.p[1] + Math.sin(P.aim) * 1.4));
        g.lineTo(X(P.p[0] + Math.cos(P.aim) * 6), Y(P.p[1] + Math.sin(P.aim) * 6));
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
      }
    }
    g.restore();

    // ------------------------------------------------ the edges of the slit
    if (slit) {
      const fr = clamp(u * 9, 0, 1) * clamp((H / 2 + 12 - Tpx) / 60, 0, 1);
      // the lower edge is Lineland's axis; as the slit opens both edges become frontiers
      g.lineWidth = 0.8;
      if (lineK > 0.01) {
        g.globalAlpha = lineK;
        g.strokeStyle = INK;
        g.beginPath(); g.moveTo(mL, cy + Tpx + 0.5); g.lineTo(W - mR, cy + Tpx + 0.5); g.stroke();
        g.fillStyle = INK; g.font = F(11); g.textAlign = 'center'; g.textBaseline = 'top';
        const x0 = Math.ceil((camx - hw) / 5) * 5;
        for (let x = x0; x < camx + hw; x += 5) {
          const sx = X(x);
          if (sx < mL + 4 || sx > W - mR - 4) continue;
          g.beginPath(); g.moveTo(sx, cy + Tpx + 0.5); g.lineTo(sx, cy + Tpx + 6); g.stroke();
          g.fillText(String(x).replace('-', '−'), sx, cy + Tpx + 9);
        }
        g.font = F(12, 'italic'); g.textAlign = 'right';
        g.fillText('x', W - mR, cy + Tpx + 9);
        if (P.alive && !blink) {
          const dir = Math.cos(P.aim) >= 0 ? 1 : -1;
          g.fillStyle = RED;
          g.beginPath();
          g.moveTo(cx + dir * (P.R * sc + 4), cy - 3.5); g.lineTo(cx + dir * (P.R * sc + 10), cy); g.lineTo(cx + dir * (P.R * sc + 4), cy + 3.5);
          g.fill();
        }
        g.globalAlpha = 1;
      }
      if (fr > 0.01) {
        g.globalAlpha = fr;
        g.strokeStyle = RED; g.lineWidth = 0.7;
        g.beginPath();
        g.moveTo(0, cy - Tpx - 0.5); g.lineTo(W, cy - Tpx - 0.5);
        g.moveTo(0, cy + Tpx + 0.5); g.lineTo(W, cy + Tpx + 0.5);
        g.stroke();
        g.fillStyle = RED; g.font = F(11, 'italic'); g.textAlign = 'right'; g.textBaseline = 'bottom';
        g.fillText(`your slice of the plane, ${((Tpx * 2) / sc).toFixed(1)} wide`, W - mR, cy - Tpx - 4);
        g.globalAlpha = 1;
      }
    }

    // ------------------------------------------------ labels, drawn the way a figure is annotated
    const yLo = camy - Tpx / sc, yHi = camy + Tpx / sc, lineLike = u < 0.5;
    const lab = [];
    for (const c of cuts) {
      if (c.style !== 'enemy') continue;
      const bb = loopsBounds(c.loops, this.bb);
      if (bb[3] < yLo || bb[2] > yHi) continue;
      const e = c.ent;
      let x0 = bb[0], x1 = bb[1], parts = c.loops.length;
      if (lineLike && c.iv.length) { x0 = c.iv[0]; x1 = c.iv[c.iv.length - 1]; parts = c.iv.length / 2; }
      const d = Math.hypot(e.p[0] - P.p[0], (e.p[1] - P.p[1]) * u);
      lab.push({ e, d, x0, x1, y1: Math.min(bb[3], yHi), wid: x1 - x0, parts });
    }
    lab.sort((p, q) => p.d - q.d);
    g.save();
    g.globalAlpha = furn;
    g.font = F(phone ? 11 : 12, 'italic');
    g.textBaseline = 'alphabetic';
    let n = 0;
    for (const L of lab) {
      if (n++ >= (phone ? 3 : 5)) break;
      const note = S.notes.find((q) => q.e === L.e);
      let txt = `${L.e.T.label}, ${L.wid.toFixed(1)} wide`;
      if (L.parts > 1 && L.e.type !== 'boss') txt = `${L.e.T.label} in ${L.parts} pieces`;
      if (note && note.t < 1.6) txt = note.text;
      const sx = X((L.x0 + L.x1) / 2), top = Y(L.y1) - 3;
      const ty = top - (lineLike ? 12 + ((n - 1) % 3) * 13 : 9);
      g.strokeStyle = GREY; g.lineWidth = 0.5;
      g.beginPath(); g.moveTo(sx, top); g.lineTo(sx, ty + 3); g.stroke();
      g.fillStyle = note && note.t < 1.6 ? RED : '#55524a';
      g.textAlign = sx > W - 110 ? 'right' : sx < 110 ? 'left' : 'center';
      g.fillText(txt, sx, ty);
    }
    g.restore();

    // ------------------------------------------------ range-frame axes with a rug (Flatland)
    if (flatK > 0.01) {
      g.save();
      g.globalAlpha = flatK;
      const ax = H - mB, ay = mL;
      g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = 0.8;
      let xa = camx, xb = camx, ya = camy, yb = camy;
      for (const L of lab) { xa = Math.min(xa, L.e.p[0]); xb = Math.max(xb, L.e.p[0]); ya = Math.min(ya, L.e.p[1]); yb = Math.max(yb, L.e.p[1]); }
      xa = Math.floor(xa / 5) * 5; xb = Math.ceil(xb / 5) * 5; ya = Math.floor(ya / 5) * 5; yb = Math.ceil(yb / 5) * 5;
      if (xb - xa < 10) { xa -= 5; xb += 5; }
      if (yb - ya < 10) { ya -= 5; yb += 5; }
      g.beginPath();
      g.moveTo(clamp(X(xa), mL, W - mR), ax); g.lineTo(clamp(X(xb), mL, W - mR), ax);
      g.moveTo(ay, clamp(Y(yb), mT, H - mB)); g.lineTo(ay, clamp(Y(ya), mT, H - mB));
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

    if (furn > 0.01) { g.globalAlpha = furn; this.drawRetina(g, S, lab, u, mL, mR, mT, W, phone, furn); g.globalAlpha = 1; }
    if (e > 0.001) {
      g.restore();
      this.drawEye(g, S, cuts, smooth(0.35, 1, fp), tau, phone, ph);
    }
  }

  // The inhabitant's own eye, on the page. A Flatlander's eye is a line: each column is
  // one ray cast across the plane into the live cross-sections, printed darker the nearer
  // the hit, which is how Abbott's Flatlanders read distance through fog. As the second
  // axis closes the field of view closes with it, until every column is the same ray and
  // the line is a single point: the whole of what a Linelander sees.
  drawEye(g, S, cuts, e, tau, phone, ph) {
    const W = this.W, H = this.H, P = S.player;
    const eb = eyeBand(W, H), yc = eb.yc, hb = lerp(10, eb.hb, e);
    const inkA = e * (1 - smooth(0, 0.22, tau)), furnA = e * (1 - smooth(0.04, 0.3, tau));
    const hF = eyeFov(W, H).h * (0.012 + 0.988 * S.a[1]), tanH = Math.tan(hF / 2);
    const ox = P.p[0], oy = P.p[1];
    // every edge of every cross-section, as a flat list
    if (!this.seg) this.seg = [];
    const seg = this.seg, owner = (this.segOwner ||= []);
    let ns = 0;
    for (const c of cuts) {
      for (const L of c.loops) {
        const n = L.length;
        let x0 = L[n - 2], y0 = L[n - 1];
        for (let i = 0; i < n; i += 2) {
          const x1 = L[i], y1 = L[i + 1];
          seg[ns * 4] = x0 - ox; seg[ns * 4 + 1] = y0 - oy; seg[ns * 4 + 2] = x1 - x0; seg[ns * 4 + 3] = y1 - y0;
          owner[ns++] = c;
          x0 = x1; y0 = y1;
        }
      }
    }
    const N = phone ? 120 : 220, cw = W / N, top = yc - hb / 2;
    const INKS = { canopy: [108, 120, 92], trunk: [90, 84, 72], rock: [128, 123, 112], spine: [22, 20, 15], ground: [143, 138, 120] };
    const seen = new Map();
    if (inkA > 0.004) {
      for (let i = 0; i < N; i++) {
        const xn = ((i + 0.5) / N) * 2 - 1, th = P.aim - Math.atan(xn * tanH);
        const dx = Math.cos(th), dy = Math.sin(th);
        let best = 27, hit = null;
        for (let k = 0; k < ns; k++) {
          const ax = seg[k * 4], ay = seg[k * 4 + 1], ex = seg[k * 4 + 2], ey = seg[k * 4 + 3];
          const cr = dx * ey - dy * ex;
          if (cr > -1e-9 && cr < 1e-9) continue;
          const t = (ax * ey - ay * ex) / cr;
          if (t <= 0.05 || t >= best) continue;
          const sgm = (ax * dy - ay * dx) / cr;
          if (sgm < 0 || sgm > 1) continue;
          best = t; hit = owner[k];
        }
        let ground_ = false;
        for (let t = 0.7; t < best; t += 0.5) {
          if (ground(ox + dx * t, oy + dy * t) > ph) { best = t; hit = null; ground_ = true; break; }
        }
        if (!hit && !ground_) continue;
        const fog = Math.pow(clamp(1 - best / 27, 0, 1), 1.3);
        let col;
        if (ground_) col = INKS.ground;
        else if (hit.style === 'enemy') {
          const cp = hit.ent.T.cap;
          col = hit.ent.flash > 0.3 ? [168, 38, 29] : [cp[0] * 150, cp[1] * 150, cp[2] * 150];
          const rec = seen.get(hit.ent);
          if (!rec) seen.set(hit.ent, { d: best, a: i, b: i });
          else { rec.d = Math.min(rec.d, best); rec.b = i; }
        } else col = INKS[hit.style] || INKS.rock;
        g.fillStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${(inkA * (0.14 + 0.86 * fog)).toFixed(3)})`;
        // snapped to device pixels, so neighbouring columns neither gap nor overlap
        const xa = Math.round(i * cw * this.dpr) / this.dpr, xb = Math.round((i + 1) * cw * this.dpr) / this.dpr;
        g.fillRect(xa, top, xb - xa, hb);
      }
      // shots: red strokes at their bearing
      g.strokeStyle = RED; g.lineWidth = 1.6;
      for (const s of S.shots) {
        const bx = s.p[0] - ox, by = s.p[1] - oy, d = Math.hypot(bx, by);
        let rel = P.aim - Math.atan2(by, bx);
        rel = Math.atan2(Math.sin(rel), Math.cos(rel));
        if (Math.abs(rel) > hF / 2 || Math.abs(rel) > 1.5) continue;
        const x = W / 2 + (Math.tan(rel) / tanH) * (W / 2), hgt = hb * clamp(0.5 - d / 80, 0.12, 0.5);
        g.globalAlpha = inkA * clamp(1.1 - d / 30, 0.2, 1);
        g.beginPath(); g.moveTo(x, yc - hgt); g.lineTo(x, yc + hgt); g.stroke();
      }
      g.globalAlpha = 1;
    }
    if (furnA < 0.004) return;
    g.globalAlpha = furnA;
    g.strokeStyle = INK; g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(0, top - 0.5); g.lineTo(W, top - 0.5);
    g.moveTo(0, top + hb + 0.5); g.lineTo(W, top + hb + 0.5);
    g.stroke();
    // angle axis under the band
    g.fillStyle = INK; g.font = F(11); g.textAlign = 'center'; g.textBaseline = 'top';
    const half = (hF / 2) * 180 / Math.PI, step = half > 40 ? 15 : half > 12 ? 5 : 1;
    if (half > 2.5) {
      g.beginPath();
      for (let dgr = -Math.floor(half / step) * step; dgr <= half; dgr += step) {
        const x = W / 2 + (Math.tan((dgr * Math.PI) / 180) / tanH) * (W / 2);
        if (x < 14 || x > W - 14) continue;
        g.moveTo(x, top + hb + 0.5); g.lineTo(x, top + hb + (dgr % (step * 2) === 0 ? 6 : 3.5));
        if (dgr % (step * 2) === 0 && dgr !== 0) g.fillText(Math.abs(dgr) + '\u00b0', x, top + hb + 8);
      }
      g.stroke();
    }
    g.strokeStyle = RED; g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(W / 2, top - 8); g.lineTo(W / 2, top - 1); g.moveTo(W / 2, top + hb + 1); g.lineTo(W / 2, top + hb + 8);
    g.stroke();
    g.fillStyle = GREY; g.font = F(11, 'italic'); g.textAlign = 'center';
    g.fillText(S.a[1] > 0.5 ? `what a Flatlander sees: one line, ${Math.round(half * 2)}\u00b0 of it` : S.a[1] > 0.04 ? `the line closes: ${Math.max(1, Math.round(half * 2))}\u00b0` : 'what a Linelander sees: one point', W / 2, top + hb + (half > 2.5 ? 24 : 10));
    // direct labels
    g.font = F(phone ? 11 : 12, 'italic'); g.textBaseline = 'alphabetic';
    const list = [...seen.entries()].sort((p, q) => p[1].d - q[1].d).slice(0, phone ? 2 : 4);
    let n = 0;
    for (const [ent, r] of list) {
      const x = ((r.a + r.b + 1) / 2) * cw, ty = top - 8 - (n++ % 2) * 13;
      g.strokeStyle = GREY; g.lineWidth = 0.5;
      g.beginPath(); g.moveTo(x, top - 1); g.lineTo(x, ty + 3); g.stroke();
      g.fillStyle = '#55524a';
      g.textAlign = x > W - 100 ? 'right' : x < 100 ? 'left' : 'center';
      g.fillText(`${ent.T.label}, ${r.d.toFixed(1)} away`, x, ty);
    }
    g.globalAlpha = 1;
  }

  // What an inhabitant actually sees: a Flatlander's eye is a line, a Linelander's is two points.
  // Nearer bodies print darker, which is how Abbott's Flatlanders judged distance through fog.
  drawRetina(g, S, lab, u, mL, mR, mT, W, phone, furn = 1) {
    const P = S.player, y = mT - 18;
    g.save();
    g.font = F(10); g.fillStyle = GREY; g.textBaseline = 'middle'; g.textAlign = 'left';
    const x0 = mL, x1 = W - mR;
    if (u > 0.5) {
      const a = smooth(0.5, 1, u) * furn;
      const N = phone ? 90 : 180, w = (x1 - x0) / N;
      for (let i = 0; i < N; i++) {
        const ang = P.aim - ((i + 0.5) / N - 0.5) * TAU;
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
    } else {
      const a = (1 - smooth(0, 0.5, u)) * furn;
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

  terrain2D(g, X, Y, camx, camy, hw, hh, ph) {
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
}
