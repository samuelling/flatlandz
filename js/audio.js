// Sound, all synthesised. The drone has as many voices as the view has dimensions.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.dim = 1; }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain();
    this.master.gain.value = 0.9;
    const comp = c.createDynamicsCompressor();
    this.master.connect(comp).connect(c.destination);
    // noise buffer
    const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;
    // drone: A, E, C sharp, and a slow beating upper A
    this.voices = [[110, 'sine', 0.11], [164.81, 'sine', 0.06], [277.18, 'triangle', 0.035], [441.5, 'sine', 0.028]].map(([f, type, vol], i) => {
      const o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain();
      o.type = type; o.frequency.value = f; g.gain.value = 0;
      l.frequency.value = 0.07 + i * 0.045; lg.gain.value = vol * 0.4;
      l.connect(lg).connect(g.gain);
      o.connect(g).connect(this.master);
      o.start(); l.start();
      return { g, vol };
    });
    const o2 = c.createOscillator(), g2 = c.createGain();
    o2.frequency.value = 438.5; g2.gain.value = 0;
    o2.connect(g2).connect(this.master); o2.start();
    this.beat = g2;
    this.setDim(this.dim);
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.9; }

  setDim(d) { this.setVd(d, true); }

  // The drone follows the dimension continuously: at 2.5 the third voice is half in.
  setVd(vd, force) {
    this.dim = Math.max(1, Math.min(4, Math.round(vd)));
    if (!this.ctx || (!force && Math.abs(vd - this.vd) < 0.004)) return;
    this.vd = vd;
    const t = this.ctx.currentTime;
    this.voices.forEach((v, i) => v.g.gain.setTargetAtTime(v.vol * Math.max(0, Math.min(1, vd - i)), t, 0.25));
    this.beat.gain.setTargetAtTime(0.022 * Math.max(0, Math.min(1, vd - 3)), t, 0.3);
  }

  tone(f0, f1, dur, vol, type = 'sine', delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  hiss(f0, f1, dur, vol, q = 1.2, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true;
    f.type = 'bandpass'; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.05, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t); s.stop(t + dur + 0.02);
  }

  shot() {
    const d = this.dim;
    this.tone(720 + d * 60, 300, 0.07, 0.05, d === 1 ? 'sine' : 'triangle');
    if (d >= 3) this.hiss(2400, 900, 0.05, 0.02, 0.8);
  }
  hit(boss) { this.hiss(boss ? 500 : 1300, 400, 0.07, 0.07, 2); }
  kill() { this.tone(520, 130, 0.22, 0.09, 'triangle'); this.hiss(900, 200, 0.2, 0.08, 0.9); }
  hurt() { this.tone(150, 45, 0.4, 0.22, 'sine'); this.hiss(300, 80, 0.3, 0.12, 0.7); }
  enter() { this.tone(260, 430, 0.16, 0.045, 'sine'); }
  spine() { this.tone(1100, 700, 0.09, 0.03, 'square'); }
  heal() { this.tone(440, 660, 0.18, 0.05, 'sine'); this.tone(660, 880, 0.2, 0.04, 'sine', 0.12); }
  // A fold is long now, so its sound is a slow riser (or faller) that lasts the whole fold,
  // over a low swell that peaks in the middle and a chord that lands at the end.
  shift(from, to, dur = 6) {
    const up = to > from;
    this.hiss(up ? 140 : 3000, up ? 3000 : 140, dur * 0.95, 0.085, 1.6);
    this.hiss(up ? 60 : 500, up ? 500 : 60, dur * 0.9, 0.07, 0.6, dur * 0.05);
    const base = [110, 164.81, 220, 277.18][to - 1], start = [110, 164.81, 220, 277.18][from - 1];
    this.tone(start, base, dur * 0.9, 0.07, 'sine', 0.05);
    this.tone(start * 2, base * 2, dur * 0.9, 0.035, 'triangle', 0.05);
    this.tone(55, 41, dur * 0.8, 0.12, 'sine', dur * 0.1);
    this.tone(base * 1.5, base * 1.5, 1.4, 0.05, 'triangle', dur - 0.5);
    this.tone(base * 2, base * 2, 1.6, 0.035, 'sine', dur - 0.4);
  }
  // dropping into the craft, or lifting out of it
  swoop(inward) {
    this.tone(inward ? 520 : 180, inward ? 150 : 480, 2.6, 0.06, 'sine');
    this.tone(inward ? 780 : 270, inward ? 225 : 720, 2.6, 0.03, 'triangle', 0.15);
    this.hiss(inward ? 2400 : 300, inward ? 300 : 2400, 2.8, 0.06, 1.0);
  }
  swell(lo, hi) {
    const a = [110, 164.81, 220, 277.18][lo - 1], b = [110, 164.81, 220, 277.18][hi - 1];
    this.tone(a, b, 4.5, 0.05, 'sine');
    this.tone(b, a, 4.5, 0.035, 'triangle', 0.4);
    this.hiss(200, 900, 4, 0.05, 1.2);
  }
}
