// There is one tune, and the dimension decides how much of it you hear: on a line a felt piano, on a page a second,
// wooden voice, in space a bowed ensemble with horns and low drums, and past space a choir and wet glass.
// The parts are played by modelled instruments and written down once (tools/score); here they are only mixed. So is
// everything that knocks, rolls or tears. Only wind, water and the sound of a fold are made on the spot.
import { clamp, lerp, smooth, rng } from './core.js';

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const AT = 'assets/sound/', LOUD = 0.74;
const PARTS = { piano: 32000, wood: 32000, strings: 32000, pulse: 24000, lead: 32000, choir: 24000, glass: 24000 };

export class Sound {
  constructor() { this.on = true; this.ctx = null; this.last = {}; this.vd = 1; this.heat = 0; this.dark = false; this.r = rng(5); this.bank = {}; this.kit = null; this.meta = null; this.sec = null; this.next = 0; this.n = 0; this.bar = 0; this.count = {}; }

  // ---------------------------------------------------------------- the recordings
  // Decoded at the rate each part was written at, which keeps them small. Every file opens with a click, so its true
  // beginning can be found whatever a decoder puts in front of it.
  async load() {
    if (this.loading) return; this.loading = true;
    const raw = (name) => fetch(AT + name + '.mp3').then((r) => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); });
    try {
      const m = (this.meta = await fetch(AT + 'score.json').then((r) => r.json())); this.BAR = m.beat * 4; this.LEN = this.BAR * m.bars;
      const open = async (name, rate) => {
        const b = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await raw(name)), d = b.getChannelData(0); let k = 0;
        for (let i = 0, n = rate * 0.22; i < n; i++) if (Math.abs(d[i]) > Math.abs(d[k])) k = i;
        return { b, from: m.head + k / rate - m.click };
      };
      this.kit = await open('kit', 32000); this.air_ = await raw('hall'); this.furnish();
      for (const s of ['a', 'b', 'd']) { const o = {}; for (const p in PARTS) o[p] = await open(`${s}-${p}`, PARTS[p]); this.bank[s] = o; }
    } catch (e) { console.warn('no recordings', e); }
  }
  // the hall itself, once there is both a recording of its air and somewhere to hang it
  async furnish() {
    if (!this.air_ || !this.ctx || this.room.buffer) return;
    const a = this.air_; this.air_ = null; const b = await this.ctx.decodeAudioData(a), d = [0, 1].map((c) => b.getChannelData(c)); let k = 0, e = 0;
    for (let i = 0; i < b.sampleRate * 0.22; i++) if (Math.abs(d[0][i]) > Math.abs(d[0][k])) k = i;
    const s = Math.round(k + (this.meta.head - this.meta.click) * b.sampleRate), n = b.length - s, o = this.ctx.createBuffer(2, n, b.sampleRate);
    for (const c of d) for (let i = s; i < b.length; i++) e += c[i] * c[i];
    e = 1 / Math.sqrt(e / 2); d.forEach((c, j) => { const q = o.getChannelData(j); for (let i = 0; i < n; i++) q[i] = c[s + i] * e; });
    this.room.normalize = false; this.room.buffer = o;
  }

  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = (this.ctx = new AC({ latencyHint: 'interactive' }));
    const g = (v, to) => { const n = c.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    this.master = g(0, null); const cp = c.createDynamicsCompressor(); cp.threshold.value = -14; cp.ratio.value = 2.6; cp.knee.value = 12; cp.attack.value = 0.008; cp.release.value = 0.25; this.master.connect(cp); this.end = cp; cp.connect(c.destination);
    this.music = g(1, null); this.tone_ = c.createBiquadFilter(); this.tone_.type = 'lowpass'; this.tone_.frequency.value = 4000; this.tone_.Q.value = 0.5; this.music.connect(this.tone_); this.tone_.connect(this.master);
    this.fx = g(0.8, this.master);
    this.room = c.createConvolver(); this.wet = g(0, this.master); this.room.connect(this.wet); this.tone_.connect(this.room); this.fSend = g(0.8, this.room); this.fx.connect(this.fSend);
    this.part = {}; for (const p in PARTS) this.part[p] = g(0, this.music);
    this.drums = g(0, this.music);
    this.noiseB = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = this.r() * 2 - 1;
    // the sound of a fold: a low fifth and some air, all tied to the dial itself
    this.fold = g(0, this.fx); this.f1 = c.createOscillator(); this.f2 = c.createOscillator(); this.f1.type = 'sine'; this.f2.type = 'triangle'; const lp = (this.flp = c.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = 400; lp.Q.value = 0.8; this.f1.connect(g(0.55, this.fold)); this.f2.connect(lp); lp.connect(g(0.30, this.fold)); this.f1.start(); this.f2.start();
    const ns = c.createBufferSource(); ns.buffer = this.noiseB; ns.loop = true; this.fbp = c.createBiquadFilter(); this.fbp.type = 'bandpass'; this.fbp.Q.value = 0.9; ns.connect(this.fbp); this.fbp.connect(g(0.55, this.fold)); ns.start();
    this.load(); this.furnish();
    this.master.gain.linearRampToValueAtTime(this.on ? LOUD : 0, c.currentTime + 1.2);
  }
  set(on) { this.on = on; if (this.ctx) this.master.gain.setTargetAtTime(on ? LOUD : 0, this.ctx.currentTime, 0.08); }
  wake() { if (this.ctx && this.ctx.state !== 'running' && !this.held) this.ctx.resume(); }
  pause(p) { this.held = p; if (this.ctx) { if (p) this.ctx.suspend(); else this.ctx.resume(); } }

  // ---------------------------------------------------------------- voices
  out(g, pan, to) { const c = this.ctx; if (!pan || !c.createStereoPanner) { g.connect(to); return; } const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(to); }
  osc(o) {                                         // f, t, d, type, g, a(ttack), pan, to, glide, hold, lp
    const c = this.ctx, t = o.t ?? c.currentTime, n = c.createOscillator(), g = c.createGain(), a = o.a ?? 0.004, end = t + o.d;
    n.type = o.type || 'sine'; n.frequency.setValueAtTime(o.f, t); if (o.glide) n.frequency.exponentialRampToValueAtTime(Math.max(12, o.glide), end);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.g, t + a); if (o.hold) g.gain.setValueAtTime(o.g, Math.max(t + a, end - o.hold)); g.gain.exponentialRampToValueAtTime(0.0002, end);
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t); if (o.lpTo) f.frequency.exponentialRampToValueAtTime(o.lpTo, end); n.connect(f); f.connect(g); } else n.connect(g);
    this.out(g, o.pan, o.to || this.fx); n.start(t); n.stop(end + 0.02);
  }
  air(o) {                                         // t, d, f, to f2, q, g, type, a
    const c = this.ctx, t = o.t ?? c.currentTime, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), end = t + o.d;
    n.buffer = this.noiseB; n.loop = true; f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f, t); if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, end); f.Q.value = o.q ?? 1;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.g, t + (o.a ?? 0.003)); g.gain.exponentialRampToValueAtTime(0.0002, end);
    n.connect(f); f.connect(g); this.out(g, o.pan, o.to || this.fx); n.start(t, this.r() * 1.5); n.stop(end + 0.02);
  }
  // one sound out of the box. For wood, piano and glass `key` is a note; the rest take turns
  hit(kind, key, g, o = {}) {
    if (!this.kit) return; const c = this.ctx, L = this.meta.kit[kind], pitched = kind === 'wood' || kind === 'piano' || kind === 'glass'; let e;
    if (pitched) { e = L[0]; for (const q of L) if (Math.abs(q[0] - key) < Math.abs(e[0] - key)) e = q; } else e = L[(this.count[kind] = ((this.count[kind] ?? -1) + 1) % L.length)];
    const s = c.createBufferSource(), a = c.createGain(), t = o.t ?? c.currentTime; s.buffer = this.kit.b; s.playbackRate.value = (pitched ? Math.pow(2, (key - e[0]) / 12) : 1) * (o.rate ?? 1) * (pitched ? 1 : 0.97 + 0.06 * this.r()); a.gain.value = g;
    s.connect(a); this.out(a, o.pan, o.to || this.fx); s.start(t, this.kit.from + e[1], e[2]);
  }

  // ================================================================ the score
  // eight bars of every part at once; each rings on into the next eight
  section(t) {
    const dark = this.dark && !!this.bank.d, want = dark ? 'd' : 'aab'[this.n % 3], name = this.bank[want] ? want : 'a', S = this.bank[name], c = this.ctx, g = c.createGain(), src = []; this.n++;
    for (const p in S) { const s = c.createBufferSource(), v = c.createGain(); s.buffer = S[p].b; s.connect(v); v.connect(this.part[p]); s.start(Math.max(c.currentTime, t - this.meta.pre), S[p].from); src.push([s, v]); }
    this.sec = { name, t, dark, src }; this.next = t + this.LEN; this.bar = 0;
  }
  // leave the present eight bars at time t
  leave(t) { for (const [s, v] of this.sec.src) { v.gain.setValueAtTime(1, t - 0.05); v.gain.linearRampToValueAtTime(0, t + 0.9); s.stop(t + 1); } }

  // low drums that follow how much is going on: three, three, two
  beat(b, t) {
    const s = this.meta.beat / 4, h = this.heat, to = this.drums, j = () => (this.r() - 0.5) * 0.012, dark = this.sec.dark, at = (k) => t + k * s + 0.006 + j();
    this.hit('boom', 0, 0.36, { t: at(0), to }); this.hit('boom', 0, 0.19, { t: at(6), to }); if (h > 0.3 || dark) this.hit('boom', 0, 0.24, { t: at(12), to });
    for (const k of [4, 12]) this.hit('brush', 0, 0.13, { t: at(k), to, pan: 0.25 });
    if (h > 0.42 || dark) for (const [k, v] of [[0, 0.5], [3, 0.26], [6, 0.42], [10, 0.24], [12, 0.38], [14, 0.28]]) this.hit('low', 0, v * lerp(0.45, 0.9, h), { t: at(k), to, pan: -0.2 });
    if (h > 0.5) for (let k = 0; k < 16; k += 2) this.hit('seeds', 0, k % 4 ? 0.045 : 0.03, { t: at(k), to, pan: 0.4 });
    if (b % 4 === 3 && h > 0.3) [[13, 0.24], [14, 0.28], [15, 0.34]].forEach(([k, v], i) => this.hit('mid', 0, v, { t: at(k), to, pan: (i - 1) * 0.5, rate: 1.12 - 0.12 * i }));
  }

  // called every frame
  update(G, dt) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    const now = c.currentTime, vd = (this.vd = G.vd), set = (p, v, k = 0.12) => p.setTargetAtTime(v, now, k), slow = clamp((1 - G.ts) * 1.5, 0, 1), pt = 1 - G.point, P = this.part;
    this.heat += (clamp((G.foes.length + G.bolts.length * 0.25) / 11, 0, 1) - this.heat) * Math.min(1, dt * 0.5);
    const L = G.quiet ? 0.6 : 1, h = this.heat, II = smooth(1.08, 1.8, vd), III = smooth(2.1, 2.95, vd), IV = smooth(3.05, 3.85, vd);
    set(P.piano.gain, (1.15 - 0.77 * III) * L); set(P.wood.gain, II * (1.05 - 0.68 * III) * L * pt); set(P.strings.gain, 0.86 * III * L * pt); set(P.pulse.gain, smooth(2.2, 2.95, vd) * (0.85 + 0.75 * h) * L * pt); set(P.lead.gain, smooth(2.3, 3, vd) * (1 + 0.15 * h) * L * pt); set(P.choir.gain, 0.8 * IV * L * pt); set(P.glass.gain, 0.85 * IV * L * pt); set(this.drums.gain, smooth(2.1, 2.9, vd) * L * pt);
    set(this.wet.gain, 0.04 + 0.16 * smooth(1.9, 3, vd) + 0.20 * smooth(3, 4, vd)); set(this.tone_.frequency, lerp(lerp(4200, 9000, smooth(1, 2, vd)), 18000, smooth(2, 3, vd)) * (1 - 0.86 * slow) * lerp(0.08, 1, pt), 0.09);
    const mv = clamp(Math.abs(G.vdv) / 0.45, 0, 1); set(this.fold.gain, G.quiet ? 0 : 0.17 * mv, 0.10); const f = hz((this.root || 41) + 12 * (vd - 1)); set(this.f1.frequency, f, 0.04); set(this.f2.frequency, f * 1.4983, 0.04); set(this.flp.frequency, 180 * Math.pow(1.9, vd), 0.06); set(this.fbp.frequency, 130 * Math.pow(2.1, vd), 0.06);
    if (!this.bank.a) return;
    if (!this.sec) this.section(now + 0.2);
    // something has gone wrong, or come right again: the tune turns at the next bar line
    else if (this.dark !== this.sec.dark && this.bank[this.dark ? 'd' : 'a']) { const t = this.sec.t + Math.ceil((now + 0.2 - this.sec.t) / this.BAR) * this.BAR; if (t < this.next) { this.leave(t); this.next = t; this.n = 0; } }
    if (now > this.next - 0.25) this.section(Math.max(this.next, now + 0.02));
    while (this.bar < this.meta.bars && now > this.sec.t + this.bar * this.BAR - 0.2) this.beat(this.bar, this.sec.t + this.bar++ * this.BAR);
    const M = this.meta.sections[this.sec.name], b = clamp(Math.floor((now - this.sec.t) / this.BAR), 0, this.meta.bars - 1); this.chord = M.chord[b]; this.root = M.root[b] + (M.root[b] < 36 ? 12 : 0);
  }

  lim(k, s) { const t = this.ctx.currentTime; if (t - (this.last[k] ?? -9) < s) return false; this.last[k] = t; return true; }
  // the i-th note of the harmony that is sounding now
  note(i, up = 0) { const c = this.chord || [57, 60, 65, 67]; return c[((i % 4) + 4) % 4] + 12 * Math.floor(i / 4) + up; }

  event(e, G) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.on || G.quiet) return;
    const t = this.ctx.currentTime, W = smooth(1.2, 2, G.vd), dx = e.p ? e.p[0] - G.P.p[0] : 0, dy = e.p ? e.p[1] - G.P.p[1] : 0, pan = clamp((dx * G.R[0] + dy * G.R[1]) / 18, -1, 1) * W, far = 1 / (1 + Math.max(0, Math.hypot(dx, dy) - 12) * 0.03);
    switch (e.type) {
      // you fire eight times a second, so it had better be no more than a finger on a tabletop
      case 'shot': if (this.lim('shot', 0.07)) this.hit('tap', 0, 0.10 + 0.03 * (e.n % 2), { rate: 1 - 0.06 * (e.n % 4) }); break;
      case 'hit': if (this.lim('hit', 0.05)) this.hit('tap', 0, 0.20 * far, { rate: 1.5 + 0.3 * this.r(), pan }); break;
      case 'ping': if (this.lim('ping', 0.13)) this.hit('wood', 81, 0.12 * far, { rate: 1.25, pan }); break;
      case 'kill': {
        const n = (this.kn = ((this.kn || 0) + 1) % 5); this.hit('paper', 0, 0.26 * far, { pan }); this.hit('wood', this.note(n), 0.62 * far, { pan }); this.hit('mid', 0, 0.22 * far, { pan, rate: 0.9 });
        if (e.big) { this.hit('boom', 0, 0.9); this.hit('low', 0, 0.6, { pan }); this.hit('piano', this.root, 0.7); [0, 1, 2, 3].forEach((i) => this.hit('wood', this.note(i + 1), 0.36, { t: t + 0.06 + i * 0.09, pan: (i - 1.5) * 0.3 })); this.air({ d: 0.9, f: 1500, f2: 80, type: 'lowpass', g: 0.30 }); }
        break;
      }
      case 'burst': for (let i = 0; i < 6; i++) { this.hit('boom', 0, 0.9 - 0.1 * i, { t: t + i * 0.17, rate: 1 - 0.07 * i }); this.hit('low', 0, 0.6 - 0.07 * i, { t: t + 0.05 + i * 0.17, pan: (i % 3 - 1) * 0.7, rate: 1.1 - 0.08 * i }); this.hit('paper', 0, 0.4, { t: t + i * 0.13, pan: (i % 3 - 1) * 0.6, rate: 0.7 }); } this.osc({ f: 70, glide: 26, d: 2.4, g: 0.5, a: 0.02 }); break;
      case 'volley': if (this.lim('volley', 0.09)) this.hit('mid', 0, 0.17 * far, { pan, rate: 0.72 }); break;
      case 'graze': if (this.lim('graze', 0.07)) this.hit('brush', 0, 0.16, { pan, rate: 1.7 }); break;
      case 'hurt': this.hit('boom', 0, 1.0, { rate: 1.1 }); this.hit('low', 0, 0.8, { rate: 0.9 }); this.osc({ f: 98, glide: 66, d: 0.6, type: 'sawtooth', g: 0.20, a: 0.01, lp: 620, lpTo: 120 }); this.osc({ f: 104, glide: 62, d: 0.6, type: 'sawtooth', g: 0.18, a: 0.01, lp: 620, lpTo: 120 }); this.air({ d: 0.3, f: 1500, f2: 220, type: 'lowpass', g: 0.32 }); break;
      case 'dead': this.hit('boom', 0, 1.0, { rate: 0.85 }); this.osc({ f: 147, glide: 29, d: 2.4, type: 'triangle', g: 0.34, a: 0.02, lp: 900, lpTo: 90 }); this.air({ d: 1.6, f: 1700, f2: 90, type: 'lowpass', g: 0.36 }); [3, 2, 1, 0].forEach((i, k) => this.hit('piano', this.note(i, -12), 0.5 - 0.06 * k, { t: t + 0.35 + k * 0.34 })); break;
      case 'dash': this.air({ d: 0.34, f: 420, f2: 1500, q: 0.9, g: 0.16, a: 0.08 }); break;
      case 'pulse': [0, 2, 5].forEach((i, j) => this.hit('glass', this.note(i, 12), 0.34 - 0.05 * j, { t: t + j * 0.05, pan: (j - 1) * 0.5 * W })); this.hit('boom', 0, 0.55); break;
      case 'arrive': if (!e.yours) this.hit('glass', this.root + 24, 0.30); break;
      case 'dim': if (this.lim('dim', 0.25)) { this.hit('tap', 0, 0.55, { rate: 1.35 }); this.hit('tap', 0, 0.40, { t: t + 0.06, rate: 0.95 }); this.hit('paper', 0, 0.20, { rate: 1.2 }); } break;
      case 'snap': [4, 2, 0].forEach((i, k) => this.hit('wood', this.note(i, -12), 0.5, { t: t + k * 0.06 })); this.hit('low', 0, 0.6, { t: t + 0.12 }); break;
      case 'thread': for (let i = 0; i < 6; i++) this.hit('wood', this.note(i), 0.34 + 0.05 * i, { t: t + i * 0.065, pan: (i - 2.5) * 0.2 * W }); this.hit('glass', this.note(5, 12), 0.25, { t: t + 0.36 }); break;
      case 'tool': for (let i = 0; i < 5; i++) this.hit('piano', this.note(i), 0.5 - 0.03 * i, { t: t + i * 0.11, pan: (i - 2) * 0.2 }); this.hit('glass', this.note(4, 12), 0.35, { t: t + 0.6 }); break;
      case 'mend': [2, 4].forEach((n, i) => this.hit('piano', this.note(n), 0.5, { t: t + i * 0.16 })); break;
      case 'clean': [0, 2, 4].forEach((n, i) => this.hit('piano', this.note(n), 0.5, { t: t + i * 0.13 })); break;
      case 'dive': this.osc({ f: 560, glide: 170, d: 0.55, g: 0.07, a: 0.06, pan }); break;
      case 'roar': for (const f of [41, 43.5, 62, 65.4]) this.osc({ f, glide: f * 0.72, d: 2.6, type: 'sawtooth', g: 0.18, a: 0.3, lp: 340, lpTo: 110 }); this.air({ d: 2.2, f: 260, f2: 90, q: 2, g: 0.4, a: 0.3 }); break;
      case 'skim': if (this.lim('skim', 0.12)) this.air({ d: 0.18, f: e.wet ? 1100 : 600, q: 0.7, g: 0.06, a: 0.04 }); break;
      case 'leaves': if (this.lim('leaves', 0.1)) this.hit('paper', 0, 0.14, { rate: 1.3 }); break;
      case 'fizzle': if (this.lim('fiz', 0.05)) this.air({ d: 0.08, f: 2400, f2: 800, q: 1.2, g: 0.045, pan }); break;
      case 'plate': this.hit('brush', 0, 0.5, { rate: 0.6 }); this.hit('paper', 0, 0.5, { t: t + 0.32, rate: 0.8 }); if (this.root) { this.hit('piano', this.root, 0.6, { t: t + 0.1 }); this.hit('glass', this.root + 24, 0.3, { t: t + 0.16 }); } break;
      case 'point': this.osc({ f: 440, d: 9, g: 0.10, a: 1.5, hold: 3 }); break;
    }
  }
}
