// The run. Four plates add one dimension each. Then the dimension itself stops holding
// still: a plate spent riding the edge between two views, a plate of slow tides between
// them, the Bulge, and endless appendices in which the world folds, rides and breathes
// on its own schedule.
import { spawnEnemy, requestShift, startTide, startEdge, setView, NAMES } from './world.js';

const PLATES = [
  { dim: 1, no: 'Plate I', name: 'Lineland', sub: 'One axis. Everything you meet is a stretch of the line.',
    keys: 'A and D to move.  Arrow keys or the mouse to fire.', touch: 'Left thumb moves. Right thumb fires.',
    wave: [['glome', 1.6], ['glome', 2.6], ['shard', 2.4], ['glome', 1.8], ['shard', 1.6], ['ring', 2.2], ['glome', 1.2]] },
  { dim: 2, no: 'Plate II', name: 'Flatland', sub: 'The line was a slit in this plane. A ring, cut, arrives as two discs.',
    keys: 'W A S D to move.  Mouse or arrow keys to aim and fire.', touch: 'Both thumbs have two axes now.',
    wave: [['glome', 1.0], ['ring', 1.6], ['shard', 1.6], ['glome', 1.4], ['ring', 1.8], ['shard', 1.0], ['urchin', 2.0], ['glome', 1.2], ['shard', 1.0], ['ring', 1.4]] },
  { dim: 3, no: 'Plate III', name: 'Spaceland', sub: 'The page was a sheet lying in this. Bodies that came from nowhere came from above.',
    keys: 'Space rises, Shift sinks.  Your shots pitch themselves.', touch: 'The arrows change your height. Your shots pitch themselves.',
    wave: [['glome', 1.0], ['urchin', 1.6], ['ring', 1.4], ['shard', 1.2], ['shard', 0.8], ['urchin', 1.8], ['glome', 1.0], ['ring', 1.4], ['glome', 0.8], ['urchin', 1.4], ['shard', 0.8]] },
  { dim: 4, no: 'Plate IV', name: 'Hyperland', sub: 'One more way to move. A wash is a body beside you along w: slide until it turns solid.',
    keys: 'Q and E slide along w.  Warm washes lie ana, cool ones kata.', touch: 'Ana and kata slide along w. Warm washes lie ana, cool ones kata.',
    wave: [['glome', 1.0], ['ring', 1.6], ['shard', 1.4], ['urchin', 1.6], ['glome', 1.0], ['ring', 1.4], ['shard', 1.0], ['urchin', 1.4], ['glome', 1.0], ['shard', 0.8]] },
  { dim: 3, no: 'Plate V', name: 'The Edge', sub: 'Two and a half dimensions. Your slice has a thickness: bodies are shaved off where it ends.',
    keys: 'Every control works at half strength along the half-open axis.', touch: 'Every control works at half strength along the half-open axis.',
    ride: { kind: 'edge', other: 2 },
    wave: [['glome', 3.0], ['ring', 2.2], ['urchin', 2.2], ['shard', 1.8], ['glome', 1.6], ['ring', 2.0], ['urchin', 1.8], ['shard', 1.4], ['glome', 1.4], ['ring', 1.8], ['shard', 1.2], ['urchin', 1.8], ['glome', 1.2]] },
  { dim: 3, no: 'Plate VI', name: 'Tides', sub: 'The world breathes between the page and the painting, and you fight through both.',
    keys: 'Nothing new to press. Watch the slice thicken and thin.', touch: 'Nothing new to press. Watch the slice thicken and thin.',
    ride: { kind: 'tide', lo: 2, hi: 3, period: 22 },
    wave: [['ring', 2.4], ['glome', 2.2], ['urchin', 2.2], ['shard', 1.8], ['ring', 2.2], ['glome', 1.6], ['shard', 1.6], ['urchin', 2.2], ['glome', 1.6], ['ring', 2.0], ['shard', 1.4], ['glome', 1.6], ['urchin', 2.0], ['ring', 1.6]] },
  { dim: 3, no: 'Plate VII', name: 'The Eye', sub: 'See as an inhabitant sees. In Spaceland that is a picture. As the tide ebbs to Flatland it thins to a single line.',
    keys: 'W S forward and back, A D strafe. The mouse or the arrow keys turn you. V steps outside.', touch: 'Left thumb moves, right thumb turns and fires. The eye button steps outside.',
    eye: true, ride: { kind: 'tide', lo: 2, hi: 3, period: 34 },
    wave: [['glome', 4.0], ['ring', 2.6], ['glome', 2.2], ['urchin', 2.6], ['shard', 2.0], ['ring', 2.2], ['glome', 1.8], ['shard', 1.8], ['urchin', 2.4], ['ring', 2.0], ['glome', 1.6], ['shard', 1.6]] },
  { no: 'Plate VIII', name: 'The Bulge', sub: 'It is one body. Each fold of the world shows you another cut of it.',
    keys: 'Z folds down a dimension, X folds up (each spends a charge). V steps in and out of the craft.', touch: 'The fold buttons spend a charge. The eye button steps in and out of the craft.', boss: true },
];

export class Director {
  constructor(S, hud, sound, isTouch) {
    this.S = S; this.hud = hud; this.sound = sound; this.isTouch = isTouch;
    this.i = -1; this.queue = []; this.gap = 0; this.mode = 'idle'; this.wait = 0;
    this.auto = 0; this.round = 0; this.won = false; this.plan = null; this.ride = null;
  }

  begin() { this.next(); }

  next() {
    this.i++;
    const S = this.S;
    if (this.i < PLATES.length) this.plate = PLATES[this.i];
    else {
      this.round++;
      this.plate = { no: 'Appendix ' + roman(this.round), name: 'Folds, edges, tides', sub: 'The dimension keeps its own schedule now. So can you.' };
    }
    this.mode = 'arriving';
    this.wait = 0.9;
  }

  open() {
    const p = this.plate, S = this.S, hud = this.hud;
    hud.setPlate(p.no, p.name, p.sub);
    hud.banner(p.no, p.name, p.sub, this.i === 0 ? 3600 : 3200);
    if (p.keys) setTimeout(() => hud.hint(this.isTouch() ? p.touch : p.keys, 9000), 2800);
    this.gap = 2.4;
    this.ride = p.ride || null;
    // a plate seen from the inside puts you there, and the one after it lets you back out
    if (p.eye) setView(S, true); else if (this.wasEye) setView(S, false);
    this.wasEye = !!p.eye;
    if (p.boss) {
      S.foldEnabled = true;
      S.fold = Math.max(S.fold, 1);
      this.queue = [['boss', 1.2]];
      this.auto = 13;
      this.mode = 'boss';
    } else if (this.i >= PLATES.length) {
      const n = 6 + this.round * 2, types = ['glome', 'shard', 'ring', 'urchin', 'shard', 'glome'];
      this.queue = [];
      for (let k = 0; k < n; k++) this.queue.push([types[(Math.random() * types.length) | 0], Math.max(0.5, 1.5 - this.round * 0.12)]);
      if (this.round % 3 === 0) this.queue.push(['boss', 2]);
      if (!this.auto || this.auto <= 0) this.auto = 14;
      this.mode = 'endless';
    } else {
      this.queue = p.wave.slice();
      this.mode = 'wave';
    }
  }

  // What the dimension does next when left to itself.
  choose() {
    const S = this.S, d = S.dim, r = Math.random();
    const step = d === 4 ? -1 : d === 1 ? 1 : Math.random() < 0.5 ? -1 : 1;
    const lo = Math.min(d, d + step), hi = Math.max(d, d + step);
    if (r < 0.28) return { kind: 'fold', step, text: `the world folds to ${NAMES[d + step]}` };
    if (r < 0.50) return { kind: 'edge', other: d + step, text: `the world slides to the edge between ${NAMES[lo]} and ${NAMES[hi]}` };
    if (r < 0.70) return { kind: 'tide', lo, hi, text: `a tide rises between ${NAMES[lo]} and ${NAMES[hi]}` };
    if (r < 0.80 || S.fpTarget) return { kind: 'grand', text: 'a long tide rises through every dimension' };
    return { kind: 'eye', text: 'the view drops into the craft for a while' };
  }

  enact(plan) {
    const S = this.S;
    if (plan.kind === 'fold') requestShift(S, plan.step, true);
    else if (plan.kind === 'edge') startEdge(S, plan.other, 16 + Math.random() * 8, Math.random() < 0.5 ? S.dim : plan.other);
    else if (plan.kind === 'tide') startTide(S, plan.lo, plan.hi, 20, 1.5);
    else if (plan.kind === 'eye') { setView(S, true); this.eyeUntil = S.time + 24 + Math.random() * 10; }
    else startTide(S, 1, 4, 56, 1);
  }

  update(dt) {
    const S = this.S;
    if (!S.player.alive) return;
    if (this.mode === 'arriving') {
      if (S.shift || S.drift) return;
      const p = this.plate;
      if (p.dim && S.dim !== p.dim) { requestShift(S, Math.sign(p.dim - S.dim), true); return; }
      this.wait -= dt;
      if (this.wait <= 0) this.open();
      return;
    }
    // a visit to the inside that the world arranged ends by itself; one the player chose does not
    if (this.eyeUntil) {
      if (!S.fpTarget) this.eyeUntil = 0;
      else if (S.time > this.eyeUntil) { setView(S, false); this.eyeUntil = 0; }
    }
    if (this.mode === 'idle') return;
    const moving = S.shift || S.drift;

    // release the queue
    if (this.queue.length) {
      this.gap -= dt;
      const cap = S.vd < 1.5 ? 4 : 7 + Math.min(4, this.round);
      if (this.gap <= 0 && S.enemies.length < cap) {
        const [type, gap] = this.queue.shift();
        const e = spawnEnemy(S, type, type === 'boss' ? { dist: 15 } : {});
        if (type === 'boss' && this.round > 0) { e.hp = e.hpMax = Math.round(e.hp * (0.7 + this.round * 0.15)); }
        this.gap = gap;
      }
    }

    // a plate with a ride keeps the dimension in motion for as long as its wave lasts
    if (this.mode === 'wave' && this.ride && !moving && (this.queue.length || S.enemies.length)) {
      const r = this.ride;
      if (r.kind === 'edge') startEdge(S, r.other, 1e6, S.dim);
      else startTide(S, r.lo, r.hi, r.period, 50);
    }

    // movements of the dimension that the player did not ask for
    if (this.mode === 'boss' || this.mode === 'endless') {
      if (!moving) this.auto -= dt;
      if (this.auto <= 3.6 && this.auto > 0 && !this.plan) this.plan = this.choose();
      if (this.plan && this.auto > 0 && !moving) this.hud.warn(`${this.plan.text} in ${Math.ceil(this.auto)}`);
      if (this.auto <= 0 && !moving) {
        this.enact(this.plan || this.choose());
        this.plan = null;
        this.auto = 10 + Math.random() * 6;
        this.hud.warn('');
      }
    }

    if (!this.queue.length && S.enemies.length === 0) {
      // let a ride finish gracefully: the tide runs out to its nearer shore, the edge resolves
      if (S.drift) { S.drift.stop = true; this.hud.warn(''); return; }
      if (S.shift) return;
      this.hud.warn('');
      this.plan = null;
      if (S.player.hp < S.player.hpMax) { S.player.hp++; this.sound.heal(); }
      if (this.mode === 'boss') this.won = true;
      this.mode = 'idle';
      setTimeout(() => { if (this.S.player.alive) this.next(); }, 1300);
    }
  }
}

function roman(n) {
  const t = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, r] of t) while (n >= v) { s += r; n -= v; }
  return s;
}
