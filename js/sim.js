// The rules. One 4D world: every body has a position [x, y, h, w] (x across, y ahead,
// h up, w sideways out of space) and you fly through it along y.
//
// The view has a continuous dimension vd between 1 and 4. Each axis has an "authority"
// a[i]: how far vd has opened it. x is the second axis to open, height the third, w the
// fourth. Along an axis with authority a you steer in proportion a, and the slice you
// live in has a thickness that runs from nothing to everything.
//
//   vd = tide + pull       the tide is where the world sits; the pull is yours
//
// Pulling away from the tide spends tension, which comes back from kills and near misses.
// Collisions are done once, in 3D + w, and every lower view inherits them: a point of a
// plane is inside a cross-section exactly when it is inside the solid that was cut.
import { clamp, lerp, smooth, smoother, damp, TAU, qAxis, qMul, qNorm, qMat, profile, rng, W_MAX } from './core.js';
import { Land, HALF, trunkSdf, baseOf } from './land.js';

export const V0 = 20;                              // cruising speed, units a second
export const SPONGE_D = Math.log(20) / Math.log(3); // Hausdorff dimension of a Menger sponge, 2.7268
const FOLD_RATE = 0.52;                            // dimensions a second, in your time

// R is the size, wk the half-width along w (as a multiple of R), hid how far a body
// wanders across a slice it does not belong to.
export const TYPES = {
  glome:  { label: 'glome',  R: 1.3,  hp: 2,  score: 20,  wk: 1.3, hid: 0.42 },
  shard:  { label: 'shard',  R: 1.2,  hp: 2,  score: 30,  wk: 1.2, hid: 0.08 },
  ring:   { label: 'ring',   R: 2.9,  hp: 9,  score: 60,  wk: 1.2, hid: 0.22 },
  keep:   { label: 'keep',   R: 2.5,  hp: 8,  score: 120, wk: 1.3, hid: 0.10 },
  shell:  { label: 'shell',  R: 2.5,  hp: 8,  score: 160, wk: 1.9, hid: 0.10 },
  urchin: { label: 'urchin', R: 1.9,  hp: 6,  score: 80,  wk: 1.2, hid: 0.30 },
  bead:   { label: 'worm',   R: 1.05, hp: 2,  score: 15,  wk: 1.4, hid: 0.35 },
  sponge: { label: 'sponge', R: 3.2,  hp: 30, score: 400, wk: 1.3, hid: 0.10 },
  heart:  { label: 'heart',  R: 1.7,  hp: 34, score: 500, wk: 5.0, hid: 0.10 },
  gate:   { label: '', R: 3.4, hp: 1e9, score: 0, wk: 9, hid: 0.05 },              // an instrument, offered
  mantle: { label: 'the Bulge', R: 7.5, hp: 1e9, score: 0, wk: 0.42, hid: 0.03 },
};

export const BASE_MODS = { rate: 1, twin: 0, spread: 0, pierce: 0, homing: 0, dmg: 1, tether: 1, graze: 1, pulse: 1, sats: 0, chain: 0, dash: 1 };

let softD = 0, wallD = 0;                          // results of probe()
const _m = new Float32Array(9), _near = [], _q = [0, 0, 0, 1];

export class Sim {
  constructor(seed = 1884) {
    this.rand = rng(seed * 7 + 3);
    this.land = new Land(seed);
    this.t = 0; this.real = 0; this.Y = 0; this.lock = null; this.lockT = -9; this.speed = V0; this.cruise = V0;
    this.tide = 1; this.motion = null; this.pull = 0; this.vd = 1; this.vdv = 0; this.dim = 1; this.a = [1, 0, 0, 0];
    this.reach = [1, 1]; this.tension = 1; this.snap = 0; this.yours = 0; this.wasAway = false; this.freeTension = false;
    this.ts = 1; this.freeze = 0;
    this.eye = 0; this.eyeTarget = 0; this.point = 0;
    this.P = { p: [0, 0, 4.4, 0], v: [0, 0, 0, 0], oy: 0, q: [0, 0, 0, 1], hp: 5, hpMax: 5, inv: 0, cd: 0, dash: 0, dashCd: 0, dashDir: [1, 0], roll: 0, alive: true, r: 0.34, lane: 0, laneT: 0, shotN: 0, leaf: 0 };
    this.mods = { ...BASE_MODS };
    this.foes = []; this.shots = []; this.bolts = []; this.events = []; this.notes = [];
    this.score = 0; this.kills = [0, 0, 0, 0, 0]; this.recent = []; this.mult = 1; this.hits = 0; this.grazes = 0; this.continues = 0; this.threaded = 0;
    this.level = 4.6; this.season = 0;             // where a shut height or a shut w is held for you
    this.log = []; this.marks = []; this.logT = 0; this.nextId = 1; this.god = false;
    this.land.ensure(300);
  }

  ev(type, o = {}) { o.type = type; this.events.push(o); return o; }

  // ================================================================ dimension
  setVd(v) {
    this.vd = clamp(v, 1, 4);
    for (let i = 1; i < 4; i++) this.a[i] = smooth(0, 1, this.vd - i);
    const d = clamp(Math.round(this.vd), 1, 4);
    if (d !== this.dim) { this.dim = d; this.ev('dim', { dim: d }); }
  }
  jump(v) { this.tide = v; this.pull = 0; this.motion = null; this.vdv = 0; this.setVd(v); }

  // Motions of the tide itself.
  foldTo(to, secs) { this.motion = { kind: 'fold', from: this.tide, to, t: 0, dur: secs || 2.4 + 3 * Math.abs(to - this.tide) }; this.ev('fold', { from: this.tide, to, dur: this.motion.dur, world: true }); }
  tideBetween(lo, hi, period = 18) {
    const th = Math.acos(clamp(1 - (2 * (this.tide - lo)) / (hi - lo), -1, 1));
    this.motion = { kind: 'tide', lo, hi, period, th };
    this.ev('swell', { lo, hi });
  }
  ride(at) { this.motion = { kind: 'edge', from: this.tide, at, t: 0 }; this.ev('swell', { lo: Math.floor(at), hi: Math.ceil(at) }); }
  still() { this.motion = null; }

  dial(inp, dt) {
    const m = this.motion;
    if (m) {
      if (m.kind === 'fold') { m.t += dt; this.tide = lerp(m.from, m.to, smoother(m.t / m.dur)); if (m.t >= m.dur) this.motion = null; }
      else if (m.kind === 'tide') { m.th += (TAU / m.period) * dt; this.tide = m.lo + ((m.hi - m.lo) * (1 - Math.cos(m.th))) / 2; }
      else { m.t += dt; const k = smoother(m.t / 5); this.tide = lerp(m.from, m.at, k) + 0.07 * k * Math.sin(m.t * 0.7); }
    }
    this.snap = Math.max(0, this.snap - dt);
    const [lo, hi] = this.reach, can = this.P.alive && this.snap <= 0 && hi > lo;
    let turned = false;
    if (can) {
      if (inp.goto) { this.pull = clamp(inp.goto, lo, hi) - this.tide; turned = true; }
      if (inp.dial) { this.pull += inp.dial; turned = true; }
      const t = clamp(this.tide + this.pull, Math.min(lo, this.tide), Math.max(hi, this.tide));
      this.pull = t - this.tide;
      if (Math.abs(this.pull) < 0.06 && !inp.dial) this.pull = 0;
    } else this.pull = 0;
    if (turned) this.yours = 1;
    const err = this.tide + this.pull - this.vd;
    const want = clamp(err * 2.4, -FOLD_RATE, FOLD_RATE) * (this.motion && !this.pull ? 1.6 : 1);
    this.vdv += (want - this.vdv) * damp(3.4, dt);
    if (Math.abs(err) < 0.002 && Math.abs(this.vdv) < 0.01) { this.vdv = 0; this.setVd(this.tide + this.pull); } else this.setVd(this.vd + this.vdv * dt);
    this.yours = Math.max(0, this.yours - dt * (Math.abs(this.vdv) > 0.12 ? 0 : 1.2));

    // arriving somewhere you chose sends out a pulse
    const near = Math.abs(this.vd - Math.round(this.vd));
    if (near > 0.3) this.wasAway = true;
    if (this.wasAway && near < 0.05 && Math.abs(this.vdv) < 0.3) {
      this.wasAway = false;
      this.ev('arrive', { dim: this.dim, yours: this.yours > 0 });
      if (this.yours > 0 && this.P.alive) this.pulse();
    }
  }

  pulse() {
    const P = this.P.p, R = 8 * this.mods.pulse;
    this.ev('pulse', { p: P.slice(), r: R });
    for (const b of this.bolts) if (Math.hypot(b.x - P[0], b.y - P[1], (b.h - P[2]) * this.a[2]) < R) { b.life = 0; this.ev('fizzle', { p: [b.x, b.y, b.h, b.w] }); }
    for (const f of this.foes) if (f.present && !f.dead && f.type !== 'mantle' && f.type !== 'gate' && Math.hypot(f.p[0] - P[0], f.p[1] - P[1]) < R + f.R && !this.walled(f)) this.wound(f, 1, f.p);
  }

  // ================================================================ geometry
  // Distances from a point to a body's soft part and to its armour.
  probe(f, x, y, h, pw) {
    softD = wallD = 1e9;
    const dw = f.p[3] - pw, dx = x - f.p[0], dy = y - f.p[1], dh = h - f.p[2];
    const far = Math.hypot(dx, dy, dh);
    if (far > f.R * 1.9 + 1.5) { softD = far - f.R * 1.7; return; }
    qMat(f.q, _m);
    const lx = _m[0] * dx + _m[3] * dy + _m[6] * dh, ly = _m[1] * dx + _m[4] * dy + _m[7] * dh, lz = _m[2] * dx + _m[5] * dy + _m[8] * dh;
    const s = f.R * f.s;
    if (s <= 0.02 && f.type !== 'shell') return;
    const X = lx / s, Y = ly / s, Z = lz / s, r3 = Math.hypot(X, Y, Z);
    switch (f.type) {
      case 'ring': softD = (Math.hypot(Math.hypot(X, Z) - 0.82, Y) - 0.21) * s; break;
      case 'shard': softD = (Math.hypot(X, Y - clamp(Y, -1.25, 0.6), Z) - 0.42) * s; break;
      case 'keep':
        // the nucleus sits high in the cup: walled in by any level cut, in plain sight from a little above
        softD = (Math.hypot(X, Y, Z - 0.36) - 0.46) * s;
        wallD = Math.max(Math.abs(Math.hypot(X, Y, Math.min(Z, 0)) - 0.95) - 0.11, Z - 0.52) * s;
        break;
      case 'shell': {
        if (s > 0.02) softD = (r3 - 0.5) * s;
        const k = f.R * f.sWall;
        if (k > 0.05) wallD = (Math.abs(Math.hypot(lx, ly, lz) / k - 0.93) - 0.14) * k;
        break;
      }
      case 'mantle': wallD = (Math.hypot(X / 0.96, Y / 1.16, Z / 0.84) - 0.98) * s * 0.84; break;
      case 'sponge': { const b = Math.max(Math.abs(X), Math.abs(Y), Math.abs(Z)) - 1; if (f.solid > 0.5) softD = b * s; break; }
      default: softD = (r3 - 1.0) * s;
    }
  }

  // Closed to you, in the slice you are in now?
  walled(f) {
    if (f.type === 'keep') return this.a[2] < 0.35;
    if (f.type === 'shell') return f.sWall > 0.35;
    if (f.type === 'sponge') return f.solid <= 0.5;
    return f.type === 'mantle' || (!!f.inside && f.inside.sWall * f.inside.R > 4.2 && !f.inside.dead);
  }

  isPresent(f) {
    const P = this.P.p, a = this.a, s = Math.max(f.s, f.sWall) * f.R;
    if (s <= 0.02) return false;
    return (1 - a[1]) * (f.p[0] - P[0]) ** 2 + (1 - a[2]) * (f.p[2] - P[2]) ** 2 < (s * 0.98) ** 2;
  }

  // ================================================================ you
  flyer(inp, dt, dtr = dt) {
    const P = this.P, a = this.a, p = P.p, v = P.v, q = a[2];
    let sx = inp.mx, sy = inp.my;
    // a finger moves you directly: what it asks for is owed to you and paid off within a few frames, in your own time
    const D = (P.owe ||= [0, 0]);
    if (inp.drag) { D[0] = clamp(D[0] + inp.drag[0], -9, 9); D[1] = clamp(D[1] + inp.drag[1], -9, 9); P.hand = 0.25; }
    P.hand = Math.max(0, (P.hand || 0) - dtr);
    const byHand = P.hand > 0 && P.alive;
    let hx = 0, hy = 0;
    if (byHand) { const e = damp(24, dtr), cap = 46 * dtr; hx = clamp(D[0] * e, -cap, cap); hy = clamp(D[1] * e, -cap, cap); D[0] -= hx; D[1] -= hy; sx = clamp(hx / dtr / 16, -1, 1); sy = clamp(hy / dtr / 14, -1, 1); } else D[0] = D[1] = 0;
    const l = Math.hypot(sx, sy);
    if (l > 1) { sx /= l; sy /= l; }

    P.dashCd -= dt;
    if (inp.dash && P.dashCd <= 0 && P.alive) {
      P.dash = 0.4; P.dashCd = 1.05 / this.mods.dash;
      const vl = Math.hypot(v[0], v[1] + v[2]); P.dashDir = l > 0.25 ? [sx, sy] : byHand && vl > 5 ? [v[0] / vl, (v[1] + v[2]) / vl] : [p[0] > 0 ? -1 : 1, 0];
      P.inv = Math.max(P.inv, 0.46);
      this.ev('dash');
      for (const b of this.bolts) if (Math.hypot(b.x - p[0], b.y - p[1], b.h - p[2]) < 3) { b.life = 0; this.ev('fizzle', { p: [b.x, b.y, b.h, b.w] }); }
    }
    const dashing = P.dash > 0;
    if (dashing) { P.dash -= dt; sx = P.dashDir[0] * 2.5; sy = P.dashDir[1] * 2.2; }
    P.roll = dashing ? smoother(1 - P.dash / 0.4) * TAU * (P.dashDir[0] >= 0 ? 1 : -1) : 0;

    const k = damp(dashing ? 26 : 10, dt), still = byHand && !dashing ? 0 : 1;
    v[0] += (sx * 16.5 * a[1] - v[0]) * k;
    v[1] += (sy * 15 * (1 - q) - v[1]) * k;
    v[2] += (sy * 13 * q - v[2]) * k;
    v[3] += (inp.ws * 5.2 * a[3] - v[3]) * damp(6, dt);
    if (byHand && !dashing) { p[0] += hx * a[1]; P.oy += hy * (1 - q); p[2] += hy * q; }
    if (inp.wdrag) p[3] += inp.wdrag * a[3];

    // an axis that is shut is flown for you: the line looks for a clear lane, the plane keeps level
    if (a[1] < 0.98) {
      P.laneT -= dt;
      if (P.laneT <= 0) { P.laneT = 0.25; P.lane = this.clearLane(); }
      p[0] += (P.lane - p[0]) * (1 - a[1]) * damp(1.6, dt);
    }
    if (q < 0.98) p[2] += (this.level - p[2]) * (1 - q) * damp(0.9, dt);
    if (a[3] < 0.98) p[3] += (this.season - p[3]) * (1 - a[3]) * damp(0.3, dt);
    P.oy = clamp(P.oy + v[1] * dt * still, -6.5, 21);
    if (q > 0.02) P.oy += (0 - P.oy) * q * damp(1.8, dt);

    p[0] = clamp(p[0] + v[0] * dt * still, -HALF, HALF);
    p[1] = this.Y + P.oy;
    p[2] = Math.min(18, p[2] + v[2] * dt * still);
    p[3] = clamp(p[3] + v[3] * dt, -W_MAX, W_MAX);

    P.inv -= dt;
    this.solids(dt);

    // attitude: yaw into the slide, pitch with the climb, roll with both and with the dash
    const yaw = -v[0] * 0.022 * a[1], roll = v[0] * 0.042 * q + P.roll, pitch = v[2] * 0.034 * q;
    qAxis(0, 0, 1, yaw, P.q);
    qMul(P.q, qAxis(1, 0, 0, pitch, _q), P.q);
    qMul(P.q, qAxis(0, 1, 0, roll, _q), P.q);

    P.cd -= dt;
    if (inp.fire && P.cd <= 0 && P.alive) this.shoot(inp);
  }

  clearLane() {
    const p = this.P.p;
    let best = 0, bc = 1e9;
    for (let x = -10; x <= 10; x += 2) {
      let c = Math.abs(x - p[0]) * 0.5 + Math.abs(x) * 0.12;
      for (let y = p[1]; y < p[1] + 46; y += 3) if (this.land.ground(x, y, p[3]) > p[2] - 0.9) c += 9;
      this.land.near(x, p[1] + 22, 26, _near);
      for (const t of _near) if (Math.abs(t.x - x) < 1.3 && t.y > p[1] - 2) c += 6;
      if (c < bc) { bc = c; best = x; }
    }
    return best;
  }

  solids(dt) {
    const P = this.P, p = P.p, q = this.a[2], land = this.land;
    const g = land.ground(p[0], p[1], p[3]);
    if (q > 0.5) {
      if (p[2] < g + 0.85) {
        const rise = land.ground(p[0], p[1] + 1.6, p[3]) - land.ground(p[0], p[1] - 1.6, p[3]);
        if (rise > 2.6 && p[2] < g + 0.4) this.hurt('hill');
        else if (p[2] < g + 0.8 && this.t - (P.skim || 0) > 0.09) { P.skim = this.t; this.ev('skim', { p: p.slice(), wet: g < 0.05 }); }
        p[2] = Math.max(p[2], Math.max(g, 0) + 0.85);
        if (P.v[2] < 0) P.v[2] = 0;
      }
      p[2] = Math.max(p[2], 0.85);
    } else if (this.a[1] > 0.3 && g > p[2] - 0.35) {
      this.hurt('hill');
      const side = land.ground(p[0] + 1.6, p[1] + 1, p[3]) < land.ground(p[0] - 1.6, p[1] + 1, p[3]) ? 1 : -1;
      p[0] = clamp(p[0] + side * 15 * dt, -HALF, HALF);
    }
    P.leaf -= dt;
    land.near(p[0], p[1], 5, _near);
    for (const t of _near) {
      if (this.a[1] > 0.3 && trunkSdf(t, p[0], p[1], p[2], p[3]) < 0.32) {
        this.hurt('trunk');
        P.v[0] += (p[0] >= t.x ? 1 : -1) * 14;
      } else if (P.leaf <= 0 && q > 0.3) {
        const b = baseOf(t, p[3]), r = t.kind === 'pine' ? 3 * t.s * (1 - (p[2] - b - 2.5) / (13.5 * t.s)) : 3.6 * t.s, c = b + 8.7 * t.s;
        if (Math.hypot(p[0] - t.x, p[1] - t.y) < r && (t.kind === 'pine' ? p[2] > b + 2.5 : Math.abs(p[2] - c) < 3 * t.s)) { P.leaf = 0.05; this.ev('leaves', { p: p.slice(), kind: t.kind }); }
      }
    }
    for (const s of land.strips.values()) if (s.archAt && Math.abs(s.archAt.y - p[1]) < 6 && this.archSdf(s.archAt, p[0], p[1], p[2]) < 0.3) { this.hurt('arch'); p[0] += (s.archAt.x - p[0]) * damp(3, dt); }
  }

  archSdf(A, x, y, h) { return Math.hypot(Math.hypot(x - A.x, Math.max(h, 0) * 1.03) - 14.2, (y - A.y) * 0.95) - 3.0; }

  hurt(why) {
    const P = this.P;
    if (P.inv > 0 || !P.alive) return;
    P.inv = 1.7;
    this.hits++;
    this.marks.push({ y: this.Y, k: 'hit', d: this.vd });
    this.ev('hurt', { p: P.p.slice(), why });
    if (this.god) return;
    P.hp--;
    if (P.hp <= 0) { P.alive = false; this.ev('dead', { p: P.p.slice(), why }); }
  }

  // ---------------------------------------------------------------- shots
  // The same fire spread over fewer dimensions is denser: stronger on a page, strongest on a line.
  density() { return this.vd < 2 ? lerp(3, 1.6, this.vd - 1) : lerp(1.6, 1, clamp(this.vd - 2, 0, 1)); }

  lift(f) { return f.type === 'keep' ? 0.48 * f.R * this.a[2] : 0; }       // aim at what shows over the rim

  target(dx, dy, dh, tol) {
    const p = this.P.p, a = this.a;
    let best = null, bs = 1e9;
    for (const f of this.foes) {
      if (!f.present || f.dead || f.type === 'mantle' || f.type === 'gate') continue;
      const ex = f.p[0] - p[0], ey = f.p[1] - p[1], eh = f.p[2] + this.lift(f) - p[2], d = Math.hypot(ex, ey, eh);
      if (d > 95 || d < 1) continue;
      const c = (ex * dx + ey * dy + eh * dh) / d, ang = Math.acos(clamp(c, -1, 1));
      if (ang > tol + Math.atan2(f.R * 0.7, d)) continue;
      const s = ang * 30 + d * 0.12 + (this.walled(f) ? 6 : 0);
      if (s < bs) { bs = s; best = f; }
    }
    return best;
  }

  shoot(inp) {
    const P = this.P, p = P.p, a = this.a, M = this.mods;
    P.cd = 0.118 / M.rate;
    let dx = 0, dy = 1, dh = 0, tol = 0.5;
    if (inp.aim) {
      dx = inp.aim[0] - p[0]; dy = inp.aim[1] - p[1]; dh = (inp.aim[2] - p[2]) * a[2];
      if (a[1] < 1) dx *= a[1];
      const l = Math.hypot(dx, dy, dh) || 1; dx /= l; dy /= l; dh /= l;
      tol = 0.13;
    } else dx = clamp(P.v[0] / 16, -1, 1) * 0.16 * a[1];
    const f = this.target(dx, dy, dh, tol);
    this.lock = f; this.lockT = this.real;
    if (f) {
      const d = Math.hypot(f.p[0] - p[0], f.p[1] - p[1], f.p[2] - p[2]), lead = d / 100;
      dx = f.p[0] + f.v[0] * lead - p[0]; dy = f.p[1] + f.v[1] * lead - p[1]; dh = (f.p[2] + this.lift(f) + f.v[2] * lead - p[2]) * a[2];
      dx *= a[1] < 0.05 ? 0 : 1;
    }
    if (a[1] < 0.05) { dx = 0; dy = Math.sign(dy) || 1; dh = 0; }
    const l = Math.hypot(dx, dy, dh) || 1; dx /= l; dy /= l; dh /= l;
    const dmg = M.dmg * this.density() * 0.5, pierce = M.pierce + (a[1] < 0.5 ? 99 : 0);
    const add = (off, ang, w = 0) => {
      const c = Math.cos(ang), s = Math.sin(ang), vx = dx * c + dy * s, vy = dy * c - dx * s, side = off * a[1];
      this.shots.push({ x: p[0] + side * dy + vx * 0.9, y: p[1] - side * dx + vy * 0.9, h: p[2] + dh * 0.9, w: p[3] + w, vx: vx * 100, vy: vy * 100, vh: dh * 100, life: 0.95, dmg, pierce, hit: null, home: M.homing, sat: !!w });
    };
    add(-0.62, 0); add(0.62, 0);
    if (M.twin) { add(-1.15, 0); add(1.15, 0); }
    if (M.spread && a[1] > 0.3) for (let i = 1; i <= M.spread; i++) { add(-0.8, -0.13 * i); add(0.8, 0.13 * i); }
    P.shotN++;
    this.ev('shot', { n: P.shotN });
  }

  fly(dt) {
    const p = this.P.p, V = this.speed;
    for (const s of this.shots) {
      s.life -= dt;
      if (s.home && s.life > 0) {
        const sp = 100, f = this.target(s.vx / sp, s.vy / sp, s.vh / sp, 0.5);
        if (f) {
          const ex = f.p[0] - s.x, ey = f.p[1] - s.y, eh = (f.p[2] - s.h) * this.a[2], l = Math.hypot(ex, ey, eh) || 1, k = damp(4 * s.home, dt);
          s.vx += ((ex / l) * sp - s.vx) * k; s.vy += ((ey / l) * sp - s.vy) * k; s.vh += ((eh / l) * sp - s.vh) * k;
        }
      }
      for (let i = 0; i < 4 && s.life > 0; i++) {
        const h = dt / 4;
        s.x += s.vx * h; s.y += (s.vy + V) * h; s.h += s.vh * h;
        for (const f of this.foes) {
          if (f.dead || !f.present || f.type === 'gate' || (s.hit && s.hit.includes(f.id))) continue;
          this.probe(f, s.x, s.y, s.h, p[3]);
          if (softD < 0.3) {
            this.wound(f, s.dmg, [s.x, s.y, s.h, p[3]]);
            if (s.pierce > 0) { s.pierce--; (s.hit ||= []).push(f.id); } else s.life = 0;
            break;
          }
          if (wallD < 0.22) { s.life = 0; f.ping = 1; this.ev('ping', { p: [s.x, s.y, s.h, p[3]], f }); break; }
        }
        if (s.life <= 0) break;
        if (this.land.ground(s.x, s.y, p[3]) > s.h && (this.a[2] > 0.2 || this.a[1] > 0.5)) { s.life = 0; this.ev('dust', { p: [s.x, s.y, s.h, p[3]] }); break; }
      }
    }
    if (this.shots.length) this.shots = this.shots.filter((s) => s.life > 0);
  }

  wound(f, n, at) {
    f.hp -= n; f.flash = 1;
    if (f.hpMax > 20) this.tension = Math.min(1, this.tension + 0.004 * n);        // big things give some back as you hurt them
    this.ev('hit', { p: at, f, big: f.hpMax > 20 });
    if (f.hp <= 0 && !f.dead) this.kill(f, at);
  }

  kill(f, at) {
    f.dead = true;
    const d = this.dim, big = f.hpMax > 20;
    this.kills[d]++;
    this.recent.push({ t: this.t, d });
    this.recent = this.recent.filter((r) => this.t - r.t < 14).slice(-12);
    this.mult = new Set(this.recent.map((r) => r.d)).size;
    const pts = Math.round(f.T.score * this.mult * (this.vd < 1.5 ? 1.5 : 1));
    this.score += pts;
    this.tension = Math.min(1, this.tension + (big ? 0.6 : f.R < 1 ? 0.018 : 0.045));
    this.marks.push({ y: f.p[1], x: f.p[0], k: 'kill', d: this.vd, f: f.type });
    this.freeze = big ? 0.12 : f.R > 2 ? 0.045 : 0.018;
    this.ev('kill', { p: f.p.slice(), f, pts, big, mult: this.mult });
    if (f.onKill) f.onKill(this, f);
    if (this.mods.chain && !f.chained) for (const o of this.foes) if (!o.dead && o.present && o !== f && !this.walled(o) && o.type !== 'mantle' && o.type !== 'gate' && Math.hypot(o.p[0] - f.p[0], o.p[1] - f.p[1], o.p[2] - f.p[2]) < 6) { o.chained = true; this.wound(o, 1.5 * this.mods.chain, o.p); }
  }

  // ================================================================ them
  spawn(type, o = {}) {
    const T = TYPES[type], r = this.rand;
    const f = {
      id: this.nextId++, type, T, R: o.R || T.R * (0.94 + r() * 0.12), hp: o.hp || T.hp, t: -(o.delay || 0), path: o.path, fire: o.fire ? { cd: o.fire.first ?? 1.2, ...o.fire } : null,
      r: [0, 100, 8, 0], p: [0, this.Y + 100, 8, this.P.p[3]], v: [0, 0, 0], q: qNorm([r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5]), ax: [r() - 0.5, r() - 0.5, r() - 0.5],
      seed: r(), hw: [0.5 + r() * 0.4, 0, 0.55 + r() * 0.45, 0.4 + r() * 0.35], ph: [r() * TAU, 0, r() * TAU, r() * TAU], sgn: r() < 0.5 ? -1 : 1,
      s: 1, sWall: 1, solid: 1, flash: 0, ping: 0, charge: 0, present: false, seen: false, wave: o.wave !== false, born: 0, onKill: o.onKill, inside: o.inside || null, w0: null, hid: o.hid ?? T.hid, data: o.data || null, thread: false,
    };
    f.hpMax = f.hp;
    f.Rw = o.Rw || f.R * T.wk;
    this.foes.push(f);
    return f;
  }

  foe(f, dt) {
    const P = this.P.p, a = this.a;
    f.t += dt;
    if (f.t < 0) return;
    f.born += dt;
    f.flash = Math.max(0, f.flash - dt * 6); f.ping = Math.max(0, f.ping - dt * 4);
    const gone = f.path ? f.path(f.t, f, this, dt) : false;

    // Where its own course would put it, blended with where your slice is: along a shut
    // axis a body wanders across the slice you are in, so sections swell and shrink.
    const slip = smooth(9, 3.5, f.r[1]) * (f.type === 'shard' || f.type === 'mantle' || f.type === 'gate' || f.inside ? 0 : 1);   // steps out of the slice rather than run you down
    const ox = f.p[0], oy = f.p[1], oh = f.p[2];
    const wander = (i, amp) => lerp(amp * f.hid * Math.sin(f.t * f.hw[i] + f.ph[i]), f.sgn * amp * 1.5, slip);
    f.p[0] = lerp(P[0] + wander(0, f.R), f.r[0], a[1]);
    f.p[1] = this.Y + f.r[1];
    f.p[2] = lerp(P[2] + wander(2, f.R), f.r[2], a[2]);
    if (f.inside) { f.p[2] = f.inside.p[2] + f.r[2]; f.p[0] = f.inside.p[0] + f.r[0]; }
    if (a[3] < 0.03 || f.w0 === null) f.w0 = P[3];
    f.p[3] = f.type === 'heart' || f.type === 'mantle' ? f.r[3] : lerp(P[3] + 0.3 * f.Rw * Math.sin(f.t * f.hw[3] + f.ph[3]) * (f.type === 'shell' ? 0.2 : 1), f.w0 + f.r[3], a[3]);
    if (a[2] > 0.5 && !f.inside && f.type !== 'mantle') f.p[2] = Math.max(f.p[2], this.land.ground(f.p[0], f.p[1], P[3]) + f.R * 0.8);
    if (dt > 0) { const k = damp(8, dt); f.v[0] += ((f.p[0] - ox) / dt - f.v[0]) * k; f.v[1] += ((f.p[1] - oy) / dt - this.speed - f.v[1]) * k; f.v[2] += ((f.p[2] - oh) / dt - f.v[2]) * k; }

    const dw = f.p[3] - P[3];
    f.s = profile(dw, f.Rw);
    f.sWall = f.type === 'shell' ? profile(dw, 1.45) : f.type === 'mantle' ? f.s : 0;
    if (f.type === 'sponge') f.solid = Math.exp(-(((this.vd - SPONGE_D) / 0.115) ** 2));
    this.orient(f, dt);

    const was = f.present;
    f.present = this.isPresent(f);
    if (f.present && !was && f.r[1] < 90) {
      if (!f.seen && this.vd < 2.4) {
        const dh = f.p[2] - P[2];
        this.notes.push({ f, t: 0, text: `${f.T.label} enters from ${this.vd < 1.5 ? 'beside' : dh > 0 ? 'above' : 'below'}` });
      }
      f.seen = true;
    }

    if (f.present && f.fire && f.r[1] > 7 && f.r[1] < 82 && this.P.alive) {
      f.fire.cd -= dt;
      f.charge = f.fire.cd < 0.45 ? 1 - Math.max(0, f.fire.cd) / 0.45 : 0;
      if (f.fire.cd <= 0) { f.fire.cd = f.fire.every || 2.4; f.charge = 0; this.volley(f, f.fire); }
    } else f.charge = 0;

    if (f.type === 'gate') { if (this.P.p[1] > f.p[1] && f.pass) f.pass(this); }
    else if (f.present && this.P.alive && f.r[1] < 14) {
      this.probe(f, P[0], P[1], P[2], P[3]);
      if (Math.min(softD, wallD) < 0.42) this.hurt(f.type);
      // fly through a hoop
      if (f.type === 'ring' && !f.thread && this.P.p[1] > f.p[1] && this.a[1] > 0.5) {
        f.thread = true;
        if (Math.hypot(P[0] - f.p[0], (P[2] - f.p[2]) * a[2]) < f.R * f.s * 0.62) {
          this.threaded++; this.score += 150 * this.mult; this.tension = Math.min(1, this.tension + 0.3);
          this.ev('thread', { p: f.p.slice(), f, pts: 150 * this.mult });
          f.dead = true;
        }
      }
    }
    if (gone || f.r[1] < -16) f.gone = true;
  }

  orient(f, dt) {
    const P = this.P.p, T = f.type;
    if (T === 'glome' || T === 'heart') {
      const yaw = clamp(Math.atan2(f.p[0] - P[0], Math.max(4, f.p[1] - P[1])), -0.9, 0.9);
      qAxis(0, 0, 1, -yaw + 0.16 * Math.sin(f.t * 2.1 + f.ph[0]), f.q);
      qMul(f.q, qAxis(0, 1, 0, 0.5 * Math.sin(f.t * 0.9 + f.ph[2]) + f.v[0] * 0.05, _q), f.q);
    } else if (T === 'shard') {
      const d = f.dir || [0, -1, 0];
      qAxis(0, 0, 1, Math.atan2(d[0], -d[1]), f.q);
      qMul(f.q, qAxis(1, 0, 0, -Math.asin(clamp(d[2], -1, 1)), _q), f.q);
      qMul(f.q, qAxis(0, 1, 0, f.t * (f.spin || 2), _q), f.q);
    } else if (T === 'gate') {
      qAxis(0, 0, 1, 0.16 * Math.sin(f.t * 0.8 + f.ph[0]), f.q);
      qMul(f.q, qAxis(0, 1, 0, f.t * 0.5, _q), f.q);
    } else if (T === 'ring') {
      qAxis(0, 0, 1, 0.35 * Math.sin(f.t * 0.6 + f.ph[0]), f.q);
      qMul(f.q, qAxis(1, 0, 0, (1 - this.a[1]) * 1.5708, _q), f.q);      // lies flat on a line, so the line meets it twice
      qMul(f.q, qAxis(0, 1, 0, f.t * 0.9 + f.ph[2], _q), f.q);
    } else if (T === 'keep') {
      qAxis(1, 0, 0, 0.40 * this.a[2], f.q);                                // with a height to lean into, a cup leans its mouth toward you
      qMul(f.q, qAxis(0, 1, 0, 0.12 * Math.sin(f.t * 0.8 + f.ph[0]) * this.a[2], _q), f.q);
      qMul(f.q, qAxis(0, 0, 1, f.t * 0.7, _q), f.q);
    } else if (T === 'bead') {
      qAxis(0, 0, 1, Math.atan2(-f.v[0], f.v[1] + 6), f.q);
    } else if (T === 'mantle') {
      qAxis(0, 0, 1, 0.22 * Math.sin(f.t * 0.31), f.q);
      qMul(f.q, qAxis(1, 0, 0, 0.14 * Math.sin(f.t * 0.43), _q), f.q);
    } else {
      qMul(qAxis(f.ax[0], f.ax[1], f.ax[2], dt * (T === 'sponge' ? 0.35 : T === 'shell' ? 0.5 : 0.9), _q), f.q, f.q);
      qNorm(f.q);
    }
  }

  bolt(x, y, h, w, vx, vy, vh, r = 0.42) { this.bolts.push({ x, y, h, w, vx, vy, vh, r, life: 9, near: false, t: this.rand() * 6 }); }

  volley(f, s) {
    const P = this.P.p, a = this.a, o = [lerp(P[0], f.p[0], a[1]), f.p[1], lerp(P[2], f.p[2], a[2])];
    const tx = P[0] - o[0], ty = P[1] - o[1], th = P[2] - o[2], l = Math.hypot(tx, ty, th) || 1, sp = (s.sp || 17) * (a[1] < 0.5 ? 0.8 : 1);
    const d = [tx / l, ty / l, th / l];
    const n = a[1] < 0.3 ? 1 : s.n || 1, st = f.R * 0.8;
    const put = (ex, ey, eh, k = 1) => { const m = Math.hypot(ex, ey, eh) || 1; ex /= m; ey /= m; eh /= m; this.bolt(o[0] + ex * st, o[1] + ey * st, o[2] + eh * st, P[3], ex * sp * k, ey * sp * k, eh * sp * k, s.r || 0.42); };
    if (s.kind === 'fan') for (let i = 0; i < n; i++) { const g = (i - (n - 1) / 2) * (s.gap || 0.16) * a[1], c = Math.cos(g), z = Math.sin(g); put(d[0] * c - d[1] * z, d[0] * z + d[1] * c, d[2]); }
    else if (s.kind === 'cone') for (let i = 0; i < n; i++) { const g = (i / n) * TAU + f.t, k = s.gap || 0.2; put(d[0] + k * Math.cos(g) * a[1], d[1], d[2] + k * Math.sin(g) * a[2]); }
    else if (s.kind === 'burst') {
      const m = a[2] > 0.5 ? n : Math.max(6, Math.round(n * 0.5));
      for (let i = 0; i < (a[1] < 0.3 ? 1 : m); i++) {
        if (a[2] > 0.5) { const z = 1 - (2 * (i + 0.5)) / m, g = i * 2.39996 + f.t, c = Math.sqrt(1 - z * z); put(c * Math.cos(g), c * Math.sin(g) - 0.45, z, 0.85); }
        else { const g = (i / m) * TAU + f.t; put(Math.cos(g), Math.sin(g) - 0.3, 0, 0.85); }
      }
    } else for (let i = 0; i < Math.min(n, 3); i++) put(d[0], d[1], d[2], 1 - i * 0.13);
    this.ev('volley', { p: f.p.slice(), n });
  }

  rain(dt) {
    const p = this.P.p, V = this.speed, P = this.P;
    for (const b of this.bolts) {
      b.life -= dt; b.t += dt;
      b.x += b.vx * dt; b.y += (b.vy + V) * dt; b.h += b.vh * dt;
      if (b.y < this.Y - 14 || Math.abs(b.x) > 60) { b.life = 0; continue; }
      const d = Math.hypot(b.x - p[0], b.y - p[1], b.h - p[2]);
      if (!P.alive || Math.abs(b.w - p[3]) > 1.4) continue;
      if (d < b.r + P.r) { if (P.inv <= 0) this.hurt('bolt'); b.life = 0; }
      else if (d < 1.55 * this.mods.graze + b.r && !b.near) {
        b.near = true; this.grazes++; this.score += 5 * this.mult;
        this.tension = Math.min(1, this.tension + 0.022 * this.mods.graze);
        this.ev('graze', { p: [b.x, b.y, b.h, b.w] });
      }
    }
    if (this.bolts.length) this.bolts = this.bolts.filter((b) => b.life > 0);
  }

  // ================================================================ one tick
  step(inp, dtr) {
    this.real += dtr;
    this.dial(inp, dtr);
    // turning the dial yourself slows the world, so a fold can be long to look at and quick to use
    const turning = this.yours > 0 ? clamp(Math.abs(this.vdv) / FOLD_RATE, 0, 1) : 0;
    const wantTs = (1 - 0.66 * turning) * (this.motion && this.motion.kind === 'fold' ? 0.72 : 1) * (this.P.alive ? 1 : 0.35);
    this.ts += (wantTs - this.ts) * damp(7, dtr);
    let dt = dtr * this.ts;
    if (this.freeze > 0) { this.freeze -= dtr; dt *= 0.08; }

    if (Math.abs(this.pull) > 0.05 && !this.freeTension) {
      this.tension -= Math.abs(this.pull) * 0.105 * this.mods.tether * dt;
      if (this.tension <= 0) { this.tension = 0; this.pull = 0; this.snap = 1.2; this.ev('snap'); }
    } else this.tension = Math.min(1, this.tension + 0.085 * dt);

    this.t += dt;
    this.eye = clamp(this.eye + Math.sign(this.eyeTarget - this.eye) * (dtr / 2.8), 0, 1);
    if (Math.abs(this.eye - this.eyeTarget) < 0.01) this.eye = this.eyeTarget;
    this.speed += (this.cruise * lerp(0.82, 1, this.a[1]) - this.speed) * damp(1.2, dt);
    this.Y += this.speed * dt;
    this.land.ensure(this.Y + 285, 5);
    this.land.forget(this.Y - 40);

    this.flyer(inp, dt, dtr);
    this.fly(dt);
    for (const f of this.foes) if (!f.dead) this.foe(f, dt);
    if (this.foes.some((f) => f.dead || f.gone)) this.foes = this.foes.filter((f) => !f.dead && !f.gone);
    this.rain(dt);
    for (const n of this.notes) n.t += dt;
    if (this.notes.length) this.notes = this.notes.filter((n) => n.t < 2.4 && !n.f.dead);

    this.logT -= dt;
    if (this.logT <= 0) { this.logT = 0.5; this.log.push([Math.round(this.Y), +this.vd.toFixed(2), +this.tide.toFixed(2), this.P.hp, +this.P.p[0].toFixed(1), this.score, +this.P.p[3].toFixed(1)]); }
    return dt;
  }
}
