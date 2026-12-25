// Part II, Other Worlds. Every plate is counted in bars of the music and makes the same three moves: a law that binds you,
// a pull up and out of it, and the same world again, which you cannot see the old way.
import { clamp, lerp, smooth, TAU } from './core.js';
import { chase, hover, post, dart } from './minds.js';
import { Ranks, Families } from './laws.js';

const PI = Math.PI;

export const OTHER = [
  { no: 'XI', name: 'The Ranks', dim: 2, land: 'lawn', law: (G) => new Ranks(G), *run(d) {
    const G = d.G, L = G.law;
    G.reach = [2, 2];
    d.say('Here you are worth as many sides as you have. You have three.', 4.5);
    d.rank(3, 8, { a: 0.5 }); yield d.bars(1);
    d.rank(3, 8, { a: 2.6 }); yield d.bars(1);
    d.say('You can only hurt your equals.', 4);
    d.hint('Space rolls you over: three sides, four, six.', 'Tap to roll over: three sides, four, six.', 9);
    d.rank(4, 6, { a: -1.2, fire: { kind: 'aim', beats: 4, sp: 12 }, guns: 2 }); yield d.bars(2);
    d.rank(3, 9, { a: 0.9 }); yield d.bars(1);
    d.say('Only your betters can hurt you.', 4);
    d.rank(6, 4, { a: 3, fire: { kind: 'fan', n: 5, beats: 4, sp: 12 } }); yield d.bars(2);
    d.rank(3, 9, { a: -0.6 }); yield d.bars(1);
    d.rank(4, 7, { a: 1.9, fire: { kind: 'aim', beats: 4, sp: 12 }, guns: 2 }); yield d.bars(1);
    const c = d.figure(60, { r: 22, a: 0, R: 2.5, fire: { kind: 'burst', n: 22, beats: 4, sp: 10.5 } });
    d.say('And no one is better than a Circle.', 4);
    d.rank(6, 4, { a: -2, fire: { kind: 'fan', n: 5, beats: 4, off: 0.5, sp: 12 } }); yield d.bars(1);
    d.rank(3, 10, { a: 2.2 }); yield d.bars(1);
    // out
    G.reach = [2, 3]; G.foldTo(3, 2.2); d.unhint();
    yield () => G.vd > 2.7;
    L.see(G); d.say('Look at them. They are all the same cube.', 5);
    d.rank(4, 6, { a: 0.2, r: 26 }); yield d.bars(2);
    if (!c.dead) d.say('Even him. He only spins.', 4);
    d.rank(3, 8, { a: PI }); yield d.bars(2);
    // and back
    G.foldTo(2, 2); yield d.bars(1);
    d.say('Now try not to see it.', 5);
    G.reach = [1, 3];
    for (let i = 0; i < 7; i++) { d.rank([3, 4, 6, 3][i % 4], [10, 8, 5, 12][i % 4], { a: i * 2.1, fire: i % 4 === 2 ? { kind: 'fan', n: 5, beats: 4, sp: 12 } : i % 4 === 1 ? { kind: 'aim', beats: 4, sp: 12 } : null, guns: 2 }); yield d.bars(1); }
    yield d.any(d.clear(9), d.bars(3));
  } },

  { no: 'XIII', name: 'Upward, Not Northward', dim: 2, land: 'lawn', opts: { no: 2 }, law: (G) => new Families(G), *run(d) {
    const G = d.G, L = G.law, born = (r, a) => L.found(G, d.spot(r, a));
    G.reach = [2, 2];
    d.say('A great family. Every child has one side more than his father.', 4.5);
    born(15, 0.3); d.folk(3, 8, { a: 2.4 }); yield d.bars(1);
    d.folk(3, 8, { a: -1.6 }); yield d.bars(1);
    d.say('And there are more of them every bar.', 3.5); d.folk(4, 5, { a: 3 }); yield d.bars(3);
    // out of time
    G.reach = [2, 3]; G.foldTo(3, 1.5); yield () => G.vd > 2.6;
    d.say('Upward, not Northward. Down there is a moment ago.', 4); d.hint('Follow the branches down. Cut the oldest one.', 'Follow the branches down. Cut the oldest one.', 6);
    yield d.any(() => L.felled > 0, d.bars(4)); d.unhint();
    if (L.felled) { d.say('There was only ever one of them. He was a triangle.', 4); yield d.bars(1); }
    // and back
    G.foldTo(2, 1.5); born(17, -0.8); d.folk(3, 7, { a: 2 }); yield d.bars(1);
    d.say('Now it is not a crowd. Touch one and you touch his whole family.', 4.5); G.reach = [1, 3];
    for (const [r, a] of [[19, 2.2], [17, 0.6], [18, -1.9], [16, 1.3], [18, PI], [17, -0.5], [18, 1.9]]) { born(r, a); d.folk(3 + (G.rand() * 3 | 0), 5, { a: a + PI }); yield d.bars(1); }
    // the other way up
    d.say('These have never met. In ten seconds they will.', 4.5); d.dismiss();
    L.foretell(G, d.spot(8, 0.4), 10.5); d.folk(4, 6, { a: 2.6 }); yield d.bars(1); d.folk(3, 7, { a: -2 }); yield d.bars(1);
    G.foldTo(3, 1.4); yield () => G.vd > 2.6; const n0 = L.felled;
    d.say('Up there is a moment from now.', 4); yield d.any(() => L.felled > n0, d.bars(3));
    if (L.felled > n0) d.say('It will not happen.', 3);
    G.foldTo(2, 1.5); yield () => G.vd < 2.4;
    for (const [r, a] of [[16, 0], [18, 2.1], [18, -2.1], [16, 1], [17, -1]]) { born(r, a); d.folk(3, 6, { a: a + PI }); yield d.bars(1); }
    yield d.any(() => !L.alive, d.bars(3));
    d.dismiss();
  } },
];
