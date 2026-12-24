// What happens, in order. Each plate is a generator: it yields a number of seconds, or a
// function to wait on, and the director steps it once a tick.
import { clamp, lerp, smooth, easeOut, TAU, NAMES } from './core.js';
import { RECIPES, L } from './land.js';
import { SPONGE_D } from './sim.js';

// ---------------------------------------------------------------- courses, in the frame of the rail:
// f.r = [x across, distance ahead of the rail, height, offset along w]
export const go = {
  hold: (o) => (t, f) => {
    const r = f.r, e = easeOut(t / (o.in || 2.4)), ph = f.seed * TAU, w = o.f || 0.9, sw = o.sway ?? 2;
    r[0] = lerp(o.fx ?? o.x * 1.7, o.x, e) + sw * e * Math.sin(t * w + ph);
    r[1] = lerp(o.far || 110, o.y, e) + 2 * Math.sin(t * 0.7 + ph * 2);
    r[2] = lerp(o.fh ?? o.h + 4, o.h, e) + (o.bob ?? 1.1) * Math.sin(t * w * 1.3 + ph * 1.7);
    r[3] = o.w || 0;
    const k = t - (o.stay || 10);
    if (k > 0) { r[1] += 16 * k * k; r[2] += 2.5 * k * k; return r[1] > 125; }
    return false;
  },
  // crosses in front of you along a curve
  sweep: (o) => (t, f) => {
    const u = t / (o.dur || 5.5), v = 1 - u, r = f.r;
    for (let i = 0; i < 3; i++) r[i] = v * v * v * o.a[i] + 3 * v * v * u * o.b[i] + 3 * v * u * u * o.c[i] + u * u * u * o.d[i];
    r[3] = o.w || 0;
    return u > 1;
  },
  helix: (o) => (t, f) => {
    const r = f.r, e = easeOut(t / 2.2), g = t * (o.spin || 1.5) + o.phase, R = o.rad * e;
    r[0] = o.x + R * Math.cos(g) + (o.drift || 0) * Math.sin(t * 0.5);
    r[1] = lerp(115, o.y, e);
    r[2] = o.h + R * Math.sin(g);
    r[3] = (o.wr || 0) * Math.sin(g * 0.5) + (o.w || 0);
    const k = t - (o.stay || 10);
    if (k > 0) { r[1] += 16 * k * k; return r[1] > 125; }
    return false;
  },
  // a flock: everyone on the same knotted curve, each a little behind the last
  flock: (o) => (t, f) => {
    const r = f.r, g = t * (o.v || 0.95) + o.k * (o.gap || 0.2) + (o.ph || 0), e = easeOut(t / 2.8), k = t - (o.stay || 11);
    r[0] = (o.x || 0) + (o.ax || 11) * Math.sin(g) * e + (1 - e) * (o.from || 0);
    r[1] = lerp(118 + o.k * 1.2, o.y + (o.ay || 7) * Math.sin(g * 0.71 + 2), e);
    r[2] = (o.h ?? 9) + (o.ah || 4) * Math.sin(g * 1.53 + 1);
    r[3] = (o.w || 0) + (o.aw || 0) * Math.sin(g * 0.6 + 0.5);
    if (k > 0) { r[1] += 13 * k * k; r[2] += 3 * k * k; return r[1] > 125; }
    return false;
  },
  // drifts at you and past
  drift: (o) => (t, f) => {
    f.r[0] = o.x + (o.sway || 0) * Math.sin(t * 0.8 + f.seed * 6); f.r[1] = (o.far || 110) - (o.v || 14) * t; f.r[2] = o.h; f.r[3] = o.w || 0;
    return f.r[1] < -14;
  },
  // takes aim, then throws itself
  dive: (o) => (t, f, G, dt) => {
    const r = f.r, P = G.P.p, wait = (o.in || 1.6) + (o.wait || 1.1);
    if (t < wait) {
      const e = easeOut(t / (o.in || 1.6));
      r[0] = lerp(o.x * 2.2, o.x, e); r[1] = lerp(o.far || 95, o.y, e); r[2] = lerp(o.h + 9, o.h, e); r[3] = o.w || 0;
      const d = [P[0] - f.p[0], P[1] - f.p[1] + 1, P[2] - f.p[2]], l = Math.hypot(...d) || 1;
      f.dir = d.map((c) => c / l); f.charge = smooth(o.in || 1.6, wait, t); f.spin = 2 + 10 * f.charge;
      return false;
    }
    if (!f.lock) { f.lock = f.dir.slice(); G.ev('dive', { p: f.p.slice() }); }
    for (let i = 0; i < 3; i++) r[i] += f.lock[i] * (o.v || 44) * dt;
    return r[1] < -14;
  },
};

const wait = (s) => (dt) => (s -= dt) <= 0;

// ---------------------------------------------------------------- instruments you can pick up
export const TOOLS = [
  { id: 'twin', name: 'Parallel lines', text: 'Two more barrels.', max: 1, on: (m) => { m.twin = 1; } },
  { id: 'spread', name: 'Protractor', text: 'Fire also fans out at the sides.', max: 2, on: (m) => { m.spread++; } },
  { id: 'pierce', name: 'Plumb line', text: 'Every shot passes through one more body.', max: 2, on: (m) => { m.pierce++; } },
  { id: 'homing', name: 'French curve', text: 'Shots bend toward what they were meant for.', max: 2, on: (m) => { m.homing++; } },
  { id: 'rate', name: 'Vernier', text: 'Fire a quarter faster.', max: 3, on: (m) => { m.rate *= 1.25; } },
  { id: 'dmg', name: 'Hard lead', text: 'Each shot does a third more.', max: 3, on: (m) => { m.dmg *= 1.34; } },
  { id: 'tether', name: 'Long tether', text: 'Holding the dial away from the tide costs a third less.', max: 2, on: (m) => { m.tether *= 0.66; } },
  { id: 'graze', name: 'Wide margins', text: 'Near misses count from further off and give back more tension.', max: 2, on: (m) => { m.graze *= 1.4; } },
  { id: 'pulse', name: 'Compass', text: 'Arriving in a dimension clears a wider circle.', max: 2, on: (m) => { m.pulse *= 1.5; } },
  { id: 'chain', name: 'Footnotes', text: 'What you break also cracks its neighbours.', max: 2, on: (m) => { m.chain++; } },
  { id: 'dash', name: 'Quick turn', text: 'The roll comes back almost twice as fast.', max: 1, on: (m) => { m.dash = 1.8; } },
  { id: 'hull', name: 'New binding', text: 'One more hull, and everything repaired.', max: 3, on: (m, G) => { G.P.hpMax++; G.P.hp = G.P.hpMax; } },
];

// ================================================================ the plates
export const PLATES = [
  { no: 'I', name: 'Lineland', dim: 1, land: 'shallows', season: 0, speed: 17, *run(d) {
    const G = d.G;
    G.reach = [1, 1];
    yield 2.4;
    d.say('One axis. Whatever you meet is a stretch of the line.', 5);
    d.hint('W and S move you along the line. You fire by yourself.', 'Drag on the left to move along the line. You fire by yourself.');
    yield 1.2;
    d.at('glome', { y: 24, hp: 18 });
    yield d.clear(8);
    d.at('glome', { y: 21, hp: 14 }); d.at('glome', { y: 30, hp: 14, delay: 0.5 }); d.at('glome', { y: 26, hp: 14, delay: 1.1 });
    yield d.clear(8);
    d.say('A ring, on a line, is two strokes.', 4);
    d.at('ring', { y: 28, hid: 0, hp: 44 });
    yield d.clear(7);
    d.say('There is no going round anything here. Only through.', 4.5);
    d.hint('Space rolls you through whatever is coming.', 'Tap to roll through whatever is coming.', 9);
    yield 1;
    d.at('shard', { y: 34, dive: 1, hp: 200 }); d.at('shard', { y: 34, dive: 1, hp: 200, delay: 2.3 });
    yield d.clear(8);
    d.at('urchin', { y: 34, hp: 90, stay: 9, fire: { kind: 'aim', every: 1.35, first: 1.6, sp: 19 } });
    yield d.clear(10);
    d.say('And one shot goes through everything.', 4);
    d.column('glome', 11, { y: 16, gap: 4.2, stay: 10, hp: 30 });
    yield d.clear(9);
    yield 0.4;
    d.say('Now the line turns out to be a slit in something wider.', 6);
    G.foldTo(2, 7);
    yield () => G.vd > 1.93;
  } },

  { no: 'II', name: 'Flatland', dim: 2, land: 'meadow', season: 0, speed: 19, *run(d) {
    const G = d.G;
    G.reach = [2, 2];
    yield 1.6;
    d.say('You are a cross-section now, and so is everything else.', 5);
    d.hint('W A S D to fly. The mouse aims. Space rolls you clear.', 'Drag on the left to fly. Tap to roll clear.');
    d.vee('glome', 7, { y: 24, hp: 3, fire: { kind: 'aim', every: 3.2, first: 2.4 } });
    yield d.thin(1, 8);
    d.sweep('glome', 8, 1); yield 1.4; d.sweep('glome', 8, -1);
    yield d.thin(3, 7);
    d.say('One ring, cut, is two discs that move as one. Fly between them.', 5);
    for (let i = 0; i < 4; i++) d.at('ring', { x: [-5, 5, -2, 6][i], y: 95 + i * 24, drift: 13 });
    d.at('shard', { x: -11, y: 36, dive: 1, delay: 2 }); d.at('shard', { x: 11, y: 36, dive: 1, delay: 3 });
    yield d.thin(1, 10);
    d.flock('glome', 18, { y: 27, ax: 12, stay: 9, fire: 5 });
    yield d.thin(5, 8);
    d.at('urchin', { x: -8, y: 25, stay: 13, fire: { kind: 'burst', n: 22, every: 2.3, first: 1.4, sp: 13 } });
    d.at('urchin', { x: 8, y: 29, stay: 13, fire: { kind: 'burst', n: 22, every: 2.3, first: 2.5, sp: 13 } });
    yield 2; d.helix('bead', 14, { y: 31, rad: 9, stay: 8 });
    yield d.clear(14);
    // the lesson of the game: closed here is open one dimension up
    const keep = d.at('keep', { x: 0, y: 23, sway: 6, stay: 60, hp: 7, fire: { kind: 'fan', n: 7, every: 2.4, first: 2.5, sp: 14 } });
    yield 3;
    d.say('Closed, all the way round. Nothing in this plane gets in.', 4.5);
    yield 3;
    G.reach = [2, 3]; G.freeTension = true;
    d.hint('Press 3, or scroll up, and lift the world off the page.', 'Flick up on the right and lift the world off the page.', 30);
    yield d.any(() => G.pull > 0.4 || keep.dead, wait(15));
    if (G.pull < 0.4) G.foldTo(3, 7);
    yield () => G.vd > 2.55 || keep.dead;
    d.unhint();
    d.say('Open, from above.', 4);
    yield d.any(() => keep.dead, wait(14));
    G.foldTo(3, 1.5);
    yield 1.4;
    G.freeTension = false;
  } },

  { no: 'III', name: 'Spaceland', dim: 3, land: 'meadow', next: 'forest', season: 0, speed: 23, *run(d) {
    const G = d.G;
    G.reach = [2, 3];
    d.feature('arch');
    yield 1.2;
    d.say('The page was a sheet lying in this.', 5);
    d.hint('W and S are height now. Space still rolls you clear.', 'Up and down are height now. Tap still rolls you clear.');
    d.vee('glome', 9, { y: 30, h: 9, fire: { kind: 'aim', every: 3.2, first: 2.2 } });
    yield d.thin(2, 8);
    d.sweep('glome', 9, 1, 6); yield 1.3; d.sweep('glome', 9, -1, 11);
    yield d.thin(3, 7);
    d.flock('glome', 26, { y: 28, h: 9.5, stay: 11, fire: 6 });
    yield d.thin(6, 11);
    d.say('Thread them.', 3);
    for (let i = 0; i < 5; i++) d.at('ring', { x: [-6, 2, 8, 0, -7][i], h: [7, 11, 7, 12, 8][i], drift: 15, y: 100 + i * 22 });
    yield 3;
    for (let i = 0; i < 4; i++) d.at('shard', { x: [-10, 10, -4, 5][i], h: [11, 11, 14, 6][i], y: 35, dive: 1, delay: i * 0.6 });
    yield d.thin(2, 9);
    // folding down is an attack
    G.reach = [1, 3]; G.freeTension = true;
    d.column('glome', 12, { x: 2, h: 8, y: 18, gap: 4, stay: 26, hp: 9, sway: 0 });
    yield 2.4;
    d.say('Twelve in a row, and tougher. On a line they are one target.', 5);
    d.hint('Press 1 to shut the world down to your line of fire. Then 3.', 'Flick down twice on the right, to 1, and shut the world to your line of fire. Then back up.', 14);
    yield d.any(d.clear(26), wait(26));
    d.unhint();
    if (G.pull < -0.2) G.pull = 0;
    G.freeTension = false;
    yield 1.4;
    // folding down is a shelter
    d.at('urchin', { x: -8, h: 11, y: 30, stay: 16, fire: { kind: 'burst', n: 44, every: 1.9, first: 1.6, sp: 15 } });
    d.at('urchin', { x: 8, h: 7, y: 32, stay: 16, fire: { kind: 'burst', n: 44, every: 1.9, first: 2.5, sp: 15 } });
    yield 2.4;
    d.say('Too much to read? Only what crosses your page can touch you.', 5.5);
    d.hint('Press 2 to go flat for a moment. The red mark is you, the grey one is the tide.', 'Flick down to 2 for a moment. The red mark is you, the grey one is the tide.', 9);
    d.flock('glome', 14, { y: 33, h: 9, stay: 9, gap: 0.3 });
    yield d.clear(17);
    // closed in space, open beside it
    const sh = d.at('shell', { x: 0, h: 9, y: 24, sway: 4, stay: 70, hp: 8, fire: { kind: 'cone', n: 7, every: 2.4, first: 2.6, sp: 16 } });
    yield 3;
    d.say('Closed on every side. There is no above to this one.', 4.5);
    yield 2.6;
    G.reach = [1, 4]; G.freeTension = true;
    d.hint('Press 4. Then slide along w with Q or E.', 'Flick up to 4. Then drag sideways on the right to move along w.', 40);
    yield d.any(() => G.pull > 0.4 || sh.dead, wait(16));
    if (G.pull < 0.4) G.foldTo(4, 6);
    yield () => G.vd > 3.6 || sh.dead;
    d.say('Its wall runs out along w before its heart does. Go round.', 6);
    yield d.any(() => sh.dead, wait(22));
    d.unhint();
    G.foldTo(4, 1.6);
    yield 1.5;
    G.freeTension = false;
  } },

  { no: 'IV', name: 'Hyperland', dim: 4, land: 'forest', season: 0, speed: 23, *run(d) {
    const G = d.G;
    G.reach = [1, 4];
    d.feature('wall', { a: [1, 1, 0] });
    yield 1.4;
    d.say('One more way to move. To your left is the valley\u2019s winter, to your right its autumn.', 6.5);
    d.hint('Q and E slide you along w.', 'Drag sideways on the right to slide along w.');
    yield 1.6;
    for (const [w, x] of [[3.2, 5], [-3.2, -5], [3.2, 0]]) { d.vee('glome', 7, { x, y: 28, h: 9, w, gap: 3, stay: 12, fire: { kind: 'aim', every: 3.6, first: 3 } }); yield 2.6; }
    d.say('A wash is a body beside you along w. Slide until it is solid.', 5);
    yield d.thin(4, 11);
    d.flock('glome', 24, { y: 28, h: 9.5, aw: 4, stay: 11, fire: 6 });
    yield d.thin(5, 11);
    d.helix('bead', 18, { y: 28, h: 9, rad: 5, wr: 3, stay: 11 });
    yield d.thin(4, 10);
    const y0 = d.wallAt();
    if (y0) {
      yield d.any(() => y0 - G.Y < 200, wait(9));
      d.say('This ridge is there in summer and in winter. Not in autumn.', 6);
      d.hint('Slide toward autumn with E, or climb over it.', 'Drag right, toward autumn, or climb over it.', 7);
      yield d.any(() => G.Y > y0 + 6, wait(12));
    }
    d.at('shell', { x: -6, h: 9, y: 25, stay: 26, fire: { kind: 'cone', n: 7, every: 2.8, first: 2, sp: 16 } });
    d.at('shell', { x: 6, h: 11, y: 28, stay: 26, delay: 1.2, fire: { kind: 'cone', n: 7, every: 2.8, first: 3, sp: 16 } });
    yield 3;
    for (let i = 0; i < 4; i++) d.at('shard', { x: [0, 10, -10, 4][i], h: [13, 6, 8, 12][i], y: 34, dive: 1, delay: i * 0.8 });
    yield 3; d.sweep('glome', 9, 1, 8);
    yield d.clear(22);
  } },

  { no: 'V', name: 'The Edge', dim: 3, land: 'pinewood', season: 5, speed: 21, *run(d) {
    const G = d.G;
    G.reach = [2, 3];
    G.ride(2.5);
    yield 3.2;
    d.say('Two and a half dimensions. The page has risen like water, and you have only so much thickness above it.', 7);
    yield 1.4;
    d.vee('glome', 9, { y: 27, h: 7, fire: { kind: 'aim', every: 2.8, first: 2 } });
    yield d.thin(2, 9);
    d.sweep('glome', 8, 1, 7); yield 1.2; d.sweep('glome', 8, -1, 7);
    yield d.thin(4, 7);
    for (const [x, y, w] of [[-7, 24, 0], [7, 27, 0.8], [0, 31, 1.6]]) d.at('keep', { x, y, h: 6.5, stay: 19, delay: w, fire: { kind: 'fan', n: 6, every: 2.6, first: 2 + w * 0.5, sp: 15 } });
    yield 3; d.flock('glome', 20, { y: 32, h: 8, ah: 2.5, stay: 11, fire: 7 });
    yield d.thin(2, 18);
    const sp = d.at('sponge', { x: 0, y: 28, h: 7.5, sway: 5, stay: 80, hp: 42, fire: { kind: 'fan', n: 9, every: 2.3, first: 3, sp: 15, gap: 0.18 } });
    d.mark(SPONGE_D);
    yield 2.6;
    d.say('A sponge with holes in its holes. It is more than a surface and less than a solid: its dimension is 2.73.', 7);
    G.freeTension = true;
    d.hint('Scroll the dial until the red mark sits on 2.73. Only then can you touch it.', 'Drag slowly on the right until the red mark sits on 2.73. Only then can you touch it.', 30);
    yield d.any(() => sp.dead, wait(45));
    d.mark(0); d.unhint();
    if (!sp.dead) sp.path = go.hold({ x: 0, y: 28, h: 8, stay: 0.1, in: 0.1 });
    G.freeTension = false;
    yield 1.2;
    G.foldTo(3, 4);
    yield 3.5;
  } },

  { no: 'VI', name: 'Tides', dim: 3, land: 'stacks', season: -5, speed: 25, *run(d) {
    const G = d.G;
    G.reach = [1, 4];
    G.tideBetween(2, 3, 19);
    yield 1.6;
    d.say('Now the dimension will not hold still. It ebbs to the page and floods back.', 6);
    yield 1.2;
    d.vee('glome', 9, { y: 27, h: 8, fire: { kind: 'aim', every: 2.6, first: 2 } });
    yield d.thin(2, 8);
    for (const [x, y, w] of [[-8, 24, 0], [8, 27, 0.6]]) d.at('keep', { x, y, h: 7, stay: 22, delay: w, fire: { kind: 'fan', n: 7, every: 2.4, first: 2 + w, sp: 16 } });
    yield 3;
    d.say('Closed at low water, open at high. Or pull it open yourself.', 5);
    d.flock('glome', 22, { y: 31, h: 9, stay: 12, fire: 6 });
    yield d.thin(2, 19);
    d.helix('bead', 20, { y: 26, h: 8.5, rad: 6, stay: 11 });
    yield 2.4;
    for (let i = 0; i < 6; i++) d.at('shard', { x: [-10, 10, -5, 5, -12, 12][i], h: 10 + (i % 3) * 2, y: 35, dive: 1, delay: i * 0.6 });
    yield d.thin(3, 11);
    d.column('glome', 14, { x: -3, h: 8, y: 17, gap: 3.6, stay: 13, hp: 11, sway: 0 });
    d.at('urchin', { x: 9, h: 10, y: 30, stay: 13, fire: { kind: 'burst', n: 34, every: 2.3, first: 2, sp: 15 } });
    yield d.thin(1, 14);
    d.at('shell', { x: 0, h: 9, y: 25, stay: 24, hp: 12, fire: { kind: 'cone', n: 9, every: 2.4, first: 2, sp: 17 } });
    d.at('urchin', { x: -9, h: 9, y: 30, stay: 20, fire: { kind: 'burst', n: 34, every: 2.4, first: 2.5, sp: 15 } });
    d.at('urchin', { x: 9, h: 9, y: 30, stay: 20, fire: { kind: 'burst', n: 34, every: 2.4, first: 3.7, sp: 15 } });
    yield 5; d.sweep('glome', 9, -1, 8);
    yield d.clear(19);
    G.foldTo(3, 3);
    yield 2.5;
  } },

  { no: 'VII', name: 'The Eye', dim: 3, land: 'forest', season: 2, eye: true, speed: 21, *run(d) {
    const G = d.G;
    G.reach = [2, 4];
    yield 2.4;
    d.say('See as an inhabitant sees. In space, that is a picture.', 5.5);
    d.hint('V steps outside again whenever you like.', 'The eye button steps outside again whenever you like.');
    d.vee('glome', 7, { y: 30, h: 8, fire: { kind: 'aim', every: 3.4, first: 3 } });
    yield d.thin(1, 9);
    for (let i = 0; i < 4; i++) d.at('ring', { x: [0, -5, 5, 0][i], h: [8, 10, 7, 11][i], y: 100 + i * 26, drift: 13 });
    yield 4; d.sweep('glome', 8, 1, 8);
    yield d.thin(3, 8);
    d.flock('glome', 22, { y: 30, h: 9, ax: 9, stay: 10, fire: 7 });
    yield d.thin(5, 10);
    G.tideBetween(2, 3, 26);
    d.say('And on a page it is one line. Watch the picture close.', 6);
    yield 3;
    d.vee('glome', 7, { y: 26, h: 8, stay: 12, fire: { kind: 'aim', every: 3.4, first: 3 } });
    yield d.thin(1, 11);
    d.at('urchin', { x: 0, h: 8, y: 26, stay: 13, fire: { kind: 'burst', n: 24, every: 2.7, first: 2, sp: 12 } });
    yield 2.6; d.sweep('glome', 8, -1, 8);
    yield d.thin(2, 11);
    d.at('keep', { x: -5, y: 24, h: 7, stay: 17, fire: { kind: 'fan', n: 5, every: 2.8, first: 2, sp: 14 } }); d.at('keep', { x: 5, y: 26, h: 7, stay: 17, delay: 0.8, fire: { kind: 'fan', n: 5, every: 2.8, first: 3, sp: 14 } });
    yield d.clear(17);
    G.foldTo(3, 3);
    yield 2.4;
  } },

  { no: 'VIII', name: 'The Bulge', dim: 3, land: 'open', season: 0, boss: true, speed: 24, *run(d) {
    const G = d.G;
    G.reach = [1, 4];
    yield 2.2;
    d.say('Something has been pushing into this valley from outside it. It has folds of its own.', 6.5);
    const m = d.boss = G.spawn('mantle', { wave: false, path: (t, f, G2, dt) => {
      const e = easeOut(t / 6), r = f.r;
      r[0] = 5 * Math.sin(t * 0.37) * e; r[1] = lerp(190, 33, e) + 3 * Math.sin(t * 0.5); r[2] = lerp(30, 11, e) + 2 * Math.sin(t * 0.61);
      // it follows you through w, but slowly
      f.bw = f.bw === undefined ? G2.P.p[3] : f.bw + clamp(G2.P.p[3] - f.bw, -1, 1) * 0.42 * clamp(1 - (t - 50) / 30, 0, 1) * dt;      // and it tires r[3] = f.bw;
      return false;
    } });
    m.Rw = 2.7;
    const heart = (x, y, h, hp) => G.spawn('heart', { hp, inside: m, path: (t, f) => { f.r[0] = x; f.r[1] = m.r[1] + y; f.r[2] = h; f.r[3] = m.r[3]; return false; } });
    const one = heart(-2.6, -1.4, 0.4, 56), two = heart(2.6, -1.0, 0.2, 56);
    d.hearts = [one, two];
    yield 6;
    d.say('Closed on every side, like a shell. You know the way in.', 5);
    G.tideBetween(3, 4, 24);
    d.hint('At 4, slide until the folds thin out. It will follow you.', 'At 4, drag sideways on the right until the folds thin out. It will follow you.', 10);
    let k = 0;
    while (!one.dead || !two.dead) {
      yield d.any(() => one.dead && two.dead, wait(3.1));
      if (one.dead && two.dead) break;
      G.volley(m, k % 3 === 2 ? { kind: 'burst', n: 46, sp: 16 } : { kind: 'cone', n: 9, sp: 17, gap: 0.26 });
      if (k % 4 === 1) { d.at('shard', { x: -11, h: 12, y: 34, dive: 1 }); d.at('shard', { x: 11, h: 12, y: 34, dive: 1, delay: 0.6 }); }
      if (k % 5 === 3) d.sweep('glome', 6, k % 2 ? 1 : -1, 9);
      k++;
    }
    d.unhint();
    d.say('Two hearts out. It carries the others in cups, and it is dragging the dimension with it.', 6);
    G.ev('roar', { p: m.p.slice() });
    G.tideBetween(2, 3, 17);
    const cup = (s) => G.spawn('keep', { hp: 40, R: 3, path: (t, f) => { const g = t * 0.55 + s; f.r[0] = m.r[0] * 0.4 + 9.5 * Math.cos(g); f.r[1] = lerp(m.r[1], 25, easeOut(t / 3)) + 4 * Math.sin(g * 1.3); f.r[2] = 8 + 1.5 * Math.sin(g * 2); f.r[3] = 0; return false; }, fire: { kind: 'fan', n: 7, every: 2.9, first: 2.4 + s * 0.4, sp: 16, gap: 0.15 } });
    const c1 = cup(0), c2 = cup(Math.PI);
    d.hearts = [c1, c2];
    k = 0;
    while (!c1.dead || !c2.dead) {
      yield d.any(() => c1.dead && c2.dead, wait(3.6));
      if (c1.dead && c2.dead) break;
      if (k % 2) G.volley(m, { kind: 'burst', n: 40, sp: 15 }); else d.sweep('glome', 5, k % 4 ? 1 : -1, 8);
      k++;
    }
    // it comes apart, and the last of it stretches along one line
    m.dead = true;
    G.ev('burst', { p: m.p.slice() });
    G.score += 1500;
    for (const b of G.bolts) b.life = 0;
    d.boss = null;
    yield 1.2;
    d.say('It has run out of dimensions. What is left is all in a row.', 6);
    G.reach = [1, 1]; G.foldTo(1, 7);
    const last = [];
    for (let i = 0; i < 7; i++) last.push(d.at('glome', { x: 0, h: G.level, y: 17 + i * 5, stay: 90, hp: 22, hid: 0, sway: 0, bob: 0, R: 1.5, delay: i * 0.15 }));
    d.hearts = last;
    last[6].T = { ...last[6].T, label: 'the last of it' };
    yield () => last.every((f) => f.dead);
    d.hearts = null;
  } },
];

// ================================================================ the director
export class Director {
  static TOOLS = TOOLS;
  constructor(G, ui, start = 0, endless = false) {
    this.G = G; this.ui = ui; this.i = start; this.endless = endless; this.cond = null; this.boss = null; this.hearts = null; this.tools = {}; this.round = 0; this.won = false; this.done = false;
    this.gen = this.main();
  }

  step(dt) {
    if (this.done || !this.G.P.alive) return;
    for (let i = 0; i < 6; i++) {
      if (this.cond) { if (!this.cond(dt)) return; this.cond = null; }
      const r = this.gen.next();
      if (r.done) { this.done = true; return; }
      this.cond = typeof r.value === 'number' ? wait(r.value) : r.value;
      dt = 0;
    }
  }

  *main() {
    const G = this.G;
    if (!this.endless) for (; this.i < PLATES.length; this.i++) {
      yield* this.open(PLATES[this.i]);
      if (this.i > 0 && this.i < PLATES.length - 1) yield* this.pick();
    }
    if (!this.endless) { yield* this.finale(); }
    for (;;) { yield* this.appendix(); yield* this.pick(); }
  }

  *open(p) {
    const G = this.G;
    this.plate = p;
    this.land(p.land); G.season = p.season || 0; G.cruise = p.speed || 20;
    if (p.eye) G.eyeTarget = 1; else if (this.wasEye) G.eyeTarget = 0;
    this.wasEye = !!p.eye;
    if (Math.abs(G.tide - p.dim) > 0.02 || G.motion) { G.motion = null; G.foldTo(p.dim); G.reach = [Math.min(p.dim, G.dim), Math.max(p.dim, G.dim)]; yield () => !G.motion && Math.abs(G.vd - p.dim) < 0.1; }
    G.marks.push({ y: G.Y, k: 'plate', no: p.no, name: p.name });
    this.ui.plate(p, this.i);
    this.hits0 = G.hits;
    yield* p.run(this);
    if (p.next) this.land(p.next);
    if (G.P.hp < G.P.hpMax) { G.P.hp++; G.ev('mend'); }
    if (G.hits === this.hits0) { G.score += 500; G.ev('clean', { pts: 500 }); }
    yield 1.2;
  }

  // Three instruments hang in the valley. You take one by flying through it.
  *pick() {
    const G = this.G, pool = TOOLS.filter((t) => (this.tools[t.id] || 0) < t.max), out = [];
    while (out.length < 3 && pool.length) out.push(pool.splice((G.rand() * pool.length) | 0, 1)[0]);
    if (!out.length) return;
    if (G.vd < 1.9 || G.tide < 1.9) { G.motion = null; G.foldTo(3, 4); G.reach = [Math.min(2, G.reach[0]), Math.max(3, G.reach[1])]; yield () => G.vd > 1.9; }
    let got = null;
    const xs = out.length === 3 ? [-10, 0, 10] : out.length === 2 ? [-6, 6] : [0];
    const gates = out.map((tool, i) => {
      const f = G.spawn('gate', { wave: false, path: (t, g) => { g.r[0] = xs[i]; g.r[1] = 104 - 15 * t; g.r[2] = 8 + 0.4 * Math.sin(t + i); g.r[3] = 0; return false; } });
      f.tool = tool;
      f.pass = () => { if (got) return; got = gates.reduce((a, b) => (Math.abs(a.p[0] - G.P.p[0]) < Math.abs(b.p[0] - G.P.p[0]) ? a : b)); };
      return f;
    });
    this.ui.offer(gates);
    yield () => got || gates.every((f) => f.dead || f.gone);
    this.ui.offer(null);
    got ||= gates[1] || gates[0];
    for (const f of gates) if (f !== got) f.path = (t, g) => { g.r[1] -= 0.5; g.r[2] += 0.2; return g.r[1] < -14; };
    got.dead = true;
    const t = got.tool;
    this.tools[t.id] = (this.tools[t.id] || 0) + 1;
    t.on(G.mods, G);
    G.ev('tool', { tool: t, p: got.p.slice(), f: got });
    this.say(t.name + '. ' + t.text, 4);
    yield 1;
  }

  *finale() {
    const G = this.G;
    this.won = true;
    this.say('A line, and then not even that.', 5);
    G.ev('point');
    for (let t = 0; t < 5;) { G.point = smooth(0, 3.6, t); t += 1 / 60; yield 1 / 60; }
    this.say('A point has no dimension, and everything is in it.', 5);
    yield 4.5;
    for (let t = 1; t > 0; t -= 1 / 60) { G.point = t; yield 1 / 60; }
    G.point = 0;
    G.reach = [1, 4]; G.season = 0;
    G.foldTo(4, 13);
    yield 12;
    this.ui.fin();
    yield 2;
  }

  // Afterwards, for as long as you like.
  *appendix() {
    const G = this.G, n = ++this.round, r = () => G.rand(), roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][n - 1] || String(n);
    const lands = ['meadow', 'forest', 'stacks', 'pinewood'];
    this.plate = { no: 'Appendix ' + roman, name: ['Folds', 'Edges', 'Tides', 'Everything'][n % 4], dim: 3 };
    this.land(lands[(r() * 4) | 0]); G.season = [0, 5, -5, 3][(r() * 4) | 0];
    G.reach = [1, 4];
    this.ui.plate(this.plate, -1);
    G.marks.push({ y: G.Y, k: 'plate', no: this.plate.no, name: '' });
    const lo = 1 + ((r() * 3) | 0), hot = 1 + n * 0.12;
    if (n % 4 === 1) G.tideBetween(2, 3, 20); else if (n % 4 === 2) G.ride(2.5); else if (n % 4 === 3) G.tideBetween(lo, lo + 1, 18); else G.tideBetween(1, 4, 50);
    yield 2.5;
    const f = (o) => ({ ...o, every: o.every / hot, sp: (o.sp || 16) * Math.min(1.4, hot), first: 1.5 + r() * 2 });
    const acts = [
      () => this.vee('glome', 9, { y: 27, h: 8, fire: f({ kind: 'aim', every: 2.8 }) }),
      () => { this.sweep('glome', 9, 1, 7); this.sweep('glome', 9, -1, 11); },
      () => this.flock('glome', 24, { y: 29, h: 9, aw: 2, stay: 10, fire: 5 }),
      () => this.helix('bead', 18, { y: 27, h: 9, rad: 5, wr: 2, stay: 11 }),
      () => this.column('glome', 13, { x: (r() - 0.5) * 12, h: 6 + r() * 5, y: 17, gap: 3.8, hp: 9 * hot, stay: 13, sway: 0 }),
      () => { for (let i = 0; i < 4; i++) this.at('shard', { x: (r() - 0.5) * 22, h: 6 + r() * 8, y: 35, dive: 1, delay: i * 0.6 }); },
      () => { for (const x of [-7, 7]) this.at('keep', { x, y: 25, h: 7, stay: 17, hp: 8 * hot, fire: f({ kind: 'fan', n: 5, every: 2.6 }) }); },
      () => { for (const x of [-6, 6]) this.at('shell', { x, y: 26, h: 9, stay: 18, hp: 8 * hot, fire: f({ kind: 'cone', n: 7, every: 2.8 }) }); },
      () => { for (const x of [-9, 9]) this.at('urchin', { x, y: 29, h: 8, stay: 15, fire: f({ kind: 'burst', n: 28, every: 2.5 }) }); },
      () => { for (let i = 0; i < 3; i++) this.at('ring', { x: (r() - 0.5) * 18, h: 6 + r() * 5, y: 100 + i * 26, drift: 14 }); },
    ];
    for (let i = 0, last = -1; i < 5 + Math.min(4, n); i++) {
      let k; do k = (r() * acts.length) | 0; while (k === last); last = k;
      acts[k]();
      yield 2.4;
      if (r() < 0.35 + n * 0.05) { let j; do j = (r() * acts.length) | 0; while (j === k); acts[j](); }
      yield this.clear(16);
    }
    if (G.P.hp < G.P.hpMax) { G.P.hp++; G.ev('mend'); }
  }

  // ---------------------------------------------------------------- words
  say(text, secs = 5) { this.ui.say(text, secs); }
  hint(keys, touch, secs = 8) { this.ui.hint(keys, touch, secs); }
  unhint() { this.ui.hint('', '', 0); }
  mark(d) { this.ui.mark(d); }

  // ---------------------------------------------------------------- waiting
  clear(max = 20) { return (dt) => (max -= dt) <= 0 || !this.G.foes.some((f) => f.wave && !f.dead); }
  thin(k, max = 20) { return (dt) => (max -= dt) <= 0 || this.G.foes.reduce((n, f) => n + (f.wave && !f.dead), 0) <= k; }
  any(...c) { return (dt) => c.some((f) => f(dt)); }

  // ---------------------------------------------------------------- ground
  land(k) { this.G.land.recipe = RECIPES[k] || RECIPES.meadow; }
  feature(kind, o = {}) { this.G.land.queue.push({ kind, ...o }); }
  wallAt() { for (const s of this.G.land.strips.values()) if (s.wall && s.wall.y > this.G.Y) return s.wall.y; return this.G.land.job && this.G.land.job.wall ? this.G.land.job.wall.y : 0; }

  // ---------------------------------------------------------------- bodies
  at(type, o) {
    const x = o.x || 0, h = o.h ?? 8, base = { delay: o.delay, fire: o.fire, hp: o.hp, R: o.R, hid: o.hid, onKill: o.onKill };
    if (o.dive) return this.G.spawn(type, { ...base, path: go.dive({ x, y: o.y, h, w: o.w }) });
    if (o.drift) return this.G.spawn(type, { ...base, path: go.drift({ x, far: o.y, h, v: o.drift, w: o.w }) });
    return this.G.spawn(type, { ...base, path: go.hold({ ...o, x, h }) });
  }
  vee(type, n, o) {
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      this.at(type, { ...o, x: (o.x || 0) + k * (o.gap || 3.6), y: o.y + Math.abs(k) * 2.4, h: (o.h ?? 8) + Math.abs(k) * 0.7, delay: Math.abs(k) * 0.16, fire: o.fire && { ...o.fire, first: o.fire.first + i * 0.37 }, sway: 1.2, f: 0.8 });
    }
  }
  column(type, n, o) { for (let i = 0; i < n; i++) this.at(type, { ...o, x: o.x || 0, y: o.y + i * o.gap, bob: 0, delay: i * 0.13, fx: o.x || 0, fh: o.h ?? 8 }); }
  helix(type, n, o) { for (let i = 0; i < n; i++) this.G.spawn(type, { delay: i * 0.11, path: go.helix({ x: 0, ...o, y: o.y + i * 0.55, phase: -i * 0.42 }) }); }
  flock(type, n, o) { for (let k = 0; k < n; k++) this.G.spawn(type, { R: 0.92, hp: 1, delay: k * 0.05, path: go.flock({ ...o, k }), fire: o.fire && k % o.fire === 2 ? { kind: 'aim', every: 5, first: 2.5 + (k % 5) * 0.8, sp: 17 } : null }); }
  sweep(type, n, side, h = 8) {
    for (let i = 0; i < n; i++) this.G.spawn(type, { delay: i * 0.27, path: go.sweep({ dur: 5.4, a: [34 * side, 78, h + 5], b: [10 * side, 24, h + 1], c: [-16 * side, 15, h - 1], d: [-30 * side, 64, h + 7] }), fire: i % 3 === 1 ? { kind: 'aim', every: 9, first: 2.1, sp: 17 } : null });
  }
}
