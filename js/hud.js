// Typography over both kinds of view, the w gauge, and the title figure.
import { clamp, qAxis, qMul, qMat, TAU } from './util.js';
import { models } from './assets.js';
import { sliceMesh, cutLoops } from './slice.js';
import { W_MAX } from './terrain.js';

const $ = (id) => document.getElementById(id);
const INK = '#16140f', GREY = '#8d897e', FAINT = '#c9c5b8', RED = '#a8261d';
const SERIF = 'ETBook, "Palatino Linotype", Palatino, Georgia, serif';

export class Hud {
  constructor() {
    this.el = $('hud');
    this.plate = $('plate'); this.bannerEl = $('banner'); this.hintEl = $('hint'); this.warnEl = $('warn');
    this.scoreEl = $('score'); this.hull = $('hull'); this.rail = $('rail'); this.folds = $('folds');
    this.boss = $('boss'); this.gauge = $('wgauge'); this.mark = $('railMark');
    this.last = {};
    this.timers = {};
  }

  show(on) { this.el.hidden = !on; document.body.classList.toggle('booting', false); }

  setPlate(no, name, sub) {
    this.plate.querySelector('.no').textContent = no;
    this.plate.querySelector('.name').textContent = name;
    this.plate.querySelector('.sub').textContent = sub;
    this.plate.classList.remove('quiet');
    clearTimeout(this.timers.plate);
    this.timers.plate = setTimeout(() => this.plate.classList.add('quiet'), 11000);
  }

  banner(no, name, sub, ms = 3200) {
    const b = this.bannerEl;
    b.querySelector('.no').textContent = no;
    b.querySelector('.name').textContent = name;
    b.querySelector('.sub').textContent = sub;
    b.classList.add('on');
    clearTimeout(this.timers.banner);
    this.timers.banner = setTimeout(() => b.classList.remove('on'), ms);
  }

  hint(text, ms = 7000) {
    this.hintEl.textContent = text;
    this.hintEl.classList.toggle('on', !!text);
    clearTimeout(this.timers.hint);
    if (text && ms) this.timers.hint = setTimeout(() => this.hintEl.classList.remove('on'), ms);
  }

  warn(text) {
    if (text === this.last.warn) return;
    this.last.warn = text;
    if (text) this.warnEl.textContent = text;
    this.warnEl.classList.toggle('on', !!text);
  }

  frame(S) {
    const P = S.player, L = this.last;
    const d = clamp(Math.round(S.vd), 1, 4);
    if (L.d !== d) {
      L.d = d;
      document.body.classList.remove('d1', 'd2', 'd3', 'd4');
      document.body.classList.add('d' + d);
      for (const s of this.rail.querySelectorAll('span')) s.classList.toggle('on', +s.dataset.d === d);
    }
    // the red mark slides along the rail, so 2.5 dimensions reads as 2.5
    const mk = Math.round(S.vd * 200);
    if (L.mk !== mk) { L.mk = mk; this.mark.style.transform = `translateX(${(this.rail.firstElementChild.offsetLeft + 1 + (S.vd - 1) * 16).toFixed(1)}px)`; }
    if (L.score !== S.score) { L.score = S.score; this.scoreEl.textContent = S.score.toLocaleString('en-US'); }
    if (L.hp !== P.hp) {
      L.hp = P.hp;
      this.hull.innerHTML = '';
      for (let i = 0; i < P.hpMax; i++) { const b = document.createElement('i'); if (i >= P.hp) b.className = 'off'; this.hull.appendChild(b); }
    }
    const fk = S.foldEnabled ? Math.round(S.fold * 20) : -1;
    if (L.fold !== fk) {
      L.fold = fk;
      this.folds.innerHTML = '';
      document.body.classList.toggle('fold', S.foldEnabled);
      if (S.foldEnabled) for (let i = 0; i < 3; i++) {
        const b = document.createElement('i'), f = document.createElement('b');
        f.style.width = clamp(S.fold - i, 0, 1) * 100 + '%';
        b.appendChild(f); this.folds.appendChild(b);
      }
    }
    const boss = S.enemies.find((e) => e.type === 'boss');
    if (!!boss !== !!L.boss) { L.boss = !!boss; this.boss.hidden = !boss; }
    if (boss) this.boss.querySelector('i').style.width = clamp(boss.hp / boss.hpMax, 0, 1) * 100 + '%';
    if (S.vd > 3.02) this.drawGauge(S);
  }

  // Where everything sits along w: a dot plot, with each body's reach drawn as a bar.
  drawGauge(S) {
    const c = this.gauge, dpr = Math.min(devicePixelRatio || 1, 2);
    const W = c.clientWidth, H = c.clientHeight;
    if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const ax = 20, top = 22, bot = H - 22, R = W_MAX + 1.5;
    const Y = (w) => (top + bot) / 2 - (w / R) * ((bot - top) / 2);
    g.strokeStyle = INK; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(ax, Y(W_MAX)); g.lineTo(ax, Y(-W_MAX));
    for (let w = -6; w <= 6; w += 3) { g.moveTo(ax, Y(w)); g.lineTo(ax - 3, Y(w)); }
    g.stroke();
    g.font = `italic 11px ${SERIF}`; g.fillStyle = GREY; g.textAlign = 'center';
    g.fillText('ana', W / 2, 13); g.fillText('kata', W / 2, H - 6);
    const P = S.player;
    let i = 0;
    for (const e of S.enemies) {
      const x = ax + 9 + (i++ % 5) * 5.2;
      const solid = Math.abs(e.p[3] - P.p[3]) < e.Rw;
      g.strokeStyle = solid ? INK : FAINT; g.lineWidth = solid ? 1.6 : 1.1;
      g.beginPath(); g.moveTo(x, Y(clamp(e.p[3] + e.Rw, -R, R))); g.lineTo(x, Y(clamp(e.p[3] - e.Rw, -R, R))); g.stroke();
    }
    g.strokeStyle = RED; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(ax - 7, Y(P.p[3])); g.lineTo(W - 5, Y(P.p[3])); g.stroke();
    g.fillStyle = RED; g.font = `italic 10px ${SERIF}`; g.textAlign = 'left';
    g.fillText('w', 3, Y(P.p[3]) - 3);
  }

  over(S, title) {
    $('overEyebrow').textContent = title;
    $('overScore').textContent = S.score.toLocaleString('en-US');
    const tot = S.kills.reduce((a, b) => a + b, 0);
    const secs = S.timeIn.reduce((a, b) => a + b, 0);
    $('overLine').textContent = `${tot} bodies resolved in ${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}, across four kinds of space.`;
    const names = ['', 'Lineland', 'Flatland', 'Spaceland', 'Hyperland'];
    const mk = Math.max(1, ...S.kills);
    let h = '<tr><th>View</th><th style="text-align:right">Time</th><th style="text-align:right">Bodies</th><th></th></tr>';
    for (let d = 1; d <= 4; d++) {
      const t = S.timeIn[d];
      h += `<tr><td>${d}D &nbsp;<i>${names[d]}</i></td><td class="n">${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}</td><td class="n">${S.kills[d]}</td><td class="bar"><i style="width:${(S.kills[d] / mk) * 100}%"></i></td></tr>`;
    }
    $('tally').innerHTML = h;
    $('over').hidden = false;
  }
}

// Figure 1 on the title page: one ring, tumbling, shown as a Linelander, a Flatlander
// and a Spacelander would each meet it. The three panels are computed from the same mesh.
export class TitleFigure {
  constructor(canvas) {
    this.c = canvas;
    this.q = qAxis(1, 0, 0, 1.1);
    this.th = 1.1;
    this.loops = []; this.iv = [];
    this.m = new Float32Array(9);
    this.order = null;
  }
  draw(dt) {
    const c = this.c, dpr = Math.min(devicePixelRatio || 1, 2), W = c.clientWidth, H = c.clientHeight;
    if (!W) return;
    if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    // Turning about the Linelander's own axis: the line always meets the ring twice,
    // while the plane meets it as two discs that widen into a band when it lies flat.
    this.th += dt * 0.5;
    qMul(qAxis(0, 1, 0, 0.14), qAxis(1, 0, 0, this.th, []), this.q);
    const ring = models.ring, q = this.q;
    const pw = W / 3, sc = Math.min(pw * 0.36, (H - 34) * 0.42), cy = (H - 22) / 2;
    const loops = sliceMesh(ring, 0, 0, 0, q, 1, 0, this.loops);
    const iv = cutLoops(loops, 0, this.iv);

    // Lineland
    let cx = pw * 0.5;
    g.strokeStyle = INK; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(cx - sc * 1.25, cy); g.lineTo(cx + sc * 1.25, cy); g.stroke();
    g.fillStyle = INK;
    for (let i = 0; i < iv.length; i += 2) g.fillRect(cx + iv[i] * sc, cy - 4.5, (iv[i + 1] - iv[i]) * sc, 9);

    // Flatland
    cx = pw * 1.5;
    g.setLineDash([1, 3]); g.strokeStyle = GREY; g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(cx - sc * 1.25, cy); g.lineTo(cx + sc * 1.25, cy); g.stroke();
    g.setLineDash([]);
    g.beginPath();
    for (const L of loops) {
      g.moveTo(cx + L[0] * sc, cy - L[1] * sc);
      for (let i = 2; i < L.length; i += 2) g.lineTo(cx + L[i] * sc, cy - L[i + 1] * sc);
      g.closePath();
    }
    g.fillStyle = '#efe2c8'; g.fill('evenodd');
    g.strokeStyle = INK; g.lineWidth = 1.1; g.stroke();

    // Spaceland: the mesh itself, flat-painted, with the cutting plane drawn through it
    cx = pw * 2.5;
    const m = qMat(q, this.m), pos = ring.pos, col = ring.col, idx = ring.idx, T = idx.length / 3;
    const ct = Math.cos(1.08), st = Math.sin(1.08);       // tip the view so the plane reads as a plane
    if (!this.proj) { this.proj = new Float32Array(pos.length); this.order = new Uint32Array(T); this.depth = new Float32Array(T); }
    const pr = this.proj;
    for (let i = 0; i < pos.length; i += 3) {
      const x = m[0] * pos[i] + m[1] * pos[i + 1] + m[2] * pos[i + 2];
      const y = m[3] * pos[i] + m[4] * pos[i + 1] + m[5] * pos[i + 2];
      const z = m[6] * pos[i] + m[7] * pos[i + 1] + m[8] * pos[i + 2];
      pr[i] = x; pr[i + 1] = y * ct + z * st; pr[i + 2] = -y * st + z * ct;   // screen x, screen up, depth toward viewer
    }
    for (let t = 0; t < T; t++) { this.order[t] = t; this.depth[t] = pr[idx[t * 3] * 3 + 2] + pr[idx[t * 3 + 1] * 3 + 2] + pr[idx[t * 3 + 2] * 3 + 2]; }
    const dep = this.depth;
    const ord = Array.from(this.order).sort((a, b) => dep[a] - dep[b]);
    const plane = (front) => {
      g.save();
      g.beginPath();
      if (front) g.rect(0, cy, W, H); else g.rect(0, 0, W, cy);
      g.clip();
      g.beginPath(); g.ellipse(cx, cy, sc * 1.3, sc * 1.3 * ct, 0, 0, TAU);
      g.fillStyle = 'rgba(255,255,248,0.55)'; g.fill();
      g.strokeStyle = GREY; g.lineWidth = 0.6; g.setLineDash([2, 3]); g.stroke();
      g.restore();
    };
    const tri = (t, below) => {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c2 = idx[t * 3 + 2] * 3;
      const ux = pr[b] - pr[a], uy = pr[b + 1] - pr[a + 1], vx = pr[c2] - pr[a], vy = pr[c2 + 1] - pr[a + 1];
      const nz = ux * vy - uy * vx;
      if (nz <= 0) return;
      // which side of the cutting plane (world z before the view tilt)
      const zc = (pr[a + 1] * st + pr[a + 2] * ct + pr[b + 1] * st + pr[b + 2] * ct + pr[c2 + 1] * st + pr[c2 + 2] * ct) / 3;
      if ((zc < 0) !== below) return;
      const uz = pr[b + 2] - pr[a + 2], vz = pr[c2 + 2] - pr[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nl = Math.hypot(nx, ny, nz) || 1;
      const lit = clamp((-0.45 * nx + 0.65 * ny + 0.6 * nz) / nl, 0, 1);
      const band = lit > 0.62 ? 1.08 : lit > 0.3 ? 0.86 : 0.6;
      const r = (col[a] + col[b] + col[c2]) / 3, gg = (col[a + 1] + col[b + 1] + col[c2 + 1]) / 3, bb = (col[a + 2] + col[b + 2] + col[c2 + 2]) / 3;
      const cool = band < 0.7 ? 1.15 : 1;
      g.fillStyle = `rgb(${Math.min(255, r * band * 255) | 0},${Math.min(255, gg * band * 255) | 0},${Math.min(255, bb * band * cool * 255) | 0})`;
      g.strokeStyle = g.fillStyle; g.lineWidth = 0.6;
      g.beginPath();
      g.moveTo(cx + pr[a] * sc, cy - pr[a + 1] * sc); g.lineTo(cx + pr[b] * sc, cy - pr[b + 1] * sc); g.lineTo(cx + pr[c2] * sc, cy - pr[c2 + 1] * sc);
      g.closePath(); g.fill(); g.stroke();
    };
    for (const t of ord) tri(t, true);
    plane(false); plane(true);
    for (const t of ord) tri(t, false);

    g.fillStyle = GREY; g.textAlign = 'center';
    g.font = `13px ${SERIF}`;
    ['1D', '2D', '3D'].forEach((s, i) => g.fillText(s, pw * (i + 0.5), H - 4));
  }
}
