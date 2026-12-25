// The strange laws of Part II. A plate may put its world under one, and every one of them makes the same three moves:
// it binds you while you live inside it, you are pulled out and see what it really was, and when you come back it no
// longer holds, because you cannot stop seeing what you saw.
//
// A law is asked things by the rules (sim.js) as they come up, all of them optional:
//   before / after      once a tick                     tap      your roll, if it has a use for it
//   steer, height, look where you go                    foe, pen what a body does besides its mind
//   deaf, spares        what your shots do nothing to   harmless what cannot hurt you
//   stops, solid        walls                           wounded, killed, spent, fell   what became of things
// How each one looks is in view/odd.js.
import { clamp, lerp, smooth, smoother, damp, wrap, TAU, qAxis, qMul } from './core.js';

const _a = [0, 0, 0, 1], _b = [0, 0, 0, 1];

// ================================================================ The Ranks
// In Flatland a person is worth as many sides as he has. But stand a cube on a page and how many sides it shows is only
// a matter of how it is tilted: a corner is a triangle, its middle is a hexagon, laid flat it is a square.
export const DIAG = Math.acos(1 / Math.sqrt(3));
const TILT = { 3: [1, 0.72], 4: [0, 0], 6: [1, 0], 60: [0, 0] };        // how far over, and how far off its middle the page cuts it
export function posed(tilt, yaw, out) { qAxis(1, -1, 0, DIAG * tilt, _a); qAxis(0, 0, 1, yaw, _b); return qMul(_b, _a, out); }

export class Ranks {
  constructor(G) { this.kind = 'ranks'; this.rank = 3; this.free = 0; this.size = 1.9; this.tilt = 1; this.off = 0.72; this.yaw = 0; this.spin = 0; this.q = [0, 0, 0, 1]; this.rolls = 0; this.H = 0; void G; }
  // a roll turns you over, and that is all it takes to change your station
  tap(G) { if (G.P.dashCd > 0) return false; this.rank = this.rank === 3 ? 4 : this.rank === 4 ? 6 : 3; this.spin += 2.1; this.rolls++; G.ev('rank', { n: this.rank, p: G.P.p.slice() }); return false; }
  outranks(n) { return this.rank >= n; }
  deaf(G, f) { return !this.free && f.type === 'cube' && f.n !== this.rank; }
  spares(G, f) { return !this.free && f.type === 'cube' && f.n !== this.rank; }
  harmless(G, b) { return !this.free && b.n > 0 && this.outranks(b.n); }
  hurt(G, why, by) { return !this.free && !!by && by.n > 0 && this.outranks(by.n); }
  see(G) { if (!this.free) { this.free = 1; G.ev('insight', { p: G.P.p.slice() }); } }
  foe(G, f, dt) {
    if (f.type !== 'cube') return;
    const [t, o] = TILT[f.n] || TILT[4], k = damp(6, dt), P = G.P.p;
    f.tl = (f.tl ?? t) + (t - (f.tl ?? t)) * k; f.of = (f.of ?? o) + (o - (f.of ?? o)) * k; f.cut = f.of * f.R / 1.2;
    if (f.n > 24) { f.whirl = (f.whirl ?? 1) + ((this.free ? 0.25 + 0.75 * f.hp / f.hpMax : 1) - (f.whirl ?? 1)) * damp(2, dt); f.yw = (f.yw || 0) + dt * 23 * f.whirl; }
    else { const to = Math.atan2(P[0] - f.p[0], P[1] - f.p[1]); f.yw = wrap((f.yw ?? -to) + wrap(-to + 0.785 * (1 - f.tl) + (f.extra || 0) - (f.yw ?? -to)) * damp(4, dt)); }
    posed(f.tl, f.yw, f.q);
    f.kin = this.free ? 9 : Math.sign(f.n - this.rank);                    // above you, below you, or one of your own
  }
  // they make way for their betters
  pen(G, f, dt) { if (this.free || f.type !== 'cube' || f.n >= this.rank || f.d > 9 || G.a[1] < 0.5) return; const P = G.P.p, k = (1 - f.d / 9) * 60 * dt; f.vg[0] += ((f.g[0] - P[0]) / f.d) * k; f.vg[1] += ((f.g[1] - P[1]) / f.d) * k; }
  // once you have seen what they are you can turn them over like anybody else
  wounded(G, f, n, s) {
    if (f.type !== 'cube' || !this.free) return false;
    if (s && f.n < 24 && f.hp > 0 && G.t - (f.turnedAt || -9) > 0.22) { f.turnedAt = G.t; f.n = f.n === 3 ? 6 : f.n === 6 ? 4 : 3; f.extra = (f.extra || 0) + 2.1; }
    return false;
  }
  after(G, dt) {
    const [t, o] = TILT[this.rank], k = damp(9, dt), P = G.P;
    this.tilt += (t - this.tilt) * k; this.off += (o - this.off) * k; const d = this.spin * damp(7, dt); this.spin -= d; this.yaw = wrap(this.yaw + d + dt * 0.25);
    posed(this.tilt, this.yaw - P.head * 0, this.q); this.H = this.off * this.size;
    // a superior does not look where he is shooting
    for (const b of G.bolts) if (b.life > 0 && b.n > 3) for (const f of G.foes) if (f !== b.by && f.type === 'cube' && f.present && !f.dead && f.n < b.n && Math.hypot(f.p[0] - b.x, f.p[1] - b.y, (f.p[2] - b.h) * G.a[2]) < f.R + b.r) { b.life = 0; G.wound(f, 1.4, f.p); break; }
  }
}

// ================================================================ The Great Families
// Here the third axis is time. The page is now, and it rises; everyone on it leaves a solid behind him, as a square that
// moves leaves a cube. A crowd that doubles is a tree seen end on, and time stands still while you are out of it.
export class Families {
  constructor(G) { this.kind = 'families'; this.trees = []; this.rate = 3.4; this.hh = G.level; this.goal = null; this.known = 0; this.doom = []; this.knots = []; this.path = []; this.home = G.level; this.most = 46; this.felled = 0; this.relic = 0; }
  end(G) { G.level = this.home; }
  // people of no family
  folk(o = {}) { const m = chaser(o.v || 7.5); return (f, G, dt, ux, uy, d) => { m(f, G, dt, ux, uy, d); f.hh = G.level; }; }

  // ---------------------------------------------------------------- family trees
  person(tree, mum, n, at, gen) { const b = { tree, mum, n, gen, pts: [at], kids: [], foe: null, age: 0, life: gen < 1 ? 1.7 : gen < 3 ? 0.62 : 2.3, over: false, dead: false, fade: 0 }; tree.all.push(b); if (mum) mum.kids.push(b); return b; }
  found(G, at, o = {}) {
    const t = { all: [], ahead: false, t: 0 }, b = (t.root = this.person(t, null, 3, [at[0], at[1], G.level], 0)); this.trees.push(t); b.heir = true; if (o.first) b.life = o.first;
    this.body(G, b, at, 0.5); return t;
  }
  body(G, b, at, enter = 0.01) {
    const f = G.spawn('poly', { at, h: G.level, n: b.n, enter, hp: [30, 16, 9, 5, 4.4, 4, 3.6][Math.min(6, b.gen)], R: 1.05 + 0.07 * Math.min(b.n, 12), mind: this.kin(), fire: b.gen > 2 && G.rand() < 0.3 ? { kind: 'aim', beats: 8, off: G.rand(), sp: 11.5, first: 1.2 } : null });
    f.data = b; b.foe = f; f.shy = this.safe(b); return f;
  }
  // Nobody touches a founder, and until you have seen what they are there is always one more of them than you can shoot.
  safe(b) { return !this.known && (b.gen < 3 || !!b.heir); }
  kin() {
    return (f, G, dt, ux, uy, d) => {
      const b = f.data, w = 0.75 * Math.sin(f.t * (1.1 + f.seed) + f.ph[0]) * smooth(3, 14, d), c = Math.cos(w), z = Math.sin(w), v = 3.6 + 1.3 * f.seed; f.hh = G.level;
      f.u[0] = (ux * c - uy * z) * v; f.u[1] = (ux * z + uy * c) * v; f.k = 2.2; const T = b.tree; if (b.heir) { T.t += dt; T.want = Math.min(34, 8 * Math.pow(2, (T.t - 3.4) / 2.5)); T.few = !this.known && this.living(T) < T.want; } b.age += dt * (T.few && b.gen > 1 ? 4 : 1); if (f.shy && !this.safe(b)) f.shy = false;
      if (b.age > b.life && !b.over) { if (this.living(b.tree) < this.most && G.foes.length < 84) this.split(G, f, b); else b.age = 0; }
    };
  }
  split(G, f, b) {
    const at = [f.g[0], f.g[1], G.level], a = this.person(b.tree, b, b.n + 1, at, b.gen + 1), c = this.person(b.tree, b, b.n + 1, at.slice(), b.gen + 1), s = Math.random; void s;
    b.pts.push(at); b.over = true; const o = this.body(G, c, [at[0], at[1]]), t = f.seed * TAU + b.gen, k = 17 - Math.min(6, b.gen);
    a.heir = b.heir; f.data = a; a.foe = f; f.shy = this.safe(a); f.n = a.n; f.R = o.R; f.hp = f.hpMax = o.hpMax; f.flash = o.flash = 0.6; a.life += 0.5 * f.seed; c.life += 0.5 * o.seed;
    f.vg[0] += Math.cos(t) * k; f.vg[1] += Math.sin(t) * k; o.vg[0] = f.vg[0] - 2 * Math.cos(t) * k; o.vg[1] = f.vg[1] - 2 * Math.sin(t) * k; G.ev('split', { p: f.p.slice(), n: a.n });
  }
  // A family that has not happened yet: the same tree upside down, its trunk still to come. Whoever is in it is already on the way.
  foretell(G, at, secs, gens = 4) {
    const t = { all: [], ahead: true, t: 0 }, top = G.level + secs * this.rate, r = G.rand;
    const grow = (mum, p, h, g, a) => {
      const b = this.person(t, mum, 3, p.slice(), g), low = g === gens ? G.level : lerp(top, G.level, (g + 1) / (gens + 1)); const q = [p[0] + Math.sin(a) * (7.4 - g), p[1] + Math.cos(a) * (7.4 - g), low], m = [lerp(p[0], q[0], 0.5) + (r() - 0.5) * 2.4, lerp(p[1], q[1], 0.5) + (r() - 0.5) * 2.4, lerp(h, low, 0.5)];
      b.pts.push(m, q); if (g < gens) { const w = 0.75 + 0.3 * r(); grow(b, q, low, g + 1, a - w); grow(b, q, low, g + 1, a + w); } else b.tip = true; return b;
    };
    t.root = this.person(t, null, 3, [at[0], at[1], top + 3], 0); t.root.pts.push([at[0], at[1], top]); for (let i = 0; i < 3; i++) grow(t.root, [at[0], at[1], top], top, 1, (i / 3) * TAU + r());
    this.trees.push(t); t.top = top; const sides = (b) => (b.n = b.kids.length ? b.kids.reduce((s, k) => s + sides(k), 0) : 3); sides(t.root);
    for (const b of t.all) if (b.tip) { const e = b.pts[2], f = G.spawn('poly', { at: [e[0], e[1]], h: G.level, n: 3, fixed: true, enter: 0.7, hp: 9, R: 1.25, mind: this.fated() }); f.data = b; b.foe = f; f.loose = true; }
    return t;
  }
  // it only seems to be deciding where to go
  fated() {
    return (f, G) => {
      let b = f.data; f.hh = G.level; if (b.tree.root.dead) return;
      while (b.mum && G.level >= b.pts[0][2]) {                                                   // two have met: one of them goes on, with the sides of both
        if (b.mum.foe && b.mum.foe !== f && !b.mum.foe.dead) { f.gone = true; b.over = true; G.ev('split', { p: f.p.slice(), n: 0 }); return true; }
        b.over = true; b = b.mum; b.foe = f; f.data = b; f.n = Math.min(b.n, 40); f.R = 1.1 + 0.13 * Math.min(b.n, 24); f.hp = f.hpMax = 9 + b.n * 1.4; f.flash = 0.7;
      }
      if (!b.mum) { f.fixed = false; f.mind = hoverer; f.fire = { kind: 'burst', n: 24, beats: 4, sp: 11 }; b.tree.met = true; return; }
      const P = b.pts; for (let i = 0; i < P.length - 1; i++) if (G.level <= P[i][2] && G.level >= P[i + 1][2]) { const t = (G.level - P[i + 1][2]) / (P[i][2] - P[i + 1][2] || 1); f.g[0] = lerp(P[i + 1][0], P[i][0], t); f.g[1] = lerp(P[i + 1][1], P[i][1], t); break; }
    };
  }
  living(t) { let n = 0; for (const b of t.all) if (b.foe && b.foe.data === b && !b.foe.dead && !b.foe.gone) n++; return n; }
  leaves(b) { if (b.foe && b.foe.data === b && !b.foe.dead) return 1; let n = 0; for (const k of b.kids) n += this.leaves(k); return n; }
  get alive() { return this.trees.some((t) => !t.gone && this.living(t) > 0); }

  // ---------------------------------------------------------------- out of time
  tie(G) {
    // where one becomes two is where a family can be cut
    const list = []; for (const t of this.trees) if (!t.gone) for (const b of t.all) if (b.kids.length && !b.dead) { const n = this.leaves(b); if (n > 1 || b === t.root) list.push([n, b, t]); }
    list.sort((p, q) => (q[1] === q[2].root) - (p[1] === p[2].root) || q[0] - p[0]);
    for (const [n, b, t] of list.slice(0, 30)) {
      const root = b === t.root, e = t.ahead ? b.pts[b.pts.length - 1] : b.pts[b.pts.length - 1], s = b.pts[0], at = root ? [lerp(s[0], e[0], 0.55), lerp(s[1], e[1], 0.55), Math.max(lerp(s[2], e[2], 0.55), 5)] : e;
      const f = G.spawn('knot', { at: [at[0], at[1]], h: at[2], abs: true, outside: true, fixed: true, wave: false, enter: 0.3, hp: root ? 11 : 2 + 0.7 * n, R: root ? 1.75 : 0.75 + 0.16 * Math.sqrt(n) }); f.data = b; f.root = root; f.loose = true; f.n = b.n; this.knots.push(f);
    }
  }
  cut(G, b) {
    let k = 0; const fell = (q) => { if (q.dead) return; q.dead = true; if (q.foe && q.foe.data === q && !q.foe.dead) this.doom.push([q.foe, 0.12 + 0.028 * k++ + 0.06 * (q.gen - b.gen)]); for (const c of q.kids) fell(c); }; fell(b);
    for (const f of this.knots) if (!f.dead && f.data.dead) f.gone = true;
    if (b === b.tree.root) { b.tree.gone = true; this.felled++; G.ev('fell', { p: G.P.p.slice(), n: k }); }
  }
  spares(G, f) { return this.up && G.a[2] > 0.6 && f.type === 'poly'; }
  // out of time you fall toward the beginning of whichever family is nearest, or up toward the end of one
  height(G, hT, dt) {
    const p = G.P.p; void hT; if (G.a[2] < 0.55) { this.hh = G.level; this.goal = null; return G.level; }
    if (!this.goal || this.goal.dead || this.goal.gone) { let bs = 1e9; this.goal = null; for (const f of this.knots) if (f.root && !f.dead && !f.gone) { const d = Math.hypot(f.p[0] - p[0], f.p[1] - p[1]) + 0.4 * Math.abs(f.p[2] - p[2]); if (d < bs) { bs = d; this.goal = f; } } }
    const g = this.goal; let to = G.level;
    if (g) { const x = g.p[0] - p[0], y = g.p[1] - p[1], d = Math.hypot(x, y) || 1, k = Math.min(1, Math.max(0, d - 5) / 6) * 8 * dt; p[0] += (x / d) * k; p[1] += (y / d) * k; to = g.p[2] + 1.2; }
    this.hh += clamp(to - this.hh, -15 * dt, 15 * dt) * smooth(0.55, 0.9, G.a[2]);
    return Math.max(this.hh, G.land.ground(p[0], p[1], p[3]) + 3.4);
  }
  rise(G) { return G.a[2] < 0.55 ? 4.5 : 6; }

  before(G) {
    const out = smooth(0.25, 0.7, G.a[2]); G.pace = 1 - 0.985 * out;
    if (out > 0.6 && !this.up) { this.up = true; this.tie(G); if (!this.known) { this.known = 1; G.ev('insight', { p: G.P.p.slice() }); } }
    if (out < 0.4 && this.up) { this.up = false; for (const f of this.knots) f.gone = true; this.knots = []; }
  }
  after(G, dt) {
    for (const d of this.doom) if ((d[1] -= dt) <= 0) { const f = d[0]; if (!f.dead && !f.gone) { f.hp = 0; G.kill(f, f.p); } }
    if (this.doom.length) this.doom = this.doom.filter((d) => d[1] > 0);
    const t = dt * G.pace;
    if (this.alive) G.level += this.rate * t; else if (G.a[2] < 0.3) G.level += (this.home - G.level) * damp(1.6, dt);
    for (const T of this.trees) for (const b of T.all) {
      if (b.dead) b.fade += dt / 1.3;
      if (!T.ahead && !b.over && !b.dead && b.foe) { const l = b.pts[b.pts.length - 1], g = b.foe.g; if (G.level - l[2] > 1.7) b.pts.push([g[0], g[1], G.level]); }
    }
    this.trees = this.trees.filter((T) => !(T.gone && T.root.fade > 1) && !(T.all.every((b) => b.over || b.dead || (b.foe && (b.foe.dead || b.foe.gone))) && !this.living(T) && G.a[2] < 0.1));
    const l = this.path[this.path.length - 1], p = G.P.p; if (G.a[2] < 0.2 && (!l || G.level - l[2] > 1 || G.level < l[2] - 1)) { this.path.push([p[0], p[1], G.level]); if (this.path.length > 90) this.path.shift(); }
  }
  // Once you know they are one thing, what happens to one of them happens to them all.
  killed(G, f) {
    if (f.type === 'knot' && f.data) { this.cut(G, f.data); return; } if (f.type !== 'poly' || !f.data) return;
    f.data.over = true; if (this.known && G.a[2] < 0.5 && !f.data.tree.gone && !f.data.tree.ahead) { this.shock = { f, t: 0.5 }; this.cut(G, f.data.tree.root); }
  }
}
const chaser = (v0) => (f, G, dt, ux, uy, d) => { const w = 0.8 * Math.sin(f.t * (1.2 + f.seed) + f.ph[0]) * smooth(3, 15, d), c = Math.cos(w), z = Math.sin(w), v = v0 * (0.88 + 0.24 * f.seed); f.u[0] = (ux * c - uy * z) * v; f.u[1] = (ux * z + uy * c) * v; f.k = 2.4; };
const hoverer = (f, G, dt, ux, uy, d) => { const r = clamp((d - 15) * 0.6, -4, 4), t = 2.4 * f.sgn; f.hh = G.level; f.u[0] = ux * r - uy * t; f.u[1] = uy * r + ux * t; f.k = 1.6; };

// ================================================================ Strangers
// Four stout ones that stand about, one that will not keep still, one very thin. Each of them is a stranger to the others,
// and there is no such thing on the page as an elephant.
const STRIDE = 4.6, HIP = 8.75, L1 = 4.6, L2 = 4.35, STANCE = 0.68;
const LEGS = [[-1, -4.5, 0], [-1, 3.9, 0.25], [1, -4.5, 0.5], [1, 3.9, 0.75]];       // which side, how far forward, when: the order an elephant walks in
export const HERD = { LEGS, HIP };

export class Beast {
  constructor(x, y, psi, s, o = {}) { this.x = x; this.y = y; this.psi = psi; this.s = s; this.ph = o.ph || 0; this.name = o.name || 'an elephant'; this.care = this.careMax = o.care || 40; this.go = 1; this.trunkUp = 0; this.t = 0; this.legs = LEGS.map((l) => ({ l, hurt: 0, down: true })); this.trunk = []; this.tail = []; this.limbs = []; this.z0 = 0; this.land = o.land || null; this.solve(); }
  // where every joint is
  solve() {
    const { s, psi } = this, fx = Math.sin(psi), fy = Math.cos(psi), rx = fy, ry = -fx, P = (r, f, z) => [this.x + (rx * r + fx * f) * s, this.y + (ry * r + fy * f) * s, this.z0 + z * s], bob = 0.16 * Math.sin(this.ph * 2 * TAU) * this.go; this.f = [fx, fy]; this.r = [rx, ry]; this.bob = bob; this.at = P;
    // she wades where it is wet and climbs where it is not
    const G = this.land, gr = (x, y) => (G ? Math.max(-1.3, G.ground(x, y, 0)) : 0); if (G) { const a = P(0, 3.9, 0), b = P(0, -4.5, 0), z = Math.min(gr(a[0], a[1]), gr(b[0], b[1])) + 0.15; this.z0 += (z - this.z0) * 0.05; }
    for (const g of this.legs) {
      const [sd, fw, o] = g.l, c = (((this.ph + o) % 1) + 1) % 1, R = (STRIDE * STANCE) / 2, sw = (c - STANCE) / (1 - STANCE), a = c < STANCE ? lerp(R, -R, c / STANCE) : lerp(-R, R, smooth(0, 1, sw)), lift = c < STANCE ? 0 : 1.5 * Math.sin(Math.PI * sw);
      const ft = P(sd * 1.95, fw + a, 0), h = HIP + bob, tz = lift + clamp((gr(ft[0], ft[1]) - this.z0) / s, -0.1, 1.6), dz = tz - h, d = Math.min(L1 + L2 - 0.02, Math.hypot(a, dz)), al = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), be = Math.atan2(a, -dz), t1 = be + al, kx = L1 * Math.sin(t1), kz = h - L1 * Math.cos(t1), t2 = Math.atan2(a - kx, kz - tz);
      g.c = c; g.t1 = t1; g.t2 = t2; g.hip = P(sd * 1.95, fw, h); g.knee = P(sd * 1.95, fw + kx, kz); g.foot = P(sd * 1.95, fw + a, tz); g.up = lift; g.swing = c >= STANCE;
      g.cut = (z) => { const A = z > g.knee[2] ? g.hip : g.knee, B = z > g.knee[2] ? g.knee : g.foot, k = clamp((A[2] - z) / (A[2] - B[2] || 1), 0, 1.4); return [lerp(A[0], B[0], k), lerp(A[1], B[1], k)]; };
    }
    const T = this.t, up = this.trunkUp, pitch = 0.05 * Math.sin(this.ph * TAU) + 0.03 * Math.sin(T * 0.7) + 0.22 * up, turn = 0.10 * Math.sin(T * 0.43 + this.s * 5); this.pitch = pitch; this.turn = turn;
    this.neck = P(0, 6.7, 12.9 + bob); const hp = (r, f, z) => { const y = f * Math.cos(pitch) - z * Math.sin(pitch), q = f * Math.sin(pitch) + z * Math.cos(pitch), c = Math.cos(turn), n = Math.sin(turn); return P(r * c + y * n, 6.7 + y * c - r * n, 12.9 + bob + q); }; this.hp = hp;
    // the trunk hangs, and swings, and now and then goes up
    let r = 0, f = 4.35, z = -1.6, g = 0.62 + 1.2 * up; const tr = (this.trunk = [hp(r, f, z)]);
    for (let i = 0; i < 9; i++) { const k = i / 8, sway = (0.20 + 0.16 * k) * Math.sin(T * 1.05 - i * 0.42 + this.s) * (1 - 0.5 * up), a = lerp(g, 0.10 + 0.34 * Math.sin(T * 0.62 - i * 0.3), smooth(0, 0.5, k) * (1 - up)) + up * (0.35 + 1.55 * k); f += 1.18 * Math.sin(a); z -= 1.18 * Math.cos(a); r += 1.18 * sway; tr.push(hp(r, f, z)); }
    const ta = (this.tail = [P(0, -6.5, 12.1 + bob)]); let x = 0, y = -6.5, h = 12.1 + bob; for (let i = 0; i < 5; i++) { x += 0.45 * Math.sin(T * 1.7 - i * 0.5) * (0.3 + 0.2 * i); y -= 0.55 * (1 - i / 5); h -= 1.5; ta.push(P(x, y, h)); }
  }
}
const across = (pts, z) => { for (let i = 1; i < pts.length; i++) if ((pts[i - 1][2] - z) * (pts[i][2] - z) <= 0) { const k = (z - pts[i - 1][2]) / (pts[i][2] - pts[i - 1][2] || 1); return [lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k), i]; } return null; };

export class Strangers {
  constructor(G) { this.kind = 'strangers'; this.herd = []; this.known = 0; this.safe = false; this.bar = G.bar; this.crushed = 0; }
  bring(G, x, y, psi, s, o) {
    const B = new Beast(x, y, psi, s, { ...o, land: G.land }); for (let i = 0; i < 90; i++) B.solve(); this.herd.push(B);
    const mk = (R) => { const f = G.spawn('limb', { at: [x, y], h: G.level, abs: true, outside: true, fixed: true, wave: false, enter: 0.01, R }); f.beast = B; f.walled = true; B.limbs.push(f); return f; };
    for (const g of B.legs) { g.f = mk(1.36 * s); g.f.leg = g; } B.nose = mk(0.72 * s); B.wisp = mk(0.4 * s); return B;
  }
  end(G) { for (const B of this.herd) for (const f of B.limbs) f.gone = true; void G; }
  see(G) { if (!this.known) { this.known = 1; G.ev('insight', { p: G.P.p.slice() }); } }
  spares(G, f) { return !!this.known && f.type === 'limb'; }
  deaf(G, f) { return f.type === 'limb'; }
  hurt(G, why) { return why === 'limb'; }
  look(G, want) { const B = this.herd[0]; if (!this.gaze || !B) return want; const p = G.P.p, e = wrap(Math.atan2(B.x - p[0], B.y - p[1]) - G.psi); return clamp(e * 1.6, -1.5, 1.5); }
  after(G, dt) {
    const db = clamp(G.bar - this.bar, 0, 0.06); this.bar = G.bar; const H = G.P.p[2], z = lerp(H, G.level, G.a[2]);
    for (const B of this.herd) {
      const v = B.go * (B.care > 0 ? 1 : 0); B.w = (B.w ?? 1) + (v - (B.w ?? 1)) * damp(1.5, dt); B.ph += db * B.w; B.t += dt; B.x += Math.sin(B.psi) * STRIDE * B.s * db * B.w; B.y += Math.cos(B.psi) * STRIDE * B.s * db * B.w; B.trunkUp += ((B.call > 0 ? 1 : 0) - B.trunkUp) * damp(2.2, dt); if (B.call > 0) B.call -= dt;
      B.solve();
      for (const g of B.legs) {
        const c = g.cut(z), f = g.f; g.vx = (c[0] - f.g[0]) / Math.max(dt, 1e-3); g.vy = (c[1] - f.g[1]) / Math.max(dt, 1e-3); f.g[0] = c[0]; f.g[1] = c[1]; f.hh = z; g.hurt = Math.max(0, g.hurt - dt * 2.2);
        if (g.swing !== g.was) { if (!g.swing && g.was !== undefined && B.w > 0.3) { G.ev('step', { p: g.foot, s: B.s }); this.stamp(G, g.foot, 2.3 * B.s); } g.was = g.swing; }
      }
      for (const [f, pts] of [[B.nose, B.trunk], [B.wisp, B.tail]]) { const c = across(pts, z); f.away = !c; if (c) { f.g[0] = c[0]; f.g[1] = c[1]; } f.hh = c ? z : -50; }
    }
  }
  // she does not know they are there, either
  stamp(G, p, r) { for (const f of G.foes) if (f.type === 'poly' && !f.dead && f.t > 0 && Math.hypot(f.p[0] - p[0], f.p[1] - p[1]) < r + f.R * 0.6) { this.crushed++; f.hp = 0; G.kill(f, f.p); } }
  // on the page you can only go round her
  solid(G, out) { if (G.a[2] > 0.5) return; const p = G.P.p; for (const B of this.herd) for (const f of B.limbs) { if (f.away) continue; const x = p[0] - f.g[0], y = p[1] - f.g[1], d = Math.hypot(x, y) || 1, r = f.R + 0.6; if (d < r) out(x / d, y / d, r - d); } }
  // Until you have seen her they are after you. Then they are after her, one foot at a time, and it is you who cannot leave them to it.
  folk(o = {}) {
    const m = chaser(o.v || 7.5);
    return (f, G, dt, ux, uy, d) => {
      f.cdS = (f.cdS || 0) - dt; let g = null;
      if (this.known && !this.safe && f.seed < 0.86) { let bs = 1e9; for (const B of this.herd) if (B.care > 0) for (const l of B.legs) { const e = Math.hypot(l.f.g[0] - f.g[0], l.f.g[1] - f.g[1]) + 9 * ((f.seed * 7 + l.l[2] * 4) % 1); if (e < bs) { bs = e; g = l; g.b = B; } } }
      if (g) {
        const x = g.f.g[0] - f.g[0], y = g.f.g[1] - f.g[1], e = Math.hypot(x, y) || 1; m(f, G, dt, x / e, y / e, e);
        if (e < (g.f.R + f.R) * 1.25 && f.cdS <= 0 && f.grow > 0.9) { f.cdS = 1.4; g.hurt = 1; g.b.care = Math.max(0, g.b.care - 1); f.vg[0] -= (x / e) * 16; f.vg[1] -= (y / e) * 16; G.ev('stab', { p: [f.p[0], f.p[1], G.level], s: g.b.s }); if (g.b.care <= 0) G.ev('refuse', { p: [g.b.x, g.b.y, 8] }); }
      } else m(f, G, dt, ux, uy, d);
      f.hh = G.level;
    };
  }
}
