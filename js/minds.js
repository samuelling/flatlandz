// How they move. A mind is called once a tick. It sets f.u, the velocity its body would like,
// and may say how high the body keeps (f.hh) and where along w (f.ww). (ux, uy) points at you
// and d is how far you are. Returning true sends the body away for good.
import { clamp, lerp, smooth, damp, wrap, TAU } from './core.js';

// how high: its own height out there, yours by the time it reaches you
const level = (f, G, d, bob = 1.1) => { f.h0 ??= f.hh; f.hh = lerp(G.P.p[2], f.h0 + bob * Math.sin(f.t * 0.9 + f.ph[2]), smooth(4, 17, d)); };

// Comes along a line a stride to the beat, so that you can count it in. Every hit sets it back a little.
export const march = (o = {}) => (f, G, dt, ux, uy, d) => {
  const rate = o.rate || 1, b = G.bar * 4 * rate, q = b - Math.floor(b), on = 0.6, step = d > (o.stop || 0) ? o.step || 2.5 : 0;
  const v = q < on ? (step * 3 * (1 - q / on) ** 2 * rate) / (on * 0.6) : 0; f.kb = (f.kb || 0) * Math.exp(-6 * dt);
  f.u[0] = ux * (v - f.kb); f.u[1] = uy * (v - f.kb); f.k = 45; f.hh = G.P.p[2];
};

// Comes into sight, winds itself up for three beats, and on the fourth goes straight through wherever you are.
export const lunge = (o = {}) => (f, G, dt, ux, uy, d) => {
  const b = G.bar * 4, n = o.beats || 3, m = (f.m ||= { s: 0, at: Math.ceil(b + 0.15) }), v = o.v || 48;
  if (m.s === 0) {
    const r = clamp((d - (o.d || 16)) * 6, -14, 40); f.u[0] = ux * r; f.u[1] = uy * r; f.k = 14; f.dir = [ux, uy, 0]; f.warn = f.charge = clamp((b - m.at) / n, 0.02, 1); f.hh = G.P.p[2];
    if (b >= m.at + n && G.P.alive) { m.s = 1; m.dir = [ux, uy]; m.t = 0.95; G.ev('dive', { p: f.p.slice() }); }
  } else { f.warn = 0; f.charge = 1; f.k = 60; f.u[0] = m.dir[0] * v; f.u[1] = m.dir[1] * v; m.t -= dt; if (m.t <= 0) { f.gone = true; return true; } }
};

// What is beside you along w does not stay beside you.
const round = (f, G, dt, v) => { if (G.a[3] > 0.03 && f.w0 !== null) f.ww += clamp(G.P.p[3] - f.w0 - f.ww, -1, 1) * v * G.a[3] * dt; };

// Comes for you, weaving a little.
export const chase = (o = {}) => (f, G, dt, ux, uy, d) => {
  const v = (o.v || 7) * (0.88 + 0.24 * f.seed), w = (o.weave ?? 0.8) * Math.sin(f.t * (1.2 + f.seed) + f.ph[0]) * smooth(3, 15, d) * G.a[1], c = Math.cos(w), z = Math.sin(w);
  f.u[0] = (ux * c - uy * z) * v; f.u[1] = (ux * z + uy * c) * v; f.k = o.k || 2.4;
  level(f, G, d); round(f, G, dt, o.vw || 0.42);
};

// Keeps its distance and circles you slowly.
export const hover = (o = {}) => (f, G, dt, ux, uy, d) => {
  const r = clamp((d - (o.d || 15)) * 0.6, -(o.v || 4), o.v || 4), t = (o.turn ?? 2.2) * f.sgn * G.a[1];
  f.u[0] = ux * r - uy * t; f.u[1] = uy * r + ux * t; f.k = 1.6;
  f.h0 ??= f.hh; f.hh = f.h0 + (o.bob ?? 1) * Math.sin(f.t * 0.8 + f.ph[2]);
  if (o.stay && f.t > o.stay) return away(f, ux, uy);
};

// Stands where it was put.
export const post = (o = {}) => (f) => { f.h0 ??= f.hh; f.hh = f.h0 + 0.7 * Math.sin(f.t * 0.8 + f.ph[2]); return o.stay && f.t > o.stay ? away(f, 0, 1) : false; };

// Circles, stops, takes aim along a line you can see, and throws itself down it.
export const dart = (o = {}) => (f, G, dt, ux, uy, d) => {
  const m = (f.m ||= { s: 0, t: (o.first ?? 1.5) + 0.7 * f.seed, n: 0 }), P = G.P.p;
  m.t -= dt; f.h0 ??= f.hh;
  if (m.s === 0) {
    const r = clamp((d - (o.d || 17)) * 0.9, -10, 10), t = 8.5 * f.sgn * G.a[1];
    f.u[0] = ux * r - uy * t; f.u[1] = uy * r + ux * t; f.k = 2.6; f.spin = 2; f.warn = f.charge = 0;
    f.hh = f.h0 + 1.2 * Math.sin(f.t * 0.8 + f.ph[2]); f.dir = [ux, uy, 0];
    if (m.t <= 0 && d < 27 && d > 8 && f.grow >= 1) { m.s = 1; m.t = 0.95; }
  } else if (m.s === 1) {
    // it leads you a little, and stops correcting just before it goes
    f.u[0] = f.u[1] = 0; f.k = 7; f.warn = f.charge = clamp(1 - m.t / 0.95, 0.02, 1); f.spin = 2 + 12 * f.warn;
    if (m.t > 0.26) { const q = d / 40, x = P[0] + G.P.v[0] * q * 0.55 - f.p[0], y = P[1] + G.P.v[1] * q * 0.55 - f.p[1], h = (P[2] - f.p[2]) * G.a[2], l = Math.hypot(x, y, h) || 1; f.dir = [x / l, y / l, h / l]; }
    if (m.t <= 0) { m.s = 2; m.t = 1.15; G.ev('dive', { p: f.p.slice() }); }
  } else {
    const v = o.v || 40; f.warn = 0; f.charge = 1; f.k = 60;
    f.u[0] = f.dir[0] * v; f.u[1] = f.dir[1] * v; f.hh = Math.max(3, f.hh + f.dir[2] * v * dt);
    if (m.t <= 0) { m.n++; if (o.once) { f.gone = true; return true; } m.s = 0; m.t = (o.every || 1.9) + f.seed; f.vg[0] *= 0.25; f.vg[1] *= 0.25; }
  }
};

// A flock: all on one knotted curve about a point that trails you, each a little behind the
// last, and the knot draws tighter.
export const swirl = (S, k, o = {}) => (f, G, dt) => {
  if (S.tick !== G.tick) { S.tick = G.tick; const P = G.P.p; if (S.x === undefined) { S.x = P[0]; S.y = P[1]; S.t = 0; } S.t += dt; S.x += (P[0] - S.x) * damp(o.follow || 0.8, dt); S.y += (P[1] - S.y) * damp(o.follow || 0.8, dt); }
  const g = S.t * (o.v || 0.85) + k * (o.gap || 0.2), r = (o.rad || 17) * (1 - 0.62 * smooth(3, 17, S.t)), x = S.x + r * Math.sin(g) - f.g[0], y = S.y + r * Math.sin(g * 0.71 + 2) - f.g[1], l = Math.hypot(x, y) || 1, v = Math.min(l * 2.6, o.top || 15);
  f.u[0] = (x / l) * v; f.u[1] = (y / l) * v; f.k = 5;
  f.h0 ??= f.hh; f.hh = f.h0 + (o.ah || 3) * Math.sin(g * 1.53 + 1); f.ww = (o.w || 0) + (o.aw || 0) * Math.sin(g * 0.6 + 0.5);
};

// A worm: the head hunts by turning, never by stopping, and the rest goes where the head has been.
export const worm = (W, k, o = {}) => (f, G, dt) => {
  const P = G.P.p, F = G.F, R = G.R;
  if (W.tick !== G.tick) {
    W.tick = G.tick;
    if (!W.trail) { W.trail = []; W.dir = Math.atan2(P[0] - W.x, P[1] - W.y); W.t = 0; W.d = 0; for (let i = 0; i < 160; i++) W.trail.push([W.x - Math.sin(W.dir) * i * 0.3, W.y - Math.cos(W.dir) * i * 0.3]); }
    W.t += dt;
    const to = Math.atan2(P[0] - W.x, P[1] - W.y), v = o.v || 10, line = 1 - G.a[1];
    W.dir = wrap(W.dir + clamp(wrap(to - W.dir), -1, 1) * 1.7 * dt + Math.sin(W.t * 2.6) * 1.9 * dt * G.a[1]);
    if (line > 0.02) { const s = Math.sin(W.dir) * F[0] + Math.cos(W.dir) * F[1] >= 0 ? 0 : Math.PI; W.dir = wrap(W.dir + wrap(G.psi + s - W.dir) * damp(5 * line, dt)); const lt = (W.x - P[0]) * R[0] + (W.y - P[1]) * R[1], b = lt * damp(3 * line, dt); W.x -= R[0] * b; W.y -= R[1] * b; }
    W.x += Math.sin(W.dir) * v * dt; W.y += Math.cos(W.dir) * v * dt;
    const q = Math.hypot(W.x, W.y); if (q > 54) { W.x *= 54 / q; W.y *= 54 / q; }
    const l = W.trail[0]; W.d = Math.hypot(W.x - l[0], W.y - l[1]); while (W.d > 0.3) { const t = 0.3 / W.d, n = W.trail[0]; W.trail.unshift([n[0] + (W.x - n[0]) * t, n[1] + (W.y - n[1]) * t]); W.trail.pop(); W.d -= 0.3; }
  }
  const at = Math.max(0, (k * 1.62 - W.d) / 0.3), i = Math.min(W.trail.length - 2, Math.floor(at)), t = Math.min(1, at - i), A = W.trail[i], B = W.trail[i + 1];
  f.g[0] = A[0] + (B[0] - A[0]) * t; f.g[1] = A[1] + (B[1] - A[1]) * t;
  f.hh = (o.h || 8) + 2.4 * Math.sin(W.t * 1.1 - k * 0.32); f.ww = (o.w || 0) + (o.wr || 0) * Math.sin(W.t * 0.9 - k * 0.22);
};

// Hangs there until you take it; if you never do, it comes to you.
export const hang = (o = {}) => (f, G, dt, ux, uy) => {
  const v = 3.2 * smooth(o.wait || 9, (o.wait || 9) + 4, f.t); f.u[0] = ux * v; f.u[1] = uy * v; f.k = 2;
  f.hh = Math.max(o.h || 8, G.land.ground(f.g[0], f.g[1], G.P.p[3]) + 3.4) + 0.4 * Math.sin(f.t + f.seed * 6);
  if (f.leaving) { f.lift = (f.lift || 0) + dt; f.u[0] = -ux * 14; f.u[1] = -uy * 14; f.hh += 26 * f.lift * f.lift; return f.lift > 1.6; }
};

export function away(f, ux, uy) { f.out = (f.out || 0) + 1 / 60; f.u = [-ux * 24, -uy * 24]; f.hh += f.out * 0.8; f.fire = null; return f.out > 2; }
