// Part II, Other Worlds. Every plate is counted in bars of the music and makes the same three moves: a law that binds you,
// a pull up and out of it, and the same world again, which you cannot see the old way.
import { clamp, lerp, smooth, TAU } from './core.js';
import { chase, hover, post, dart } from './minds.js';
import { Ranks, Families, Strangers, Thread, Nought, SOLILOQUY, One, Undone, Cage, Old } from './laws.js';

const PI = Math.PI;

export const OTHER = [
  { no: 'IX', name: 'Pointland', dim: 0, land: 'open', span: [0, 4], law: (G) => new Nought(G), *run(d) {
    const G = d.G, L = G.law, S = SOLILOQUY; G.reach = [0, 0]; if (!d.titled) { d.titled = true; L.title = 3.3; L.t = 0; yield 3; }
    let b = Math.ceil(G.bar + 0.2); const at = (n) => () => G.bar >= n - 0.12, bar = (pat, words) => L.bar(b++, pat, words), b0 = b;
    d.say('There is one place, and everything is in it.', 4.5); d.hint('Space, when it is darkest.', 'Tap, when it is darkest.', 8);
    bar('x...x...'); bar('x...x...'); bar('x.x.x...', S[0]); bar('x.x.x.x.', S[1]); bar('x...o...'); bar('x.o.x.o.'); bar('x.xx..x.', S[2]); bar('x.o.xx.o'); bar('xx.xx.x.', S[3]); L.bar(b, 'x.......');
    yield at(b0 + 2); d.unhint(); d.say('He takes every blow for a thought of his own.', 4.5);
    yield at(b0 + 4); d.say('When it is red, it is you.', 4.5);
    yield at(b0 + 8); d.say('He is perfectly happy.', 3.5);
    yield at(b + 0.12);
    // and out of it: every way there is, one after another
    L.go = true; G.P.dashCd = 0.4; G.reach = [0, 1]; G.ev('unfold', { n: 1 }); G.foldTo(1, 1.5); d.say('A point that moves leaves a line.', 4); G.mute = false;
    for (const [r, a, i] of [[17, 0, 0], [20, PI, 0], [23, 0, 1], [26, PI, 1], [29, 0, 2], [32, PI, 2], [35, 0, 3], [38, PI, 3]]) d.at('glome', { r, a, h: 8, delay: 0.3 + i * 0.1 }); yield d.bars(2);
    d.lawless(); G.reach = [1, 2]; G.ev('unfold', { n: 2 }); G.foldTo(2, 1.5); d.say('A line that moves leaves a page.', 4); d.around('glome', 9, { r: 19, h: 8 }); yield d.bars(1); d.around('glome', 9, { r: 23, h: 8 }); yield d.bars(1);
    G.reach = [1, 3]; G.ev('unfold', { n: 3 }); G.foldTo(3, 1.5); d.say('A page that moves leaves a space.', 4); d.flock('glome', 20, { h: 9 }); yield d.bars(1); d.around('glome', 10, { r: 24, h: 9 }); yield d.bars(1);
    G.reach = [1, 4]; G.ev('unfold', { n: 4 }); G.foldTo(4, 1.6); d.say('And a space that moves\u2014', 3.4); d.around('glome', 10, { r: 20, h: 9, w: 3 }); d.around('glome', 10, { r: 25, h: 9, w: -3 }); yield d.bars(2);
    yield d.any(d.clear(4), d.bars(2));
  } },

  { no: 'X', name: 'The Thread', dim: 1, pick: true, land: 'maze', law: (G) => new Thread(G), *run(d) {
    const G = d.G, L = G.law;
    G.reach = [1, 1];
    d.say('Lineland. Everyone keeps the place he was born in.', 4.5);
    L.queue(G, 17, 14, -1, { v: 8 }); yield d.bars(2);
    L.queue(G, -20, 12, 1, { v: 8 }); d.say('Nobody ever passes anybody.', 3.5); yield d.bars(1);
    L.queue(G, 30, 22, -1, { v: 10 }); d.hint('Space rolls you through one or two of them, never through all.', 'Tap to roll through one or two of them, never through all.', 6); yield d.bars(2);
    L.queue(G, -24, 18, 1, { v: 9 }); yield d.bars(1);
    // out: the line folds up round you, and it was a page all along
    G.reach = [1, 2]; d.unhint(); L.queue(G, 20, 16, -1, { v: 7 }); L.queue(G, -20, 14, 1, { v: 7 }); for (let i = 0; i < 5; i++) L.queue(G, 85 + i * 74, 17, i % 2 ? 1 : -1, { v: 6.5 });
    G.foldTo(2, 3); d.say('But the line is folded.', 4); yield () => G.vd > 1.9;
    L.see(G); d.say('It goes everywhere. The last of them stands next to the first.', 4.5); yield d.bars(2);
    d.hint('Space goes through the hedge.', 'Tap to go through the hedge.', 6); L.queue(G, 34, 18, -1, { v: 9 }); yield d.bars(1);
    L.queue(G, -34, 18, 1, { v: 9 }); yield d.bars(2);
    // and back
    d.unhint(); L.queue(G, 30, 16, -1, { v: 9 }); G.foldTo(1, 2.4); yield d.bars(1);
    d.say('Now you know what is on the other side of the hedge.', 4.5); d.hint('Space steps across the fold.', 'Tap to step across the fold.', 9);
    L.queue(G, 34, 20, -1, { v: 11 }); L.queue(G, -40, 20, 1, { v: 11 }); yield d.bars(2);
    L.queue(G, 30, 22, -1, { v: 12 }); yield d.bars(1); G.reach = [1, 3];
    const k = L.crown(G, 40); d.hearts = [k]; d.hearts.name = 'the King of Lineland'; d.say('The King. He is the longest line there is, and he has never seen his own back.', 5); yield d.bars(1);
    for (let i = 0; i < 8 && !k.dead; i++) { L.queue(G, i % 2 ? 30 : -30, 14, i % 2 ? -1 : 1, { v: 11 }); yield d.any(() => k.dead, d.bars(1)); }
    yield d.any(() => k.dead, d.bars(3)); d.hearts = null; d.unhint(); if (!k.dead) k.gone = true; else d.say('Fool, he had said, Space is Length.', 4);
    for (const Q of L.queues) for (const f of Q.all) if (!f.dead) f.gone = true;
    yield d.bars(1);
  } },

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

  { no: 'XII', name: 'Strangers', dim: 2, pick: true, land: 'lawn', opts: { no: 5 }, law: (G) => new Strangers(G), *run(d) {
    const G = d.G, L = G.law, she = L.bring(G, 1.5, -27, 0.02, 1, { name: 'an elephant', care: 58 }), calf = L.bring(G, 8, -37, 0.02, 0.66, { name: 'and her calf', ph: 0.4, care: 58 });
    G.reach = [2, 2];
    d.say('Strangers have been reported. Four stout ones, and one that will not keep still.', 5);
    d.folk(3, 8, { a: 0.8 }); yield d.bars(1); d.folk(3, 9, { a: -1.9 }); yield d.bars(1);
    d.folk(4, 6, { a: 2.4, guns: 2, fire: { kind: 'aim', beats: 4, sp: 12 } }); yield d.bars(1);
    d.say('Nothing you have touches them.', 4); d.folk(3, 10, { a: 0.2 }); yield d.bars(2);
    d.folk(5, 5, { a: -0.8, guns: 1, fire: { kind: 'aim', beats: 4, sp: 12 } }); d.folk(3, 7, { a: 2.8 }); yield d.bars(1);
    // out
    G.reach = [2, 3]; L.gaze = true; G.foldTo(3, 2.4); yield () => G.vd > 2.75;
    she.call = 3.2; G.ev('trumpet', { p: [she.x, she.y, 12] }); L.see(G); L.at = 0; d.say('There is no one here but her.', 4.5); yield d.bars(2);
    d.folk(3, 9, { a: 0.7 }); d.say('She has no idea about the page. It comes up to her knees.', 4.5); yield d.bars(2);
    // and back
    L.gaze = false; L.at = G.real + 1.6; G.foldTo(2, 1.7); d.folk(3, 8, { a: -1.2 }); yield d.bars(1);
    d.hearts = [she, calf].map((b) => ({ get hp() { return b.care; }, hpMax: b.careMax, get dead() { return b.care <= 0; } })); d.hearts.name = 'how much more she will stand';
    d.say('They still see strangers. Keep them off her feet.', 4.5); G.reach = [1, 3];
    for (let i = 0; i < 9; i++) { d.folk([3, 3, 4, 3, 5][i % 5], [11, 9, 8, 13, 6][i % 5], { r: 27, a: i * 2.3 + 0.6, v: 8.5, guns: 2, fire: i % 5 === 2 || i % 5 === 4 ? { kind: 'aim', beats: 4, sp: 12 } : null }); yield d.bars(1); }
    yield d.any(d.clear(7), d.bars(3)); L.safe = true; d.dismiss(); d.hearts = null;
    G.foldTo(3, 1.8); yield () => G.vd > 2.6; const ok = [she, calf].filter((b) => b.care > 0).length;
    if (ok) { she.call = 3; G.ev('trumpet', { p: [she.x, she.y, 12] }); G.score += 750 * ok; G.P.hp = Math.min(G.P.hpMax, G.P.hp + ok); G.ev('mend', { patch: true, p: G.P.p.slice() }); }
    d.say(ok === 2 ? 'She was never on the page at all.' : ok ? 'She goes on. The other one has stopped.' : 'She has stopped. She will not go through here again.', 4.5); yield d.bars(2);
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

  { no: 'XIV', name: 'Inside Out', dim: 2, land: 'lawn', opts: { no: 6 }, pick: true, law: (G) => new Cage(G), *run(d) {
    const G = d.G, L = G.law, gun = (n = 4) => ({ guns: 2, fire: { kind: 'aim', beats: n, sp: 11.5 } }), all = (n, m, o = {}) => { for (let i = 0; i < 3; i++) d.folk(n, m, { r: 20 + i, a: (i / 3) * TAU + (o.a || 0), arc: 1.6, ...(i ? {} : o) }); };
    G.reach = [2, 2]; d.say('State Prison. A. Square is in here too. \u201cSeven years have elapsed and I am still a prisoner.\u201d', 6);
    d.folk(3, 9, { r: 20, a: 0.4 }); yield d.bars(1); d.folk(3, 9, { r: 20, a: 2.6 }); yield d.bars(1); d.folk(4, 6, { r: 20, a: -1.6, ...gun() }); yield d.bars(1); d.folk(3, 9, { r: 20, a: 1.2 }); yield d.bars(1); d.folk(5, 5, { r: 20, a: -2.8, guns: 1, fire: { kind: 'fan', n: 3, beats: 4, sp: 11.5 } }); d.folk(3, 7, { r: 21, a: 0 }); yield d.bars(1);
    // out
    G.reach = [2, 3]; G.foldTo(3, 1.6); d.say('It has no roof.', 4); d.folk(3, 9, { a: 0.8 }); yield () => G.vd > 2.6; L.see(G); yield d.bars(1); d.folk(4, 7, { a: -0.8, ...gun() }); yield d.bars(1); d.folk(3, 10, { a: 0 }); d.say('He has never once looked up. There was no up.', 4.5); yield d.bars(1);
    // and back
    L.open(); G.foldTo(2, 1.4); yield () => G.vd < 2.25; L.build(G); d.say('They build it round you again.', 4); all(3, 6); yield d.bars(1); d.hint('Space turns the wall inside out.', 'Tap to turn the wall inside out.', 12); all(3, 5, { a: 1, ...gun() });
    let n = 0; const flip = () => { n = L.flips; return () => L.flips > n; }; yield d.any(flip(), d.bars(4)); d.unhint(); if (L.flips) d.say('Now they are inside, and you are not.', 4); G.reach = [1, 3];
    for (let i = 0; i < 4; i++) { yield 0.5; if (!L.on) L.build(G); all(3 + (i % 3), 6 + i, { a: i, ...(i % 2 ? gun() : {}) }); const f = flip(); yield d.any(f, d.bars(1)); if (L.flips === n) all(3, 6 + i, { a: i + 2 }); yield d.any(f, d.bars(1)); if (L.flips === n) all(4, 5, { a: i + 1, ...gun() }); yield d.any(f, d.bars(1)); }
    // everyone there is
    yield 0.6; if (!L.on) L.build(G); d.say('Here comes everyone else.', 3.5); for (let i = 0; i < 3; i++) { all(3, 8, { a: i }); all(4 + i, 4, { a: i + 1 }); yield d.any(flip(), d.bars(1)); if (L.flips > n) break; } const f = flip(); if (L.on) yield d.any(f, d.bars(3)); if (L.best > 20) d.say(L.best + ' of them, in there. Lock it.', 4); yield d.any(d.clear(5), d.bars(2));
  } },

  { no: 'XV', name: 'It Did Not Happen', dim: 2, land: 'lawn', opts: { no: 4 }, law: (G) => new Undone(G), *run(d) {
    const G = d.G, L = G.law, gun = { guns: 2, fire: { kind: 'aim', beats: 4, sp: 12 } }; G.reach = [2, 2];
    d.say('The Council is in session.', 4); d.folk(3, 9, { a: 0.6 }); yield d.bars(1); d.folk(3, 9, { a: -1.4 }); yield d.bars(1); d.folk(4, 6, { a: 2.7, ...gun }); yield d.bars(1);
    const at = d.spot(11, 0.2); L.visit(G, at); d.say('A Stranger. He says that he is a Sphere.', 4); d.folk(3, 10, { a: 0.3 }); yield d.bars(1); d.folk(5, 5, { a: 1.4, guns: 1, fire: { kind: 'fan', n: 3, beats: 4, sp: 12 } }); yield d.bars(1);
    d.say('There were witnesses.', 3.5); d.folk(3, 11, { a: -2.4 }); yield d.bars(1); d.folk(4, 8, { a: 0, ...gun }); yield d.bars(1); d.folk(3, 10, { a: 2 }); yield d.bars(1);
    // out: the last eight bars, all at once
    L.stop(G); G.reach = [2, 3]; G.foldTo(3, 1.5); d.say('By order of the Council, none of this happened.', 4.5); yield d.bars(1);
    d.hint('Every thread was somebody. Cut the knots, and they will not be back.', 'Every thread was somebody. Cut the knots, and they will not be back.', 5); yield d.bars(2);
    // and back through it
    d.unhint(); G.foldTo(2, 1.3); yield () => G.vd < 2.25; L.back(G); d.say('It is taken back.', 3); yield d.bars(2); d.hint('Be where you were, and your shots come home.', 'Be where you were, and your shots come home.', 6);
    yield () => L.T <= 0.01; L.struck = 0; d.unhint(); d.say('The record has been corrected.', 3.5); G.ev('amen'); yield d.bars(1);
  } },

  { no: 'XVI', name: 'The Old Order', dim: 3, land: 'orchard', law: (G) => new Old(G), *run(d) {
    const G = d.G, L = G.law, gun = { guns: 4, fire: { kind: 'aim', beats: 4, sp: 11 } }, host = (m, a, o = {}) => d.around('glome', m, { r: 23, a, arc: o.arc || 1.7, h: 8, v: 6.5, R: 1.25, hp: 5, ...o });
    G.reach = [3, 3]; d.say('The Old Order. They have always been old.', 4); host(8, 0); yield d.bars(1);
    d.say('Ahead of you it is already later.', 4); d.hint('Fly at them and they are old. Fly from them and they are young.', 'Fly at them and they are old. Fly from them and they are young.', 9); host(8, PI, gun); yield d.bars(1);
    host(9, 0.8, gun); yield d.bars(1); host(8, -2.2, gun); yield d.bars(1); d.say('Only stand still, and they are in their prime.', 4); host(10, 0, { arc: 2.4, ...gun }); yield d.bars(1); host(9, PI, gun); yield d.bars(1);
    // out: the whole of everybody's life lies along one more direction
    G.reach = [3, 4]; G.foldTo(4, 1.6); yield () => G.vd > 3.7; L.see(G); d.unhint(); d.say('Later is only a direction.', 4); d.hint('Slide along it with Q and E.', 'Drag sideways on the right to slide along it.', 7); host(12, 0, { arc: TAU, ...gun }); yield d.bars(2); host(12, 1, { arc: TAU, ...gun }); yield d.bars(1); host(12, 2, { arc: TAU, ...gun }); yield d.bars(1);
    // and back, to the one who has always been King
    G.foldTo(3, 1.4); G.season = 0; yield d.bars(1); d.unhint(); G.reach = [2, 4]; const k = (L.king = d.at('glome', { r: 20, a: 0, h: 9, R: 3, hp: 90, mind: hover({ d: 15, v: 4.4, turn: 2.6 }), fire: { kind: 'burst', n: 18, beats: 4, sp: 10 } })); k.king = true; k.T = { ...k.T, label: 'the King', score: 1500 }; d.hearts = [k]; d.hearts.name = 'the King';
    d.say('He has always been King. It depends how you look at him.', 4.5);
    for (let i = 0; i < 11 && !k.dead; i++) { host(7 + (i % 3), i * 2.3, i % 2 ? gun : {}); yield d.any(() => k.dead, d.bars(1)); }
    yield d.any(() => k.dead, d.bars(3)); d.hearts = null; if (k.dead) d.say(L.end_ < 0 ? 'He was only a boy.' : 'He was only an old man.', 4); else k.leaving = k.gone = true; L.king = null; d.dismiss(); yield d.bars(1);
  } },

  { no: 'XVII', name: 'The One', dim: 2, land: 'lawn', opts: { no: 9 }, boss: true, span: [0, 5], law: (G) => new One(G), *run(d) {
    const G = d.G, L = G.law, down = (n) => () => L.sides <= n + 0.01, hit = (n, least, most) => { const a = d.bars(least), b = d.bars(most); return (dt) => { const early = a(dt), late = b(dt); return (early && L.sides <= n + 0.01) || late; }; };
    G.reach = [2, 2]; d.hearts = null;
    d.say('The Chief Circle. He has three hundred and sixty sides, and will tell you so.', 4.5); yield d.bars(1); L.want = 3; yield d.bars(1);
    d.say('Hurt one and they all feel it.', 4); L.want = 5; yield d.bars(2);
    d.say('There is always an odd number of him.', 4); L.want = 7; yield hit(240, 1, 4);
    // out
    G.reach = [2, 3]; L.floor = 130; G.foldTo(3, 2.2); yield () => G.vd > 2.7;
    L.see(G); d.say('There is only one of him.', 4); yield d.bars(2); d.say('Up through the page, and back, and up. On the way back his fire comes home to him.', 5); L.want = 9; yield hit(130, 1, 4);
    // and further out than anyone has been
    G.reach = [2, 5]; L.floor = 24; G.foldTo(5, 3); d.say('\u201cShall we linger on the threshold of the Fifth, and not enter therein?\u201d', 3.6); yield () => G.vd > 4.6;
    G.ev('insight', { p: G.P.p.slice() }); d.say('The fifth way is perhaps. Here is one of you for everything you might have done.', 5.5); yield hit(24, 3, 8);
    // and down, and down
    L.sides = Math.min(L.sides, 24); L.fires = false; L.floor = 3; L.rate = 0.3; L.drop(); G.ev('fall'); G.bolts.length = 0; G.foldTo(2, 2.6); d.say('He is losing his sides.', 4); yield d.bars(1); G.reach = [2, 3];
    L.guards(G, 7); yield d.bars(1); d.say('His own guards no longer know him.', 4); L.guards(G, 8, 0.4); yield d.bars(1);
    for (let i = 0; i < 5 && !down(3)(); i++) { L.guards(G, 8, i); yield d.any(down(3), d.bars(1)); }
    L.sides = 3; d.say('Three. He is one of them.', 3); L.guards(G, 6, 1); yield d.bars(1); L.floor = 2; yield d.any(down(2), d.bars(1));
    L.sides = 2; G.ev('side', { n: 2, p: G.P.p.slice(), corner: true }); G.reach = [1, 1]; G.foldTo(1, 1.3); d.say('Two. He is a line.', 3); L.floor = 1; yield d.bars(1); yield d.any(down(1), d.bars(1));
    // the last of him
    L.sides = 1; d.lawless(); const N = (G.law = new Nought(G)); G.foes.forEach((f) => { f.gone = true; }); G.reach = [0, 0]; G.foldTo(0, 1.2); d.say('One. He is a point.', 3); yield () => G.vd < 0.03; let b = Math.ceil(G.bar + 0.2); const b0 = b; N.bar(b++, 'x...x...', ['Ah, the joy,', 'ah,']); N.bar(b++, 'x...x...', ['the joy', 'of Being!']);
    yield () => G.bar >= b0 + 1; d.say('He is perfectly happy.', 4.5); yield () => G.bar >= b0 + 2.4;
  } },
];
