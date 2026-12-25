// Loose paint and stray ink: splashes, leaves, sparks, wakes, and the marks a run leaves on the page.
import { clamp, rng, damp, TAU, W_MAX } from '../core.js';

const r = rng(99), R1 = () => r() * 2 - 1, pick = (a) => a[(r() * a.length) | 0];
const GORE = [[0.62, 0.13, 0.46], [0.86, 0.26, 0.46], [1.0, 0.48, 0.38], [0.30, 0.09, 0.36], [0.97, 0.86, 0.74]];
const FIRE = [[1.0, 0.86, 0.46], [1.0, 0.62, 0.22], [1.0, 0.95, 0.78]];

export class Fx {
  constructor() { this.dabs = []; this.marks = []; this.lights = []; this.tips = [[], []]; this.path = []; this.shake = 0; this.flash = 0; this.hurt = 0; this.pops = []; this.slivers = []; this.dustT = 0; }

  dab(p, v, o) {
    if (this.dabs.length > 720) this.dabs.splice(0, 30);
    this.dabs.push({ x: p[0], y: p[1], h: p[2], vx: v[0], vy: v[1], vh: v[2], s: o.s, cell: o.cell ?? 14, c: o.c, g: o.g || 0, t: 0, life: o.life, grav: o.grav ?? 9, drag: o.drag ?? 1.4, a: o.a ?? r() * TAU, spin: o.spin ?? R1() * 4, st: o.st || 1, grow: o.grow || 0 });
  }
  mark(x, y, rad, kind, tone, life, o = {}) { this.marks.push({ x, y, r: rad, k: kind, tone, t: 0, life, grow: o.grow || 0, a: o.a || 0, min: o.min || 0, al: o.al || 1, stay: !!o.stay }); if (this.marks.length > 420) this.marks.splice(0, 40); }
  light(p, col, power, life) { this.lights.push({ p: [p[0], p[1], p[2]], col, power, t: 0, life }); if (this.lights.length > 8) this.lights.shift(); }
  pop(p, text, o = {}) { this.pops.push({ p: p.slice(), text, t: 0, life: o.life || 1.1, big: !!o.big, tone: o.tone || 0, me: !!o.me }); if (this.pops.length > 14) this.pops.shift(); }

  // on a line there is only one way to come apart
  sliver(p, size, n, tone = 0) { for (let i = 0; i < n; i++) { const a = (i / (n - 1)) * 2 - 1; this.slivers.push({ p: p.slice(), at: a * size * 0.8, v: a * (7 + 9 * r()) + R1() * 2, h: size * (0.16 + 0.22 * r()), t: 0, life: 0.34 + 0.3 * r(), tone }); } if (this.slivers.length > 90) this.slivers.splice(0, 20); }

  // d: which way it was struck
  splash(p, d, size, n, cols, hot) {
    const base = [d[0] * 7, d[1] * 7, 0];
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, z = R1(), c = Math.sqrt(1 - z * z), sp = (5 + 15 * r()) * (0.6 + size * 0.28);
      this.dab([p[0] + c * Math.cos(a) * size * 0.3, p[1] + c * Math.sin(a) * size * 0.3, p[2] + z * size * 0.3], [base[0] + c * Math.cos(a) * sp, base[1] + c * Math.sin(a) * sp, base[2] + z * sp + 2],
        { s: size * (0.22 + 0.4 * r()), cell: pick([11, 14, 12, 13, 14]), c: pick(cols), life: 0.5 + 0.7 * r(), st: 1 + r() * 0.6, grav: 13, drag: 1.9 });
    }
    for (let i = 0; i < 3 + size; i++) this.dab([p[0] + R1() * size * 0.4, p[1] + R1() * 0.4, p[2] + R1() * size * 0.4], [base[0] * 0.5 + R1() * 2, base[1] * 0.5 + R1() * 2, R1() * 2], { s: size * (0.8 + r() * 0.8), cell: pick([12, 13]), c: pick(cols), life: 0.22 + 0.16 * r(), grav: 0, grow: size * 3.2, spin: R1() });
    if (hot) for (let i = 0; i < 5 + size * 2; i++) this.dab(p, [R1() * 9 * size * 0.5, R1() * 9 * size * 0.5, R1() * 9 * size * 0.5], { s: size * (0.25 + 0.35 * r()), cell: 15, c: pick(FIRE), g: 1, life: 0.16 + 0.24 * r(), grav: 0, drag: 3 });
  }

  event(e, G) {
    const p = e.p, q = G.P.p, D = p ? Math.hypot(p[0] - q[0], p[1] - q[1]) || 1 : 1, d = p ? [(p[0] - q[0]) / D, (p[1] - q[1]) / D] : [0, 1];      // d: from you to it
    switch (e.type) {
      case 'hit':
        for (let i = 0; i < 2; i++) this.dab(p, [R1() * 7 - d[0] * 5 * r(), R1() * 7 - d[1] * 5 * r(), R1() * 7 + 2], { s: 0.16 + 0.2 * r(), cell: 14, c: pick(GORE), life: 0.3, grav: 8 });
        this.dab(p, [0, 0, 0], { s: 0.7, cell: 15, c: FIRE[0], g: 1, life: 0.07, grav: 0 });
        this.mark(p[0], p[1], 0.35, 5, 0, 0.16, { grow: 3 });
        break;
      case 'ping':
        for (let i = 0; i < 3; i++) this.dab(p, [R1() * 8 - d[0] * (4 + 8 * r()), R1() * 8 - d[1] * (4 + 8 * r()), R1() * 9 + 2], { s: 0.12 + 0.1 * r(), cell: 11, c: [1, 0.94, 0.82], g: 0.8, life: 0.22, grav: 10, st: 1.6 });
        this.mark(p[0], p[1], 0.3, 1, 0, 0.18, { grow: 4 });
        break;
      case 'kill': {
        const f = e.f, size = f.R * (e.big ? 1.6 : 1);
        this.splash(p, d, size, Math.round((e.big ? 34 : 13) + f.R * 5), f.type === 'shard' ? [[0.3, 0.62, 0.8], [0.72, 0.92, 0.96], [0.98, 0.52, 0.66]] : GORE, true);
        this.light(p, [1.0, 0.62, 0.3], e.big ? 16 : 5 + f.R * 2, e.big ? 0.8 : 0.35);
        this.shake = Math.max(this.shake, e.big ? 0.9 : f.R > 2 ? 0.34 : 0.1);
        this.mark(p[0], p[1], f.R * 0.7, 5, 0, 0.42, { grow: f.R * 3.4 }); this.mark(p[0], p[1], f.R * 0.4, 1, 0, 0.55, { grow: f.R * 4.5 });
        this.mark(p[0], p[1], 0.42, 3, 0, 24, { stay: true, al: 0.6, min: 3 });
        this.pop(p, '' + e.pts, { big: e.big || e.pts > 150 });
        if (G.vd < 1.4) this.sliver(p, f.R * 1.1, e.big ? 11 : 6);
        break;
      }
      case 'through': if (G.vd < 1.4) this.sliver(p, e.f.R * 1.2, 5, 1); this.shake = Math.max(this.shake, 0.35); break;
      case 'wrap': for (const l of [this.slivers, this.pops, this.lights]) for (const q of l) { q.p[0] += e.d[0]; q.p[1] += e.d[1]; } for (const q of this.dabs) { q.x += e.d[0]; q.y += e.d[1]; } break;
      case 'crushed': this.shake = Math.max(this.shake, 0.4); if (G.vd < 1.4) this.sliver(p, e.f.R, 7); else this.splash(p, [0, 0], e.f.R, 10, GORE, false); break;
      case 'press': this.shake = Math.max(this.shake, 0.12 + 0.3 * e.n); break;
      case 'rubble': this.splash(p, [0, 0], 2.6, 12, [[0.2, 0.18, 0.15], [0.4, 0.37, 0.32], [0.62, 0.58, 0.5]], false); for (let i = 0; i < 9; i++) this.mark(p[0] + R1() * 7, p[1] + R1() * 3.4, 0.5 + 0.9 * r(), i % 3 ? 5 : 1, 0, 0.5 + 0.5 * r(), { grow: 2.5, a: r() * 3 }); if (e.pts) this.pop(p, '' + e.pts, { big: true, life: 1.6 }); break;
      case 'burst': for (let i = 0; i < 5; i++) this.splash([p[0] + R1() * 5, p[1] + R1() * 5, p[2] + R1() * 4], [0, 0], 3.4, 26, GORE, true); this.light(p, [1, 0.6, 0.35], 40, 1.4); this.shake = 1.3; this.flash = 1; for (let i = 0; i < 4; i++) this.mark(p[0], p[1], 2 + i * 2, 1, 0, 1.2, { grow: 16 }); break;
      case 'thread':
        for (let i = 0; i < 34; i++) { const a = (i / 34) * TAU; this.dab([p[0] + Math.cos(a) * e.f.R * 0.8, p[1], p[2] + Math.sin(a) * e.f.R * 0.8], [Math.cos(a) * 7, 0, Math.sin(a) * 7], { s: 0.4 + 0.3 * r(), cell: 14, c: pick(FIRE), g: 0.9, life: 0.7, grav: 2 }); }
        this.light(p, [1, 0.8, 0.4], 9, 0.5); this.pop(p, 'threaded  ' + e.pts, { big: true }); this.mark(p[0], p[1], e.f.R * 0.6, 1, 1, 0.7, { grow: 9 }); this.flash = Math.max(this.flash, 0.35);
        break;
      case 'leaves': {
        const s = p[3] / W_MAX, pine = e.kind === 'pine';
        const cols = s > 0.35 && !pine ? [[0.9, 0.46, 0.1], [0.74, 0.2, 0.1], [0.97, 0.7, 0.2]] : s < -0.4 ? [[0.95, 0.96, 1], [0.86, 0.9, 0.98]] : [[0.3, 0.48, 0.14], [0.45, 0.58, 0.18], [0.18, 0.36, 0.16]];
        for (let i = 0; i < 5; i++) this.dab([p[0] + R1() * 1.4, p[1] + R1(), p[2] + R1() * 0.8], [R1() * 6, R1() * 6, R1() * 5 + 2], { s: 0.35 + 0.35 * r(), cell: pick(pine ? [6, 7] : [4, 5, 0]), c: pick(cols), life: 1.1, grav: 3, drag: 2.2, spin: R1() * 8 });
        break;
      }
      case 'skim':
        for (let i = 0; i < 3; i++) this.dab([p[0] + R1() * 1.2, p[1] + R1(), p[2] - 0.7], [R1() * 3 + G.P.v[0] * 0.3, R1() * 3 + G.P.v[1] * 0.3, 3 + 4 * r()], e.wet ? { s: 0.3 + 0.35 * r(), cell: 13, c: [0.93, 0.97, 0.98], life: 0.6, grav: 14 } : { s: 0.3 + 0.2 * r(), cell: 8, c: G.P.p[3] < -2 ? [0.95, 0.96, 1] : [0.46, 0.56, 0.18], life: 0.5, grav: 11 });
        break;
      // ---------------------------------------------------------------- other worlds
      case 'insight': this.flash = Math.max(this.flash, 0.55); this.mark(p[0], p[1], 2, 1, 1, 0.9, { grow: 58 }); this.mark(p[0], p[1], 1, 1, 1, 0.7, { grow: 34 }); this.light(p, [1, 0.86, 0.5], 3.6, 0.9); break;
      case 'rank': this.mark(p[0], p[1], 1.4, 1, 1, 0.3, { grow: 9 }); break;
      case 'refuse': case 'ting': this.mark(p[0], p[1], 0.4, 1, 0, 0.22, { grow: 5 }); this.dab(p, [R1() * 5, R1() * 5, 4 + R1() * 3], { s: 0.14, cell: 11, c: [1, 0.95, 0.85], g: 0.8, life: 0.25, grav: 10, st: 1.6 }); break;
      case 'split': this.mark(p[0], p[1], 0.5, 1, 0, 0.35, { grow: 7 }); break;
      case 'fell': this.shake = Math.max(this.shake, 0.8); this.flash = Math.max(this.flash, 0.3); break;
      case 'step': { const near = Math.max(0, 1 - D / 46); this.shake = Math.max(this.shake, 0.42 * near); this.mark(p[0], p[1], 1.4, 1, 0, 0.5, { grow: 6 }); for (let i = 0; i < 7; i++) { const a = r() * TAU; this.dab([p[0] + Math.cos(a) * 1.3, p[1] + Math.sin(a) * 1.3, 0.3], [Math.cos(a) * 5, Math.sin(a) * 5, 2 + 3 * r()], { s: 0.4 + 0.5 * r(), cell: 13, c: [0.55, 0.50, 0.38], life: 0.6, grav: 9 }); } break; }
      case 'stab': this.mark(p[0], p[1], 0.6, 5, 1, 0.4, { grow: 3 }); this.splash(p, [0, 0], 0.7, 4, [[0.46, 0.42, 0.48], [0.62, 0.2, 0.2]], false); break;
      case 'across': this.mark(p[0], p[1], 1.2, 1, 1, 0.4, { grow: 12 }); if (e.n > 1) this.pop(p, e.n + ' turns saved'); break;
      case 'pair': this.mark(p[0], p[1], e.out ? 3.2 : 0.4, 1, 1, 0.45, { grow: e.out ? -6 : 10 }); this.light(p, [1, 0.9, 0.6], 4, 0.3); break;
      case 'side': if (e.corner) { this.mark(p[0], p[1], 1.6, 5, 1, 0.5, { grow: 7 }); this.splash(p, d, 1.6, 16, [[0.86, 0.74, 0.50], [0.98, 0.92, 0.72], [0.6, 0.4, 0.2]], true); this.shake = Math.max(this.shake, 0.35); } break;
      case 'perhaps': this.mark(p[0], p[1], 1, 1, 1, 0.5, { grow: 9 }); if (!this.pops.some((q) => q.t < 0.8 && q.text[0] === 'n')) this.pop(p, e.self ? 'not that one' : 'not you', { tone: 1 }); this.light(p, [0.7, 0.9, 1], 2.6, 0.35); break;
      case 'fall': this.shake = 1; this.flash = 0.6; break;
      case 'stop': this.flash = Math.max(this.flash, 0.35); break;
      case 'unfold': this.flash = Math.max(this.flash, 0.25); break;
      case 'undie': for (let i = 0; i < 9; i++) { const a = r() * TAU, z = R1() * 2, k = 2.4 + 2 * r(); this.dab([p[0] + Math.cos(a) * k, p[1] + Math.sin(a) * k, p[2] + z], [-Math.cos(a) * k * 4, -Math.sin(a) * k * 4, -z * 4], { s: 0.3 + 0.3 * r(), cell: pick([11, 14, 12]), c: pick(GORE), life: 0.24, grav: 0, drag: 0 }); } this.mark(p[0], p[1], 3.4, 1, 0, 0.26, { grow: -11 }); break;
      case 'home': this.mark(p[0], p[1], 1.9, 1, 1, 0.16, { grow: -8 }); break;
      case 'unhurt': this.flash = Math.max(this.flash, 0.4); this.mark(p[0], p[1], 9, 1, 1, 0.5, { grow: -15 }); this.pop(p, 'that did not happen', { big: true, tone: 1, life: 1.7 }); break;
      case 'clang': this.shake = Math.max(this.shake, 0.4); break;
      case 'crunch': this.shake = Math.max(this.shake, 1); this.flash = Math.max(this.flash, 0.3); if (e.n) { this.pop(p, e.n + ' inside', { big: true, life: 2.2 }); } break;
      case 'crumble': for (let i = 0; i < 9; i++) this.dab(p, [R1() * 5, R1() * 5, R1() * 4 + 2], { s: 0.3 + 0.4 * r(), cell: pick([4, 5, 14]), c: pick([[0.62, 0.46, 0.24], [0.78, 0.60, 0.34], [0.45, 0.32, 0.18]]), life: 0.9, grav: 6, drag: 2 }); break;
      case 'dust':
        if (this.dustT > 0) break; this.dustT = 0.05;
        this.dab(p, [R1() * 3, R1() * 3, 4 * r() + 2], { s: 0.3, cell: 14, c: p[3] < -2 ? [0.94, 0.95, 1] : [0.55, 0.47, 0.32], life: 0.35, grav: 9 });
        break;
      case 'hurt':
        this.shake = 1; this.hurt = 1; this.light(p, [1, 0.3, 0.2], 9, 0.5);
        for (let i = 0; i < 18; i++) this.dab(p, [R1() * 12, R1() * 12, R1() * 12], { s: 0.2 + 0.3 * r(), cell: pick([11, 14]), c: pick([[0.8, 0.27, 0.16], [0.95, 0.88, 0.72], [0.55, 0.3, 0.14]]), life: 0.7, grav: 12 });
        this.mark(p[0], p[1], 1, 1, 1, 0.8, { grow: 7 }); this.mark(p[0], p[1], 0.9, 1, 1, 40, { stay: true, min: 4 });
        break;
      case 'dead': this.shake = 1.6; this.splash(p, [0, 0], 2.6, 44, [[0.8, 0.27, 0.16], [0.95, 0.88, 0.72], [0.55, 0.3, 0.14], [0.1, 0.42, 0.45]], true); this.light(p, [1, 0.7, 0.4], 26, 1.2); break;
      case 'pulse':
        for (let i = 0; i < 46; i++) { const a = (i / 46) * TAU; this.dab([p[0] + Math.cos(a), p[1] + Math.sin(a), p[2] - 0.1], [Math.cos(a) * e.r * 4.6, Math.sin(a) * e.r * 4.6, R1() * 0.6], { s: 0.55 + 0.4 * r(), cell: 11, c: [0.99, 0.96, 0.86], g: 0.65, life: 0.34, grav: 0, drag: 3.2, a: a, spin: 0, st: 1.5 }); }
        this.mark(p[0], p[1], 0.6, 1, 1, 0.5, { grow: e.r * 2 }); this.mark(p[0], p[1], 0.2, 1, 1, 0.6, { grow: e.r * 1.6 }); this.flash = Math.max(this.flash, 0.5); this.light(p, [1, 0.95, 0.8], 7, 0.4);
        break;
      case 'dash': for (let i = 0; i < 9; i++) this.dab([q[0] + R1() * 1.2, q[1] + R1() * 1.2, q[2] + R1() * 0.5], [-(G.R[0] * G.P.dashDir[0] + G.F[0] * G.P.dashDir[1]) * 9 + R1() * 2, -(G.R[1] * G.P.dashDir[0] + G.F[1] * G.P.dashDir[1]) * 9 + R1() * 2, 0], { s: 0.35 + 0.25 * r(), cell: 11, c: [0.98, 0.95, 0.86], g: 0.3, life: 0.3, grav: 0, st: 1.8 }); break;
      case 'graze': this.dab(p, [R1() * 4, R1() * 4, 5], { s: 0.26, cell: 15, c: FIRE[2], g: 1, life: 0.18, grav: 0 }); this.mark(p[0], p[1], 0.5, 1, 1, 0.25, { grow: 3 }); break;
      case 'fizzle': this.dab(p, [R1() * 3, R1() * 3, R1() * 3], { s: 0.5, cell: 12, c: [1, 0.6, 0.72], g: 0.6, life: 0.2, grav: 0, grow: 2 }); this.mark(p[0], p[1], 0.3, 1, 0, 0.2, { grow: 3 }); break;
      case 'volley': this.light(p, [1, 0.35, 0.55], 4, 0.25); break;
      case 'roar': this.shake = 1.2; this.flash = 0.7; break;
      case 'arrive': if (!e.yours) this.flash = Math.max(this.flash, 0.25); break;
      case 'bump': for (let i = 0; i < 5; i++) this.dab([p[0] - e.n[0] * 0.6, p[1] - e.n[1] * 0.6, p[2] - 0.2], [e.n[0] * 4 + R1() * 4, e.n[1] * 4 + R1() * 4, R1() * 3 + 2], { s: 0.2 + 0.2 * r(), cell: 14, c: p[3] < -2 ? [0.94, 0.95, 1] : [0.55, 0.47, 0.32], life: 0.4, grav: 9 }); this.mark(p[0] - e.n[0] * 0.5, p[1] - e.n[1] * 0.5, 0.4, 1, 0, 0.25, { grow: 3 }); this.shake = Math.max(this.shake, 0.12); break;
      case 'cut': this.dabs.length = this.marks.length = this.lights.length = this.slivers.length = this.pops.length = this.path.length = this.tips[0].length = this.tips[1].length = 0; break;
      case 'drop': this.pop(p, 'a patch', { life: 1.6, tone: 1 }); this.light(p, [1, 0.8, 0.5], 6, 0.6); break;
      case 'mend': if (e.patch) { this.pop(p, G.vd < 1.3 ? 'mended' : 'hull mended', { big: true, life: 1.5, tone: 1, me: true }); this.mark(p[0], p[1], 0.8, 1, 1, 0.7, { grow: 7 }); this.flash = Math.max(this.flash, 0.25); for (let i = 0; i < 16; i++) { const a = r() * TAU; this.dab(p, [Math.cos(a) * 6, Math.sin(a) * 6, 2 + 4 * r()], { s: 0.35, cell: 15, c: pick(FIRE), g: 1, life: 0.6, grav: 4 }); } } break;
      case 'clean': this.pop(G.P.p, 'unmarked  +500', { big: true, life: 2, tone: 1 }); break;
    }
  }

  step(dt, dtr, G) {
    const P = G.P;
    this.dustT -= dt; this.shake = Math.max(0, this.shake - dtr * 2.6); this.flash = Math.max(0, this.flash - dtr * 2.4); this.hurt = Math.max(0, this.hurt - dtr * 1.5);
    for (const d of this.dabs) {
      d.t += dt;
      const k = Math.exp(-d.drag * dt);
      d.vx *= k; d.vy *= k; d.vh = d.vh * k - d.grav * dt * G.a[2];
      d.x += d.vx * dt; d.y += d.vy * dt; d.h += d.vh * dt; d.a += d.spin * dt; d.s += d.grow * dt;
    }
    this.dabs = this.dabs.filter((d) => d.t < d.life);
    for (const m of this.marks) { m.t += dt; m.r += m.grow * dt * Math.exp(-4 * m.t); }
    this.marks = this.marks.filter((m) => m.t < m.life);
    for (const q of this.slivers) { q.t += dt; q.at += q.v * dt; q.v *= Math.exp(-3 * dt); } this.slivers = this.slivers.filter((q) => q.t < q.life);
    for (const l of this.lights) l.t += dtr;
    this.lights = this.lights.filter((l) => l.t < l.life);
    for (const q of this.pops) { q.t += dtr; q.p[2] += 1.6 * dt; }
    this.pops = this.pops.filter((q) => q.t < q.life);
    // wakes from the wing tips, and the thin red line of where you have been
    const q = P.q, tip = (sx) => { const x = 1.36 * sx, y = -0.42, tx = 2 * (q[1] * 0 - q[2] * y), ty = 2 * (q[2] * x - q[0] * 0), tz = 2 * (q[0] * y - q[1] * x); return [P.p[0] + x + q[3] * tx + (q[1] * tz - q[2] * ty), P.p[1] + y + q[3] * ty + (q[2] * tx - q[0] * tz), P.p[2] + q[3] * tz + (q[0] * ty - q[1] * tx)]; };
    if (P.alive) for (let i = 0; i < 2; i++) {
      const T = this.tips[i], n = tip(i ? 1 : -1), l = T[0];
      if (!l || Math.hypot(n[0] - l[0], n[1] - l[1], n[2] - l[2]) > 0.28) { n[3] = clamp((Math.hypot(P.v[0], P.v[1]) - 8) / 9, 0, 1) * G.a[2]; T.unshift(n); if (T.length > 40) T.pop(); }
    }
    const l = this.path[0];
    if (P.alive && (!l || Math.hypot(P.p[0] - l[0], P.p[1] - l[1]) > 0.45)) { this.path.unshift([P.p[0], P.p[1]]); if (this.path.length > 90) this.path.pop(); }
  }
}
