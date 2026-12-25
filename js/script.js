// What happens, in order. Each plate is a generator: it yields a number of seconds, or a
// function to wait on, and the director steps it once a tick.
//
// Places are given as a distance and an angle from where you are looking: 0 is ahead of you,
// a quarter turn is to your right, half a turn behind you.
import { clamp, lerp, smooth, TAU } from './core.js';
import { RIM } from './land.js';
import { SPONGE_D } from './sim.js';
import { chase, hover, post, dart, swirl, worm, hang, away, march, lunge } from './minds.js';
import { Lineland } from './laws.js';
import { OTHER } from './other.js';

const wait = (s) => (dt) => (s -= dt) <= 0, PI = Math.PI;

// ---------------------------------------------------------------- instruments you can pick up
export const TOOLS = [
  { id: 'twin', name: 'Parallel lines', text: 'Two more barrels.', max: 1, on: (m) => { m.twin = 1; } },
  { id: 'spread', name: 'Protractor', text: 'Fire also fans out at the sides.', max: 2, on: (m) => { m.spread++; } },
  { id: 'pierce', name: 'Plumb line', text: 'Shots pass through one more body.', max: 2, on: (m) => { m.pierce++; } },
  { id: 'homing', name: 'French curve', text: 'Shots bend toward their targets.', max: 2, on: (m) => { m.homing++; } },
  { id: 'rate', name: 'Vernier', text: 'Fire a quarter faster.', max: 3, on: (m) => { m.rate *= 1.25; } },
  { id: 'dmg', name: 'Hard lead', text: 'Each shot does a third more.', max: 3, on: (m) => { m.dmg *= 1.34; } },
  { id: 'tether', name: 'Long tether', text: 'Holding the dial costs a third less.', max: 2, on: (m) => { m.tether *= 0.66; } },
  { id: 'graze', name: 'Wide margins', text: 'Near misses count from further off.', max: 2, on: (m) => { m.graze *= 1.4; } },
  { id: 'pulse', name: 'Compass', text: 'Arriving clears a wider circle.', max: 2, on: (m) => { m.pulse *= 1.5; } },
  { id: 'chain', name: 'Footnotes', text: 'What you break cracks its neighbours.', max: 2, on: (m) => { m.chain++; } },
  { id: 'dash', name: 'Quick turn', text: 'You can roll again far sooner.', max: 1, on: (m) => { m.dash = 1.8; } },
  { id: 'hull', name: 'New binding', text: 'One more hull, and all repaired.', max: 3, on: (m, G) => { G.P.hpMax++; G.P.hp = G.P.hpMax; } },
];

// ================================================================ the plates
export const PLATES = [
  { no: 'I', name: 'Lineland', dim: 1, gentle: true, land: 'meadow', opts: { arch: [-29, 21] }, law: (G) => new Lineland(G), *run(d) {
    const G = d.G, L = G.law;
    G.reach = [1, 1];
    // one from above, already on its way, and you are facing it
    L.tag(null, 'you', 7); const a = d.one('u', { r: 15.5, R: 1.8, hp: 44, step: 3.7 }); L.tag(a, 'not you', 5);
    yield d.any(() => a.dead, wait(6)); yield 0.35;
    // one from below, and it waits there until you have turned round
    const b = d.one('d', { r: 17, stop: 7.5, R: 1.6, hp: 16 }); yield 0.8;
    G.teach = 'down'; d.hint('S, or the down arrow. You fire the way you last moved.', 'Left thumb down. You fire the way you last moved.', 90);
    yield d.any(() => b.dead, wait(30)); G.teach = null; d.unhint(); L.armed = true;
    d.say('A line has two ends.', 3.5);
    yield* d.score('u.d.u.d.');
    yield* d.score('uu.dd.ud');
    yield* d.score('dduUd.du');
    yield* d.score('ududDuuU');
    yield d.clear(4); d.mend(9); yield 0.3;
    // your fire does nothing to this one
    d.hint('Shots glance off this one. Space goes through it.', 'Shots glance off this one. Tap, and go through it.', 90); G.teach = 'tap'; L.armed = false;
    for (let i = 0, n = L.taps; i < 4; i++) { const f = d.one(i % 2 ? '?' : '!'); yield () => f.dead || f.gone; if (L.taps > n) break; yield 0.4; }
    G.teach = null; d.unhint(); L.armed = true;
    yield* d.score('dd.!.uud'); yield* d.score('.?.');
    d.say('One shot goes through everything.', 3.5);
    for (let i = 0; i < 9; i++) { d.one('u', { r: 21 + i * 2.5, R: 0.95, hp: 12 }); d.one('d', { r: 27 + i * 2.5, R: 0.95, hp: 12 }); }
    yield d.beats(8); yield* d.score('!..?..');
    yield d.clear(5); yield () => G.P.dash <= 0; d.mend(2); yield 0.25;
    // and then the ends of it
    L.close(G, 22, 12); yield d.beats(1); d.one('u', { r: 17 }); yield d.beats(2); d.say('There is no way round it. Not on a line.', 60); d.one('d', { r: 14 }); yield d.beats(2); d.one('u', { r: 11, hp: 8 }); yield d.beats(2);
    G.reach = [1, 2]; G.freeTension = true; L.open = true; G.teach = 'flick'; d.hint('Press 2, or scroll up.', 'Flick up with your right thumb.', 60);
    yield d.any(() => G.pull > 0.3 || G.vd > 1.2, wait(9)); G.teach = null; d.unhint(); d.unsay();
    G.pull = 0; G.foldTo(2, 4.2); G.reach = [2, 2];
    yield () => G.vd > 1.4; d.say('There is now.', 5); yield () => G.vd > 1.65; d.hint('Step aside.', 'Step aside.', 8); G.teach = 'side';
    yield d.any(() => L.jaws.slam > 0, wait(3.8)); G.teach = null; d.unhint(); L.jaws.push = true;
    yield () => L.jaws.gone; L.known = 1;
    yield d.any(() => !G.motion, wait(3)); G.freeTension = false; yield 0.7;
  } },

  { no: 'II', name: 'Flatland', dim: 2, land: 'meadow', opts: { arch: [-29, 21] }, *run(d) {
    const G = d.G;
    G.reach = [2, 2];
    yield 1.6;
    d.say('You are a cross-section now, and so is everything else. Go where you like.', 5);
    d.hint('W A S D to fly. You find your own targets, or aim with the mouse. Space rolls you clear.', 'Your left thumb flies you anywhere. You find your own targets. Tap to roll clear.');
    yield 1.4;
    d.around('glome', 6, { r: 24, hp: 3, v: 5.5, guns: 3, fire: { kind: 'aim', every: 3.4, first: 2.4 } });
    yield d.thin(1, 11);
    d.say('The hatched shapes are hills. They are walls to you, and they stop a shot.', 5.5);
    d.pack('glome', 8, { r: 26, a: 2.1 }); yield 1.8; d.pack('glome', 8, { r: 26, a: -2.1 });
    yield d.thin(3, 11);
    d.say('One ring, cut, is two discs that move as one. Fly between them.', 5);
    for (let i = 0; i < 3; i++) d.at('ring', { r: 16, a: [-0.8, 0.8, PI][i], delay: i * 0.9 });
    d.at('shard', { r: 22, a: -1.6, delay: 2.4 }); d.at('shard', { r: 22, a: 1.6, delay: 3.4 });
    yield d.thin(1, 15);
    d.flock('glome', 18, { guns: 5 });
    yield d.thin(5, 11);
    d.say('Keep moving.', 3);
    yield* d.crowd(15, { n: 6, shards: 1 });
    d.at('urchin', { r: 21, a: -1.1, fire: { kind: 'burst', n: 24, every: 2.6, first: 1.6, sp: 10 } });
    d.at('urchin', { r: 21, a: 2.0, fire: { kind: 'burst', n: 24, every: 2.6, first: 2.9, sp: 10 } });
    yield 2.4; d.worm(15, { r: 30, a: 0.4 });
    yield d.clear(18);
    // the lesson of the game: closed here is open one dimension up
    const keep = d.at('keep', { r: 15, a: 0, hp: 7, fire: { kind: 'fan', n: 7, every: 2.5, first: 2.8, sp: 11 } });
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

  { no: 'III', name: 'Spaceland', dim: 3, land: 'meadow', opts: { arch: [-29, 21] }, *run(d) {
    const G = d.G;
    G.reach = [2, 3];
    yield 1;
    d.say('The page was a sheet lying in this. What was a wall is something to fly over.', 6);
    d.hint('You find your own height. Space takes you up and over.', 'You find your own height. Tap to go up and over.');
    yield 1.4;
    d.around('glome', 9, { r: 27, arc: 4.4, h: 9, guns: 3, fire: { kind: 'aim', every: 3.2, first: 2.2 } });
    yield d.thin(2, 10);
    d.pack('glome', 9, { r: 28, a: 1.7, h: 8 }); yield 1.6; d.pack('glome', 9, { r: 28, a: -1.7, h: 11 });
    yield d.thin(3, 11);
    d.flock('glome', 24, { h: 9.5, guns: 6 });
    yield d.thin(6, 13);
    d.say('Thread them.', 3);
    for (let i = 0; i < 4; i++) d.at('ring', { r: 17, a: [-0.7, 0.6, 2.2, -2.3][i], h: [8, 10, 8, 11][i], delay: i * 0.6 });
    yield 3;
    for (let i = 0; i < 4; i++) d.at('shard', { r: 23, a: [-1.2, 1.2, 2.8, -2.4][i], h: [10, 11, 13, 7][i], delay: i * 0.6 });
    yield d.thin(2, 13);
    // folding down is an attack
    G.reach = [1, 3]; G.freeTension = true;
    d.around('glome', 16, { r: 22, h: 8, hp: 9, v: 3.6, gap: 0.08 });
    yield 2;
    d.say('They are on every side of you. On a line there are only two sides.', 5.5);
    d.hint('Press 1 and shut the world to a line. They fall into it, and one shot goes through them all. Then 3.', 'Flick down twice on the right, to 1. They fall into line, and one shot goes through them all. Then back up.', 14);
    yield d.any(d.clear(26), wait(26));
    d.unhint();
    if (G.pull < -0.2) G.pull = 0;
    G.freeTension = false;
    yield 1.4;
    d.say('Again, and this time it costs you. Every one you break winds the spring back up.', 6);
    yield* d.crowd(20, { n: 7 });
    // folding down is a shelter
    d.at('urchin', { r: 20, a: -0.8, h: 11, fire: { kind: 'burst', n: 46, every: 2, first: 1.8, sp: 11 } });
    d.at('urchin', { r: 22, a: 1.1, h: 7, fire: { kind: 'burst', n: 46, every: 2, first: 2.7, sp: 11 } });
    yield 2.6;
    d.say('Too much to read? Only what crosses your page can touch you.', 5.5);
    d.hint('Press 2 to go flat for a moment. The red mark is you, the grey one is the tide.', 'Flick down to 2 for a moment. The red mark is you, the grey one is the tide.', 9);
    d.flock('glome', 14, { h: 9 });
    yield d.clear(19);
    // closed in space, open beside it
    const sh = d.at('shell', { r: 17, a: 0, h: 9, hp: 8, fire: { kind: 'cone', n: 7, every: 2.5, first: 2.8, sp: 12 } });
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

  { no: 'IV', name: 'Hyperland', dim: 4, land: 'forest', *run(d) {
    const G = d.G;
    G.reach = [1, 4];
    yield 0.8;
    d.say('One more way to move. To your left is the valley\u2019s winter, to your right its autumn.', 6.5);
    d.hint('Q and E slide you along w.', 'Drag sideways on the right to slide along w.');
    yield 1.8;
    for (const [w, a] of [[3.2, 0.5], [-3.2, -0.5], [3.2, PI]]) { d.pack('glome', 7, { r: 26, a, h: 9, w, guns: 3, fire: { kind: 'aim', every: 3.6, first: 3 } }); yield 2.8; }
    d.say('A wash is a body beside you along w. Slide until it is solid.', 5);
    yield d.thin(4, 13);
    d.flock('glome', 24, { h: 9.5, aw: 4, guns: 6 });
    yield d.thin(5, 13);
    d.worm(18, { r: 30, a: 1.2, h: 9, wr: 3 });
    yield d.thin(4, 12);
    for (let i = 0; i < 4; i++) d.at('shard', { r: 23, a: [0, 1.7, -1.7, PI][i], h: [12, 7, 8, 12][i], w: [0, 2.4, -2.4, 0][i], delay: i * 0.8 });
    yield 2.6; d.pack('glome', 9, { r: 27, a: 2.4, h: 8 });
    yield d.thin(3, 13);
    yield* d.crowd(20, { n: 7, w: 2.6, hp: 2.4 });
    d.at('shell', { r: 18, a: -0.6, h: 9, fire: { kind: 'cone', n: 7, every: 2.9, first: 2.2, sp: 12 } });
    d.at('shell', { r: 20, a: 0.8, h: 11, delay: 1.2, fire: { kind: 'cone', n: 7, every: 2.9, first: 3.2, sp: 12 } });
    yield 4;
    d.around('glome', 10, { r: 27, h: 9, guns: 4, fire: { kind: 'aim', every: 3.4, first: 2.6 } });
    yield d.clear(26);
  } },

  { no: 'V', name: 'The Edge', dim: 3, land: 'pinewood', season: 5, *run(d) {
    const G = d.G;
    G.reach = [2, 3];
    G.ride(2.5);
    yield 3.2;
    d.say('Two and a half dimensions. The page has risen like water, and you have only so much thickness above it.', 7);
    yield 1.4;
    d.around('glome', 9, { r: 25, arc: 4, h: 7, guns: 3, fire: { kind: 'aim', every: 2.9, first: 2 } });
    yield d.thin(2, 11);
    d.pack('glome', 8, { r: 27, a: 1.6, h: 7 }); yield 1.4; d.pack('glome', 8, { r: 27, a: -1.9, h: 7 });
    yield d.thin(4, 10);
    for (const [r, a, w] of [[16, -0.9, 0], [18, 0.7, 0.8], [17, 2.6, 1.6]]) d.at('keep', { r, a, h: 6.5, delay: w, fire: { kind: 'fan', n: 6, every: 2.7, first: 2.2 + w * 0.5, sp: 12 } });
    yield 3; d.flock('glome', 18, { h: 8, ah: 2.2, guns: 7 });
    yield d.thin(2, 21);
    yield* d.crowd(18, { n: 7, hp: 2.8 });
    const sp = d.at('sponge', { r: 15, a: 0, h: 7.5, hp: 42, fire: { kind: 'fan', n: 9, every: 2.5, first: 3.2, sp: 11.5, gap: 0.19 } });
    d.mark(SPONGE_D);
    yield 2.6;
    d.say('A sponge with holes in its holes. It is more than a surface and less than a solid: its dimension is 2.73.', 7);
    G.freeTension = true;
    d.hint('Scroll the dial until the red mark sits on 2.73. Only then can you touch it.', 'Drag slowly on the right until the red mark sits on 2.73. Only then can you touch it.', 30);
    yield d.any(() => sp.dead, wait(45));
    d.mark(0); d.unhint();
    if (!sp.dead) sp.mind = hover({ stay: 0.01 });
    G.freeTension = false;
    yield 1.2;
    G.foldTo(3, 4);
    yield 3.5;
  } },

  { no: 'VI', name: 'Tides', dim: 3, land: 'stacks', opts: { crater: [19, 17] }, season: -5, *run(d) {
    const G = d.G;
    G.reach = [1, 4];
    G.tideBetween(2, 3, 19);
    yield 1.6;
    d.say('Now the dimension will not hold still. It ebbs to the page and floods back.', 6);
    yield 1.2;
    d.around('glome', 10, { r: 26, h: 8, guns: 3, fire: { kind: 'aim', every: 2.8, first: 2 } });
    yield d.thin(2, 11);
    for (const [r, a, w] of [[16, -0.8, 0], [18, 1.0, 0.6], [18, 2.9, 1.2]]) d.at('keep', { r, a, h: 7, delay: w, fire: { kind: 'fan', n: 7, every: 2.6, first: 2.2 + w, sp: 12.5 } });
    yield 3;
    d.say('Closed at low water, open at high. Or pull it open yourself.', 5);
    d.flock('glome', 20, { h: 9, guns: 6 });
    yield d.thin(2, 23);
    d.worm(20, { r: 30, a: -1.4, h: 8.5, v: 11 });
    yield 2.4;
    for (let i = 0; i < 6; i++) d.at('shard', { r: 23, a: (i / 6) * TAU, h: 9 + (i % 3) * 2, delay: i * 0.6 });
    yield d.thin(3, 14);
    yield* d.crowd(24, { n: 8, hp: 3, shards: 3 });
    d.around('glome', 16, { r: 24, h: 8, hp: 11, v: 4 });
    d.at('urchin', { r: 21, a: 0.6, h: 10, fire: { kind: 'burst', n: 36, every: 2.5, first: 2, sp: 11.5 } });
    yield d.thin(1, 17);
    d.at('shell', { r: 17, a: 0, h: 9, hp: 12, fire: { kind: 'cone', n: 9, every: 2.6, first: 2.2, sp: 13 } });
    d.at('urchin', { r: 21, a: -1.7, h: 9, fire: { kind: 'burst', n: 36, every: 2.6, first: 2.5, sp: 11.5 } });
    d.at('urchin', { r: 21, a: 1.7, h: 9, fire: { kind: 'burst', n: 36, every: 2.6, first: 3.8, sp: 11.5 } });
    yield 5; d.pack('glome', 9, { r: 27, a: PI, h: 8 });
    yield d.clear(24);
    G.foldTo(3, 3);
    yield 2.5;
  } },

  { no: 'VII', name: 'The Eye', dim: 3, land: 'forest', opts: { no: 1 }, season: 2, eye: true, *run(d) {
    const G = d.G;
    G.reach = [2, 4];
    yield 2.2;
    d.say('See as an inhabitant sees. In space, that is a picture.', 5.5);
    d.hint('You turn toward whatever is nearest. V steps outside again whenever you like.', 'You turn toward whatever is nearest. The eye button steps outside again whenever you like.');
    d.around('glome', 6, { r: 28, arc: 1.6, h: 8, v: 5.5, guns: 3, fire: { kind: 'aim', every: 3.6, first: 3 } });
    yield d.thin(1, 12);
    for (let i = 0; i < 4; i++) d.at('ring', { r: 20 + i * 3, a: [0, -0.5, 0.5, 0][i], h: [8, 10, 7, 11][i], delay: i * 0.8 });
    yield 4; d.pack('glome', 7, { r: 28, a: 1.2, h: 8, v: 6 });
    yield d.thin(3, 13);
    d.flock('glome', 18, { h: 9, rad: 15, guns: 7 });
    yield d.thin(5, 13);
    yield* d.crowd(14, { n: 5, hp: 2.4, v: 6.5, shards: 1, every: 3 });
    G.tideBetween(2, 3, 26);
    d.say('And on a page it is one line. Watch the picture close.', 6);
    yield 3;
    d.around('glome', 6, { r: 25, arc: 1.4, h: 8, v: 5, guns: 3, fire: { kind: 'aim', every: 3.6, first: 3 } });
    yield d.thin(1, 14);
    d.at('urchin', { r: 21, a: 0, h: 8, fire: { kind: 'burst', n: 24, every: 2.9, first: 2, sp: 9.5 } });
    yield 2.6; d.pack('glome', 7, { r: 27, a: -1, h: 8, v: 6 });
    yield d.thin(2, 14);
    d.at('keep', { r: 17, a: -0.4, h: 7, fire: { kind: 'fan', n: 5, every: 2.9, first: 2.2, sp: 11 } }); d.at('keep', { r: 19, a: 0.4, h: 7, delay: 0.8, fire: { kind: 'fan', n: 5, every: 2.9, first: 3.2, sp: 11 } });
    yield d.clear(22);
    G.foldTo(3, 3);
    yield 2.4;
  } },

  { no: 'VIII', name: 'The Bulge', dim: 3, land: 'open', boss: true, *run(d) {
    const G = d.G;
    G.reach = [1, 4];
    yield 1.6;
    d.say('Something has been pushing into this valley from outside it. It has folds of its own.', 6.5);
    const m = d.boss = G.spawn('mantle', { wave: false, at: d.spot(40, 0), h: 40, R: 10.5, enter: 0.01, Rw: 2.7, mind: (f, G2, dt, ux, uy, x) => {
      const e = smooth(0, 6, f.t), r = clamp((x - 20) * 0.35, -2.4, lerp(7, 3.4, e));
      f.u[0] = ux * r - uy * 1.6; f.u[1] = uy * r + ux * 1.6; f.k = 1.2; f.hh = lerp(40, 14.5, e) + 2 * Math.sin(f.t * 0.61);
      // it follows you through w, but slowly, and it tires
      f.ww += clamp(G2.P.p[3] - f.ww, -1, 1) * 0.42 * clamp(1 - (f.t - 30) / 20, 0, 1) * dt;
      return false;
    } });
    m.ww = G.P.p[3];
    const heart = (x, y, h, hp) => G.spawn('heart', { hp, R: 2.4, inside: m, off: [x, y, h], at: m.g, enter: 0.01 });
    const one = heart(-3.6, -2.0, 0.4, 56), two = heart(3.6, -1.4, 0.2, 56);
    d.hearts = [one, two];
    yield 6;
    d.say('Closed on every side, like a shell. You know the way in.', 5);
    G.tideBetween(3, 4, 24);
    d.hint('At 4, slide until the folds thin out. It will follow you.', 'At 4, drag sideways on the right until the folds thin out. It will follow you.', 10);
    let k = 0;
    while (!one.dead || !two.dead) {
      yield d.any(() => one.dead && two.dead, wait(3.2));
      if (one.dead && two.dead) break;
      G.volley(m, k % 3 === 2 ? { kind: 'burst', n: 50, sp: 12 } : { kind: 'cone', n: 9, sp: 13.5, gap: 0.26 });
      if (k % 4 === 1) { d.at('shard', { r: 23, a: -1.3, h: 12 }); d.at('shard', { r: 23, a: 1.3, h: 12, delay: 0.6 }); }
      if (k % 2 === 1) d.pack('glome', 6, { r: 27, a: k % 4 > 1 ? 2.2 : -2.2, h: 9 });
      // it cannot keep this up: after a while the hearts begin to fail by themselves
      if (k === 21) d.say('It is tiring.', 4); if (k > 20) for (const f of [one, two]) if (!f.dead) { f.hp -= 6; f.flash = 1; if (f.hp <= 0) G.kill(f, f.p); }
      k++;
    }
    d.unhint();
    d.say('Two hearts out. It carries the others in cups, and it is dragging the dimension with it.', 6);
    G.ev('roar', { p: m.p.slice() });
    G.tideBetween(2, 3, 17);
    const cup = (s) => G.spawn('keep', { hp: 40, R: 3, fixed: true, at: m.g, h: 8, mind: (f, G2) => { const g = f.t * 0.5 + s, r = lerp(5, 15.5, smooth(0, 3, f.t)); f.g[0] = m.g[0] + r * Math.sin(g); f.g[1] = m.g[1] + r * Math.cos(g); f.hh = 8 + 1.5 * Math.sin(g * 2); return false; }, fire: { kind: 'fan', n: 7, every: 3, first: 2.6 + s * 0.4, sp: 12.5, gap: 0.16 } });
    const c1 = cup(0), c2 = cup(PI);
    d.hearts = [c1, c2];
    k = 0;
    while (!c1.dead || !c2.dead) {
      yield d.any(() => c1.dead && c2.dead, wait(3.7));
      if (c1.dead && c2.dead) break;
      if (k % 2) G.volley(m, { kind: 'burst', n: 42, sp: 11.5 }); else d.pack('glome', 5, { r: 26, a: k % 4 ? 1.9 : -1.9, h: 8 });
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
    yield () => G.vd < 1.5;
    const last = [];
    for (let i = 0; i < 8; i++) last.push(d.at('glome', { r: 20 + (i >> 1) * 4.5, a: i % 2 ? PI : 0, hp: 54, hid: 0, R: 1.7, v: 3.2, weave: 0, delay: i * 0.12 }));
    d.hearts = last;
    last[7].T = { ...last[7].T, label: 'the last of it' };
    yield () => last.every((f) => f.dead);
    d.hearts = null;
  } },
];

export const PART2 = PLATES.length;
PLATES.push(...OTHER);

// what each kind does if it is not told otherwise
const NATURE = {
  glome: (o) => chase(o), bead: (o) => chase(o), shard: () => dart(), ring: () => hover({ d: 11, v: 3.4, turn: 2.4 }), urchin: (o) => hover({ d: 16, v: 3.6, turn: 2, ...o }),
  keep: (o) => post(o), shell: () => hover({ d: 14, v: 3.6, turn: 1.8 }), sponge: () => hover({ d: 13, v: 3.4, turn: 1.6 }),
};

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
    if (!this.endless) for (; this.i < PLATES.length; this.i++) {
      yield* this.open(PLATES[this.i]);
      const p = PLATES[this.i]; if (p.law ? p.pick : this.i > 0) yield* this.pick();
    }
    if (!this.endless) { yield* this.finale(); }
    for (;;) { yield* this.appendix(); yield* this.pick(); }
  }

  *open(p) {
    const G = this.G;
    this.plate = p;
    if (p.eye) G.eyeTarget = 1; else if (this.wasEye) G.eyeTarget = 0;
    this.wasEye = !!p.eye;
    G.brisk = p.law ? 1.7 : 1; if (this.i >= PART2) G.span = p.span || [Math.min(G.span[0], 1), Math.max(4, G.span[1])];
    yield* this.valley(p.land, p.opts, p.season || 0, p);
    if (p.law) { G.law = p.law(G, this); G.pace = 1; }
    if (Math.abs(G.tide - p.dim) > 0.02 || G.motion) { G.motion = null; G.foldTo(p.dim, p.law ? 0.7 + 0.8 * Math.abs(p.dim - G.tide) : G.vd < 1.5 && p.dim > 2 ? 3 + 1.6 * (p.dim - 1) : 0); G.reach = [Math.min(p.dim, G.dim), Math.max(p.dim, G.dim)]; const there = () => !G.motion && Math.abs(G.vd - p.dim) < 0.1; if (!p.law && this.i > 1 && p.dim > 1) { yield this.any(there, () => G.vd > 1.35); this.around('glome', 5 + this.i, { r: 24, h: 8, v: 6.5 }); yield this.any(there, () => G.vd > 2.2); this.around('glome', 5 + this.i, { r: 25, h: 9, v: 6.5, a: 1 }); } yield there; }
    this.hits0 = G.hits;
    yield* p.run(this);
    this.lawless();
    if (G.P.hp < G.P.hpMax) { G.P.hp = p.gentle ? G.P.hpMax : G.P.hp + 1; G.ev('mend'); }
    if (G.hits === this.hits0) { G.score += 500; G.ev('clean', { pts: 500 }); }
    if (!p.law) yield 1.2;
  }
  lawless() { const G = this.G; if (G.law && G.law.end) G.law.end(G); G.law = null; G.teach = null; G.pace = 1; G.mute = false; G.tilt = [0, 0]; }

  // Between plates the world shuts to a line, and opens again somewhere else: on a line, one
  // valley looks much like another.
  *valley(name, opts = {}, season = 0, p = null) {
    const G = this.G, key = name + JSON.stringify(opts), here = this.here || G.land.name + JSON.stringify(this.first || opts);
    const title = () => { if (p) { G.marks.push({ y: G.real, k: 'plate', no: p.no, name: p.name }); this.ui.plate(p, this.endless || this.won ? -1 : this.i); } };
    if (key === here) { this.here = key; G.season = season; title(); return; }
    G.land.plan(name, opts);
    G.foes = G.foes.filter((f) => f.leaving); G.motion = null; G.reach = [1, Math.max(1, G.dim)]; G.pull = 0;
    if (G.tide > 1.02 || G.tide < 0.98) G.foldTo(1, p && p.law ? 0.6 + 0.7 * Math.abs(G.tide - 1) : 2.2 + 1.3 * (G.tide - 1));
    yield () => G.vd < 1.012 && G.vd > 0.988 && G.land.ready;
    G.land.swap(); this.here = key; G.season = season;
    G.foes = []; G.bolts = []; G.shots = []; const P = G.P; P.p[0] = P.p[1] = 0; P.p[3] = season; P.v = [0, 0, 0, 0]; P.lane = P.laneT = 0; G.face(0); G.ev('cut');
    title();
    // the shooting does not stop for the turning of a page
    if (!(p && p.law) && !this.endless && this.i > 0) for (const [r, a] of [[19, 0], [21, PI], [25, 0], [27, PI], [31, 0], [33, PI]]) this.at('glome', { r, a, h: 8, delay: 0.25 });
    yield p && p.law ? 0.35 : 1.5;
  }

  // Three instruments hang about you. You take one by flying into it.
  *pick() {
    const G = this.G, pool = TOOLS.filter((t) => (this.tools[t.id] || 0) < t.max), out = [];
    while (out.length < 3 && pool.length) out.push(pool.splice((G.rand() * pool.length) | 0, 1)[0]);
    if (!out.length) return;
    if (G.vd < 1.9 || G.tide < 1.9) { G.motion = null; G.foldTo(3, 4); G.reach = [Math.min(2, G.reach[0]), Math.max(3, G.reach[1])]; yield () => G.vd > 1.9; }
    let got = null;
    this.dismiss();
    const as = out.length === 3 ? [-0.6, 0, 0.6] : out.length === 2 ? [-0.36, 0.36] : [0], turn = this.room(13.5, as);
    const gates = out.map((tool, i) => {
      const f = G.spawn('gate', { wave: false, at: this.polar(13.5, turn + as[i]), h: 8, delay: i * 0.12, mind: hang({ h: 8 }) });
      f.tool = tool; f.pass = () => { got ||= f; };
      return f;
    });
    this.ui.offer(gates);
    yield d_any(() => got, wait(40));
    this.ui.offer(null);
    got ||= gates[1] || gates[0];
    for (const f of gates) if (f !== got) f.leaving = true;
    got.dead = true;
    const t = got.tool;
    this.tools[t.id] = (this.tools[t.id] || 0) + 1;
    t.on(G.mods, G);
    G.ev('tool', { tool: t, p: got.p.slice(), f: got });
    this.say(t.name + '. ' + t.text, 4);
    yield 1.6;
  }

  *finale() {
    const G = this.G;
    this.won = true;
    if (G.vd > 0.04) { G.reach = [0, Math.max(1, G.dim)]; G.foldTo(0, 1.4 * G.vd); yield () => G.vd < 0.03; }
    G.ev('point'); this.say('A point has no dimension, and everything is in it.', 5); yield 3;
    G.reach = [0, 4]; G.season = 0;
    G.foldTo(4, 11);
    yield 10;
    this.ui.fin();
    yield 2;
  }

  // Afterwards, for as long as you like.
  *appendix() {
    const G = this.G, n = ++this.round, r = () => G.rand(), roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][n - 1] || String(n);
    const land = ['meadow', 'forest', 'stacks', 'pinewood'][(r() * 4) | 0];
    this.plate = { no: 'Appendix ' + roman, name: ['Folds', 'Edges', 'Tides', 'Everything'][n % 4], dim: 3 };
    yield* this.valley(land, { no: 10 + n, ...(r() < 0.35 ? { crater: [18, 18] } : r() < 0.5 ? { arch: [-28, 18] } : {}) }, [0, 5, -5, 3][(r() * 4) | 0], this.plate);
    G.reach = [1, 4];
    const lo = 1 + ((r() * 3) | 0), hot = 1 + n * 0.12;
    if (G.tide < 1.5) { G.foldTo(3, 5.5); yield () => !G.motion; }
    if (n % 4 === 1) G.tideBetween(2, 3, 20); else if (n % 4 === 2) G.ride(2.5); else if (n % 4 === 3) G.tideBetween(lo, lo + 1, 18); else G.tideBetween(1, 4, 50);
    yield 1.5;
    const f = (o) => ({ ...o, every: o.every / hot, sp: (o.sp || 12) * Math.min(1.35, hot), first: 1.5 + r() * 2 }), a = () => r() * TAU;
    const acts = [
      () => this.around('glome', 10, { r: 26, guns: 3, fire: f({ kind: 'aim', every: 2.8 }) }),
      () => { this.pack('glome', 9, { r: 27, a: a(), h: 8 }); this.pack('glome', 9, { r: 27, a: a(), h: 11 }); },
      () => this.flock('glome', 24, { h: 9, aw: 2, guns: 5 }),
      () => this.worm(18, { r: 30, a: a(), h: 9, wr: 2, v: 10 * Math.min(1.3, hot) }),
      () => this.around('glome', 16, { r: 23, h: 8, hp: 9 * hot, v: 4.2 }),
      () => { for (let i = 0; i < 5; i++) this.at('shard', { r: 23, a: a(), h: 7 + r() * 6, delay: i * 0.5 }); },
      () => { const b = a(); for (const x of [-0.8, 0.8]) this.at('keep', { r: 17, a: b + x, h: 7, hp: 8 * hot, fire: f({ kind: 'fan', n: 5, every: 2.7 }) }); },
      () => { const b = a(); for (const x of [-0.7, 0.7]) this.at('shell', { r: 18, a: b + x, h: 9, hp: 8 * hot, fire: f({ kind: 'cone', n: 7, every: 2.9 }) }); },
      () => { const b = a(); for (const x of [-1, 1]) this.at('urchin', { r: 21, a: b + x, h: 8, fire: f({ kind: 'burst', n: 30, every: 2.7, sp: 11 }) }); },
      () => { for (let i = 0; i < 3; i++) this.at('ring', { r: 17, a: a(), h: 7 + r() * 4, delay: i * 0.5 }); },
    ];
    const big = 2 + ((r() * 3) | 0);
    for (let i = 0, last = -1; i < 5 + Math.min(4, n); i++) {
      let k; do k = (r() * acts.length) | 0; while (k === last); last = k;
      acts[k]();
      yield 2.6;
      if (r() < 0.35 + n * 0.05) { let j; do j = (r() * acts.length) | 0; while (j === k); acts[j](); }
      yield this.clear(18);
      if (i === big) yield* this.crowd(18 + n * 2, { n: 7 + Math.min(5, n), hp: 2 + 0.5 * n, w: r() < 0.4 ? 2.4 : 0 });
    }
    if (G.P.hp < G.P.hpMax) { G.P.hp++; G.ev('mend'); }
  }

  // ---------------------------------------------------------------- words
  say(text, secs = 5) { this.ui.say(text, secs); }
  hint(keys, touch, secs = 8) { this.ui.hint(keys, touch, secs); }
  unhint() { this.ui.hint('', '', 0); }
  unsay() { if (this.ui.hush) this.ui.hush('say'); }
  mark(d) { this.ui.mark(d); }

  // ---------------------------------------------------------------- the clock of the music
  // Until the n-th bar line from here. Part II is counted in bars: something arrives on every one, whether or not you are done with the last.
  bars(n = 1) { const G = this.G; let to = null; return () => { const b = G.bar; if (to === null || b > to + 3 || b < to - n - 2) to = Math.floor(b + 0.35) + n; return b >= to; }; }

  beats(n = 1) { const G = this.G; let to = null; return () => { const b = G.bar * 4; if (to === null || b > to + 8 || b < to - n - 8) to = Math.floor(b + 0.35) + n; return b >= to; }; }
  // A line is scored like a drum part, one sign to the beat: u from above and d from below, a capital for a long one, and ! or ? for
  // one that throws itself at you.
  one(c, o = {}) {
    const G = this.G, big = c === 'U' || c === 'D', dart = '!?'.includes(c), room = (k) => (G.law && G.law.room ? G.law.room(G, k) : 99); let up = 'uU!'.includes(c); if (room(up) < 7) up = !up; if (room(up) < 7) return null; const at = this.polar(Math.min(o.r || 21.5, room(up)), up ? 0 : PI);
    return G.spawn(dart ? 'shard' : 'glome', { at, h: G.P.p[2], enter: 0.12, hid: 0, R: o.R || (big ? 2.5 : dart ? 1.5 : 1.25), hp: o.hp || (big ? 42 : dart ? 10 : 12), mind: o.mind || (dart ? lunge(o) : march({ step: o.step || (big ? 2.4 : 3.4), stop: o.stop })) });
  }
  mend(n) { const P = this.G.P; if (P.alive && P.hp < P.hpMax) { P.hp = Math.min(P.hpMax, P.hp + n); this.G.ev('mend', { p: P.p.slice(), patch: true }); } }
  *score(text, o) { for (const c of text) { if (c !== '.') this.one(c, o); yield this.beats(1); } }

  // ---------------------------------------------------------------- waiting
  clear(max = 20) { return (dt) => (max -= dt) <= 0 || !this.G.foes.some((f) => f.wave && !f.dead); }
  thin(k, max = 20) { return (dt) => (max -= dt) <= 0 || this.G.foes.reduce((n, f) => n + (f.wave && !f.dead), 0) <= k; }
  any(...c) { return d_any(...c); }

  // whoever is left loses interest
  dismiss() { for (const f of this.G.foes) if (f.wave && !f.dead) { f.fixed = false; f.mind = (q, G, dt, ux, uy) => away(q, ux, uy); f.warn = f.charge = 0; } this.G.bolts.forEach((b) => { b.life = Math.min(b.life, 0.6); }); }

  // ---------------------------------------------------------------- places
  polar(r, a) { const G = this.G, P = G.P.p, c = Math.cos(a) * r, s = Math.sin(a) * r; return [P[0] + G.F[0] * c + G.R[0] * s, P[1] + G.F[1] * c + G.R[1] * s]; }
  ok(q, lim = RIM - 2) { return Math.hypot(q[0], q[1]) < lim && this.G.land.ground(q[0], q[1], this.G.P.p[3]) < this.G.level - 0.7; }
  // as near as can be to where it was asked for: inside the valley, and not inside a hill
  spot(r, a = 0) {
    if (this.G.a[1] < 0.3) return this.polar(r, Math.cos(a) >= 0 ? 0 : PI);
    for (let i = 0; i < 22; i++) { const q = this.polar(r * (1 - 0.018 * i), a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.3); if (this.ok(q)) return q; }
    const P = this.G.P.p; return [-P[0] * 0.4, -P[1] * 0.4];
  }
  // the turn that finds the most room for a set of places
  room(r, as) {
    let best = 0, bs = -1e9;
    for (const t of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, PI]) { const s = as.reduce((n, a) => n + (this.ok(this.polar(r, t + a), RIM - 4) ? 3 : 0), 0) - Math.abs(t); if (s > bs) { bs = s; best = t; } }
    return best;
  }

  // Wave on wave from every side, faster than you can shoot them. This is what the dial is for.
  *crowd(secs, o = {}) {
    const G = this.G, every = o.every || 2.5; let k = 0, a = G.rand() * TAU;
    for (let t = 0; t < secs; t += every, k++) {
      if (G.foes.length < (o.most || 46)) {
        a += 1.9 + G.rand() * 1.4;                                                   // never twice from the same side
        if (k % 4 === 3 && o.shards !== 0) for (let i = 0; i < (o.shards || 2); i++) this.at('shard', { r: 22, a: a + i * 2.2, h: 7 + 5 * G.rand(), delay: i * 0.5 });
        this.pack('glome', (o.n || 7) + (k >> 1), { r: 26, a, h: 7 + 4 * G.rand(), w: o.w ? (k % 2 ? o.w : -o.w) : 0, hp: o.hp || 2, v: (o.v || 7.5) + 0.12 * k, guns: o.guns || 5, fire: { kind: 'aim', every: 3.8, first: 2.4, sp: 12.5 } });
      }
      yield every;
    }
    yield this.thin(3, 14);
  }

  // ---------------------------------------------------------------- bodies
  at(type, o = {}) { return this.G.spawn(type, { at: o.at || this.spot(o.r || 22, o.a || 0), h: o.h, w: o.w, delay: o.delay, fire: o.fire, hp: o.hp, R: o.R, hid: o.hid, onKill: o.onKill, fixed: type === 'keep', mind: o.mind || NATURE[type](o) }); }
  gun(o, i) { return o.fire && i % (o.guns || 1) === 0 ? { ...o.fire, first: (o.fire.first || 2) + i * 0.31 } : null; }
  // from every side, or from along an arc
  // citizens: a figure of n sides
  figure(n, o = {}) { const s = o.speed || (n < 4 ? 8 : 6), f = this.G.spawn('cube', { at: o.at || this.spot(o.r || 24, o.a || 0), h: o.h ?? 8, delay: o.delay, fire: o.fire, hp: o.hp || (n < 4 ? 1.6 : n < 5 ? 3 : n < 24 ? 5.5 : 34), R: o.R || 1.45, n, mind: o.mind || (n < 5 ? chase({ v: s, weave: n < 4 ? 0.9 : 0.4 }) : hover({ d: n < 24 ? 13 : 15, v: 5, turn: 2.6 })) }); return f; }
  // the same people flat, as the page knows them
  folk(n, m, o = {}) { const arc = o.arc ?? 1.2, L = this.G.law; for (let i = 0; i < m; i++) this.G.spawn('poly', { at: this.spot((o.r || 24) + (i % 2) * 2, (o.a || 0) + arc * ((i + 0.5) / m - 0.5)), h: this.G.level, n, R: o.R || 0.95 + 0.09 * Math.min(n, 12), hp: o.hp || 0.7 + 0.45 * n, delay: (o.delay || 0) + i * 0.06, fire: this.gun(o, i), mind: o.mind || (L && L.folk ? L.folk(o) : chase({ v: o.v || 7.5 })) }); }
  rank(n, m, o = {}) { const arc = o.arc ?? 1.1; for (let i = 0; i < m; i++) this.figure(n, { ...o, a: (o.a || 0) + arc * ((i + 0.5) / m - 0.5), r: (o.r || 25) + (i % 2) * 2.2, delay: (o.delay || 0) + i * (o.gap ?? 0.06), fire: this.gun(o, i) }); }
  around(type, n, o = {}) { const arc = o.arc ?? TAU; for (let i = 0; i < n; i++) this.at(type, { ...o, a: (o.a || 0) + arc * ((i + 0.5) / n - 0.5), r: (o.r || 24) * (0.94 + 0.12 * this.G.rand()), h: (o.h ?? 8) + 1.6 * (this.G.rand() - 0.5), delay: (o.delay || 0) + i * (o.gap ?? 0.12), fire: this.gun(o, i) }); }
  // a crowd from one side
  pack(type, n, o = {}) {
    const c = this.spot(o.r || 26, o.a || 0), G = this.G;
    for (let i = 0; i < n; i++) { const g = i * 2.4, q = 1.9 * Math.sqrt(i), at = [c[0] + q * Math.cos(g), c[1] + q * Math.sin(g)]; this.at(type, { v: 8, ...o, at, h: (o.h ?? 8) + 1.8 * (G.rand() - 0.5), delay: (o.delay || 0) + i * 0.09, fire: this.gun(o, i) }); }
  }
  flock(type, n, o = {}) { const S = {}; for (let k = 0; k < n; k++) { const f = this.G.spawn(type, { R: 0.95, hp: 1, delay: k * 0.05, at: this.spot(26, (k / n) * TAU), h: o.h ?? 8, mind: swirl(S, k, o), fire: o.guns && k % o.guns === 2 ? { kind: 'aim', every: 5, first: 2.5 + (k % 5) * 0.8, sp: 13 } : null }); f.loose = true; } }
  worm(n, o = {}) { const at = this.spot(o.r || 30, o.a || 0), W = { x: at[0], y: at[1] }; for (let k = 0; k < n; k++) { const f = this.G.spawn('bead', { at, delay: k * 0.03, fixed: true, h: o.h ?? 8, R: k ? 0 : 1.35, hp: k ? 2 : 6, mind: worm(W, k, o) }); f.loose = true; } }
}
const d_any = (...c) => (dt) => c.some((f) => f(dt));
