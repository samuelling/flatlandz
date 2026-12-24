// All synthesised. There is one tune, and the dimension decides how much of it you hear:
// on a line a single plucked string, on a page a second voice, in space the harmony under
// it, bass and drums, and past space a choir and the tune's own slow echo. The mix is
// mono on the line, stereo on the page and only gets a room to ring in once there is one.
import { clamp, lerp, smooth, rng, W_MAX } from './core.js';

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const LOUD = 1.9;
const STEP = 60 / 102 / 4;                         // a sixteenth
// eight bars, F major: root, chord, and the tune as [beat, note, beats]
const SONG = [
  { r: 41, c: [57, 60, 65, 67], t: [[0, 72, 1.5], [1.5, 69, 0.5], [2, 77, 2]] },
  { r: 40, c: [55, 60, 64, 67], t: [[0, 76, 1.5], [1.5, 72, 0.5], [2, 67, 2]] },
  { r: 38, c: [57, 62, 65, 69], t: [[0, 69, 1], [1, 74, 1], [2, 77, 1], [3, 81, 1]] },
  { r: 34, c: [58, 62, 65, 69], t: [[0, 79, 1.5], [1.5, 77, 0.5], [2, 74, 2]] },
  { r: 31, c: [58, 62, 65, 67], t: [[0, 70, 1], [1, 74, 1], [2, 79, 1.5], [3.5, 77, 0.5]] },
  { r: 33, c: [57, 60, 65, 69], t: [[0, 76, 0.5], [0.5, 77, 0.5], [1, 72, 3]] },
  { r: 34, c: [58, 62, 65, 70], t: [[0, 74, 1], [1, 77, 1], [2, 82, 1.5], [3.5, 81, 0.5]] },
  { r: 36, c: [55, 60, 65, 67], t: [[0, 79, 2], [2, 77, 1], [3, 76, 1]] },
];
// the same tune when something is wrong: D minor, leaning on its second
const DARK = [
  { r: 38, c: [57, 62, 65, 69], t: [[0, 74, 1.5], [1.5, 77, 0.5], [2, 81, 2]] },
  { r: 39, c: [58, 63, 67, 70], t: [[0, 79, 1.5], [1.5, 75, 0.5], [2, 70, 2]] },
  { r: 38, c: [57, 62, 65, 69], t: [[0, 69, 1], [1, 74, 1], [2, 77, 1], [3, 76, 1]] },
  { r: 34, c: [58, 62, 65, 70], t: [[0, 74, 3], [3, 70, 1]] },
  { r: 31, c: [58, 62, 67, 70], t: [[0, 70, 1], [1, 74, 1], [2, 79, 1.5], [3.5, 77, 0.5]] },
  { r: 34, c: [58, 62, 65, 69], t: [[0, 77, 1], [1, 74, 1], [2, 81, 2]] },
  { r: 39, c: [58, 63, 67, 70], t: [[0, 82, 1.5], [1.5, 79, 0.5], [2, 75, 2]] },
  { r: 33, c: [57, 61, 64, 67], t: [[0, 76, 2], [2, 73, 1], [3, 76, 1]] },
];

export class Sound {
  constructor() { this.on = true; this.ctx = null; this.last = {}; this.vd = 1; this.heat = 0; this.key = 0; this.dark = false; this.r = rng(5); this.quietly = 0.5; }

  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = (this.ctx = new AC({ latencyHint: 'interactive' }));
    const g = (v, to) => { const n = c.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    this.master = g(0, null); const cp = c.createDynamicsCompressor(); cp.threshold.value = -15; cp.ratio.value = 3.2; cp.attack.value = 0.004; cp.release.value = 0.22; this.master.connect(cp); this.end = cp; cp.connect(c.destination);
    this.music = g(0.62, null); this.tone_ = c.createBiquadFilter(); this.tone_.type = 'lowpass'; this.tone_.frequency.value = 2600; this.music.connect(this.tone_); this.tone_.connect(this.master);
    this.fx = g(0.85, this.master);
    this.room = c.createConvolver(); this.room.buffer = this.hall(2.9); this.wet = g(0.0, this.master); this.room.connect(this.wet); this.mSend = g(0.5, this.room); this.tone_.connect(this.mSend); this.fSend = g(0.5, this.room); this.fx.connect(this.fSend);
    this.part = [0.9, 0, 0, 0].map((v) => g(v, this.music));
    this.noiseB = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = this.r() * 2 - 1;
    this.strings = {}; for (let m = 41; m <= 89; m += 4) this.strings[m] = this.string(m);
    // the sound of a fold: two gliding voices and air, all tied to the dial itself
    this.fold = g(0, this.fx); this.f1 = c.createOscillator(); this.f2 = c.createOscillator(); this.f1.type = 'triangle'; this.f2.type = 'sawtooth'; const f2g = g(0.16, this.fold); const f1g = g(0.5, this.fold); this.f1.connect(f1g); const lp = (this.flp = c.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = 500; lp.Q.value = 5; this.f2.connect(lp); lp.connect(f2g); this.f1.start(); this.f2.start();
    const ns = c.createBufferSource(); ns.buffer = this.noiseB; ns.loop = true; this.fbp = c.createBiquadFilter(); this.fbp.type = 'bandpass'; this.fbp.Q.value = 1.4; ns.connect(this.fbp); this.fbp.connect(g(0.75, this.fold)); ns.start();
    this.next = c.currentTime + 0.12; this.i = 0;
    this.master.gain.linearRampToValueAtTime(this.on ? LOUD : 0, c.currentTime + 1.2);
  }
  set(on) { this.on = on; if (this.ctx) this.master.gain.setTargetAtTime(on ? LOUD : 0, this.ctx.currentTime, 0.08); }
  wake() { if (this.ctx && this.ctx.state !== 'running' && !this.held) this.ctx.resume(); }
  pause(p) { this.held = p; return this.pause_(p); }
  pause_(p) { if (this.ctx) { if (p) this.ctx.suspend(); else this.ctx.resume(); } }

  hall(secs) {
    const c = this.ctx, n = (c.sampleRate * secs) | 0, b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let l = 0; for (let i = 0; i < n; i++) { const t = i / n, k = 0.35 + 0.6 * t; l = l * k + (this.r() * 2 - 1) * (1 - k); d[i] = l * Math.pow(1 - t, 2.6) * (i < 900 ? i / 900 : 1) * 1.6; } }
    return b;
  }
  // a plucked string: a burst of noise going round a loop that slowly dulls it
  string(m) {
    const c = this.ctx, sr = c.sampleRate, n = (sr * 1.9) | 0, b = c.createBuffer(1, n, sr), d = b.getChannelData(0), p = Math.round(sr / hz(m)), q = new Float32Array(p); let l = 0;
    for (let i = 0; i < p; i++) { l += (this.r() * 2 - 1 - l) * 0.42; q[i] = l; }
    for (let i = 0, j = 0; i < n; i++) { const k = (j + 1) % p, v = q[j]; d[i] = v * Math.min(1, (n - i) / 3000); q[j] = (q[j] * 0.52 + q[k] * 0.48) * 0.9965; j = k; }
    b.base = sr / p; return b;
  }

  // ---------------------------------------------------------------- voices
  out(g, pan, to) { const c = this.ctx; if (!pan || !c.createStereoPanner) { g.connect(to); return; } const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(to); }
  osc(o) {                                         // f, t, d, type, g, a(ttack), pan, to, glide, lp, det
    const c = this.ctx, t = o.t ?? c.currentTime, n = c.createOscillator(), g = c.createGain(), a = o.a ?? 0.004, end = t + o.d;
    n.type = o.type || 'sine'; n.frequency.setValueAtTime(o.f, t); if (o.glide) n.frequency.exponentialRampToValueAtTime(Math.max(12, o.glide), end); if (o.det) n.detune.value = o.det;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.g, t + a); if (o.hold) g.gain.setValueAtTime(o.g, Math.max(t + a, end - o.hold)); g.gain.exponentialRampToValueAtTime(0.0002, end);
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t); if (o.lpTo) f.frequency.exponentialRampToValueAtTime(o.lpTo, end); f.Q.value = o.q || 0.7; n.connect(f); f.connect(g); } else n.connect(g);
    this.out(g, o.pan, o.to || this.fx); n.start(t); n.stop(end + 0.02); return n;
  }
  air(o) {                                         // t, d, f, to f2, q, g, type, a
    const c = this.ctx, t = o.t ?? c.currentTime, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), end = t + o.d;
    n.buffer = this.noiseB; n.loop = true; f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f, t); if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, end); f.Q.value = o.q ?? 1;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.g, t + (o.a ?? 0.003)); g.gain.exponentialRampToValueAtTime(0.0002, end);
    n.connect(f); f.connect(g); this.out(g, o.pan, o.to || this.fx); n.start(t, this.r() * 1.5); n.stop(end + 0.02);
  }
  pluck(m, t, g, pan, to, d = 1.6) {
    const c = this.ctx; let b = 41; for (const k in this.strings) if (Math.abs(k - m) < Math.abs(b - m)) b = +k;
    const n = c.createBufferSource(), a = c.createGain(); n.buffer = this.strings[b]; n.playbackRate.value = hz(m) / n.buffer.base; a.gain.setValueAtTime(g, t); a.gain.setTargetAtTime(0, t + d * 0.6, d * 0.22); n.connect(a); this.out(a, pan, to); n.start(t); n.stop(t + 1.9);
  }
  flute(m, t, d, g, pan, to) { const f = hz(m); const n = this.osc({ f, t, d: d + 0.12, g, a: 0.06, hold: 0.16, pan, to }); const v = this.ctx.createOscillator(), a = this.ctx.createGain(); v.frequency.value = 5.1; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(f * 0.006, t + 0.35); v.connect(a); a.connect(n.frequency); v.start(t); v.stop(t + d + 0.2); this.osc({ f: f * 2, t, d: d * 0.7 + 0.1, g: g * 0.16, a: 0.05, pan, to }); this.air({ t, d: 0.12, f: f * 2.4, q: 3, g: g * 0.2, a: 0.02, pan, to }); }
  bell(m, t, g, pan, to, d = 2.4) { const f = hz(m); for (const [k, a, q] of [[1, 1, 1], [2.01, 0.42, 0.7], [2.98, 0.26, 0.5], [5.4, 0.12, 0.25]]) this.osc({ f: f * k, t, d: d * q, g: g * a, a: 0.002, pan, to }); }

  // ================================================================ the score
  bar(sec, t) {
    const S = this.dark ? DARK : SONG, b = S[sec % 8], k = this.key, vd = this.vd, W = smooth(1.2, 2, vd), sing = Math.floor(sec / 8) % 3 !== 2, [p1, p2, p3, p4] = this.part, heat = this.heat, s = STEP;
    this.chord = b.c.map((m) => m + k); this.root = b.r + k;
    // I: the tune, on one string
    if (sing || vd < 1.5) for (const [q, m, l] of b.t) this.pluck(m + k - 12, t + q * 4 * s, 0.52, 0, p1, 1 + l * 0.5);
    for (let i = 0; i < 8; i++) if ((i * 3) % 8 < 3) this.pluck(b.r + k + (i % 4 ? 12 : 12), t + i * 2 * s, i ? 0.15 : 0.25, 0, p1, 0.7);
    // II: a second voice answering it, and the scratch of a pencil
    for (let i = 0; i < 16; i++) { if ((i * 7) % 16 >= 9) continue; const m = b.c[(i * 5 + sec) % 4] + k + (i % 3 === 2 ? 12 : 0); this.pluck(m, t + i * s, 0.13 + 0.07 * (i % 4 === 0), W * (i % 2 ? 0.55 : -0.55), p2, 0.5); }
    for (let i = 0; i < 8; i++) this.air({ t: t + i * 2 * s, d: i % 2 ? 0.05 : 0.09, f: 5200 + 900 * (i % 3), q: 1.6, g: (i % 2 ? 0.05 : 0.075) * (0.7 + heat * 0.6), pan: W * 0.3 * (i % 2 ? 1 : -1), to: p2 });
    // III: harmony, bass, drums, and the tune sung
    if (vd > 1.85) {
      b.c.forEach((m, i) => { for (const d of [-7, 7]) this.osc({ f: hz(m + k), t, d: 17 * s, type: 'sawtooth', g: 0.034, a: 0.5, hold: 0.7, det: d + i, lp: 620 + 520 * heat, lpTo: 900, pan: d / 11 + (i - 1.5) * 0.12, to: p3 }); });
      for (const [q, l, m] of [[0, 5, 0], [6, 2, 0], [10, 4, 7], [14, 2, 12]]) this.osc({ f: hz(b.r + k + m), t: t + q * s, d: l * s + 0.14, type: 'triangle', g: 0.25, lp: 520, to: p3 });
      for (const q of heat > 0.45 ? [0, 4, 7, 8, 12, 14] : [0, 7, 10]) { this.osc({ f: 128, glide: 42, t: t + q * s, d: 0.2, g: 0.4, to: p3 }); this.air({ t: t + q * s, d: 0.02, f: 1700, g: 0.09, to: p3 }); }
      for (const q of [4, 12]) this.air({ t: t + q * s, d: 0.17, f: 2300, q: 0.6, g: 0.13 + 0.09 * heat, a: 0.012, pan: 0.15, to: p3 });
      for (let i = 0; i < 16; i++) if (heat > 0.25 || i % 2 === 0) this.air({ t: t + i * s + (i % 2) * 0.012, d: 0.035, type: 'highpass', f: 7600, g: (i % 4 === 2 ? 0.055 : 0.026) * (0.6 + heat), pan: 0.35, to: p3 });
      if (heat > 0.6) for (const [q, f] of [[13, 150], [14, 120], [15, 95]]) this.osc({ f, glide: f * 0.6, t: t + q * s, d: 0.22, g: 0.2, pan: (q - 14) * 0.5, to: p3 });
      if (sing) for (const [q, m, l] of b.t) this.flute(m + k, t + q * 4 * s, l * 4 * s, 0.085, -0.2, p3);
    }
    // IV: a choir, and the tune at half speed coming back from somewhere else
    if (vd > 2.85) {
      const f = this.ctx; b.c.forEach((m, i) => { for (const [ff, a] of [[720, 0.5], [1150, 0.34], [2700, 0.10]]) { const n = f.createOscillator(), bq = f.createBiquadFilter(), g = f.createGain(); n.type = 'sawtooth'; n.frequency.value = hz(m + k + 12); n.detune.value = (i % 2 ? 9 : -9) + ff * 0.002; bq.type = 'bandpass'; bq.frequency.value = ff; bq.Q.value = 6; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * 0.12, t + 5 * s); g.gain.setValueAtTime(a * 0.12, t + 12 * s); g.gain.linearRampToValueAtTime(0, t + 19 * s); n.connect(bq); bq.connect(g); this.out(g, (i - 1.5) * 0.55, p4); n.start(t); n.stop(t + 19 * s + 0.05); } });
      const old = S[(Math.floor(sec / 2) + 4) % 8], half = sec % 2; for (const [q, m] of old.t) if (q * 2 >= half * 4 && q * 2 < half * 4 + 4) this.bell(m + k + 12, t + (q * 2 - half * 4) * 4 * s, 0.055, 0.8 * Math.sin(sec + q), p4, 3.2);
    }
  }

  // called every frame
  update(G, dt) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    const now = c.currentTime, vd = (this.vd = G.vd), set = (p, v, k = 0.12) => p.setTargetAtTime(v, now, k), slow = clamp((1 - G.ts) * 1.5, 0, 1), pt = 1 - G.point;
    this.heat += (clamp((G.foes.length + G.bolts.length * 0.25) / 11, 0, 1) - this.heat) * Math.min(1, dt * 0.8);
    const L = G.quiet ? 0.5 : 1;
    set(this.part[0].gain, (0.95 - 0.35 * smooth(2, 3, vd)) * L); set(this.part[1].gain, smooth(1.08, 1.8, vd) * 0.95 * L * pt); set(this.part[2].gain, smooth(2.08, 2.9, vd) * L * pt); set(this.part[3].gain, smooth(3.05, 3.85, vd) * L * pt);
    set(this.wet.gain, 0.06 + 0.42 * smooth(1.9, 3, vd) + 0.2 * smooth(3, 4, vd)); set(this.tone_.frequency, lerp(lerp(2300, 6500, smooth(1, 2, vd)), 17000, smooth(2, 3, vd)) * (1 - 0.8 * slow) * lerp(0.1, 1, pt), 0.07);
    const mv = clamp(Math.abs(G.vdv) / 0.45, 0, 1); set(this.fold.gain, G.quiet ? 0 : 0.20 * mv, 0.08); const f = hz((this.root || 41) + 12 * (vd - 1)); set(this.f1.frequency, f, 0.03); set(this.f2.frequency, f * 1.4983, 0.03); set(this.flp.frequency, 260 * Math.pow(2, vd), 0.05); set(this.fbp.frequency, 170 * Math.pow(2.25, vd), 0.05);
    if (this.next < now - 0.5) { this.next = now + 0.05; }
    while (this.next < now + 0.25) { this.bar(this.i++, this.next); this.next += 16 * STEP; }
  }

  lim(k, s) { const t = this.ctx.currentTime; if (t - (this.last[k] ?? -9) < s) return false; this.last[k] = t; return true; }
  note(i, oct = 12) { const c = this.chord || [65, 69, 72, 77]; return c[((i % 4) + 4) % 4] + oct * (1 + Math.floor(i / 4)); }

  event(e, G) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.on || G.quiet) return;
    const t = this.ctx.currentTime, W = smooth(1.2, 2, G.vd), pan = e.p ? clamp((e.p[0] - G.P.p[0]) / 18, -1, 1) * W : 0, far = e.p ? 1 / (1 + Math.max(0, e.p[1] - G.P.p[1] - 14) * 0.028) : 1;
    switch (e.type) {
      case 'shot': if (this.lim('shot', 0.07)) { const n = [0, 2, 1, 3][e.n % 4]; this.osc({ f: hz(this.note(n, 12)), glide: hz(this.note(n, 12)) * 0.62, d: 0.085, type: 'triangle', g: 0.055, lp: 2600 }); this.air({ d: 0.022, f: 3400, g: 0.05 }); } break;
      case 'hit': if (this.lim('hit', 0.045)) this.air({ d: 0.05, f: 1250 + 500 * this.r(), q: 3.5, g: 0.17 * far, pan }); break;
      case 'ping': if (this.lim('ping', 0.13)) { this.osc({ f: 1870, d: 0.09, g: 0.03 * far, pan }); this.osc({ f: 2790, d: 0.06, g: 0.022 * far, pan }); } break;
      case 'kill': {
        const big = e.big, n = (this.kn = ((this.kn || 0) + 1) % 8), s = Math.min(2.4, e.f.R);
        this.pluck(this.note(n, 0) + 12, t, 0.5 * far + 0.12, pan, this.fx, 1.1); this.air({ d: 0.16 + 0.12 * s, f: 900, f2: 160, type: 'lowpass', g: 0.32 * far, pan }); this.osc({ f: 190, glide: 52, d: 0.14 + 0.09 * s, g: 0.26 * far, pan });
        if (big) { this.osc({ f: 105, glide: 27, d: 1.2, g: 0.65 }); this.air({ d: 0.9, f: 2400, f2: 90, type: 'lowpass', g: 0.5 }); [0, 1, 2, 3, 4].forEach((i) => this.bell(this.note(i, 12), t + i * 0.06, 0.07, (i - 2) * 0.3, this.fx)); }
        break;
      }
      case 'burst': this.osc({ f: 88, glide: 21, d: 2.6, g: 0.9 }); for (let i = 0; i < 6; i++) this.air({ t: t + i * 0.13, d: 1.1, f: 3200, f2: 70, type: 'lowpass', g: 0.5, pan: (i % 3 - 1) * 0.7 }); break;
      case 'volley': if (this.lim('volley', 0.09)) { this.osc({ f: 240, glide: 92, d: 0.17, type: 'square', g: 0.045 * far, lp: 700, pan }); } break;
      case 'graze': if (this.lim('graze', 0.04)) this.bell(this.note(4 + ((this.gz = (this.gz || 0) + 1) % 4), 12) + 12, t, 0.022, pan, this.fx, 0.5); break;
      case 'hurt': this.osc({ f: 116, glide: 74, d: 0.55, type: 'sawtooth', g: 0.3, lp: 900, lpTo: 160 }); this.osc({ f: 123.5, glide: 70, d: 0.55, type: 'sawtooth', g: 0.26, lp: 900, lpTo: 160 }); this.air({ d: 0.3, f: 2200, f2: 260, type: 'lowpass', g: 0.5 }); break;
      case 'dead': this.osc({ f: 174, glide: 29, d: 2.4, type: 'sawtooth', g: 0.3, lp: 1400, lpTo: 90 }); this.air({ d: 1.6, f: 2600, f2: 90, type: 'lowpass', g: 0.55 }); break;
      case 'dash': this.air({ d: 0.34, f: 520, f2: 2600, q: 1.1, g: 0.2, a: 0.08 }); break;
      case 'pulse': [0, 2, 4, 7].forEach((i, j) => this.bell(this.note(i, 0) + 12, t + j * 0.035, 0.075, (j - 1.5) * 0.4 * W, this.fx, 1.7)); this.osc({ f: 72, glide: 40, d: 0.5, g: 0.35 }); break;
      case 'arrive': if (!e.yours) this.bell(this.root + 24, t, 0.07, 0, this.fx, 2.6); break;
      case 'dim': if (this.lim('dim', 0.25)) { this.air({ d: 0.028, f: 2600, q: 6, g: 0.4 }); this.air({ t: t + 0.055, d: 0.03, f: 1500, q: 6, g: 0.3 }); } break;
      case 'snap': this.osc({ f: 520, glide: 70, d: 0.42, type: 'triangle', g: 0.25 }); this.air({ d: 0.1, f: 1100, q: 2, g: 0.2 }); break;
      case 'thread': for (let i = 0; i < 7; i++) this.pluck(this.note(i, 12), t + i * 0.052, 0.42, (i - 3) * 0.2 * W, this.fx, 1); break;
      case 'tool': for (let i = 0; i < 6; i++) this.pluck(this.note(i, 12) - 12, t + i * 0.075, 0.5, (i - 2.5) * 0.25, this.fx, 1.6); this.bell(this.note(4, 12), t + 0.45, 0.08, 0, this.fx, 3); break;
      case 'mend': [2, 4].forEach((n, i) => this.pluck(this.note(n, 12), t + i * 0.12, 0.4, 0, this.fx)); break;
      case 'clean': [0, 2, 4, 6].forEach((n, i) => this.pluck(this.note(n, 12), t + i * 0.1, 0.4, 0, this.fx)); break;
      case 'dive': this.osc({ f: 1250, glide: 260, d: 0.55, g: 0.06, a: 0.05, pan }); break;
      case 'roar': for (const f of [41, 43.5, 62, 65.4]) this.osc({ f, glide: f * 0.72, d: 2.6, type: 'sawtooth', g: 0.18, a: 0.3, lp: 340, lpTo: 110 }); this.air({ d: 2.2, f: 300, f2: 90, q: 2, g: 0.4, a: 0.3 }); break;
      case 'skim': if (this.lim('skim', 0.12)) this.air({ d: 0.16, f: e.wet ? 1800 : 900, q: 0.8, g: 0.07, a: 0.03 }); break;
      case 'leaves': if (this.lim('leaves', 0.08)) this.air({ d: 0.12, f: 4200, q: 0.7, g: 0.06, a: 0.02 }); break;
      case 'fizzle': if (this.lim('fiz', 0.05)) this.air({ d: 0.07, f: 5200, f2: 1800, q: 2, g: 0.06, pan }); break;
      case 'plate': this.air({ d: 0.42, f: 1500, f2: 3600, q: 0.6, g: 0.13, a: 0.12 }); this.air({ t: t + 0.3, d: 0.16, f: 2600, q: 0.7, g: 0.13 }); this.bell(this.root ? this.root + 24 : 65, t + 0.12, 0.09, 0, this.fx, 3.4); break;
      case 'point': this.osc({ f: 440, d: 9, g: 0.10, a: 1.5, hold: 3 }); break;
    }
  }
}
