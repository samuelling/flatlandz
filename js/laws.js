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
  wounded(G, f) { if (f.type !== 'poly' || !f.data || !this.safe(f.data)) return false; f.hp = f.hpMax; return true; }
  kin() {
    return (f, G, dt, ux, uy, d) => {
      const b = f.data, w = 0.75 * Math.sin(f.t * (1.1 + f.seed) + f.ph[0]) * smooth(3, 14, d), c = Math.cos(w), z = Math.sin(w), v = 3.2 + 1.2 * f.seed; f.hh = G.level;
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
const STRIDE = 5.6, HIP = 8.75, L1 = 4.6, L2 = 4.35, STANCE = 0.68;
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
      const v = B.go * (B.care > 0 ? 1 : 0); B.w = (B.w ?? 1) + (v - (B.w ?? 1)) * damp(1.5, dt); B.ph += (db * B.w * 0.5) / B.s; B.t += dt; B.x += Math.sin(B.psi) * STRIDE * 0.5 * db * B.w; B.y += Math.cos(B.psi) * STRIDE * 0.5 * db * B.w;     // four footfalls to two bars, on the beat B.trunkUp += ((B.call > 0 ? 1 : 0) - B.trunkUp) * damp(2.2, dt); if (B.call > 0) B.call -= dt;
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
        if (e < (g.f.R + f.R) * 1.25 && f.cdS <= 0 && f.grow > 0.9) { f.cdS = 2; g.hurt = 1; g.b.care = Math.max(0, g.b.care - 1); f.vg[0] -= (x / e) * 16; f.vg[1] -= (y / e) * 16; G.ev('stab', { p: [f.p[0], f.p[1], G.level], s: g.b.s }); if (g.b.care <= 0) G.ev('refuse', { p: [g.b.x, g.b.y, 8] }); }
      } else m(f, G, dt, ux, uy, d);
      f.hh = G.level;
    };
  }
}

// ================================================================ The Thread
// Cantor found as many points in a line as in a page, and wrote that he saw it and did not believe it. This is how it is
// done: a line that turns often enough goes everywhere. Sixty-four cells on one closed thread (Moore's, after Hilbert's);
// between the strands stand hedges, and on the line you would never know there was a corner in it.
export const CELL = 9.2, HALF = CELL * 4; const ARC = Math.PI / 4 * CELL, HEDGE = 0.75;
const MOORE = (() => {
  let s = 'LFL+F+LFL'; for (let i = 0; i < 2; i++) s = s.replace(/[LR]/g, (c) => (c === 'L' ? '-RF+LFL+FR-' : '+LF-RFR-FL+'));
  let x = 0, y = 0, d = 0; const D = [[0, 1], [1, 0], [0, -1], [-1, 0]], P = [[0, 0]]; for (const c of s) { if (c === 'F') { x += D[d][0]; y += D[d][1]; P.push([x, y]); } else if (c === '+') d = (d + 1) & 3; else if (c === '-') d = (d + 3) & 3; }
  const mx = Math.min(...P.map((p) => p[0])), my = Math.min(...P.map((p) => p[1])), Q = P.map((p) => [p[0] - mx, p[1] - my]), n = Q.length, at = new Int16Array(64).fill(-1); Q.forEach((p, i) => { at[p[1] * 8 + p[0]] = i; });
  const cells = Q.map((p, i) => { const a = Q[(i + n - 1) % n], b = Q[(i + 1) % n], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], t = u[1] * v[0] - u[0] * v[1]; return { i, g: p, c: [(p[0] - 3.5) * CELL, (p[1] - 3.5) * CELL], u, v, t, len: t ? ARC : CELL, s: 0, h: 0, wall: [] }; });
  let q = 0, h = Math.atan2(cells[0].u[0], cells[0].u[1]); for (const c of cells) { c.s = q; c.h = h; q += c.len; h += (c.t * Math.PI) / 2; }
  // a wall wherever the cell next door is not the next one along
  for (const c of cells) [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach(([dx, dy], k) => { const X = c.g[0] + dx, Y = c.g[1] + dy, j = X < 0 || Y < 0 || X > 7 || Y > 7 ? -1 : at[Y * 8 + X]; c.wall[k] = j < 0 || ((j - c.i + n) % n !== 1 && (c.i - j + n) % n !== 1); c[k] = j; });
  return { cells, at, S: q, n };
})();
export const cellOf = (i) => MOORE.cells[i];
export const HEDGES = (() => { const o = []; for (const c of MOORE.cells) c.wall.forEach((w, k) => { if (w && (k < 2 || c[k] < 0)) { const d = [[0, 1], [1, 0], [0, -1], [-1, 0]][k]; o.push([c.c[0] + (d[0] * CELL) / 2, c.c[1] + (d[1] * CELL) / 2, k & 1 ? Math.PI / 2 : 0]); } }); return o; })();
const cellAt = (x, y) => MOORE.cells[MOORE.at[clamp(Math.floor((y + HALF) / CELL), 0, 7) * 8 + clamp(Math.floor((x + HALF) / CELL), 0, 7)]];
// where a place is along the thread, and how far to the right of it; c may be a cell it is not in, but only next to
export function along(x, y, c = cellAt(x, y)) {
  const [ux, uy] = c.u, X = x - c.c[0], Y = y - c.c[1]; if (!c.t) return [c.s + CELL / 2 + X * ux + Y * uy, X * uy - Y * ux];
  const rx = uy * c.t, ry = -ux * c.t, vx = X + (ux * CELL) / 2 - (rx * CELL) / 2, vy = Y + (uy * CELL) / 2 - (ry * CELL) / 2, th = Math.atan2(vx * ux + vy * uy, -(vx * rx + vy * ry)); return [c.s + th * CELL / 2, c.t * (CELL / 2 - Math.hypot(vx, vy))];
}
const wrapS = (s) => ((s % MOORE.S) + MOORE.S) % MOORE.S, near = (d) => { d = wrapS(d); return d > MOORE.S / 2 ? d - MOORE.S : d; };
export function place(s, q = 0) {
  s = wrapS(s); let lo = 0, hi = MOORE.n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (MOORE.cells[m].s <= s) lo = m; else hi = m - 1; }
  const c = MOORE.cells[lo], a = s - c.s, [ux, uy] = c.u; if (!c.t) { const b = a - CELL / 2; return [c.c[0] + ux * b + uy * q, c.c[1] + uy * b - ux * q, c.h, c]; }
  const rx = uy * c.t, ry = -ux * c.t, th = a / (CELL / 2), r = CELL / 2 - q * c.t, kx = c.c[0] - (ux * CELL) / 2 + (rx * CELL) / 2, ky = c.c[1] - (uy * CELL) / 2 + (ry * CELL) / 2; return [kx - rx * r * Math.cos(th) + ux * r * Math.sin(th), ky - ry * r * Math.cos(th) + uy * r * Math.sin(th), c.h + c.t * th, c];
}

export class Thread {
  constructor(G) { this.kind = 'thread'; this.S = MOORE.S; const p = G.P.p; [this.s, this.q] = along(p[0], p[1]); this.sg = 1; this.known = 0; this.queues = []; this.king = null; this.hop = 0; this.side = 0; this.k = 0; this.vs = 0; this.relic = 0; this.fold(G); }
  // how far folded: 0 is a straight line, 1 is the page
  fold(G) { this.k = smooth(1.02, 1.98, G.vd); return this.k; }
  line(G) { return G.a[1] < 0.5; }
  hides(G) { return G.vd < 1.94; }
  see(G) { if (!this.known) { this.known = 1; G.ev('insight', { p: G.P.p.slice() }); } }
  u(s) { return this.sg * near(s - this.s); }                               // how far up the line from you
  rel(f) { return f.ts === undefined ? 99 : this.u(f.ts); }

  // ---------------------------------------------------------------- you
  steer(G, sx, sy, dt) {
    const p = G.P.p, v = G.P.v; if (G.a[2] > 0.5) { [this.s, this.q] = along(clamp(p[0], -HALF + 0.1, HALF - 0.1), clamp(p[1], -HALF + 0.1, HALF - 0.1)); return false; }
    if (!this.line(G)) {
      p[0] += v[0] * dt; p[1] += v[1] * dt; const l = HALF - HEDGE - 0.7; p[0] = clamp(p[0], -l, l); p[1] = clamp(p[1], -l, l);
      const c = this.cell && G.P.dash <= 0 ? this.cell : cellAt(p[0], p[1]), m = CELL / 2 - HEDGE - 0.62, X = p[0] - c.c[0], Y = p[1] - c.c[1];
      if (c.wall[0] && Y > m && Math.abs(X) < CELL * 0.7) p[1] = c.c[1] + m; if (c.wall[2] && Y < -m && Math.abs(X) < CELL * 0.7) p[1] = c.c[1] - m; if (c.wall[1] && X > m && Math.abs(Y) < CELL * 0.7) p[0] = c.c[0] + m; if (c.wall[3] && X < -m && Math.abs(Y) < CELL * 0.7) p[0] = c.c[0] - m;
      this.cell = cellAt(p[0], p[1]); [this.s, this.q] = along(p[0], p[1]); const h = place(this.s)[2]; this.sg = Math.cos(h - G.psi) >= 0 ? 1 : -1; this.vs = 0; return true;
    }
    const dashing = G.P.dash > 0; this.vs += (sy * SPEED_ * (dashing ? 1 : 1.15) - this.vs) * damp(dashing ? 26 : 9, dt); this.s = wrapS(this.s + this.sg * this.vs * dt); this.q *= Math.exp(-5 * dt); void sx;
    const w = place(this.s, this.q), H = w[2] + (this.sg < 0 ? Math.PI : 0); v[0] = Math.sin(H) * this.vs; v[1] = Math.cos(H) * this.vs; this.hop = Math.max(0, this.hop - dt / 0.28);
    p[0] = w[0]; p[1] = w[1]; this.cell = w[3]; G.P.head = G.P.fwd >= 0 ? H : H + Math.PI; return true;
  }
  // Nobody on a line can step aside. But you have seen where it goes, and what is on the other side of the hedge.
  tap(G, inp) {
    if (!this.known || !this.line(G) || this.hop > 0) return false; const w = place(this.s, 0), H = w[2] + (this.sg < 0 ? Math.PI : 0), best = [];
    for (const z of inp.mx < -0.3 ? [-1, 1] : [1, -1]) { const x = w[0] + Math.cos(H) * CELL * z, y = w[1] - Math.sin(H) * CELL * z; if (Math.abs(x) > HALF || Math.abs(y) > HALF) continue; const c = cellAt(x, y), a = along(x, y, c); let bad = 0; if (this.king && Math.abs(near(a[0] - this.king.mid)) < this.king.len / 2 + 5) bad = 50; if (Math.abs(near(a[0] - this.s)) < CELL * 1.2) bad += 30; best.push([bad + (Math.abs(inp.mx) > 0.3 && Math.sign(inp.mx) !== z ? 8 : 0), z, x, y, a]); }
    if (!best.length) return false; best.sort((p, q) => p[0] - q[0]); const [, z, , , a] = best[0], h2 = place(a[0])[2], from = this.s;
    this.sg = Math.cos(h2 - H) >= 0 ? 1 : -1; this.s = a[0]; this.q = 0; this.side = z; this.hop = 1; G.P.inv = Math.max(G.P.inv, 0.45); G.P.dashCd = 0.25; G.ev('across', { p: G.P.p.slice(), n: Math.round(Math.abs(near(this.s - from)) / CELL) }); G.ev('dash'); return true;
  }

  // ---------------------------------------------------------------- them
  // One behind another, for ever, and the one in front was always in front.
  queue(G, at, n, dir, o = {}) {
    const Q = { head: wrapS(this.s + this.sg * at), dir: dir * this.sg, v: o.v || 7, gap: o.gap || 3.1, all: [] }; this.queues.push(Q);
    for (let i = 0; i < n; i++) { const sides = o.n || (i % 8 === 0 ? 4 : 3), f = G.spawn('poly', { at: [0, 0], h: G.level, n: sides, fixed: true, enter: 0.3, delay: 0, hp: o.hp || (sides > 3 ? 4.2 : 2.1), R: sides > 3 ? 1.35 : 1.12, mind: (g) => { const s = wrapS(Q.head - Q.dir * i * Q.gap), w = place(s, g.lat * G.a[1]); g.ts = s; g.g[0] = w[0]; g.g[1] = w[1]; g.dirH = w[2] + (Q.dir < 0 ? Math.PI : 0); g.hh = G.level; return false; } }); f.loose = true; f.lat = (f.seed - 0.5) * 3.4; f.tame = 'q'; f.ts = 0; Q.all.push(f); }
    return Q;
  }
  crown(G, at, o = {}) {
    const f = G.spawn('limb', { at: [0, 0], h: G.level, fixed: true, enter: 0.01, hp: o.hp || 46, R: 2.1, wave: true }), K = (this.king = { f, dir: -this.sg, v: o.v || 10, len: 36, mid: wrapS(this.s + this.sg * (at + 18)) }); f.loose = true; f.king = K; f.T = { ...f.T, label: 'the King of Lineland', score: 900 }; f.hpMax = f.hp; f.mind = () => false; return f;
  }
  foe(G, f) { if (f.type === 'poly' && f.dirH !== undefined) { f.q[0] = f.q[1] = 0; f.q[2] = Math.sin(-f.dirH / 2); f.q[3] = Math.cos(-f.dirH / 2); } }
  present(G, f) { if (f.type === 'gate') return undefined; if (!this.line(G)) return f.type === 'limb' ? true : undefined; return f.ts !== undefined ? Math.abs(near(f.ts - this.s)) < 70 : f.king ? true : undefined; }
  pick(G) {
    if (G.a[2] > 0.5) return undefined;
    if (!this.line(G)) {                                                    // on the page: whoever can be seen from here, hedges and all
      let b = null, bs = 1e9; const P = G.P.p; for (const f of G.foes) { if (f.dead || !f.present || f.grow < 0.4 || f.type === 'gate' || (f.king && f.walled)) continue; const x = f.p[0] - P[0], y = f.p[1] - P[1], d = Math.hypot(x, y); if (d > 40) continue; let k = d; const n = Math.ceil(d / 1.5); for (let i = 1; i < n; i++) if (this.stops(G, P[0] + (x * i) / n, P[1] + (y * i) / n, 4)) { k += 60; break; } if (k < bs) { bs = k; b = f; } } return b;
    }
    let b = null, bs = 58;
    for (const f of G.foes) { if (f.dead || f.t < 0 || f.grow < 0.4 || f.type === 'gate' || (G.P.fwd && this.rel(f) * G.P.fwd < 0)) continue; const d = f.king ? Math.abs(this.u(f.ts)) + (f.walled ? 30 : -8) : f.ts === undefined ? 99 : Math.abs(near(f.ts - this.s)); if (d < bs) { bs = d; b = f; } } return b;
  }
  fireline(G, f, dmg) {
    if (!this.line(G)) return false; const d = (G.P.fwd || (f && Math.sign(this.rel(f))) || 1) * this.sg;
    for (const o of [0, 1.1]) G.shots.push({ x: G.P.p[0], y: G.P.p[1], h: G.P.p[2], vx: 0, vy: 1, vh: 0, life: 0.85, dmg, pierce: 0, hit: [], home: 0, s: this.s + d * (1 + o), d, x0: 0, y0: 0, h0: 0, t0: 0 }); return true;
  }
  shots(G, dt) {
    if (!this.line(G)) { for (const s of G.shots) if (s.s !== undefined) s.life = 0; return false; }
    for (const s of G.shots) {
      s.life -= dt; if (s.s === undefined) { s.life = 0; continue; } const a = s.s; s.s += s.d * 88 * dt; const w = place(s.s), H = w[2] + (s.d < 0 ? Math.PI : 0); s.x = w[0]; s.y = w[1]; s.vx = Math.sin(H) * 88; s.vy = Math.cos(H) * 88;
      let f = null, fe = 1e9; for (const o of G.foes) { if (o.dead || o.ts === undefined || o.grow < 0.3) continue; const e = near(o.ts - a) * s.d; if (e >= -o.R && e <= 88 * dt + o.R && e < fe) { fe = e; f = o; } }
      if (!f) continue; s.life = 0; if (f.king && f.walled) { f.ping = 1; G.ev('ping', { p: [s.x, s.y, s.h, 0], f, d: [0, 0] }); } else G.wound(f, s.dmg, [f.p[0], f.p[1], f.p[2], 0], null);
    }
    return true;
  }
  stops(G, x, y, h) { if (h > 6 || Math.abs(x) > HALF || Math.abs(y) > HALF) return false; const c = cellAt(x, y), X = x - c.c[0], Y = y - c.c[1], m = CELL / 2 - HEDGE; return (c.wall[0] && Y > m) || (c.wall[2] && Y < -m) || (c.wall[1] && X > m) || (c.wall[3] && X < -m); }
  after(G, dt) {
    this.fold(G); const go = 1;
    for (const Q of this.queues) Q.head = wrapS(Q.head + Q.dir * Q.v * dt * go); this.queues = this.queues.filter((Q) => Q.all.some((f) => !f.dead && !f.gone));
    const K = this.king; if (K) {
      if (K.f.dead || K.f.gone) { this.king = null; return; } K.mid = wrapS(K.mid + K.dir * K.v * dt); const e = near(this.s - K.mid) * K.dir, half = K.len / 2, back = e < 0; K.f.walled = !back; K.f.ts = wrapS(K.mid + K.dir * (back ? -half : half)); const w = place(K.f.ts); K.f.g[0] = K.f.p[0] = w[0]; K.f.g[1] = K.f.p[1] = w[1];
      if (G.a[2] < 0.5 && Math.abs(e) < half + 0.8 && G.P.alive && this.hop <= 0 && Math.abs(this.q) < 3) { G.hurt('king', K.f); }
      // he cannot turn round; there is no room. He goes on until he comes up behind you
      for (const f of G.foes) if (f.type === 'poly' && f.ts !== undefined && !f.dead && Math.abs(near(f.ts - K.mid)) < half) { f.hp = 0; G.kill(f, f.p); }
    }
  }
  strip(G) { if (this.k > 0.25) return []; const o = []; for (const f of G.foes) if (!f.dead && f.ts !== undefined && f.grow > 0.3) { const u = this.u(f.ts); if (f.king) { const m = this.u(this.king.mid), h = this.king.len / 2; o.push([m - h, m + h, 0.85]); } else if (Math.abs(u) < 60) o.push([u - f.R * 0.9, u + f.R * 0.9, f.n > 3 ? 0.8 : 0.42]); } return o; }
  end() { this.queues = []; }
}
const SPEED_ = 15.5;

// ================================================================ Pointland
// There is one place, and everything is in it. Nothing can come from anywhere; all that can differ is when it is here,
// and what colour that makes it. The King hears whatever is done to him as a thought of his own.
const SPOT = 0.21;
export class Nought {
  constructor(G) { this.kind = 'nought'; this.notes = []; this.v = 0; this.you = 0; this.lit = 0; this.said = []; this.old = []; this.n = 0; this.miss = 0; this.idle = 0; this.t = 0; this.title = 0; this.shut = 1; this.go = false; G.mute = true; }
  // a bar of eight slots: x is someone else, o is you
  bar(at, pat, words = []) { let w = 0; [...pat].forEach((c, i) => { if (c !== '.') this.notes.push({ at: at + i / 8, you: c === 'o', word: c === 'x' ? words[w++] || '' : '', first: c === 'x' && w === 1 && words.length > 0, done: 0, rung: false }); }); }
  steer(G) { G.P.v[0] = G.P.v[1] = 0; return G.vd < 0.98; }
  tap(G) {
    if (G.vd > 0.5) return false; let b = null, bs = 1e9; for (const n of this.notes) { if (n.done) continue; const d = Math.abs((G.bar - n.at) * 2.4); if (d < bs) { bs = d; b = n; } }
    if (!b || bs > SPOT * 1.5) { this.lit = Math.max(this.lit, 0.25); G.ev('nought', { k: 'none' }); return true; }
    if (b.you) { b.done = 3; G.P.inv = 0; G.ev('nought', { k: 'you' }); G.hurt('self'); return true; }
    b.done = 1; this.n++; this.idle = 0; this.lit = 1; const q = bs < 0.075 ? 3 : bs < 0.14 ? 2 : 1, pts = q * 50; G.score += pts; G.kills[0]++; G.marks.push({ y: G.real, k: 'kill', f: 'point', d: 0 }); this.best = { q, t: 0, pts };
    if (b.word) { if (b.first) { this.old = this.said; this.oldT = 0; this.said = []; } this.said.push(b.word); } G.ev('nought', { k: 'hit', q, n: this.n, word: b.word }); return true;
  }
  after(G, dt, dtr) {
    this.t += dtr; this.lit *= Math.exp(-dtr * 9); this.oldT = (this.oldT || 0) + dtr; if (this.best) this.best.t += dtr; let v = 0, y = 0;
    for (const n of this.notes) {
      const d = (G.bar - n.at) * 2.4; if (d < -0.75 || d > 1.5) continue; if (!n.rung && d > -0.6) { n.rung = true; G.ev('nought', { k: 'come', you: n.you, at: -d }); }
      if (!n.done && d > SPOT) { n.done = 2; if (!n.you) { this.miss++; G.ev('nought', { k: 'miss' }); if (++this.idle % 4 === 0) G.hurt('point'); } }
      const e = d < 0 ? Math.pow(clamp(1 + d / 0.62, 0, 1), 2.4) : Math.exp(-d * (n.done === 1 ? 16 : 6.5)); if (n.you) y = Math.max(y, e); else v = Math.max(v, e);
    }
    // the line widens until there is nothing else, and at the end it draws in again
    if (G.vd < 0.03 && !this.go) this.shut *= Math.exp(-dtr * 2.6); if (this.go) this.shut += (1 - this.shut) * Math.min(1, dtr * 14); this.title = Math.max(0, this.title - dtr);
    this.v = Math.max(v, this.shut); this.you = y;
  }
  hides(G) { return G.point > 0.93; }
}
export const SOLILOQUY = [['Infinite', 'beatitude', 'of existence!'], ['It is;', 'and there is', 'none else', 'beside It.'], ['Ah, the joy,', 'ah,', 'the joy', 'of Thought!'], ['Sweet', 'rebellion', 'stirred up', 'to result', 'in triumph!']];

// ================================================================ The One
// There is only one of him. He goes up through the page, and back down, and up again, and wherever he crosses it there seems
// to be another; so wound one and you wound them all, pairs of him come out of nothing and go back into it, and since he
// comes from before and goes on after, the count is always odd. (Wheeler told Feynman as much about electrons, on the telephone.)
const PTS = 170, HALFWAY = 34;
export class One {
  constructor(G) {
    const p = G.P.p; this.kind = 'one'; this.sides = 360; this.floor = 240; this.rate = 0.95; this.W = 0; this.want = 1; this.ph = 0; this.t = 0; this.c = [p[0] * 0.5, p[1] * 0.5]; this.th = G.psi - 0.6; this.list = []; this.known = 0; this.fall = false; this.pts = Array.from({ length: PTS + 1 }, () => [0, 0, 0]);
    this.last = 360; this.fires = true; this.sn = 0; this.solve(G); this.meet(G);
  }
  at(s, o) {
    const a = this.th + TAU * 1.9 * (s - 0.5) + 0.11 * this.t; o[2] = this.z(s);
    if (this.fall) { const b = this.th + 0.11 * this.t, r = this.r; o[0] = this.c[0] + r * (Math.sin(a) - Math.sin(b)); o[1] = this.c[1] + r * (Math.cos(a) - Math.cos(b)); return o; }      // he comes undone, and hangs straight
    const r = 16 + 5.5 * Math.sin(TAU * 2.6 * s + 0.23 * this.t); o[0] = this.c[0] + r * Math.sin(a); o[1] = this.c[1] + r * Math.cos(a); return o;
  }
  drop() { const q = this.list[this.list.length >> 1]; this.fall = true; this.r = 15; this.c = q ? [q.f.p[0], q.f.p[1]] : [this.c[0], this.c[1]]; }
  z(s) { return HALFWAY * (2 * s - 1) + this.W * Math.sin(TAU * 4.5 * (s - 0.5) + this.ph); }
  solve() { const h = this.lvl || 0; for (let i = 0; i <= PTS; i++) { this.at(i / PTS, this.pts[i]); this.pts[i][2] += h; } }
  // where he crosses the page, in the order he does it
  roots() { const o = [], n = 220; let a = this.z(0); for (let i = 1; i <= n; i++) { const b = this.z(i / n); if (a * b <= 0 && a !== b) o.push((i - 1 + a / (a - b)) / n); a = b; } if (o.length % 2 === 0) o.pop(); return o; }
  meet(G) {
    const R = this.roots(), L = this.list;
    while (L.length > R.length) { let k = 0, bs = 1e9; if (L.length < 2) break; for (let i = 0; i + 1 < L.length; i++) { const d = L[i + 1].s - L[i].s; if (d < bs) { bs = d; k = i; } } const [a, b] = L.splice(k, 2); a.f.gone = b.f.gone = true; G.ev('pair', { p: a.f.p.slice(), out: true }); }
    while (L.length < R.length) {
      if (!L.length) { L.push(this.body(G, R[0])); continue; } let k = 0, bs = 1e9; for (let i = 0; i + 1 < R.length; i++) { const d = R[i + 1] - R[i], far = Math.min(...L.map((q) => Math.min(Math.abs(q.s - R[i]), Math.abs(q.s - R[i + 1])))); if (d - 3 * far < bs) { bs = d - 3 * far; k = i; } }
      const a = this.body(G, R[k]), b = this.body(G, R[k + 1]); let j = 0; while (j < L.length && L[j].s < R[k]) j++; L.splice(j, 0, a, b); G.ev('pair', { p: a.f.p.slice() });
    }
    L.forEach((q, i) => { q.s = R[i]; q.up = i % 2 === 0; });
  }
  body(G, s) { const w = this.at(s, [0, 0, 0]), f = G.spawn('poly', { at: [w[0], w[1]], h: G.level, n: 60, R: 2.5, hp: 1e6, fixed: true, enter: 0.35, wave: true, mind: () => false }); f.loose = true; f.one = true; return { s, f, up: true }; }
  see(G) { this.known = 1; G.ev('insight', { p: G.P.p.slice() }); }
  before(G, inp, dtr) {
    const dt = dtr * G.ts; this.t += dt; this.ph += dt * 0.5; this.lvl = G.level; const p = G.P.p, k = Math.min(1, dt * 0.35), n = this.list.length;
    if (this.fall) { const f = this.list[0] && this.list[0].f, x = f ? f.p[0] - p[0] : 0, y = f ? f.p[1] - p[1] : 0, d = Math.hypot(x, y) || 1, v = d < 16 ? 5.5 : 0; this.c[0] += (x / d) * v * dt; this.c[1] += (y / d) * v * dt; const l = Math.hypot(this.c[0], this.c[1]); if (l > 26) { this.c[0] *= 26 / l; this.c[1] *= 26 / l; } this.W *= Math.exp(-dt * 2.4); this.r *= Math.exp(-dt * 0.8); }
    else { this.c[0] += (clamp(p[0], -16, 16) - this.c[0]) * k; this.c[1] += (clamp(p[1], -16, 16) - this.c[1]) * k; this.W = clamp(this.W + dt * (n < this.want ? 9 : n > this.want ? -9 : 0), 0, 33); }
    this.solve(); this.meet(G); const many = this.sides > 24.5, num = many ? 60 : Math.max(3, Math.ceil(this.sides));
    this.list.forEach((q, i) => { const f = q.f, w = this.at(q.s, this._w ||= [0, 0, 0]); f.swing = G.a[1] < 0.995; if (f.swing) { const e = (f.g[0] - p[0]) * G.F[0] + (f.g[1] - p[1]) * G.F[1], v = Math.abs(e) < 13 ? 11 * Math.sign(e || 1) * (1 - G.a[1]) * dt : 0; f.g[0] += G.F[0] * v; f.g[1] += G.F[1] * v; this.c[0] = f.g[0]; this.c[1] = f.g[1]; } else { f.g[0] = w[0]; f.g[1] = w[1]; } f.hh = G.level; f.up = q.up; f.style = q.up ? 1 : 3; f.n = many ? (q.up ? 60 : 54) : num; f.R = many ? 2.5 : 2.1 + 0.02 * num; f.hp = 1e6; f.fire = !this.fires ? null : q.up ? (f.fire && f.fire.kind === 'burst' ? f.fire : { kind: 'burst', n: 13, beats: 4, off: (i % 4) * 0.25, sp: 10, first: 1.2, cd: 1 }) : f.fire && f.fire.kind === 'in' ? f.fire : { kind: 'in', n: 12, beats: 4, off: ((i + 1) % 4) * 0.25, sp: 9.5, r0: 14, first: 1.2, cd: 1 }; });
  }
  wounded(G, f, n) { if (!f.one) return false; this.lose(G, n * this.rate, f); return true; }
  lose(G, n, f) {
    const was = this.sides; this.sides = Math.max(this.floor, this.sides - n); G.score += Math.round((was - this.sides) * 25); for (const q of this.list) q.f.flash = Math.max(q.f.flash, q.f === f ? 1 : 0.55);
    const step = this.fall ? 1 : 20, a = Math.ceil(was / step), b = Math.ceil(this.sides / step); if (b < a) { G.ev('side', { n: Math.ceil(this.sides), p: f.p.slice(), corner: this.fall }); G.tension = Math.min(1, G.tension + 0.05); if (this.fall) { G.kills[G.dim]++; G.freeze = 0.03; } }
  }
  pick(G) { if (!this.fall) return undefined; const q = this.list[0]; return q && q.f.present && q.f.grow > 0.4 ? q.f : undefined; }
  // his own guards, who go by the rule and no longer know him
  guards(G, n, at = 0) { const c = this.list[0]; for (let i = 0; i < n; i++) { const a = at + (i / n) * TAU, f = G.spawn('poly', { at: [c.f.p[0] + 24 * Math.cos(a), c.f.p[1] + 24 * Math.sin(a)], h: G.level, n: 3, R: 1.15, hp: 1.4, delay: i * 0.08, mind: (g, G) => { const o = this.list[0]; g.hh = G.level; if (!o || !this.fall) { g.u[0] = -Math.sin(g.t); g.u[1] = Math.cos(g.t); return false; } const x = o.f.p[0] - g.g[0], y = o.f.p[1] - g.g[1], d = Math.hypot(x, y) || 1; g.u[0] = (x / d) * 12; g.u[1] = (y / d) * 12; if (d < o.f.R + g.R && g.born > 0.5) { g.dead = true; G.ev('kill', { p: g.p.slice(), f: g, pts: 0, big: false, mult: 1 }); this.lose(G, 1, o.f); } return false; } }); f.k = 3; } }

  // ---------------------------------------------------------------- the fifth way: one of you for everything you might have done
  after(G, dt) {
    const a = G.a[4], S = G.selves, p = G.P.p, N = 6; if (a > 0.02 && !S.length) for (let i = 0; i < N; i++) S.push({ p: p.slice(), q: G.P.q.slice(), k: 0, cd: i * 0.12, i }); if (a < 0.01) { S.length = 0; return; }
    const v = G.P.v, r = 6.4 * a; this.sw = (this.sw || 0) + dt * 0.55;
    for (const s of S) {
      s.cd -= dt; s.k += ((s.cd <= 0 ? 1 : 0) - s.k) * Math.min(1, dt * 7); const g = (s.i / N) * TAU + this.sw, x = p[0] + r * Math.cos(g), y = p[1] + r * Math.sin(g), k = Math.min(1, dt * 9); s.p[0] += (x - s.p[0]) * k; s.p[1] += (y - s.p[1]) * k; s.p[2] = p[2]; s.p[3] = p[3];
      // it turned where you did not
      const h = Math.atan2(v[0], v[1]) + (s.i - 2.5) * 0.35; s.q[0] = G.P.q[0]; s.q[1] = G.P.q[1]; s.q[2] = Math.sin(-(G.P.head ?? h) / 2 + (s.i - 2.5) * 0.12); s.q[3] = Math.cos(-(G.P.head ?? h) / 2 + (s.i - 2.5) * 0.12);
      if (s.k > 0.5) for (const b of G.bolts) if (!b.tame && Math.abs(b.x - s.p[0]) < 0.9 && Math.abs(b.y - s.p[1]) < 0.9 && Math.abs(b.h - s.p[2]) < 1) { b.life = 0; s.k = 0; s.cd = 3.5; G.ev('perhaps', { p: s.p.slice(), self: true }); break; }
    }
    if (G.P.shotN !== this.sn) { this.sn = G.P.shotN; const f = G.lock; if (f && f.p) for (const s of S) { if (s.k < 0.6) continue; const x = f.p[0] - s.p[0], y = f.p[1] - s.p[1], z = (f.p[2] - s.p[2]) * G.a[2], l = Math.hypot(x, y, z) || 1; G.shots.push({ x: s.p[0], y: s.p[1], h: s.p[2], vx: (x / l) * 88, vy: (y / l) * 88, vh: (z / l) * 88, life: 0.7, dmg: G.mods.dmg * 0.36, pierce: 0, hit: null, home: 0, t0: G.t, x0: s.p[0], y0: s.p[1], h0: s.p[2] }); } }
  }
  hurt(G) { const S = G.selves.filter((s) => s.k > 0.5); if (G.a[4] < 0.5 || !S.length) return false; const s = S[(G.rand() * S.length) | 0]; s.k = 0; s.cd = 4; G.P.inv = 0.8; G.ev('perhaps', { p: G.P.p.slice() }); return true; }
  end(G) { G.selves.length = 0; for (const q of this.list) q.f.gone = true; }
}

// ================================================================ It Did Not Happen
// Eight bars go by and are written down. Stood on end they are a solid: everybody in them is a thread, you are the red one,
// and a circle that came, grew, dwindled and went is a Sphere. Then the page sinks back down through it, and all of it is taken back.
const SAMPLE = 0.1;
export class Undone {
  constructor(G) { this.kind = 'undone'; this.mode = 'rec'; this.T = 0; this.end_ = 0; this.rate = 1.6; this.home = G.level; this.tracks = []; this.by = new Map(); this.rounds = []; this.mine = []; this.me = []; this.wounds = []; this.next = 0; this.knots = []; this.struck = 0; this.gain0 = G.score; this.hh = G.level; this.known = 0; this.relic = 0; this.still = 0; this.homes = 0; this.ball = null; }
  end(G) { G.level = this.home; this.struck = 0; }
  zAt(t) { return this.home + t * this.rate; }
  meAt(t) { const n = this.me.length / 3 - 1; if (n < 1) return [0, 0, 0]; const k = clamp(t / SAMPLE, 0, n - 1e-3), i = Math.floor(k), f = k - i, M = this.me; return [lerp(M[i * 3], M[i * 3 + 3], f), lerp(M[i * 3 + 1], M[i * 3 + 4], f), M[i * 3 + 2]]; }
  on(t, T) { const n = t.s.length / 3 - 1; if (n < 1) return [t.s[0], t.s[1], t.s[2]]; const k = clamp(T / SAMPLE - t.i0, 0, n - 1e-3), i = Math.floor(k), f = k - i; return [lerp(t.s[i * 3], t.s[i * 3 + 3], f), lerp(t.s[i * 3 + 1], t.s[i * 3 + 4], f), t.s[i * 3 + 2]]; }

  // He comes in at a point, grows, and goes: he says he is a Sphere
  visit(G, at) {
    const f = G.spawn('poly', { at, h: G.level, n: 60, R: 0.2, hp: 1e6, fixed: true, enter: 0.01, wave: false, mind: () => false }); f.loose = f.shy = f.ball = true; this.ball = { f, x: at[0], y: at[1], t: this.T + 2.5, R: 4 }; G.ev('visit', { p: [at[0], at[1], G.level] });
  }
  girth(T) { const b = this.ball, k = b ? (T - b.t) / 2.5 : 2; return Math.abs(k) < 1 ? b.R * Math.sqrt(1 - k * k) : 0; }
  deaf(G, f) { return !!f.ball; }

  before(G) {
    const b = this.ball; if (b && b.f) { const r = this.girth(this.T); b.f.R = Math.max(0.15, r); b.f.g[0] = b.x; b.f.g[1] = b.y; b.f.hh = G.level; if (r <= 0 && (this.mode === 'back' ? this.T < b.t : this.T > b.t)) { b.f.gone = true; b.f = null; } else for (const f of G.foes) if (f.type === 'poly' && !f.ball && !f.dead && f.born > 0.4 && Math.hypot(f.g[0] - b.x, f.g[1] - b.y) < r + f.R * 0.7) G.kill(f, f.p); }
  }
  after(G, dt) {
    if (this.mode === 'rec') this.write(G, dt); else if (this.mode === 'still') { this.still += dt; for (const t of this.tracks) if (t.cut) t.fade = Math.min(1, t.fade + dt * 1.4); } else if (this.mode === 'back') this.unwrite(G, dt);
  }
  write(G, dt) {
    this.T += dt; G.level = this.zAt(this.T); const T = this.T;
    for (const b of G.bolts) { if (!b.rec) this.rounds.push(b.rec = { x: b.x, y: b.y, vx: b.vx, vy: b.vy, t: T, e: T, n: b.n, done: false }); b.rec.e = T; }
    for (const s of G.shots) { if (!s.rec) this.mine.push(s.rec = { x: s.x, y: s.y, vx: s.vx, vy: s.vy, t: T, e: T, home: false }); s.rec.e = T; }
    if (T < this.next) return; const i = Math.round(this.next / SAMPLE); this.next += SAMPLE; const p = G.P.p; this.me.push(p[0], p[1], G.P.head);
    for (const f of G.foes) { if (f.type !== 'poly' || f.ball || f.t < 0 || f.dead || f.gone) continue; let t = this.by.get(f.id); if (!t) { t = { n: f.n, R: f.R, hp: f.hpMax, i0: i, a: T, e: T, died: false, s: [], cut: false, fade: 0, body: null, done: false }; this.by.set(f.id, t); this.tracks.push(t); } t.s.push(f.g[0], f.g[1], f.face ?? 0); t.e = T; }
  }
  killed(G, f) {
    if (f.type === 'knot') { f.data.cut = true; G.score += 60; return; }
    if (this.mode === 'rec') { const t = this.by.get(f.id); if (t) { t.died = true; t.e = this.T; t.s.push(f.g[0], f.g[1], f.face ?? 0); } } else if (f.track) { f.track.cut = true; f.track.done = true; G.score += 30; }
  }
  hurt(G) { if (this.mode === 'rec') this.wounds.push({ t: this.T, p: [G.P.p[0], G.P.p[1]], done: false }); return false; }

  stop(G) {
    this.mode = 'still'; this.still = 0; this.end_ = this.T; this.gain = Math.max(0, G.score - this.gain0); this.known = 1; for (const f of G.foes) if (f.type === 'poly' && !f.dead) f.gone = true; G.bolts.length = 0; G.shots.length = 0; if (this.ball) this.ball.f = null; this.hh = G.level; G.ev('stop'); G.ev('insight', { p: G.P.p.slice() });
    for (const t of this.tracks) if (t.died) { const q = this.on(t, t.e), f = G.spawn('knot', { at: [q[0], q[1]], h: this.zAt(t.e), abs: true, fixed: true, wave: false, enter: 0.4, delay: 0.35 + 0.02 * (this.end_ - t.e), hp: 1.1, R: 0.8 }); f.data = t; f.loose = true; this.knots.push(f); }
  }
  back(G) { this.mode = 'back'; for (const f of this.knots) if (!f.dead) f.gone = true; this.knots = []; if (this.ball) this.ball.f = null; G.ev('rewind', { secs: this.T }); }
  height(G, hT, dt) { if (G.a[2] < 0.55) { this.hh = G.level; return G.level; } const to = this.mode === 'still' ? lerp(G.level + 1, this.home + 5, smooth(1.2, 5, this.still)) : G.level + 1; this.hh += clamp(to - this.hh, -13 * dt, 22 * dt); return Math.max(this.hh, G.land.ground(G.P.p[0], G.P.p[1], G.P.p[3]) + 3.2); }
  rise(G) { return G.a[2] < 0.55 ? 4.5 : 6; }

  raise(G, t) {
    const q = this.on(t, this.T), f = G.spawn('poly', { at: [q[0], q[1]], h: G.level, n: t.n, R: t.R, hp: t.hp, fixed: true, enter: 0.01, mind: (f) => { const q = this.on(t, this.T); f.g[0] = q[0]; f.g[1] = q[1]; f.hh = G.level; f.face = q[2]; return false; } }); f.loose = true; f.track = t; f.tame = 'q'; f.back = true; if (t.died) G.ev('undie', { p: [q[0], q[1], G.level, G.P.p[3]], f }); return f;
  }
  foe(G, f) { if (f.track) { f.q[0] = f.q[1] = 0; f.q[2] = Math.sin(-f.face / 2); f.q[3] = Math.cos(-f.face / 2); } }
  unwrite(G, dt) {
    if (this.T <= 0) return; this.T = Math.max(0, this.T - dt); const T = this.T, P = G.P, p = P.p; G.level = this.zAt(T); this.struck = this.gain * (1 - T / this.end_);
    for (const t of this.tracks) { if (t.done) continue; if (t.cut) { t.done = true; continue; } if (T <= t.e && T >= t.a) { if (!t.body) t.body = this.raise(G, t); } else if (T < t.a) { if (t.body) t.body.gone = true; t.done = true; } }
    const b = this.ball; if (b && !b.f && !b.seen && this.girth(T) > 0) { b.seen = true; const f = (b.f = G.spawn('poly', { at: [b.x, b.y], h: G.level, n: 60, R: 0.2, hp: 1e6, fixed: true, enter: 0.01, wave: false, mind: () => false })); f.loose = f.shy = f.ball = true; }
    for (const r of this.rounds) if (!r.done && r.e >= T) { r.done = true; if (r.e - r.t < 0.15) continue; const b = G.bolt(r.x + r.vx * (T - r.t), r.y + r.vy * (T - r.t), G.level, p[3], -r.vx, -r.vy, 0); b.life = T - r.t; b.n = r.n; b.back = true; }
    // your own come home; if you are there to meet them, so much the better
    const g = this.meAt(T), here = Math.hypot(g[0] - p[0], g[1] - p[1]) < 2.6; this.here = here;
    for (const s of this.mine) if (!s.home && T <= s.t) { s.home = true; if (here && P.alive) { this.homes++; G.score += 15; G.tension = Math.min(1, G.tension + 0.02); G.ev('home', { p: p.slice(), n: this.homes }); if (this.homes % 40 === 0 && P.hp < P.hpMax) { P.hp++; G.ev('mend', { p: p.slice(), patch: true }); } } }
    for (const w of this.wounds) if (!w.done && T <= w.t) { w.done = true; if (Math.hypot(w.p[0] - p[0], w.p[1] - p[1]) < 3.6 && P.alive) { P.hp = Math.min(P.hpMax, P.hp + 1); G.ev('unhurt', { p: p.slice() }); G.ev('mend', { p: p.slice(), patch: true }); } }
  }
}

// ================================================================ Inside Out
// To catch a lion: go into a cage, lock it, and turn the page inside out. (Petard, 1938.) The page is a globe with one point
// taken off, the wall is its equator, and in and out are only which half you happen to be looking at.
export const WALL = 8.5;
export class Cage {
  constructor(G) { const p = G.P.p; this.kind = 'cage'; this.c = [p[0], p[1]]; this.r = WALL; this.on = true; this.shut = 1; this.phi = 0; this.tt = 0; this.known = 0; this.flips = 0; this.last = 0; this.best = 0; this.doom = []; this.fade = 0; this.pal = { p: [p[0] - 2.4, p[1] - 1.6], v: [0, 0], a: 0, cd: 1.2, bob: 0 }; }
  see(G) { this.known = 1; G.ev('insight', { p: G.P.p.slice() }); }
  open() { this.on = false; }
  build(G) { this.c = [clamp(G.P.p[0], -26, 26), clamp(G.P.p[1], -26, 26)]; this.on = true; this.shut = 0; this.fade = 1; for (const f of G.foes) f.inn = undefined; G.ev('cage', { p: [this.c[0], this.c[1], G.level] }); }
  solid(G, out) {
    if (!this.on || G.a[2] > 0.5 || this.phi > 0 || G.P.dash > 0 && this.shut < 1) return; const x = G.P.p[0] - this.c[0], y = G.P.p[1] - this.c[1], d = Math.hypot(x, y) || 1, m = this.r - 0.85; if (d > m) out(-x / d, -y / d, Math.min(d - m, 1.2));
  }
  pen(G, f, dt) {
    if (!this.on || G.a[2] > 0.6 || this.phi > 0) return; const x = f.g[0] - this.c[0], y = f.g[1] - this.c[1], d = Math.hypot(x, y) || 1; if (f.inn === undefined && this.shut >= 1) f.inn = d < WALL; if (f.inn === undefined) return;
    const m = f.inn ? WALL - f.R - 0.1 : WALL + f.R + 0.15; if (f.inn ? d > m : d < m) { f.g[0] = this.c[0] + (x / d) * m; f.g[1] = this.c[1] + (y / d) * m; if (!f.inn) { const t = f.sgn * 3.5 * dt; f.g[0] += (-y / d) * t; f.g[1] += (x / d) * t; } }
  }
  out(G) { let n = 0; for (const f of G.foes) if (f.type === 'poly' && !f.dead && f.t > 0 && Math.hypot(f.g[0] - this.c[0], f.g[1] - this.c[1]) > WALL) n++; return n; }
  tap(G) {
    if (this.phi > 0) return true; if (!this.known || !this.on || this.shut < 1 || G.a[2] > 0.15) return false; this.tt = 1e-4; G.P.inv = 1.8; G.P.dashCd = 0.2; G.mute = true; G.ev('flip', { p: G.P.p.slice() }); return true;
  }
  before(G) { G.pace = this.phi > 0 ? 0 : 1; if (this.phi > 0 && Math.abs(G.tide - 2) < 0.01) { G.pull = 0; G.vdv = 0; G.setVd(2); } }
  after(G, dt, dtr) {
    if (this.on && this.shut < 1) { this.shut = Math.min(1, this.shut + dt / 0.55); this.r = lerp(27, WALL, 1 - (1 - this.shut) ** 3); if (this.shut >= 1) { this.r = WALL; G.ev('clang', { p: [this.c[0], this.c[1], G.level] }); } } if (!this.on) this.fade = Math.max(0, this.fade - dtr * 2);
    if (this.tt > 0) {
      const t = (this.tt += dtr), ease = (x) => x * x * x * (x * (6 * x - 15) + 10); G.P.inv = Math.max(G.P.inv, 0.5);
      if (t < 0.62) this.phi = Math.PI * Math.max(0.001, ease(t / 0.62)); else if (t < 0.9) { this.phi = Math.PI; if (!this.shutting) { this.shutting = true; this.gather(G); } } else if (t < 1.55) { this.phi = Math.PI * (1 + ease((t - 0.9) / 0.65)); this.on = false; } else { this.tt = 0; this.phi = 0; this.shutting = false; this.on = false; this.fade = 0; G.mute = false; this.flips++; }
      const k = this.doom.length ? Math.ceil((this.n0 * dtr) / 0.2) : 0; for (let i = 0; i < k && this.doom.length; i++) { const f = this.doom.shift(); if (!f.dead) { if (f.hp > 45) G.wound(f, 45, f.p); else { f.hp = 0; G.kill(f, f.p); } } }
    }
    // A. Square keeps close
    const q = this.pal, p = G.P.p, x = p[0] - G.R[0] * 2.3 - G.F[0] * 1.7 - q.p[0], y = p[1] - G.R[1] * 2.3 - G.F[1] * 1.7 - q.p[1]; if (this.phi === 0) { const k = 1 - Math.exp(-5 * dt); q.v[0] += (x * 4 - q.v[0]) * k; q.v[1] += (y * 4 - q.v[1]) * k; q.p[0] += q.v[0] * dt; q.p[1] += q.v[1] * dt; }
    if (this.on && this.shut >= 1 && G.a[2] < 0.5) { const X = q.p[0] - this.c[0], Y = q.p[1] - this.c[1], d = Math.hypot(X, Y); if (d > WALL - 1.1) { q.p[0] = this.c[0] + (X / d) * (WALL - 1.1); q.p[1] = this.c[1] + (Y / d) * (WALL - 1.1); } }
    q.a += dt * (0.5 + 0.12 * Math.hypot(q.v[0], q.v[1])); q.cd -= dt; const f = G.lock; if (q.cd <= 0 && f && !f.dead && f.present && !G.mute) { q.cd = 0.6; const X = f.p[0] - q.p[0], Y = f.p[1] - q.p[1], Z = (f.p[2] - p[2]) * G.a[2], l = Math.hypot(X, Y, Z) || 1; for (const o of [-0.3, 0.3]) G.shots.push({ x: q.p[0] + (Y / l) * o, y: q.p[1] - (X / l) * o, h: p[2], vx: (X / l) * 80, vy: (Y / l) * 80, vh: (Z / l) * 80, life: 0.7, dmg: 0.6, pierce: 0, hit: null, home: 0, t0: G.t, x0: q.p[0], y0: q.p[1], h0: p[2] }); }
  }
  gather(G) {
    G.bolts.length = 0; G.shots.length = 0; const L = []; for (const f of G.foes) if (f.type === 'poly' && !f.dead && f.t > 0 && Math.hypot(f.g[0] - this.c[0], f.g[1] - this.c[1]) > WALL * 0.98) L.push(f); this.doom = L; this.n0 = L.length; this.last = L.length; this.best = Math.max(this.best, L.length); const pts = 2 * L.length * L.length; G.score += pts; G.ev('crunch', { p: [this.c[0], this.c[1], G.level], n: L.length, pts });
  }
  end(G) { G.mute = false; this.phi = 0; }
}

// ================================================================ Lineland
// Two ends, and nothing else. They come along it on the beat, from the one and from the other, and all the art there is is which
// way to face. At last it closes on you from both ends at once, and there is nothing to be done about that; not on a line.
export class Lineland {
  constructor(G) { this.kind = 'lineland'; this.plain = true; this.armed = false; this.taps = 0; this.was = 0; this.tags = []; this.jaws = null; this.known = 0; void G; }
  get endless() { return !this.jaws; }
  // However far you go along it there is more of it. (You are really going round and round the same fifty paces, and everybody with you.)
  before(G) {
    if (this.jaws || G.a[1] > 0.02) return; const z = G.P.p[0] * G.F[0] + G.P.p[1] * G.F[1]; if (Math.abs(z) > 25) this.wrap(G, -50 * Math.sign(z));
  }
  wrap(G, m) {
    const P = G.P, d = [m * G.F[0], m * G.F[1]], to = (p) => { p[0] += d[0]; p[1] += d[1]; };
    to(P.p); for (const f of G.foes) { to(f.p); to(f.g); } for (const q of [...G.shots, ...G.bolts]) { q.x += d[0]; q.y += d[1]; q.x0 += d[0]; q.y0 += d[1]; } for (const q of G.drops) { q.x += d[0]; q.y += d[1]; }
    G.ev('wrap', { d });
  }
  get bare() { return !this.open; }                                        // there is no turning the dimension yet, so nothing is said about it
  get few() { return true; }
  tag(f, text, secs) { this.tags.push({ f, text, t: 0, secs }); }
  // until you have shown that you know how to turn round, nobody can do you any harm
  hurt(G) { for (const f of G.foes) if (!f.dead) f.kb = 30 / Math.max(1, f.R); if (this.armed) return false; G.P.inv = 1; G.ev('bump', { p: G.P.p.slice(), n: [G.F[0] * G.P.fwd, G.F[1] * G.P.fwd] }); return true; }
  // All that anyone has on a line is length, so that is what your shots take off him.
  wounded(G, f) { f.kb = Math.min(10, (f.kb || 0) + 1.5 / f.R); if (f.type !== 'shard') { f.R0 ??= f.R; f.R = f.R0 * (0.3 + 0.7 * clamp(f.hp / f.hpMax, 0, 1)); } return false; }
  deaf(G, f, s) { return f.type === 'shard' && !!s; }                       // your fire glances off a point; going through it does not

  // ---------------------------------------------------------------- the walls
  // They shut on a stretch of the line that has open country on both sides of it, since sideways is where you will be going. On a line
  // one place looks like another, so you can be put down at the best of them.
  close(G, at, beats) {
    const P = G.P.p, F = G.F, R = G.R, w = 7, near = [], ok = (y, x) => { const X = P[0] + F[0] * y + R[0] * x, Y = P[1] + F[1] * y + R[1] * x; if (Math.hypot(X, Y) > 60 || G.land.ground(X, Y, P[3]) > G.level - 1) return false; G.land.near(X, Y, 1.9, near); return !near.length; };
    const here = P[0] * F[0] + P[1] * F[1]; let to = 0, bs = -1e9; for (let i = -32; i <= 32; i++) { const y = i - here, e = y - Math.round(y / 10) * 10; let sc = -Math.abs(e) * 1.2 - Math.abs(i) * 0.05; for (const s of [-1, 1]) { let n = 0; while (n < 9 && ok(y - 1.2, s * n * 1.4) && ok(y + 1.2, s * n * 1.4)) n++; sc += n === 9 ? 14 : n * 0.5; } if (sc > bs) { bs = sc; to = y; } }
    const m = Math.round(to / 10) * 10; if (m) this.wrap(G, m); to -= m;
    this.jaws = { o: [P[0] + F[0] * to, P[1] + F[1] * to], F: F.slice(), R: R.slice(), from: at + Math.abs(to), to: 1.75, gap: at + Math.abs(to), b0: Math.ceil(G.bar * 4), n: beats, last: 0, w, d: 22, hot: 0, slam: 0, t: 0, pushed: 0 };
  }
  // how far off somebody can be put, that way, without being put inside a wall
  room(G, up) { const J = this.jaws; if (!J || J.gone) return 99; const y = this.place(G.P.p)[1]; return (up ? J.gap - y : J.gap + y) - 2.6; }
  place(p) { const J = this.jaws, x = p[0] - J.o[0], y = p[1] - J.o[1]; return [x * J.R[0] + y * J.R[1], x * J.F[0] + y * J.F[1]]; }
  spans(G) { const J = this.jaws; if (!J || J.gone) return []; const y = this.place(G.P.p)[1]; return [[J.gap - y, J.gap - y + J.d, { hot: J.hot }], [-J.gap - y - J.d, -J.gap - y, { hot: J.hot }]]; }
  // out of it sideways, which is a way there was not
  free(G) { const J = this.jaws; return !!J && G.a[1] > 0.4 && Math.abs(this.place(G.P.p)[0]) > J.w + 0.8; }
  solid(G, out) {
    const J = this.jaws; if (!J || J.gone) return; const [x, y] = this.place(G.P.p), m = 0.95, F = J.F, R = J.R; if (Math.abs(x) > J.w + m) return;
    const dy = Math.abs(y) - (J.gap - m), dx = J.w + m - Math.abs(x); if (dy <= 0 || Math.abs(y) > J.gap + J.d + m) return;
    if (G.a[1] > 0.5 && dx < dy) { const s = Math.sign(x) || 1; out(R[0] * s, R[1] * s, dx); } else { const s = -Math.sign(y) || 1; out(F[0] * s, F[1] * s, Math.min(dy, 1.5)); }
  }
  stops(G, x, y) { const J = this.jaws; if (!J || J.gone) return false; const [a, b] = this.place([x, y]); return Math.abs(a) < J.w && Math.abs(b) > J.gap && Math.abs(b) < J.gap + J.d; }
  after(G, dt, dtr) {
    for (const q of this.tags) q.t += dtr; this.tags = this.tags.filter((q) => q.t < q.secs && !(q.f && q.f.dead));
    if (G.P.dash > 0 && this.was <= 0) this.taps++; this.was = G.P.dash;
    const J = this.jaws; if (!J || J.gone) return; J.t += dt; J.hot = Math.max(0, J.hot - dtr * 5);
    if (J.slam) {                                                          // shut, on nobody
      J.slam += dt; J.gap = Math.max(0, J.to * (1 - (J.slam / 0.13) ** 2)); if (J.gap <= 0 && !J.shut) { J.shut = J.slam; J.hot = 1; G.ev('clang', { p: [J.o[0], J.o[1], G.level] }); G.ev('fell', { p: [J.o[0], J.o[1], G.level] }); }
      if (J.shut && J.slam > J.shut + 0.32) { J.gone = true; G.score += 500; for (const y of [-11, -7, -3, 3, 7, 11]) G.ev('rubble', { p: [J.o[0] + J.F[0] * y, J.o[1] + J.F[1] * y, G.level], pts: y === 3 ? 500 : 0 }); }
      return;
    }
    // a stride to the beat, like everybody else
    const b = G.bar * 4 - J.b0, n = clamp(Math.floor(b), 0, J.n), q = b < 0 ? 0 : smooth(0, 0.4, b - Math.floor(b)); if (n > J.last && n <= J.n) { J.last = n; J.hot = 0.55; if (J.gap > J.to + 0.05) G.ev('press', { p: G.P.p.slice(), n: n / J.n }); }
    J.gap = lerp(J.from, J.to, clamp((n - 1 + q) / J.n, 0, 1));
    // it is not particular about who else is in the way
    for (const f of G.foes) if (!f.dead && f.t > 0) { const [x, y] = this.place(f.p); if (Math.abs(x) < J.w + f.R * 0.4 && Math.abs(y) > J.gap - f.R * 0.2 && Math.abs(y) < J.gap + J.d) { f.dead = true; G.ev('crushed', { p: f.p.slice(), f }); } }
    if (J.push) { J.pushed += dt; const s = Math.sign(this.place(G.P.p)[0]) || 1; G.P.p[0] += J.R[0] * s * 13 * dt; G.P.p[1] += J.R[1] * s * 13 * dt; }
    if (this.free(G) || J.pushed > 2.4) J.slam = 1e-3;
  }
}

// ================================================================ The Old Order
// There is no one Now. It is a slice, and the way you move tilts it: ahead of you it is already later, behind you it is still
// early. So fly at a man and he is old, fly from him and he is a boy, and only when you stand still is he in his prime.
const SLANT = 0.62;
export class Old {
  constructor(G) { this.kind = 'old'; this.sl = [0, 0]; this.known = 0; this.king = null; }
  see(G) { this.known = 1; G.ev('insight', { p: G.P.p.slice() }); }
  end(G) { G.tilt = [0, 0]; }
  present(G, f) { return f.type === 'gate' ? undefined : f.grow > 0.05; }
  after(G, dt) { const v = G.P.v, k = 1 - Math.exp(-3.4 * dt), a = SLANT / 15.5; this.sl[0] += (v[0] * a - this.sl[0]) * k; this.sl[1] += (v[1] * a - this.sl[1]) * k; const q = Math.hypot(...this.sl), m = q > SLANT * 1.3 ? (SLANT * 1.3) / q : 1; G.tilt = [this.sl[0] * m, this.sl[1] * m]; }
  foe(G, f) {
    if (f.type === 'gate') return; const P = G.P.p, w = P[3] + G.tilt[0] * (f.g[0] - P[0]) + G.tilt[1] * (f.g[1] - P[1]), a = clamp(w / 4.6, -1, 1); if (f.R0 === undefined) { f.R0 = f.R; f.gun = f.fire; f.fall = 0; } f.age = a; f.tint = a; f.p[3] = P[3]; f.w0 = P[3]; f.s = 1;
    f.R = f.R0 * (a < 0 ? lerp(1, 0.46, smooth(0.1, 0.9, -a)) : lerp(1, 0.94, a)); const prime = Math.abs(a) < 0.36; f.fire = prime ? f.gun : null; if (!prime) f.charge = 0; f.stage = a > 0.36 ? 1 : a < -0.36 ? -1 : 0; if (f.stage) f.soft = G.t + 0.5;      // (close to, everyone is of your own time; but nobody hardens in an instant)
  }
  pick(G) { const k = this.king; if (!k || k.dead || !k.present || k.grow < 0.5) return undefined; if (k.stage !== 0 && k.d < 44) return k; let b = null, bs = 1e9; for (const f of G.foes) if (f !== k && f.present && !f.dead && f.type === 'glome' && f.grow > 0.4 && f.d < bs) { bs = f.d; b = f; } return b || k; }
  deaf(G, f) { return f.king && f.stage === 0; }                                     // in his prime nothing touches him
  wounded(G, f, n) {
    if (f.king) { f.hp -= n; if (f.hp <= 0 && !f.dead) { this.end_ = f.stage; G.kill(f, f.p); } return true; }
    if (f.stage > 0 && !f.dead) { f.hp = 0; G.kill(f, f.p); G.ev('crumble', { p: f.p.slice() }); return true; } if (f.stage < 0) { f.hp -= n; if (f.hp <= 0 && !f.dead) G.kill(f, f.p); return true; } return false;
  }
  hurt(G, why, f) { if (!f || !f.type || f.stage === undefined) return false; const P = G.P.p, v = G.P.v, d = Math.hypot(f.p[0] - P[0], f.p[1] - P[1]) || 1, to = ((f.p[0] - P[0]) * v[0] + (f.p[1] - P[1]) * v[1]) / d; if (f.king || (Math.abs(to) < 4 && f.stage === 0 && !(f.soft > G.t))) return false; if (!f.dead) { G.kill(f, f.p); G.ev('crumble', { p: f.p.slice() }); } return true; }
}
