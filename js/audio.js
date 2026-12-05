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

  setDim(d) {
    this.dim = d;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.voices.forEach((v, i) => v.g.gain.setTargetAtTime(i < d ? v.vol : 0, t, 0.5));
    this.beat.gain.setTargetAtTime(d >= 4 ? 0.022 : 0, t, 0.6);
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
  shift(from, to) {
    const up = to > from;
    this.hiss(up ? 180 : 2600, up ? 2600 : 180, 1.3, 0.12, 1.4);
    const base = [110, 164.81, 220, 277.18][to - 1];
    this.tone(up ? base : base * 2, up ? base * 2 : base, 1.1, 0.08, 'sine', 0.1);
    this.tone(base * 1.5, base * 1.5, 0.9, 0.04, 'triangle', 0.9);
  }
}
