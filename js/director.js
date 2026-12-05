// The run: four plates that add one dimension each, then the Bulge, then an endless appendix
// in which the world folds up and down under you.
import { spawnEnemy, requestShift } from './world.js';

const PLATES = [
  { dim: 1, no: 'Plate I', name: 'Lineland', sub: 'One axis. Everything you meet is a stretch of the line.',
    keys: 'A and D to move.  Arrow keys or the mouse to fire.', touch: 'Left thumb moves. Right thumb fires.',
    wave: [['glome', 1.6], ['glome', 2.6], ['shard', 2.4], ['glome', 1.8], ['shard', 1.6], ['ring', 2.2], ['glome', 1.2]] },
  { dim: 2, no: 'Plate II', name: 'Flatland', sub: 'The line was a cut through this plane. A ring, cut, arrives as two discs.',
    keys: 'W A S D to move.  Mouse or arrow keys to aim and fire.', touch: 'Both thumbs have two axes now.',
    wave: [['glome', 1.0], ['ring', 1.6], ['shard', 1.6], ['glome', 1.4], ['ring', 1.8], ['shard', 1.0], ['urchin', 2.0], ['glome', 1.2], ['shard', 1.0], ['ring', 1.4]] },
  { dim: 3, no: 'Plate III', name: 'Spaceland', sub: 'The plane was a cut through this. Bodies that came from nowhere came from above.',
    keys: 'Space rises, Shift sinks.  Your shots pitch themselves.', touch: 'The arrows change your height. Your shots pitch themselves.',
    wave: [['glome', 1.0], ['urchin', 1.6], ['ring', 1.4], ['shard', 1.2], ['shard', 0.8], ['urchin', 1.8], ['glome', 1.0], ['ring', 1.4], ['glome', 0.8], ['urchin', 1.4], ['shard', 0.8]] },
  { dim: 4, no: 'Plate IV', name: 'Hyperland', sub: 'One more way to move. A wash is a body beside you along w: slide until it turns solid.',
    keys: 'Q and E slide along w.  Warm washes lie ana, cool ones kata.', touch: 'Ana and kata slide along w. Warm washes lie ana, cool ones kata.',
    wave: [['glome', 1.0], ['ring', 1.6], ['shard', 1.4], ['urchin', 1.6], ['glome', 1.0], ['ring', 1.4], ['shard', 1.0], ['urchin', 1.4], ['glome', 1.0], ['shard', 0.8]] },
  { dim: 4, no: 'Plate V', name: 'The Bulge', sub: 'It is one body. Each fold of the world shows you another cut of it.',
    keys: 'Z folds down a dimension, X folds up. Each fold spends a charge.', touch: 'The fold buttons spend a charge.', boss: true },
];
const NAMES = ['', 'Lineland', 'Flatland', 'Spaceland', 'Hyperland'];

export class Director {
  constructor(S, hud, sound, isTouch) {
    this.S = S; this.hud = hud; this.sound = sound; this.isTouch = isTouch;
    this.i = -1; this.queue = []; this.gap = 0; this.mode = 'idle'; this.wait = 0;
    this.auto = 0; this.round = 0; this.won = false;
  }

  begin() { this.next(); }

  next() {
    this.i++;
    const S = this.S;
    if (this.i < PLATES.length) {
      const p = (this.plate = PLATES[this.i]);
      if (S.dim !== p.dim) requestShift(S, Math.sign(p.dim - S.dim), true);
      this.mode = 'arriving';
      this.wait = 0.9;
    } else {
      this.round++;
      this.plate = { no: 'Appendix ' + roman(this.round), name: 'Folds', sub: 'The world folds on its own schedule now. So can you.' };
      this.mode = 'arriving';
      this.wait = 0.6;
    }
  }

  open() {
    const p = this.plate, S = this.S, hud = this.hud;
    hud.setPlate(p.no, p.name, p.sub);
    hud.banner(p.no, p.name, p.sub, this.i === 0 ? 3600 : 3000);
    if (p.keys) setTimeout(() => hud.hint(this.isTouch() ? p.touch : p.keys, 9000), 2600);
    this.gap = 2.4;
    if (p.boss) {
      S.foldEnabled = true;
      S.fold = Math.max(S.fold, 1);
      this.queue = [['boss', 1.2]];
      this.auto = 15;
      this.mode = 'boss';
    } else if (this.i >= PLATES.length) {
      const n = 6 + this.round * 2, types = ['glome', 'shard', 'ring', 'urchin', 'shard', 'glome'];
      this.queue = [];
      for (let k = 0; k < n; k++) this.queue.push([types[(Math.random() * types.length) | 0], Math.max(0.5, 1.5 - this.round * 0.12)]);
      if (this.round % 3 === 0) this.queue.push(['boss', 2]);
      if (!this.auto || this.auto <= 0) this.auto = 18;
      this.mode = 'endless';
    } else {
      this.queue = p.wave.slice();
      this.mode = 'wave';
    }
  }

  update(dt) {
    const S = this.S;
    if (!S.player.alive) return;
    if (this.mode === 'arriving') {
      if (S.shift) return;
      this.wait -= dt;
      if (this.wait <= 0) this.open();
      return;
    }
    if (this.mode === 'idle') return;

    // release the queue
    if (this.queue.length && !S.shift) {
      this.gap -= dt;
      const cap = S.dim === 1 ? 4 : 7 + Math.min(4, this.round);
      if (this.gap <= 0 && S.enemies.length < cap) {
        const [type, gap] = this.queue.shift();
        const e = spawnEnemy(S, type, type === 'boss' ? { dist: 15 } : {});
        if (type === 'boss' && this.round > 0) { e.hp = e.hpMax = Math.round(e.hp * (0.7 + this.round * 0.15)); }
        this.gap = gap;
      }
    }

    // folds the player did not ask for
    if (this.mode === 'boss' || this.mode === 'endless') {
      if (!S.shift) this.auto -= dt;
      if (this.auto <= 3.2 && this.auto > 0 && !this.nextDir) {
        this.nextDir = S.dim === 4 ? -1 : S.dim === 1 ? 1 : Math.random() < 0.5 ? -1 : 1;
      }
      if (this.nextDir && this.auto > 0) this.hud.warn(`the world folds to ${NAMES[S.dim + this.nextDir]} in ${Math.ceil(this.auto)}`);
      if (this.auto <= 0 && !S.shift) {
        requestShift(S, this.nextDir || -1, true);
        this.nextDir = 0;
        this.auto = this.mode === 'boss' ? 13 + Math.random() * 4 : 17 + Math.random() * 8;
        this.hud.warn('');
      }
    }

    if (!this.queue.length && S.enemies.length === 0 && !S.shift) {
      this.hud.warn('');
      this.nextDir = 0;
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
