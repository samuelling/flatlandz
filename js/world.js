// The one 4D world. Every body has a position [x, y, h, w] and a size.
//
// The view has a continuous dimension vd between 1 and 4. Each axis i has an
// "authority" a[i] = how far vd has opened it (a[0] is always 1; a[2] is 0 in
// Flatland, 1 in Spaceland, and one half when you ride the edge between them).
// An axis with authority a is one you can move and steer along in proportion a;
// along it, the slice you inhabit has a thickness that grows from nothing to
// everything. Bodies outside the slice drift toward it in proportion 1 - a.
// So a fold is not a switch: the rules themselves slide, and the world stays
// playable at 2.5 dimensions.
//
// All collisions are done here in 3D + w, so every view inherits them: a point
// of a plane is inside a cross-section exactly when it is inside the solid that
// was cut.
import { clamp, smooth, qAxis, qMul, qNorm, qMat, profile, rng, TAU } from './util.js';
import { models } from './assets.js';
import { ground, propsNear, propSdf, ARENA, H_MAX, W_MAX } from './terrain.js';

export const TYPES = {
  glome:  { model: 'glome',  label: 'glome',  R: 1.25, hp: 3,   speed: 3.3, score: 10,  wk: 1.25, hid: 0.45, spin: 0.5, tint: '#ecd9de', cap: [0.86, 0.74, 0.78] },
  shard:  { model: 'shard',  label: 'shard',  R: 1.15, hp: 2,   speed: 8.5, score: 15,  wk: 1.1,  hid: 1.06, spin: 2.2, tint: '#d9e6e8', cap: [0.74, 0.84, 0.86] },
  ring:   { model: 'ring',   label: 'ring',   R: 1.9,  hp: 5,   speed: 2.8, score: 25,  wk: 1.2,  hid: 0.3,  spin: 0.8, tint: '#efe2c8', cap: [0.90, 0.82, 0.64] },
  urchin: { model: 'urchin', label: 'urchin', R: 1.45, hp: 4,   speed: 2.4, score: 30,  wk: 1.2,  hid: 0.4,  spin: 0.6, tint: '#dedbee', cap: [0.80, 0.78, 0.90] },
  boss:   { model: 'boss',   label: 'the Bulge', R: 5.2, hp: 130, speed: 1.9, score: 500, wk: 1.25, hid: 0.7, spin: 0.25, tint: '#e6cfdc', cap: [0.82, 0.68, 0.78] },
};
export const NAMES = ['', 'Lineland', 'Flatland', 'Spaceland', 'Hyperland'];

const rand = rng(20261205);
const R0 = () => rand() * 2 - 1;
const smoother = (t) => t * t * t * (t * (6 * t - 15) + 10);

export function newState() {
  return {
    dim: 1, vd: 1, a: [1, 0, 0, 0], shift: null, drift: null, time: 0, slow: 1,
    player: {
      p: [0, 0, 3.2, 0], v: [0, 0, 0, 0], aim: 0, aimRaw: 0, R: 0.95, Rw: 1.4, hp: 5, hpMax: 5, inv: 0, cd: 0,
      alive: true, q: [0, 0, 0, 1], bank: 0, fired: 0,
    },
    enemies: [], shots: [], spines: [], fx: [], notes: [], events: [],
    score: 0, kills: [0, 0, 0, 0, 0], timeIn: [0, 0, 0, 0, 0], shotsFired: 0,
    fold: 0, foldEnabled: false, shake: 0, nextId: 1,
    fp: 0, fpTarget: 0,          // 0 = the view from outside the slice, 1 = the inhabitant's own eye
  };
}

function setVd(S, vd) {
  S.vd = clamp(vd, 1, 4);
  for (let i = 1; i < 4; i++) S.a[i] = smooth(0, 1, S.vd - i);
  const d = clamp(Math.round(S.vd), 1, 4);
  if (d !== S.dim) { S.dim = d; S.events.push({ type: 'dim', dim: d }); }
}

// ------------------------------------------------------------------ geometry
const _m = new Float32Array(9);
export const entScale = (e, pw) => e.R * profile(e.p[3] - pw, e.Rw);

export function entSdf(e, x, y, h, pw) {
  const s = entScale(e, pw);
  if (s <= 0) return 1e9;
  const dx = (x - e.p[0]) / s, dy = (y - e.p[1]) / s, dz = (h - e.p[2]) / s;
  const far = Math.hypot(dx, dy, dz);
  if (far > 1.25) return (far - 1) * s;
  qMat(e.q, _m);
  const lx = _m[0] * dx + _m[3] * dy + _m[6] * dz;
  const ly = _m[1] * dx + _m[4] * dy + _m[7] * dz;
  const lz = _m[2] * dx + _m[5] * dy + _m[8] * dz;
  let d = 1e9;
  const c = e.col;
  if (c.spheres) for (const sp of c.spheres) d = Math.min(d, Math.hypot(lx - sp[0], ly - sp[1], lz - sp[2]) - sp[3]);
  if (c.torus) d = Math.min(d, Math.hypot(Math.hypot(lx, ly) - c.torus[0], lz) - c.torus[1]);
  return d * s;
}

// Is this body in the slice the player currently inhabits? An axis that is fully
// open does not count against it; one that is closed counts in full.
export function present(S, e) {
  const P = S.player, s = entScale(e, P.p[3]);
  if (s <= 0) return false;
  let hid = 0;
  for (let i = 1; i < 3; i++) hid += (1 - S.a[i]) * (e.p[i] - P.p[i]) ** 2;
  return hid < (s * 0.96) ** 2;
}

const HID_NAME = [['from the west', 'from the east'], ['from the south', 'from the north'], ['from below', 'from above'], ['from kata', 'from ana']];

// ------------------------------------------------------------------ spawning
export function spawnEnemy(S, type, opt = {}) {
  const T = TYPES[type], P = S.player, D = S.dim;
  const e = {
    id: S.nextId++, type, T, R: T.R * (0.92 + rand() * 0.18), hp: T.hp, hpMax: T.hp,
    p: [P.p[0], P.p[1], P.p[2], P.p[3]], v: [0, 0, 0, 0],
    q: qNorm([R0(), R0(), R0(), R0()]), ax: [R0(), R0(), R0()], spin: T.spin * (0.7 + rand() * 0.6),
    t: rand() * 10, seed: rand(), hid: T.hid, hw: [0, 0.6 + rand() * 0.5, 0.6 + rand() * 0.5, 0.45 + rand() * 0.4],
    hph: [0, rand() * TAU, rand() * TAU, rand() * TAU], side: rand() < 0.5 ? -1 : 1,
    flash: 0, present: false, seen: false, cd: 1.5 + rand() * 2, col: models[T.model].colliders, born: 0,
  };
  e.Rw = e.R * T.wk;
  if (type === 'boss') { e.q = [0, 0, 0, 1]; e.ax = [0, 0, 1]; }
  const toC = Math.atan2(-P.p[1], -P.p[0]);
  const far = Math.hypot(P.p[0], P.p[1]) > ARENA * 0.55;
  const ang = far ? toC + R0() * 1.2 : rand() * TAU;
  const d = opt.dist || (D === 1 ? 15 + rand() * 6 : 17 + rand() * 6);
  if (D === 1) {
    let side = opt.side || (rand() < 0.5 ? -1 : 1);
    if (Math.abs(P.p[0] + side * d) > ARENA - 2) side = -side;
    e.p[0] += side * d;
  } else {
    e.p[0] += Math.cos(ang) * d;
    e.p[1] += Math.sin(ang) * d;
    if (D >= 3) e.p[2] += R0() * 3.5;
    if (D >= 4) e.p[3] += R0() * 4.5;
  }
  // Start just outside the slice in the closed directions, so the body bulges into view.
  for (let i = D; i < 4; i++) e.p[i] += (rand() < 0.5 ? -1 : 1) * ((i === 3 ? e.Rw : e.R) * 1.15 + 0.5);
  e.p[2] = Math.max(e.p[2], ground(e.p[0], e.p[1]) + 0.6 * e.R);
  S.enemies.push(e);
  return e;
}

export function burst(S, p, col, n, speed, size = 0.3) {
  const a = S.a;
  for (let i = 0; i < n; i++) {
    const v = [R0(), R0() * a[1], R0() * a[2], 0];
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    const sp = speed * (0.35 + rand() * 0.9);
    for (let k = 0; k < 3; k++) v[k] = (v[k] / l) * sp;
    const j = 0.82 + rand() * 0.3;
    S.fx.push({ p: [p[0], p[1], p[2], p[3]], v, life: 0.35 + rand() * 0.5, max: 0.85, size: size * (0.6 + rand() * 0.8), col: [col[0] * j, col[1] * j, col[2] * j], rot: rand() * TAU });
  }
  if (S.fx.length > 260) S.fx.splice(0, S.fx.length - 260);
}

// ------------------------------------------------------------------ changing dimension
// Three ways the dimension moves:
//   fold   one step up or down, taken slowly
//   tide   a slow oscillation between two views
//   edge   a long ride at the half-way point between two neighbouring views
const FOLD_SECONDS = { 1: 5.0, 2: 8.0, 3: 6.0 };      // keyed by the lower of the two views

export function requestShift(S, dir, forced = false) {
  if (S.shift || S.drift || !S.player.alive) return false;
  const to = S.dim + dir;
  if (to < 1 || to > 4) return false;
  if (!forced) {
    if (!S.foldEnabled || S.fold < 1) return false;
    S.fold -= 1;
  }
  S.shift = { from: S.dim, to, t: 0, dur: FOLD_SECONDS[Math.min(S.dim, to)], forced };
  S.events.push({ type: 'shift', from: S.dim, to, dur: S.shift.dur });
  return true;
}

export function startTide(S, lo, hi, period = 20, cycles = 2) {
  if (S.shift || S.drift || !S.player.alive) return false;
  const at = clamp(S.dim, lo, hi);
  const th0 = Math.acos(clamp(1 - (2 * (at - lo)) / (hi - lo), -1, 1));
  S.drift = { type: 'tide', lo, hi, period, th0, t: 0, end: Math.ceil((th0 + TAU * cycles) / Math.PI - 1e-6) * Math.PI, stop: false };
  S.events.push({ type: 'tide', lo, hi });
  return true;
}

export function startEdge(S, other, hold = 20, into = null) {
  if (S.shift || S.drift || !S.player.alive) return false;
  if (other < 1 || other > 4 || Math.abs(other - S.dim) !== 1) return false;
  const from = S.dim, edge = (from + other) / 2;
  S.drift = { type: 'edge', from, other, edge, into: into === null ? from : into, t: 0, lead: 5.5, hold, out: -1, stop: false };
  S.events.push({ type: 'edge', lo: Math.min(from, other), hi: Math.max(from, other) });
  return true;
}

function runDrift(S, dtReal) {
  const d = S.drift;
  d.t += dtReal;
  if (d.type === 'tide') {
    let th = d.th0 + (TAU * d.t) / d.period;
    if (d.stop) d.end = Math.min(d.end, Math.ceil(th / Math.PI - 1e-6) * Math.PI);
    if (th >= d.end) th = d.end;
    setVd(S, d.lo + ((d.hi - d.lo) * (1 - Math.cos(th))) / 2);
    if (th >= d.end) endDrift(S);
  } else {
    if (d.out < 0 && (d.stop || d.t > d.lead + d.hold) && d.t >= d.lead) d.out = d.t;
    if (d.out < 0) {
      const k = smoother(clamp(d.t / d.lead, 0, 1));
      const settle = smooth(d.lead * 0.7, d.lead + 3, d.t);
      setVd(S, d.from + (d.edge - d.from) * k + 0.075 * settle * Math.sin((d.t - d.lead) * 0.8));
    } else {
      const k = smoother(clamp((d.t - d.out) / d.lead, 0, 1));
      const here = d.edge + 0.075 * (1 - k) * Math.sin((d.out - d.lead) * 0.8);
      setVd(S, here + (d.into - here) * k);
      if (k >= 1) endDrift(S);
    }
  }
}

function endDrift(S) {
  setVd(S, Math.round(S.vd));
  S.drift = null;
  for (const e of S.enemies) e.seen = false;
  S.events.push({ type: 'arrive', dim: S.dim });
}

function finishShift(S) {
  const sh = S.shift;
  S.shift = null;
  setVd(S, sh.to);
  S.player.inv = Math.max(S.player.inv, 0.8);
  for (const e of S.enemies) e.seen = false;
  S.events.push({ type: 'arrive', dim: S.dim });
}

// Move the view between the outside and the craft's own eye. It travels slowly.
export function setView(S, firstPerson) {
  const t = firstPerson ? 1 : 0;
  if (t === S.fpTarget) return false;
  S.fpTarget = t;
  S.events.push({ type: 'view', fp: t });
  return true;
}

// ------------------------------------------------------------------ player
const _near = [];
const _qt = [0, 0, 0, 1];
function blocked(S, x, y, h, w) {
  if (ground(x, y) > h - 0.72) return true;
  if (Math.hypot(x, y) > ARENA) return true;
  propsNear(x, y, 5, _near);
  for (const p of _near) if (propSdf(p, x, y, h, w) < 0.5) return true;
  return false;
}

function updatePlayer(S, inp, dt) {
  const P = S.player, a = S.a;
  const eye = S.fp > 0.5;
  let mx = inp.mx, my = inp.my;
  if (eye) {
    // From the inside, the stick is forward/back and strafe, and you turn your heading.
    P.aimRaw -= (inp.turn || 0) * 2.3 * dt;
    const c = Math.cos(P.aim), s = Math.sin(P.aim);
    mx = inp.my * c + inp.mx * s;
    my = inp.my * s - inp.mx * c;
  }
  my *= a[1];
  const l = Math.hypot(mx, my);
  if (l > 1) { mx /= l; my /= l; }
  const k = 1 - Math.exp(-dt * 11), sp = 9.5;
  P.v[0] += (mx * sp - P.v[0]) * k;
  P.v[1] += (my * sp - P.v[1]) * k;
  P.v[2] += (inp.lift * 6.5 * a[2] - P.v[2]) * k;
  P.v[3] += (inp.wshift * 3.6 * a[3] - P.v[3]) * k;

  if (a[2] < 0.02) {
    // The slice has no height at all: ground and trees that reach it are walls.
    const nx = P.p[0] + P.v[0] * dt, ny = P.p[1] + P.v[1] * dt;
    if (!blocked(S, nx, ny, P.p[2], P.p[3])) { P.p[0] = nx; P.p[1] = ny; }
    else if (!blocked(S, nx, P.p[1], P.p[2], P.p[3])) { P.p[0] = nx; P.v[1] = 0; }
    else if (a[1] > 0 && !blocked(S, P.p[0], ny, P.p[2], P.p[3])) { P.p[1] = ny; P.v[0] = 0; }
    else { P.v[0] = 0; P.v[1] = 0; }
  } else {
    for (let i = 0; i < 4; i++) P.p[i] += P.v[i] * dt;
    const r = Math.hypot(P.p[0], P.p[1]);
    if (r > ARENA) { P.p[0] *= ARENA / r; P.p[1] *= ARENA / r; }
    P.p[3] = clamp(P.p[3], -W_MAX, W_MAX);
    const g = ground(P.p[0], P.p[1]) + 0.95;
    if (P.p[2] < g) { P.p[2] = g; if (P.v[2] < 0) P.v[2] = 0; }
    if (P.p[2] > H_MAX) { P.p[2] = H_MAX; P.v[2] = 0; }
    propsNear(P.p[0], P.p[1], 5, _near);
    for (const pr of _near) {
      const d = propSdf(pr, P.p[0], P.p[1], P.p[2], P.p[3]) - 0.5;
      if (d < 0) {
        const e = 0.05;
        const gx = propSdf(pr, P.p[0] + e, P.p[1], P.p[2], P.p[3]) - propSdf(pr, P.p[0] - e, P.p[1], P.p[2], P.p[3]);
        const gy = propSdf(pr, P.p[0], P.p[1] + e, P.p[2], P.p[3]) - propSdf(pr, P.p[0], P.p[1] - e, P.p[2], P.p[3]);
        const gz = propSdf(pr, P.p[0], P.p[1], P.p[2] + e, P.p[3]) - propSdf(pr, P.p[0], P.p[1], P.p[2] - e, P.p[3]);
        const gl = Math.hypot(gx, gy, gz) || 1;
        P.p[0] -= (gx / gl) * d; P.p[1] -= (gy / gl) * d; P.p[2] -= (gz / gl) * d;
      }
    }
  }

  // Heading. What you ask for is kept; what you get is squeezed toward the line
  // as the second axis closes.
  if (!eye) {
    if (inp.aim !== null && inp.aim !== undefined) P.aimRaw = inp.aim;
    else if (l > 0.3 && !inp.fire) P.aimRaw = Math.atan2(inp.my, inp.mx);
  }
  const ax = Math.cos(P.aimRaw), ay = Math.sin(P.aimRaw) * a[1];
  if (Math.hypot(ax, ay) > 0.05) P.aim = Math.atan2(ay, ax);
  else P.aim = Math.cos(P.aim) >= 0 ? 0 : Math.PI;
  P.bank += (clamp(-P.v[0] * Math.sin(P.aim) + P.v[1] * Math.cos(P.aim), -9, 9) * 0.035 - P.bank) * k;
  qAxis(0, 0, 1, P.aim - Math.PI / 2, P.q);
  if (a[2] > 0.02) qMul(P.q, qAxis(0, 1, 0, P.bank * a[2], _qt), P.q);

  P.inv -= dt;
  P.cd -= dt;
  P.fired = Math.max(0, P.fired - dt * 6);
  if (inp.fire && P.cd <= 0) fire(S);
}

function fire(S) {
  const P = S.player, a = S.a;
  P.cd = 0.135;
  P.fired = 1;
  let dx = Math.cos(P.aim), dy = Math.sin(P.aim), dz = 0;
  if (a[2] > 0.02) {
    // You steer the heading; the craft works out the pitch toward what lies along it.
    let best = null, bd = 1e9;
    for (const e of S.enemies) {
      if (!e.present) continue;
      const ex = e.p[0] - P.p[0], ey = e.p[1] - P.p[1], dxy = Math.hypot(ex, ey);
      if (dxy > 32 || dxy < 0.5) continue;
      let da = Math.atan2(ey, ex) - P.aim;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      const tol = 0.2 + Math.atan2(e.R, dxy);
      if (Math.abs(da) < tol && dxy < bd) { bd = dxy; best = e; }
    }
    if (best) {
      const el = clamp(Math.atan2(best.p[2] - P.p[2], bd), -1.1, 1.1) * a[2];
      dx *= Math.cos(el); dy *= Math.cos(el); dz = Math.sin(el);
    }
  }
  const sp = 36;
  S.shots.push({ p: [P.p[0] + dx * 0.95, P.p[1] + dy * 0.95, P.p[2] + dz * 0.95, P.p[3]], v: [dx * sp, dy * sp, dz * sp, 0], life: 0.82, r: 0.27 });
  S.shotsFired++;
  S.events.push({ type: 'shot' });
}

function hurt(S) {
  const P = S.player;
  if (P.inv > 0 || !P.alive || S.shift) return;
  if (S.god) { P.inv = 1.5; S.godHits = (S.godHits || 0) + 1; return; }
  P.hp -= 1;
  P.inv = 1.5;
  S.shake = 1;
  burst(S, P.p, [0.95, 0.35, 0.2], 14, 9, 0.3);
  S.events.push({ type: 'hurt' });
  if (P.hp <= 0) { P.alive = false; S.events.push({ type: 'dead' }); burst(S, P.p, [1, 0.7, 0.3], 40, 13, 0.4); }
}

function damage(S, e, n, sx, sy, sz) {
  e.hp -= n;
  e.flash = 1;
  S.events.push({ type: 'hit', boss: e.type === 'boss' });
  burst(S, [sx, sy, sz, S.player.p[3]], e.T.cap, 3, 6, 0.22);
  if (e.hp <= 0) {
    e.dead = true;
    S.kills[S.dim]++;
    S.score += e.T.score * S.dim;
    if (S.foldEnabled) S.fold = Math.min(3, S.fold + (e.type === 'boss' ? 3 : 0.34));
    burst(S, e.p, e.T.cap, e.type === 'boss' ? 90 : 22, e.type === 'boss' ? 16 : 10, e.type === 'boss' ? 0.7 : 0.38);
    S.events.push({ type: 'kill', e, pts: e.T.score * S.dim });
  }
}

// ------------------------------------------------------------------ enemies
function updateEnemy(S, e, dt) {
  const P = S.player, a = S.a, T = e.T;
  e.t += dt;
  e.born += dt;
  e.flash = Math.max(0, e.flash - dt * 5);
  qMul(qAxis(e.ax[0], e.ax[1], e.ax[2], e.spin * dt, _qt), e.q, e.q);
  qNorm(e.q);

  // distance as the current view measures it
  const dv = [0, 0, 0, 0];
  let dist = 0;
  for (let i = 0; i < 4; i++) { dv[i] = P.p[i] - e.p[i]; dist += a[i] * dv[i] * dv[i]; }
  dist = Math.sqrt(dist) || 1e-3;
  let speed = T.speed, toward = 1, strafe = 0;
  if (e.type === 'shard') {
    speed = (e.t + e.seed * 3) % 1.7 < 0.62 ? T.speed : 0.5;
  } else if (e.type === 'ring') {
    if (dist < 8) { toward = 0.45; strafe = 2.4; }
  } else if (e.type === 'urchin') {
    toward = dist < 7.5 ? -0.7 : dist < 11 ? 0.05 : 1;
    strafe = dist < 13 ? 1.5 : 0;
  } else if (e.type === 'boss') {
    toward = dist < 10 ? -0.5 : dist < 14 ? 0 : 1;
    strafe = 2.2;
  }
  // Never bulge into the slice on top of the player: a body that is still outside it
  // backs off sideways first, so its arrival can be seen coming.
  const hold = !e.present && dist < e.R + 2.6;
  if (hold) { toward = -1; speed = Math.max(speed, 3.5); strafe = 0; }
  const des = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) des[i] = (dv[i] / dist) * speed * toward * (i === 3 ? 0.45 : 1) * a[i];
  if (strafe && a[1] > 0.05) {
    const dxy = Math.hypot(dv[0], dv[1]) || 1;
    des[0] += (-dv[1] / dxy) * strafe * e.side * a[1];
    des[1] += (dv[0] / dxy) * strafe * e.side * a[1];
  }
  // keep bodies from stacking
  for (const o of S.enemies) {
    if (o === e) continue;
    let dd = 0;
    for (let i = 0; i < 3; i++) dd += a[i] * (e.p[i] - o.p[i]) ** 2;
    const min = (e.R + o.R) * 0.85;
    if (dd < min * min && dd > 1e-4) {
      dd = Math.sqrt(dd);
      for (let i = 0; i < 3; i++) des[i] += ((e.p[i] - o.p[i]) / dd) * 2.5 * (1 - dd / min) * a[i];
    }
  }
  const k = 1 - Math.exp(-dt * 3.2);
  for (let i = 0; i < 4; i++) {
    // open share of the axis: steer along it
    e.v[i] += (des[i] - e.v[i]) * k;
    e.p[i] += e.v[i] * dt;
    // closed share of the axis: drift toward the player's slice and breathe across it
    if (i > 0 && a[i] < 1 && !hold) {
      const amp = e.hid * (i === 3 ? e.Rw : e.R);
      const target = P.p[i] + amp * Math.sin(e.t * e.hw[i] + e.hph[i]);
      e.p[i] += (1 - a[i]) * clamp((target - e.p[i]) * 2.6, -2.6, 2.6) * dt;
    }
  }
  const g = ground(e.p[0], e.p[1]) + (e.type === 'boss' ? 0.45 : 0.6) * e.R;
  if (e.p[2] < g) e.p[2] += (g - e.p[2]) * Math.min(1, dt * 8);
  if (e.p[2] > H_MAX + 3) e.p[2] = H_MAX + 3;

  // presence and the moment of bulging in
  const was = e.present;
  e.present = present(S, e);
  if (!e.present) {
    let bi = 3, bv = 0;
    for (let i = 1; i < 4; i++) {
      const n = ((1 - a[i]) * (e.p[i] - P.p[i])) / (i === 3 ? e.Rw : e.R);
      if (Math.abs(n) > Math.abs(bv)) { bv = n; bi = i; }
    }
    e.from = HID_NAME[bi][bv > 0 ? 1 : 0];
  }
  if (e.present && !was) {
    if (!e.seen && S.vd < 3.5) S.notes.push({ e, text: e.T.label + ' enters ' + (e.from || ''), t: 0 });
    e.seen = true;
    S.events.push({ type: 'enter', e });
  }

  // attacks
  if (e.present) {
    e.cd -= dt;
    if (e.type === 'urchin' && e.cd <= 0 && dist < 17 && e.born > 1.2) { e.cd = 2.6; volley(S, e, 3, 0.26); }
    if (e.type === 'boss') {
      if (e.cd <= 0 && e.born > 2) { e.cd = 2.3; volley(S, e, 5, 0.3); }
      e.sum = (e.sum || 4) - dt;
      if (e.sum <= 0 && S.enemies.length < 9) { e.sum = 6.5; spawnEnemy(S, rand() < 0.6 ? 'shard' : 'glome', { dist: 14 }); }
    }
    if (entSdf(e, P.p[0], P.p[1], P.p[2], P.p[3]) < 0.5) {
      hurt(S);
      for (let i = 0; i < 4; i++) e.v[i] = (-dv[i] / dist) * 7 * a[i];
    }
  }
}

function volley(S, e, n, spread) {
  const P = S.player, a = S.a;
  const o = [e.p[0], e.p[1], e.p[2], e.p[3]];
  for (let i = 1; i < 4; i++) o[i] = P.p[i] + (o[i] - P.p[i]) * a[i];        // thrown from inside the shared slice
  const d = [P.p[0] - o[0], P.p[1] - o[1], P.p[2] - o[2]];
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  const az = Math.atan2(d[1], d[0]), el = Math.asin(clamp(d[2] / l, -1, 1));
  const cnt = a[1] < 0.3 ? 1 : n;
  for (let j = 0; j < cnt; j++) {
    const ang = az + (j - (cnt - 1) / 2) * spread * a[1], sp = 10.5;
    const v = [Math.cos(ang) * Math.cos(el) * sp, Math.sin(ang) * Math.cos(el) * sp, Math.sin(el) * sp, 0];
    const start = Math.min(e.R * 0.7, l * 0.5);
    const q = qAxis(0, 0, 1, Math.atan2(v[1], v[0]) - Math.PI / 2);
    S.spines.push({ p: [o[0] + (v[0] / sp) * start, o[1] + (v[1] / sp) * start, o[2] + (v[2] / sp) * start, o[3]], v, life: 4.2, r: 0.42, q, R: 0.62, Rw: 1.2 });
  }
  S.events.push({ type: 'spine' });
}

// ------------------------------------------------------------------ frame
export function update(S, inp, dtReal) {
  const P = S.player;
  let dt = dtReal;
  if (S.shift) {
    const sh = S.shift;
    sh.t += dtReal;
    const t = clamp(sh.t / sh.dur, 0, 1);
    setVd(S, sh.from + (sh.to - sh.from) * smoother(t));
    dt = dtReal * (1 - 0.55 * Math.sin(Math.PI * t));       // the world slows as it folds, and you keep flying
    if (sh.t >= sh.dur) finishShift(S);
  } else if (S.drift) runDrift(S, dtReal);
  if (S.fp !== S.fpTarget) S.fp = clamp(S.fp + Math.sign(S.fpTarget - S.fp) * (dtReal / 3.6), 0, 1);
  S.time += dt;
  S.timeIn[S.dim] += dtReal;
  S.shake = Math.max(0, S.shake - dtReal * 3);
  if (P.alive) updatePlayer(S, inp, dt);

  // shots
  for (const s of S.shots) {
    s.life -= dt;
    for (let step = 0; step < 2 && s.life > 0; step++) {
      for (let i = 0; i < 3; i++) s.p[i] += s.v[i] * dt * 0.5;
      if (s.p[2] < ground(s.p[0], s.p[1])) { s.life = 0; burst(S, s.p, [0.9, 0.8, 0.5], 3, 4, 0.18); break; }
      propsNear(s.p[0], s.p[1], 4, _near);
      for (const pr of _near) if (propSdf(pr, s.p[0], s.p[1], s.p[2], s.p[3]) < s.r) { s.life = 0; burst(S, s.p, [0.7, 0.75, 0.5], 3, 4, 0.18); break; }
      if (s.life <= 0) break;
      for (const e of S.enemies) {
        if (e.dead) continue;
        if (entSdf(e, s.p[0], s.p[1], s.p[2], P.p[3]) < s.r) { damage(S, e, 1, s.p[0], s.p[1], s.p[2]); s.life = 0; break; }
      }
      if (s.life <= 0) break;
      for (const sp of S.spines) {
        if (Math.hypot(sp.p[0] - s.p[0], sp.p[1] - s.p[1], sp.p[2] - s.p[2]) < 0.7 && Math.abs(sp.p[3] - P.p[3]) < 1) { sp.life = 0; s.life = 0; burst(S, sp.p, [1, 0.85, 0.5], 5, 5, 0.2); break; }
      }
    }
  }
  S.shots = S.shots.filter((s) => s.life > 0);

  for (const e of S.enemies) if (!e.dead) updateEnemy(S, e, dt);
  S.enemies = S.enemies.filter((e) => !e.dead);

  for (const sp of S.spines) {
    sp.life -= dt;
    for (let i = 0; i < 3; i++) sp.p[i] += sp.v[i] * dt;
    const d = Math.hypot(sp.p[0] - P.p[0], sp.p[1] - P.p[1], sp.p[2] - P.p[2], sp.p[3] - P.p[3]);
    if (d < sp.r + 0.45 && P.alive) { hurt(S); sp.life = 0; }
    if (sp.p[2] < ground(sp.p[0], sp.p[1]) - 0.3) sp.life = 0;
  }
  S.spines = S.spines.filter((s) => s.life > 0);

  for (const f of S.fx) {
    f.life -= dt;
    for (let i = 0; i < 3; i++) f.p[i] += f.v[i] * dt;
    const dr = Math.exp(-dt * 3);
    f.v[0] *= dr; f.v[1] *= dr; f.v[2] = f.v[2] * dr - 5 * dt * S.a[2];
  }
  S.fx = S.fx.filter((f) => f.life > 0);
  for (const n of S.notes) n.t += dt;
  S.notes = S.notes.filter((n) => n.t < 2.2 && !n.e.dead);
  if (S.notes.length > 5) S.notes.splice(0, S.notes.length - 5);
}

// For tests and the console: jump straight to a dimension, fractional or not.
export function forceVd(S, vd) { S.shift = null; S.drift = null; setVd(S, vd); }
