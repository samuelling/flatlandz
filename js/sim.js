// The rules. One 4D world: every body has a position [x, y, h, w] (x and y across the
// ground, h up, w sideways out of space) and you roam a round valley in it.
//
// The view has a continuous dimension vd between 1 and 4. Your own frame has a forward F and
// a right R; F is the first axis and never shuts. R is the second to open, height the third,
// w the fourth. Each has an "authority" a[i]: how far vd has opened it. Along an axis with
// authority a you steer in proportion a, and the slice you live in has a thickness that runs
// from nothing to everything.
//
//   vd = tide + pull       the tide is where the world sits; the pull is yours
//
// Pulling away from the tide spends tension, which comes back from kills and near misses.
// Collisions are done once, in 3D + w, and every lower view inherits them: a point of a
// plane is inside a cross-section exactly when it is inside the solid that was cut.
import { clamp, lerp, smooth, smoother, damp, wrap, TAU, qAxis, qMul, qNorm, qMat, profile, rng, W_MAX } from './core.js';
import { Land, RIM, trunkSdf, baseOf } from './land.js';

export const SPEED = 15.5;                         // units a second, flat out
export const BAR = 2.4;                            // a bar of the music, in seconds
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
  cube:   { label: 'figure', R: 1.45, hp: 3,  score: 30,  wk: 1.3, hid: 0 },
  poly:   { label: 'figure', R: 1.5,  hp: 3,  score: 30,  wk: 1.4, hid: 0 },       // flat, with as many sides as it has rank
  knot:   { label: '', R: 1.2,  hp: 6,  score: 40,  wk: 9, hid: 0 },               // where one becomes two
  limb:   { label: 'stranger', R: 1.4, hp: 1e9, score: 0, wk: 9, hid: 0 },         // part of something larger
  gate:   { label: '', R: 3.4, hp: 1e9, score: 0, wk: 9, hid: 0.05 },              // an instrument, offered
  mantle: { label: 'the Bulge', R: 7.5, hp: 1e9, score: 0, wk: 0.42, hid: 0.03 },
};

export const BASE_MODS = { rate: 1, twin: 0, spread: 0, pierce: 0, homing: 0, dmg: 1, tether: 1, graze: 1, pulse: 1, sats: 0, chain: 0, dash: 1 };

let softD = 0, wallD = 0;                          // results of probe()
const _m = new Float32Array(9), _near = [], _q = [0, 0, 0, 1], _g = [0, 0];

export class Sim {
  constructor(seed = 1884, land = 'meadow', o = {}) {
    this.seed = seed;
    this.rand = rng(seed * 7 + 3);
    this.land = new Land(seed, land, o);
    this.t = 0; this.real = 0; this.lock = null; this.lockT = -9;
    this.tide = 1; this.motion = null; this.pull = 0; this.vd = 1; this.vdv = 0; this.dim = 1; this.a = [1, 0, 0, 0, 0]; this.span = [1, 4];
    this.reach = [1, 1]; this.tension = 1; this.snap = 0; this.yours = 0; this.wasAway = false; this.freeTension = false;
    this.psi = 0; this.yawV = 0; this.F = [0, 1]; this.R = [1, 0];       // which way you look, clockwise from +y
    this.ts = 1; this.freeze = 0;
    this.eye = 0; this.eyeTarget = 0; this.point = 0;
    this.P = { p: [0, 0, 4.6, 0], v: [0, 0, 0, 0], q: [0, 0, 0, 1], base: 4.6, head: 0, hp: 5, hpMax: 5, inv: 0, cd: 0, dash: 0, dashCd: 0, dashDir: [1, 0], fwd: 0, cut: [], roll: 0, lean: 0, alive: true, r: 0.34, lane: 0, laneT: 0, look: 0, shotN: 0, leaf: 0, flown: 0 };
    this.mods = { ...BASE_MODS };
    this.foes = []; this.shots = []; this.bolts = []; this.events = []; this.notes = []; this.drops = []; this.owed = 0; this.given = 0;
    this.score = 0; this.kills = [0, 0, 0, 0, 0, 0]; this.recent = []; this.mult = 1; this.hits = 0; this.grazes = 0; this.continues = 0; this.threaded = 0;
    this.level = 4.6; this.season = 0;             // where a shut height or a shut w is held for you
    // a plate may put the world under a law of its own (see laws.js); pace is how fast time runs for everyone but you
    this.law = null; this.pace = 1; this.brisk = 1; this.mute = false; this.tilt = [0, 0]; this.selves = []; this.bar = 0;
    // what has once been seen from above is never quite flat again: how well you know each dimension, and which bodies you have seen whole
    this.seen = [1, 1, 0, 0, 0, 0]; this.knows = {}; this.after = 0;
    this.log = []; this.marks = []; this.logT = 0; this.nextId = 1; this.god = false; this.tick = 0;
  }

  ev(type, o = {}) { o.type = type; this.events.push(o); return o; }

  // ================================================================ dimension
  setVd(v) {
    this.vd = clamp(v, 0, 5);
    for (let i = 0; i < 5; i++) this.a[i] = smooth(0, 1, this.vd - i);
    this.point = 1 - this.a[0];
    const d = clamp(Math.round(this.vd), 0, 5);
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
      if (inp.goto) { this.pull = clamp(Math.round(inp.goto * 1000) / 1000 < 0.01 ? 0 : inp.goto, lo, hi) - this.tide; turned = true; }
      if (inp.dial) { this.pull += inp.dial; turned = true; }
      const t = clamp(this.tide + this.pull, Math.min(lo, this.tide), Math.max(hi, this.tide));
      this.pull = t - this.tide;
      if (Math.abs(this.pull) < 0.06 && !inp.dial) this.pull = 0;
    } else this.pull = 0;
    if (turned) this.yours = 1;
    const err = this.tide + this.pull - this.vd;
    const want = clamp(err * 2.4, -FOLD_RATE, FOLD_RATE) * (this.motion && !this.pull ? 1.6 : 1) * this.brisk;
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
    for (const f of this.foes) if (f.present && !f.dead && f.type !== 'mantle' && f.type !== 'gate' && Math.hypot(f.p[0] - P[0], f.p[1] - P[1]) < R + f.R) { this.knock(f, P, 13); if (!this.walled(f)) this.wound(f, 1, f.p); }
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
      case 'cube': softD = Math.max(Math.hypot(X, Y, Z) - 1.08, 0) * s; break;
      case 'poly': softD = Math.max(Math.hypot(dx, dy) - s * (0.62 + 0.38 * Math.cos(Math.PI / Math.max(3, f.n))), Math.abs(dh) - 0.9); break;
      case 'mantle': wallD = (Math.hypot(X / 0.96, Y / 1.16, Z / 0.84) - 0.98) * s * 0.84; break;
      case 'sponge': { const b = Math.max(Math.abs(X), Math.abs(Y), Math.abs(Z)) - 1; if (f.solid > 0.5) softD = b * s; break; }
      default: softD = (r3 - 1.0) * s;
    }
  }

  // Closed to you, in the slice you are in now?
  walled(f) {
    if (f.walled) return true;
    if (f.type === 'keep') return this.a[2] < 0.35;
    if (f.type === 'shell') return f.sWall > 0.35;
    if (f.type === 'sponge') return f.solid <= 0.5;
    return f.type === 'mantle' || (!!f.inside && f.inside.sWall > 0.5 && !f.inside.dead);
  }

  isPresent(f) {
    if (this.law && this.law.present) { const r = this.law.present(this, f); if (r !== undefined) return r && f.s > 0.02; }
    const P = this.P.p, a = this.a, s = Math.max(f.s, f.sWall) * f.R;
    if (s <= 0.02) return false;
    return (1 - a[1]) * ((f.p[0] - P[0]) * this.R[0] + (f.p[1] - P[1]) * this.R[1]) ** 2 + (1 - a[2]) * (f.p[2] - P[2]) ** 2 < (s * 0.98) ** 2;
  }

  // The season at a place. A law may tilt it: later ahead of you, earlier behind.
  wAt(x, y) { const T = this.tilt, P = this.P.p; return T[0] || T[1] ? clamp(P[3] + T[0] * (x - P[0]) + T[1] * (y - P[1]), -W_MAX, W_MAX) : P[3]; }

  // ================================================================ where you look
  // On the page the map lies still. In space the view swings round to where the trouble is, and
  // from the inside, where you cannot see behind you, it does so quickly.
  look(dt) {
    const P = this.P, p = P.p, v = P.v, eye = smooth(0.3, 0.9, this.eye), free = Math.max(smooth(0.25, 0.85, this.a[2]), eye * smooth(0.4, 1, this.a[1]));
    let want = 0;
    if (free > 0.01) {
      let sx = 0, sy = 0, sw = 0, ang = null, sure = 0, offer = 0;
      for (const f of this.foes) {
        if (!f.present || f.dead || f.t < 0 || f.leaving || f.out) continue;
        const dx = f.p[0] - p[0], dy = f.p[1] - p[1], d = Math.hypot(dx, dy) || 1; if (d > 64) continue;
        if (f.type === 'gate') offer = 1;
        const w = (f.type === 'mantle' ? 5 : f.type === 'gate' ? 3 : 1) * (1 + f.charge) * (f === this.lock ? 1 + 3 * eye : 1) / (7 + d);
        sx += (w * dx) / d; sy += (w * dy) / d; sw += w;
      }
      const sp = Math.hypot(v[0], v[1]);
      if (sw > 0) { ang = Math.atan2(sx, sy); sure = smooth(0.3, 0.8, Math.hypot(sx, sy) / sw); if (eye > 0.5) sure = 1; }
      else if (sp > 4) { ang = Math.atan2(v[0], v[1]); sure = Math.abs(wrap(ang - this.psi)) < 2.3 ? 0.55 : 0; }
      if (ang !== null) { const e = wrap(ang - this.psi), dead = lerp(offer ? 0.05 : 0.6, 0.04, eye), top = lerp(0.8, 2.3, eye); want = clamp(Math.sign(e) * Math.max(0, Math.abs(e) - dead) * lerp(0.9, 2.6, eye) * sure, -top, top); }
    }
    if (this.law && this.law.look) want = this.law.look(this, want);
    this.yawV += (want * free - this.yawV) * damp(lerp(2.4, 5, eye), dt);
    if (Math.abs(this.yawV) < 1e-4) return;
    this.psi = wrap(this.psi + this.yawV * dt);
    this.F[0] = Math.sin(this.psi); this.F[1] = Math.cos(this.psi); this.R[0] = this.F[1]; this.R[1] = -this.F[0];
  }
  face(psi) { this.psi = psi; this.F = [Math.sin(psi), Math.cos(psi)]; this.R = [Math.cos(psi), -Math.sin(psi)]; }

  // ================================================================ you
  flyer(inp, dt) {
    const P = this.P, a = this.a, p = P.p, v = P.v, q = a[2], F = this.F, R = this.R, land = this.land, law = this.law;
    let sx = inp.mx, sy = inp.my * a[0], l = Math.hypot(sx, sy);
    if (l > 1) { sx /= l; sy /= l; l = 1; }

    // On a line there are two ways to face. You face the way you last moved, and you fire the way you face.
    const line = a[1] < 0.3 && a[0] > 0.5, rel = law && law.rel ? (f) => law.rel(f) : (f) => (f.p[0] - p[0]) * F[0] + (f.p[1] - p[1]) * F[1];      // (how far up it from you)
    if (line) {
      if (!P.fwd) { const f = this.lock, z = f && !f.dead && f.present ? rel(f) : law && law.rel ? 1 : Math.cos(wrap(P.head - this.psi)); P.fwd = z < 0 ? -1 : 1; }
      const t = inp.face || (Math.abs(inp.my) > 0.2 ? Math.sign(inp.my) : 0); if (t && t !== P.fwd && P.dash <= 0 && P.alive) { P.fwd = t; P.cd = Math.max(P.cd, 0.05); this.lock = null; P.look = 0; this.ev('about', { d: t }); }
    } else P.fwd = 0;

    P.dashCd -= dt;
    if (inp.dash && law && law.tap && P.alive && law.tap(this, inp)) inp.dash = false;            // a law may have a use of its own for a tap
    if (inp.dash && P.dashCd <= 0 && P.alive) {
      P.dash = 0.42; P.over = 0.3; P.dashCd = 1.05 / this.mods.dash; P.inv = Math.max(P.inv, line ? 0.8 : 0.48); P.cut = [];
      // the way you are steering; on a line, through whatever is nearest; otherwise to the side
      const f = this.lock && this.lock.present && !this.lock.dead ? this.lock : null, ahead = f ? Math.sign(rel(f)) || 1 : 1;
      P.dashDir = a[1] < 0.3 ? [0, Math.abs(sy) > 0.2 ? Math.sign(sy) : P.fwd || ahead] : l > 0.2 ? [sx / l, sy / l] : [P.side = -(P.side || -1), 0];
      this.ev('dash');
      for (const b of this.bolts) if (Math.hypot(b.x - p[0], b.y - p[1], b.h - p[2]) < 3) { b.life = 0; this.ev('fizzle', { p: [b.x, b.y, b.h, b.w] }); }
    }
    const dashing = P.dash > 0;
    if (dashing) {
      P.dash -= dt; sx = P.dashDir[0] * 2.35; sy = P.dashDir[1] * 2.35;
      // and it does not leave you in the middle of somebody
      if (line && P.dash <= 0.03 && P.over > 0) for (const f of this.foes) { if (!f.present || f.dead || f.t < 0 || f.shy || f.type === 'gate' || f.type === 'mantle') continue; const z = rel(f) * P.dashDir[1]; if (z > -f.R * f.s - 1.4 && z < f.R * f.s + 4.5) { P.dash += dt; P.over -= dt; P.inv = Math.max(P.inv, 0.35); break; } }
    }
    // nobody gets past anybody on a line: pushing at them brings you up to them, and no further
    else if (line && sy) {
      const s = Math.sign(sy); let gap = 99;
      for (const f of this.foes) { if (!f.present || f.dead || f.t < 0 || f.shy || f.type === 'gate' || f.type === 'mantle') continue; const z = rel(f) * s; if (z > 0) gap = Math.min(gap, z - f.R * f.s); }
      sy = s * Math.min(Math.abs(sy) * 0.72, clamp((gap - 5.5) * 0.22, 0, 1));
    }
    const u = dashing ? 1 - P.dash / 0.42 : 0;
    P.roll = smoother(u) * TAU * (P.dashDir[0] >= 0 ? 1 : -1);

    const k = damp(dashing ? 26 : 9, dt), wx = R[0] * sx * a[1] + F[0] * sy, wy = R[1] * sx * a[1] + F[1] * sy;
    v[0] += (wx * SPEED - v[0]) * k; v[1] += (wy * SPEED - v[1]) * k;
    v[3] += (inp.ws * 5.2 * a[3] - v[3]) * damp(6, dt);
    const led = law && law.steer && law.steer(this, sx, sy, dt);
    // there is no way round anything on a line, so rolling goes through it, and through means through
    if (dashing && line) for (const f of this.foes) {
      if (!f.present || f.dead || f.t < 0 || f.shy || f.type === 'gate' || f.type === 'mantle' || P.cut.includes(f.id) || Math.abs(rel(f)) > f.R * f.s + 0.6) continue;
      P.cut.push(f.id); if (this.walled(f) || (law && law.deaf && law.deaf(this, f, null))) { f.ping = 1; this.ev('ping', { p: f.p.slice(), f, d: [0, 0] }); continue; }
      this.ev('through', { p: f.p.slice(), f }); this.wound(f, 12, f.p.slice());
    }
    if (!led) { p[0] += v[0] * dt; p[1] += v[1] * dt; } P.flown += Math.hypot(v[0], v[1]) * dt;
    if (inp.wdrag) p[3] += inp.wdrag * a[3];

    // an axis that is shut is flown for you: the line looks for a clear lane, the plane keeps its level
    if (a[1] < 0.98 && !led) {
      P.laneT -= dt;
      if (P.laneT <= 0) { P.laneT = 0.4; P.lane = this.clearLane(); }
      const s = P.lane * (1 - a[1]) * damp(1.5, dt); P.lane -= s; p[0] += R[0] * s; p[1] += R[1] * s;
    }
    if (a[3] < 0.98) p[3] += (this.season - p[3]) * (1 - a[3]) * damp(0.3, dt);
    p[3] = clamp(p[3] + v[3] * dt, -W_MAX, W_MAX);

    // so is height, always: over whatever ground is coming, and level with what you are fighting
    let g = -9;
    for (const t of [0, 0.2, 0.4, 0.65, 0.95]) g = Math.max(g, land.ground(p[0] + v[0] * t, p[1] + v[1] * t, this.wAt(p[0] + v[0] * t, p[1] + v[1] * t)) - t * 3);
    let hT = Math.max(g + 3.1, this.level + 2.4);
    const f = this.lock;
    if (f && !f.dead && f.present && this.real - this.lockT < 0.4) hT = Math.max(g + 2.3, lerp(hT, clamp(f.p[2] + (f.type === 'keep' ? 3.4 : 0), 2, 17), 0.65));
    if (law && law.height) hT = law.height(this, hT, dt);
    const was = P.base;
    P.base += (lerp(this.level, hT, q) - P.base) * damp(law && law.rise ? law.rise(this) : lerp(1.6, hT > P.base ? 3.4 : 1.9, q), dt);
    const hop = dashing ? 5.2 * Math.sin(Math.PI * u) * q : 0;                    // in space a roll goes up and over
    p[2] = P.base + hop;
    this.solids(dt);
    if (dt > 0) v[2] += ((P.base - was) / dt - v[2]) * damp(10, dt);

    // the edge of the map
    const rho = Math.hypot(p[0], p[1]);
    if (rho > RIM - 1) { const n = (rho - (RIM - 1)) / rho * damp(dashing ? 30 : 14, dt); p[0] -= p[0] * n; p[1] -= p[1] * n; }

    P.inv -= dt;

    // choose what to fight, turn to it, and fire
    P.cd -= dt; P.look -= dt;
    if (P.look <= 0 && P.alive) { P.look = 0.09; const n = this.choose(inp); if (n) { this.lock = n; this.lockT = this.real; } }
    const T = this.lock && !this.lock.dead && this.real - this.lockT < 0.3 ? this.lock : null;
    let to = P.head; const sp = Math.hypot(v[0], v[1]);
    if (line) to = law && law.rel ? P.head : this.psi + (P.fwd > 0 ? 0 : Math.PI); else if (inp.aim) to = Math.atan2(inp.aim[0] - p[0], inp.aim[1] - p[1]); else if (T) to = Math.atan2(T.p[0] - p[0], T.p[1] - p[1]); else if (sp > 2) to = Math.atan2(v[0], v[1]);
    const turn = wrap(to - P.head); P.head = wrap(P.head + turn * damp(11, dt));
    if (inp.fire && P.cd <= 0 && P.alive && (T || inp.aim || line)) this.shoot(inp, T, line);

    // attitude: nose to the target, leaning into every slide, tumbling when you roll
    const hf = [Math.sin(P.head), Math.cos(P.head)], fw = v[0] * hf[0] + v[1] * hf[1], sd = v[0] * hf[1] - v[1] * hf[0], dd = P.dashDir[0] * (R[0] * hf[1] - R[1] * hf[0]) + P.dashDir[1] * (F[0] * hf[1] - F[1] * hf[0]);
    P.lean += (sd * 0.043 - P.lean) * damp(9, dt);
    qAxis(0, 0, 1, -P.head, P.q);
    qMul(P.q, qAxis(1, 0, 0, (v[2] * 0.03 - fw * 0.012) * q, _q), P.q);
    qMul(P.q, qAxis(0, 1, 0, P.lean * q + (dashing ? smoother(u) * TAU * (dd >= 0 ? 1 : -1) : 0), _q), P.q);
  }

  // A line has to run somewhere: the nearest one with the longest clear way in front and behind.
  clearLane() {
    const p = this.P.p, F = this.F, R = this.R, land = this.land;
    let best = 0, bc = 1e9;
    for (let o = -9; o <= 9; o += 1.5) {
      const x0 = p[0] + R[0] * o, y0 = p[1] + R[1] * o; let c = Math.abs(o) * 0.6;
      if (Math.hypot(x0, y0) > RIM - 3) continue;
      for (const s of [1, -1]) for (let t = 0; t < 42; t += 2) { const x = x0 + F[0] * s * t, y = y0 + F[1] * s * t; if (Math.hypot(x, y) > RIM + 3) break; if (land.ground(x, y, p[3]) > this.level - 0.7) { c += (42 - t) * 0.5 + (t < 4 ? 30 : 0); break; } }
      land.near(x0, y0, 30, _near);
      for (const t of _near) { const ex = t.x - x0, ey = t.y - y0; if (Math.abs(ex * R[0] + ey * R[1]) < 1.1) c += 9 * (1 - Math.hypot(ex, ey) / 45); }
      if (c < bc) { bc = c; best = o; }
    }
    return best;
  }

  // Nothing in the valley hurts to touch, but the page cannot be flown through what stands on it.
  solids(dt) {
    const P = this.P, p = P.p, v = P.v, q = this.a[2], a1 = this.a[1], land = this.land, F = this.F;
    const out = (nx, ny, by) => {
      if (a1 < 0.3) { const s = nx * F[0] + ny * F[1]; nx = F[0] * Math.sign(s || 1); ny = F[1] * Math.sign(s || 1); }          // on a line there is only back
      p[0] += nx * by; p[1] += ny * by; const vn = v[0] * nx + v[1] * ny;
      if (vn < 0) { v[0] -= nx * vn; v[1] -= ny * vn; if (vn < -6 && this.t - (P.bump || 0) > 0.3) { P.bump = this.t; this.ev('bump', { p: p.slice(), n: [nx, ny] }); } }
    };
    const g = land.ground(p[0], p[1], p[3]);
    if (q > 0.5) {
      const lo = Math.max(g, 0) + 0.9;
      if (p[2] < lo) { if (this.t - (P.skim || 0) > 0.09) { P.skim = this.t; this.ev('skim', { p: p.slice(), wet: g < 0.05 }); } P.base += lo - p[2]; p[2] = lo; }
    } else if (g > p[2] - 0.35) {
      land.slope(p[0], p[1], p[3], _g); const l = Math.hypot(_g[0], _g[1]);
      if (l > 0.02) out(-_g[0] / l, -_g[1] / l, Math.min((g - p[2] + 0.35) / Math.max(l, 0.7), 30 * dt));
    }
    P.leaf -= dt;
    land.near(p[0], p[1], 6, _near);
    for (const t of _near) {
      const d = trunkSdf(t, p[0], p[1], p[2], p[3]);
      if (d < 0.34) { const nx = p[0] - t.x, ny = p[1] - t.y, l = Math.hypot(nx, ny) || 1; out(nx / l, ny / l, 0.34 - d); }
      else if (P.leaf <= 0 && q > 0.3) {
        const b = baseOf(t, p[3]), r = t.kind === 'pine' ? 3 * t.s * (1 - (p[2] - b - 2.5) / (13.5 * t.s)) : 3.6 * t.s, c = b + 8.7 * t.s;
        if (Math.hypot(p[0] - t.x, p[1] - t.y) < r && (t.kind === 'pine' ? p[2] > b + 2.5 : Math.abs(p[2] - c) < 3 * t.s)) { P.leaf = 0.05; this.ev('leaves', { p: p.slice(), kind: t.kind }); }
      }
    }
    if (this.law && this.law.solid) this.law.solid(this, out, dt);
    const A = land.archAt;
    if (A && Math.hypot(A.x - p[0], A.y - p[1]) < 20) {
      const d = this.archSdf(A, p[0], p[1], p[2]);
      if (d < 0.45) { const e = 0.3, nx = this.archSdf(A, p[0] + e, p[1], p[2]) - this.archSdf(A, p[0] - e, p[1], p[2]), ny = this.archSdf(A, p[0], p[1] + e, p[2]) - this.archSdf(A, p[0], p[1] - e, p[2]), l = Math.hypot(nx, ny) || 1; out(nx / l, ny / l, 0.45 - d); }
    }
  }

  archSdf(A, x, y, h) { return Math.hypot(Math.hypot(x - A.x, Math.max(h, 0) * 1.03) - 14.2, (y - A.y) * 0.95) - 3.0; }

  hurt(why, by) {
    const P = this.P;
    if (P.inv > 0 || !P.alive) return;
    if (this.law && this.law.hurt && this.law.hurt(this, why, by)) return;
    P.inv = 1.7;
    this.hits++;
    this.marks.push({ y: this.real, k: 'hit', d: this.vd });
    this.ev('hurt', { p: P.p.slice(), why });
    for (const f of this.foes) if (f.present && !f.dead && Math.hypot(f.p[0] - P.p[0], f.p[1] - P.p[1]) < 8 + f.R) this.knock(f, P.p, 15);      // room to breathe
    if (this.god) return;
    P.hp--;
    if (P.hp <= 0) { P.alive = false; this.ev('dead', { p: P.p.slice(), why }); }
  }

  // ---------------------------------------------------------------- shots
  // The same fire spread over fewer dimensions is denser: stronger on a page, strongest on a line.
  density() { return this.vd < 2 ? lerp(3, 1.6, clamp(this.vd - 1, 0, 1)) : lerp(1.6, 1, clamp(this.vd - 2, 0, 1)); }

  lift(f) { return f.type === 'keep' ? 0.48 * f.R * this.a[2] : 0; }       // aim at what shows over the rim

  // The nearest thing you can hurt, with some regard for where you are heading and what is about to hurt you.
  choose(inp) {
    const P = this.P, p = P.p, a = this.a, vl = Math.hypot(P.v[0], P.v[1]);
    if (this.law && this.law.pick) { const f = this.law.pick(this); if (f !== undefined) return f; }
    if (inp.pick) return inp.pick.present && !inp.pick.dead ? inp.pick : null;
    if (inp.aim) return null;
    let best = null, bs = 1e9;
    for (const f of this.foes) {
      if (!f.present || f.dead || f.t < 0 || f.type === 'mantle' || f.type === 'gate' || f.shy || f.grow < 0.45 || (this.law && this.law.spares && this.law.spares(this, f))) continue;
      const ex = f.p[0] - p[0], ey = f.p[1] - p[1], d = Math.hypot(ex, ey, (f.p[2] - p[2]) * a[2]);
      if (d > 48 || (P.fwd && a[1] < 0.3 && (ex * this.F[0] + ey * this.F[1]) * P.fwd < 0)) continue;
      let s = d + (this.walled(f) ? 45 : 0) - (f === this.lock ? 3.5 : 0) - (f.charge > 0.15 ? 4 : 0) - (f.warn > 0 ? 6 : 0);
      if (vl > 3) s -= (3 * (ex * P.v[0] + ey * P.v[1])) / ((d || 1) * vl);
      if (s < bs && this.land.between(p[0], p[1], p[2], f.p[0], f.p[1], lerp(p[2], f.p[2], a[2]), p[3])) s += 26;
      if (s < bs) { bs = s; best = f; }
    }
    return best;
  }

  shoot(inp, f, line) {
    if (this.mute) return;
    const P = this.P, p = P.p, a = this.a, M = this.mods, F = this.F, R = this.R, sp = 88;
    P.cd = 0.118 / M.rate;
    if ((f || line) && this.law && this.law.fireline && this.law.fireline(this, f, M.dmg * this.density() * 0.36 * (1 + 0.5 * M.twin))) { P.shotN++; this.ev('shot', { n: P.shotN }); return; }
    let dx, dy, dh = 0;
    if (line) { dx = F[0] * P.fwd; dy = F[1] * P.fwd; }
    else if (f) {
      const lead = Math.hypot(f.p[0] - p[0], f.p[1] - p[1], f.p[2] - p[2]) / sp;
      dx = f.p[0] + f.v[0] * lead - p[0]; dy = f.p[1] + f.v[1] * lead - p[1]; dh = (f.p[2] + this.lift(f) + f.v[2] * lead - p[2]) * a[2];
    } else { dx = inp.aim[0] - p[0]; dy = inp.aim[1] - p[1]; dh = (inp.aim[2] - p[2]) * a[2]; }
    if (a[1] < 0.3 && !line) { const s = Math.sign(dx * F[0] + dy * F[1]) || 1, lt = (dx * R[0] + dy * R[1]) * a[1]; dx = F[0] * s * 40 + R[0] * lt; dy = F[1] * s * 40 + R[1] * lt; dh *= a[1]; }
    const l = Math.hypot(dx, dy, dh) || 1; dx /= l; dy /= l; dh /= l;
    const dmg = M.dmg * this.density() * 0.36, pierce = M.pierce + (a[1] < 0.5 ? 99 : 0);
    const add = (off, ang) => {
      const c = Math.cos(ang), s = Math.sin(ang), vx = dx * c + dy * s, vy = dy * c - dx * s, side = off * a[1];
      this.shots.push({ x: p[0] + side * dy + vx * 0.9, y: p[1] - side * dx + vy * 0.9, h: p[2] + dh * 0.9, vx: vx * sp, vy: vy * sp, vh: dh * sp, life: 0.72, dmg, pierce, hit: null, home: M.homing, t0: this.t, x0: p[0], y0: p[1], h0: p[2] });
    };
    add(-0.62, 0); add(0.62, 0);
    if (M.twin) { add(-1.15, 0); add(1.15, 0); }
    if (M.spread && a[1] > 0.3) for (let i = 1; i <= M.spread; i++) { add(-0.8, -0.15 * i); add(0.8, 0.15 * i); }
    P.shotN++;
    this.ev('shot', { n: P.shotN });
  }

  // what a bending shot bends toward
  target(x, y, h, dx, dy, dh, tol) {
    let best = null, bs = 1e9;
    for (const f of this.foes) {
      if (!f.present || f.dead || f.shy || f.type === 'mantle' || f.type === 'gate') continue;
      const ex = f.p[0] - x, ey = f.p[1] - y, eh = (f.p[2] - h) * this.a[2], d = Math.hypot(ex, ey, eh) || 1; if (d > 40) continue;
      const g = Math.acos(clamp((ex * dx + ey * dy + eh * dh) / d, -1, 1)); if (g > tol) continue;
      const s = g * 30 + d * 0.2 + (this.walled(f) ? 9 : 0); if (s < bs) { bs = s; best = f; }
    }
    return best;
  }

  fly(dt) {
    const p = this.P.p, sp = 88, law = this.law;
    if (law && law.shots && law.shots(this, dt)) { this.shots = this.shots.filter((s) => s.life > 0); return; }
    for (const s of this.shots) {
      s.life -= dt;
      if (s.home && s.life > 0) {
        const f = this.target(s.x, s.y, s.h, s.vx / sp, s.vy / sp, s.vh / sp, 0.6);
        if (f) {
          const ex = f.p[0] - s.x, ey = f.p[1] - s.y, eh = (f.p[2] - s.h) * this.a[2], l = Math.hypot(ex, ey, eh) || 1, k = damp(5 * s.home, dt);
          s.vx += ((ex / l) * sp - s.vx) * k; s.vy += ((ey / l) * sp - s.vy) * k; s.vh += ((eh / l) * sp - s.vh) * k;
        }
      }
      for (let i = 0; i < 4 && s.life > 0; i++) {
        const h = dt / 4;
        s.x += s.vx * h; s.y += s.vy * h; s.h += s.vh * h;
        for (const f of this.foes) {
          if (f.dead || !f.present || f.type === 'gate' || (f.type === 'limb' && law && law.known) || (s.hit && s.hit.includes(f.id))) continue;
          this.probe(f, s.x, s.y, s.h, p[3]);
          if (softD < 0.3) {
            if (law && law.deaf && law.deaf(this, f, s)) { s.life = 0; f.ping = 1; this.ev('ping', { p: [s.x, s.y, s.h, p[3]], f, d: [s.vx / sp, s.vy / sp] }); break; }
            this.wound(f, s.dmg, [s.x, s.y, s.h, p[3]], s);
            if (s.pierce > 0) { s.pierce--; (s.hit ||= []).push(f.id); } else s.life = 0;
            break;
          }
          if (wallD < 0.22) { s.life = 0; f.ping = 1; this.ev('ping', { p: [s.x, s.y, s.h, p[3]], f, d: [s.vx / sp, s.vy / sp] }); break; }
        }
        if (s.life <= 0) break;
        if (law && law.stops && law.stops(this, s.x, s.y, s.h)) { s.life = 0; this.ev('dust', { p: [s.x, s.y, s.h, p[3]] }); break; }
        if (this.land.ground(s.x, s.y, this.wAt(s.x, s.y)) > s.h) { s.life = 0; this.ev('dust', { p: [s.x, s.y, s.h, p[3]] }); break; }
      }
    }
    if (this.shots.length) { if (law && law.spent) for (const s of this.shots) if (s.life <= 0) law.spent(this, s); this.shots = this.shots.filter((s) => s.life > 0); }
  }

  // push something away from a point
  knock(f, from, by) { if (f.fixed || !f.vg) return; const x = f.p[0] - from[0], y = f.p[1] - from[1], l = Math.hypot(x, y) || 1; f.vg[0] += (x / l) * by; f.vg[1] += (y / l) * by; }

  wound(f, n, at, s) {
    f.hp -= n; f.flash = 1;
    if (s && !f.fixed && f.vg) { const k = 1.1 / f.R / 88; f.vg[0] += s.vx * k; f.vg[1] += s.vy * k; }        // it rocks back a little
    if (this.law && this.law.wounded && this.law.wounded(this, f, n, s)) { this.ev('hit', { p: at, f, big: false }); return; }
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
    this.marks.push({ y: this.real, k: 'kill', d: this.vd, f: f.type });
    this.freeze = big ? 0.12 : f.R > 2 ? 0.045 : 0.018;
    this.ev('kill', { p: f.p.slice(), f, pts, big, mult: this.mult });
    // now and then something you break leaves a patch for your hull, for as long as you need one
    if (this.P.hp < this.P.hpMax && !this.god && ++this.owed >= 26 + 9 * this.given) { this.owed = 0; this.given++; this.drops.push({ x: f.p[0], y: f.p[1], h: f.p[2], w: f.p[3], t: 0, life: 15 }); this.ev('drop', { p: f.p.slice() }); }
    if (f.onKill) f.onKill(this, f); if (this.law && this.law.killed) this.law.killed(this, f);
    if (this.mods.chain && !f.chained) for (const o of this.foes) if (!o.dead && o.present && o !== f && !this.walled(o) && !o.shy && o.type !== 'mantle' && o.type !== 'gate' && Math.hypot(o.p[0] - f.p[0], o.p[1] - f.p[1], o.p[2] - f.p[2]) < 6) { o.chained = true; this.wound(o, 1.5 * this.mods.chain, o.p); }
  }

  // ================================================================ them
  // o.at is a place on the ground; o.mind steers (see minds.js); o.h and o.w are where it keeps
  // itself along the other two axes.
  spawn(type, o = {}) {
    const T = TYPES[type], r = this.rand, at = o.at || [0, 20];
    const f = {
      id: this.nextId++, type, T, R: o.R || T.R * (0.94 + r() * 0.12), hp: o.hp || T.hp, t: -(o.delay || 0), mind: o.mind || null, fire: o.fire ? { cd: o.fire.first ?? 1.2, ...o.fire } : null,
      g: [at[0], at[1]], vg: [0, 0], u: [0, 0], k: 2.6, hh: o.h ?? 8, ww: o.w || 0, d: 30, fixed: !!o.fixed, side: 0,
      p: [at[0], at[1], o.h ?? 8, this.P.p[3]], v: [0, 0, 0], q: qNorm([r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5]), ax: [r() - 0.5, r() - 0.5, r() - 0.5],
      seed: r(), hw: [0.5 + r() * 0.4, 0, 0.55 + r() * 0.45, 0.4 + r() * 0.35], ph: [r() * TAU, 0, r() * TAU, r() * TAU], sgn: r() < 0.5 ? -1 : 1,
      s: 1, sWall: 1, solid: 1, flash: 0, ping: 0, charge: 0, warn: 0, grow: 0, enter: o.enter ?? 0.95, drop: o.drop ?? 15, present: false, seen: false, wave: o.wave !== false, born: 0, onKill: o.onKill, inside: o.inside || null, off: o.off || null, w0: null, hid: o.hid ?? T.hid, data: o.data || null, thread: false, yaw: 0, turned: false,
      n: o.n || 0, irr: 0, cut: o.cut || 0, abs: !!o.abs, shy: !!o.shy, tame: o.tame || null, tint: 0, outside: !!o.outside,
    };
    f.hpMax = f.hp;
    f.Rw = o.Rw || f.R * T.wk;
    this.foes.push(f);
    return f;
  }

  foe(f, dt) {
    const P = this.P.p, a = this.a, F = this.F, R = this.R, g = f.g, c1 = 1 - a[1];
    f.t += dt;
    if (f.t < 0) return;
    f.born += dt;
    f.flash = Math.max(0, f.flash - dt * 6); f.ping = Math.max(0, f.ping - dt * 4);
    const ex = P[0] - g[0], ey = P[1] - g[1], d = (f.d = Math.hypot(ex, ey) || 1e-3), free = !f.fixed && !f.inside;
    const gone = f.mind ? f.mind(f, this, dt, ex / d, ey / d, d) : false;

    if (free) {
      const k = damp(f.k, dt);
      f.vg[0] += (f.u[0] - f.vg[0]) * k; f.vg[1] += (f.u[1] - f.vg[1]) * k;
      g[0] += f.vg[0] * dt; g[1] += f.vg[1] * dt;
      // what stands on the page stands in its way too
      if (this.law && this.law.pen) this.law.pen(this, f, dt);
      if (a[2] < 0.6 && c1 < 0.7 && f.R < 4 && this.land.ground(g[0], g[1], P[3]) > P[2] - 0.6) { this.land.slope(g[0], g[1], P[3], _g); const l = Math.hypot(_g[0], _g[1]) || 1; g[0] -= (_g[0] / l) * 11 * dt; g[1] -= (_g[1] / l) * 11 * dt; }
      const rho = Math.hypot(g[0], g[1]), lim = this.law && this.law.endless ? 1e9 : RIM + 4; if (rho > lim) { g[0] *= lim / rho; g[1] *= lim / rho; }
    }
    // The world shuts like a fan: as your second axis closes, whatever stands off it swings round
    // onto it, in front of you or behind, and keeps its distance.
    if (c1 > 0.02 && (free || f.swing)) {
      const rx = g[0] - P[0], ry = g[1] - P[1], fr = rx * F[0] + ry * F[1], lt = rx * R[0] + ry * R[1], dd = Math.hypot(fr, lt); let th = Math.atan2(lt, fr);
      if (!f.side) f.side = Math.abs(th) < Math.PI / 2 ? 1 : -1;
      th += ((f.side > 0 ? 0 : th >= 0 ? Math.PI : -Math.PI) - th) * damp(3.6 * c1 * c1, dt);
      const c = Math.cos(th) * dd, z = Math.sin(th) * dd; g[0] = P[0] + F[0] * c + R[0] * z; g[1] = P[1] + F[1] * c + R[1] * z;
    } else f.side = 0;

    // Along a shut axis a body wanders across the slice you are in, so its section swells and
    // shrinks; and that is also how it arrives, from outside the slice.
    const ox = f.p[0], oy = f.p[1], oh = f.p[2], inn = (f.grow = f.enter > 0 ? smooth(0, 1, f.born / f.enter) : 1);
    const wander = (i, amp) => amp * f.hid * Math.sin(f.t * f.hw[i] + f.ph[i]) + (1 - inn) * f.R * f.sgn;
    if (f.inside) { const m = f.inside, c = Math.cos(m.yaw), z = Math.sin(m.yaw), o = f.off; f.p[0] = m.p[0] + o[0] * c + o[1] * z; f.p[1] = m.p[1] - o[0] * z + o[1] * c; f.p[2] = m.p[2] + o[2]; g[0] = f.p[0]; g[1] = f.p[1]; }
    else {
      const off = c1 * wander(0, f.R);
      f.p[0] = g[0] + R[0] * off; f.p[1] = g[1] + R[1] * off;
      f.p[2] = f.abs ? f.hh : lerp(P[2] + f.cut + wander(2, f.R), f.hh + (1 - inn) * f.drop, a[2]);
      if (a[2] > 0.5 && !f.abs && f.type !== 'mantle') f.p[2] = Math.max(f.p[2], this.land.ground(f.p[0], f.p[1], P[3]) + f.R * 0.8);
    }
    if (a[3] < 0.03 || f.w0 === null) f.w0 = P[3];
    f.p[3] = f.type === 'heart' ? f.inside ? f.inside.p[3] : f.ww : f.type === 'mantle' ? f.ww : lerp(P[3] + 0.3 * f.Rw * Math.sin(f.t * f.hw[3] + f.ph[3]) * (f.type === 'shell' ? 0.2 : 1), f.w0 + f.ww, a[3]);
    if (dt > 0) { const k = damp(9, dt); f.v[0] += ((f.p[0] - ox) / dt - f.v[0]) * k; f.v[1] += ((f.p[1] - oy) / dt - f.v[1]) * k; f.v[2] += ((f.p[2] - oh) / dt - f.v[2]) * k; }

    const dw = f.p[3] - P[3];
    f.s = profile(dw, f.Rw);
    f.sWall = f.type === 'shell' ? profile(dw, 1.45) : f.type === 'mantle' ? f.s : 0;
    if (f.type === 'sponge') f.solid = Math.exp(-(((this.vd - SPONGE_D) / 0.115) ** 2));
    if (f.tame !== 'q') this.orient(f, dt);
    if (this.law && this.law.foe) this.law.foe(this, f, dt);

    const was = f.present;
    f.present = this.isPresent(f);
    if (f.present && a[2] > 0.7 && inn > 0.9) { const k = this.knows[f.type] || 0; if (k < 1) { this.knows[f.type] = Math.min(1, k + dt * 1.6); if (this.knows[f.type] >= 1) this.ev('know', { type: f.type }); } }
    if (f.present && !was) {
      const N = (this.told ||= {}), k = (N[f.type] ||= [0, -99]);        // said a few times, then only now and again
      if (!f.seen && f.T.label && !this.law && this.vd < 2.4 && this.vd > 1.3 && (k[0] < 3 || this.t - k[1] > 25)) { k[0]++; k[1] = this.t; this.notes.push({ f, t: 0, text: `${f.T.label} enters from ${this.vd < 1.5 ? 'beside' : f.p[2] > P[2] ? 'above' : 'below'}` }); }
      f.seen = true;
    }

    if (f.present && f.fire && inn > 0.9 && d > 4.5 && d < 46 && this.P.alive) {
      const s = f.fire;
      if (s.beats) {                                                     // on the beat, all together
        const b = (this.bar * 4) / s.beats + (s.off || 0), k = Math.floor(b); f.charge = b - k > 0.75 ? (b - k - 0.75) * 4 : 0;
        if (s.k === undefined) s.k = k; if (k !== s.k) { s.k = k; f.charge = 0; if (f.born > (s.first ?? 1)) this.volley(f, s); }
      } else {
        s.cd -= dt;
        f.charge = s.cd < 0.5 ? 1 - Math.max(0, s.cd) / 0.5 : 0;
        if (s.cd <= 0) { s.cd = s.every || 2.4; f.charge = 0; this.volley(f, s); }
      }
    } else if (!f.warn) f.charge = 0;

    if (f.type === 'gate') { if (inn > 0.6 && Math.hypot(ex, ey) < f.R * 0.85 && this.P.alive && f.pass) f.pass(this); }
    else if (f.present && !f.shy && this.P.alive && inn > 0.7 && d < 16) {
      this.probe(f, P[0], P[1], P[2], P[3]);
      if (Math.min(softD, wallD) < 0.42) { if (this.P.inv <= 0) this.knock(f, P, 16); this.hurt(f.type, f); }
      // fly through a hoop
      if (f.type === 'ring') {
        qMat(f.q, _m); const x = P[0] - f.p[0], y = P[1] - f.p[1], h = (P[2] - f.p[2]) * a[2], s = _m[1] * x + _m[4] * y + _m[7] * h, off = Math.sqrt(Math.max(0, x * x + y * y + h * h - s * s));
        if (f.was !== undefined && a[1] > 0.5 && Math.sign(s) !== Math.sign(f.was) && Math.abs(s) < 2 && off < f.R * f.s * 0.64) {
          this.threaded++; this.score += 150 * this.mult; this.tension = Math.min(1, this.tension + 0.3);
          this.ev('thread', { p: f.p.slice(), f, pts: 150 * this.mult });
          f.dead = true; this.kills[this.dim]++;
        }
        f.was = s;
      }
    } else f.was = undefined;
    if (gone) f.gone = true;
  }

  // nobody sits on anybody
  spread(dt) {
    const A = this.foes, n = A.length;
    for (let i = 0; i < n; i++) {
      const f = A[i]; if (f.t < 0 || f.fixed || f.inside || f.loose || f.type === 'mantle') continue;
      for (let j = i + 1; j < n; j++) {
        const o = A[j]; if (o.t < 0 || o.inside || o.loose || o.type === 'mantle') continue;
        const x = o.g[0] - f.g[0], y = o.g[1] - f.g[1], r = (f.R + o.R) * 1.12, d2 = x * x + y * y;
        if (d2 > r * r || Math.abs(o.hh - f.hh) > r + 2) continue;
        const d = Math.sqrt(d2) || 0.01, by = ((r - d) / d) * damp(6, dt) * (o.fixed ? 1 : 0.5);
        f.g[0] -= x * by; f.g[1] -= y * by; if (!o.fixed) { o.g[0] += x * by; o.g[1] += y * by; }
      }
    }
  }

  orient(f, dt) {
    const P = this.P.p, T = f.type, to = Math.atan2(f.p[0] - P[0], f.p[1] - P[1]);       // 0 when it is straight ahead of a craft that looks along +y; it faces back at you
    if (!f.turned) { f.turned = true; f.yaw = to; }
    f.yaw = wrap(f.yaw + wrap(to - f.yaw) * damp(T === 'ring' ? 0.9 : T === 'mantle' ? 0.35 : 5, dt));
    if (T === 'glome' || T === 'heart') {
      qAxis(0, 0, 1, -f.yaw + 0.16 * Math.sin(f.t * 2.1 + f.ph[0]), f.q);
      qMul(f.q, qAxis(0, 1, 0, 0.5 * Math.sin(f.t * 0.9 + f.ph[2]), _q), f.q);
    } else if (T === 'shard') {
      const d = f.dir || [-Math.sin(to), -Math.cos(to), 0];
      qAxis(0, 0, 1, Math.atan2(d[0], -d[1]), f.q);
      qMul(f.q, qAxis(1, 0, 0, -Math.asin(clamp(d[2] || 0, -1, 1)), _q), f.q);
      qMul(f.q, qAxis(0, 1, 0, f.t * (f.spin || 2), _q), f.q);
    } else if (T === 'gate') {
      qAxis(0, 0, 1, -f.yaw + 0.16 * Math.sin(f.t * 0.8 + f.ph[0]), f.q);
      qMul(f.q, qAxis(0, 1, 0, f.t * 0.5, _q), f.q);
    } else if (T === 'ring') {
      qAxis(0, 0, 1, -f.yaw + 0.35 * Math.sin(f.t * 0.6 + f.ph[0]), f.q);
      qMul(f.q, qAxis(1, 0, 0, (1 - this.a[1]) * 1.5708, _q), f.q);      // lies flat on a line, so the line meets it twice
      qMul(f.q, qAxis(0, 1, 0, f.t * 0.9 + f.ph[2], _q), f.q);
    } else if (T === 'keep') {
      qAxis(0, 0, 1, -f.yaw, f.q);
      qMul(f.q, qAxis(1, 0, 0, 0.44 * this.a[2], _q), f.q);                 // with a height to lean into, a cup leans its mouth toward you
      qMul(f.q, qAxis(0, 1, 0, 0.12 * Math.sin(f.t * 0.8 + f.ph[0]) * this.a[2], _q), f.q);
      qMul(f.q, qAxis(0, 0, 1, f.t * 0.7, _q), f.q);
    } else if (T === 'bead') {
      qAxis(0, 0, 1, Math.atan2(-f.v[0], f.v[1]), f.q);
    } else if (T === 'poly') {
      const h = f.vg && Math.hypot(f.vg[0], f.vg[1]) > 1.2 ? Math.atan2(f.vg[0], f.vg[1]) : to + Math.PI; f.face = wrap((f.face ?? h) + wrap(h - (f.face ?? h)) * damp(f.n < 4 ? 5 : 1.6, dt)); qAxis(0, 0, 1, -f.face, f.q);
    } else if (T === 'cube' || T === 'knot' || T === 'limb') {
      /* the law turns these */
    } else if (T === 'mantle') {
      qAxis(0, 0, 1, -f.yaw + 0.12 * Math.sin(f.t * 0.31), f.q);
      qMul(f.q, qAxis(1, 0, 0, 0.14 * Math.sin(f.t * 0.43), _q), f.q);
    } else {
      qMul(qAxis(f.ax[0], f.ax[1], f.ax[2], dt * (T === 'sponge' ? 0.35 : T === 'shell' ? 0.5 : 0.9), _q), f.q, f.q);
      qNorm(f.q);
    }
  }

  bolt(x, y, h, w, vx, vy, vh, r = 0.42, by = null) { const b = { x, y, h, w, vx, vy, vh, r, life: 6.5, near: false, t: this.rand() * 6, n: by ? by.n : 0, by, t0: this.t, x0: x, y0: y, h0: h }; this.bolts.push(b); return b; }

  volley(f, s) {
    const P = this.P.p, a = this.a, F = this.F, R = this.R, rx = f.p[0] - P[0], ry = f.p[1] - P[1], fr = rx * F[0] + ry * F[1], lt = (rx * R[0] + ry * R[1]) * a[1];
    const o = [P[0] + F[0] * fr + R[0] * lt, P[1] + F[1] * fr + R[1] * lt, lerp(P[2], f.p[2], a[2])];
    const tx = P[0] - o[0], ty = P[1] - o[1], th = P[2] - o[2], l = Math.hypot(tx, ty, th) || 1, sp = (s.sp || 12.5) * (a[1] < 0.5 ? 0.85 : 1);
    const d = [tx / l, ty / l, th / l], hl = Math.hypot(d[0], d[1]) || 1, nx = -d[1] / hl, ny = d[0] / hl;
    const n = a[1] < 0.3 ? 1 : s.n || 1, st = f.R * 0.8;
    const put = (ex, ey, eh, k = 1) => { const m = Math.hypot(ex, ey, eh) || 1; ex /= m; ey /= m; eh /= m; this.bolt(o[0] + ex * st, o[1] + ey * st, o[2] + eh * st, P[3], ex * sp * k, ey * sp * k, eh * sp * k, s.r || 0.42, f); };
    if (s.kind === 'fan') for (let i = 0; i < n; i++) { const g = (i - (n - 1) / 2) * (s.gap || 0.17) * a[1], c = Math.cos(g), z = Math.sin(g); put(d[0] * c - d[1] * z, d[0] * z + d[1] * c, d[2]); }
    else if (s.kind === 'cone') for (let i = 0; i < n; i++) { const g = (i / n) * TAU + f.t, k = s.gap || 0.2, e = k * Math.cos(g) * a[1]; put(d[0] + nx * e, d[1] + ny * e, d[2] + k * Math.sin(g) * a[2]); }
    else if (s.kind === 'burst') {
      const m = a[2] > 0.5 ? n : Math.max(6, Math.round(n * 0.5));
      if (a[1] < 0.3) put(d[0], d[1], 0);
      else for (let i = 0; i < m; i++) {
        // in space a burst is thickest at your own height, or most of it would never matter
        if (a[2] > 0.5) { const z = (1 - (2 * (i + 0.5)) / m) * 0.55 + d[2] * 0.5, g = i * 2.39996 + f.t, c = Math.sqrt(Math.max(0, 1 - z * z)); put(c * Math.cos(g), c * Math.sin(g), z, 0.85); }
        else { const g = (i / m) * TAU + f.t; put(Math.cos(g), Math.sin(g), 0, 0.85); }
      }
    } else if (s.kind === 'in') {                                              // what he has thrown comes back to him
      if (a[1] < 0.3) put(d[0], d[1], 0); else for (let i = 0; i < n; i++) { const g = (i / n) * TAU + f.seed * 6, c = Math.cos(g), z = Math.sin(g), b = this.bolt(o[0] + c * s.r0, o[1] + z * s.r0, o[2], P[3], -c * sp, -z * sp, 0, 0.42, f); b.life = (s.r0 - f.R * 0.5) / sp; b.back = true; }
    } else for (let i = 0; i < Math.min(n, 3); i++) put(d[0], d[1], d[2], 1 - i * 0.13);
    this.ev('volley', { p: f.p.slice(), n });
  }

  rain(dt) {
    const P = this.P, p = P.p, cover = (this.tick & 1) === 0, law = this.law;
    for (const b of this.bolts) {
      b.life -= dt; b.t += dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.h += b.vh * dt;
      if (b.x * b.x + b.y * b.y > 4900) { b.life = 0; continue; }
      if (law && law.stops && law.stops(this, b.x, b.y, b.h)) { b.life = 0; this.ev('dust', { p: [b.x, b.y, b.h, p[3]] }); continue; }
      if (cover && this.land.ground(b.x, b.y, this.wAt(b.x, b.y)) > b.h) { b.life = 0; this.ev('dust', { p: [b.x, b.y, b.h, p[3]] }); continue; }      // hills are cover
      const d = Math.hypot(b.x - p[0], b.y - p[1], b.h - p[2]);
      if (!P.alive || Math.abs(b.w - p[3]) > 1.4) continue;
      if (b.tame) continue;
      if (d < b.r + P.r) { if (law && law.harmless && law.harmless(this, b)) { b.life = 0; this.ev('ting', { p: [b.x, b.y, b.h, b.w] }); continue; } if (P.inv <= 0) this.hurt('bolt', b); b.life = 0; b.struck = true; }
      else if (d < 1.55 * this.mods.graze + b.r && !b.near) {
        b.near = true; this.grazes++; this.score += 5 * this.mult;
        this.tension = Math.min(1, this.tension + 0.022 * this.mods.graze);
        this.ev('graze', { p: [b.x, b.y, b.h, b.w] });
      }
    }
    if (this.bolts.length) { if (law && law.fell) for (const b of this.bolts) if (b.life <= 0) law.fell(this, b); this.bolts = this.bolts.filter((b) => b.life > 0); }
  }

  gather(dt) {
    const P = this.P, p = P.p, a = this.a;
    for (const d of this.drops) {
      d.t += dt;
      const x = p[0] - d.x, y = p[1] - d.y, l = Math.hypot(x, y) || 1, v = l < 6 ? (6.5 - l) * 5 : 0;
      d.x += (x / l) * Math.min(l, v * dt); d.y += (y / l) * Math.min(l, v * dt); d.h += (lerp(p[2], Math.max(this.land.ground(d.x, d.y, p[3]) + 2.4, p[2] - 3), a[2]) - d.h) * damp(3, dt); d.w = p[3];
      if (l < 1.5 && P.alive) { d.t = 1e9; P.hp = Math.min(P.hpMax, P.hp + 1); this.ev('mend', { p: p.slice(), patch: true }); }
    }
    if (this.drops.length) this.drops = this.drops.filter((d) => d.t < d.life);
  }

  // ================================================================ one tick
  step(inp, dtr) {
    this.real += dtr; this.tick++; if (!this.beatOutside) this.bar = this.real / BAR;
    if (this.law && this.law.before) this.law.before(this, inp, dtr);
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
    if (this.land.job && !this.land.ready) this.land.work(3);           // the next valley, a little at a time

    this.look(dt);
    // while the page itself moves, what is on it goes with it
    if (this.was_ !== undefined && this.was_ !== this.level && this.a[2] < 0.98) { const by = (this.level - this.was_) * (1 - this.a[2]); if (Math.abs(by) < 1) { for (const b of this.bolts) b.h += by; for (const s of this.shots) s.h += by; } } this.was_ = this.level;
    this.flyer(inp, dt);
    this.fly(dt);
    const ft = dt * this.pace;
    for (const f of this.foes) if (!f.dead) this.foe(f, f.outside ? dt : ft);         // (some things are outside time)
    this.spread(ft);
    if (this.foes.some((f) => f.dead || f.gone)) this.foes = this.foes.filter((f) => !f.dead && !f.gone);
    this.rain(ft); this.gather(dt);
    if (this.law && this.law.after) this.law.after(this, dt, dtr);
    for (let d = 2; d < 6; d++) if (this.vd > d - 0.12 && this.seen[d] < 1) this.seen[d] = Math.min(1, this.seen[d] + dt / 5);
    if (this.a[2] > 0.9) this.after = Math.min(1, this.after + dt / 2.5); else if (this.a[2] < 0.02) this.after = Math.max(0, this.after - dtr / 4.5);
    for (const n of this.notes) n.t += dt;
    if (this.notes.length) this.notes = this.notes.filter((n) => n.t < 2.4 && !n.f.dead);

    this.logT -= dtr;
    if (this.logT <= 0) { this.logT = 0.4; this.log.push([+this.real.toFixed(1), +this.vd.toFixed(2), +this.tide.toFixed(2), this.P.hp, 0, this.score, +this.P.p[3].toFixed(1)]); }
    return dt;
  }
}
