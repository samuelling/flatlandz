// Keyboard, mouse and thumbs, folded into one sample a frame.
import { clamp } from './core.js';

const DIAL = 150;                                  // points of thumb for one whole dimension
const FLICK = 0.26;                                // points a millisecond at release: faster than this is a flick, one dimension exactly
const SLIDE = 22;                                  // points of thumb for one unit of w
const STICK = 50;                                  // points from where your left thumb landed to full speed

export class Input {
  constructor(stage) {
    this.keys = new Set(); this.mouse = { x: innerWidth / 2, y: innerHeight * 0.4, seen: false, t: -1e9, down: false };
    this.touch = false; this.L = null; this.R = null; this.wheel = 0; this.tapped = false; this.once = {}; this.goto = 0; this.rail = null; this.on = {}; this.idle = 0;
    this.knobL = document.getElementById('thumbL'); this.knobR = document.getElementById('thumbR');

    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const c = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c) && !(e.target.closest && e.target.closest('button, a'))) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(c);
      if (/^(Digit|Numpad)[0-5]$/.test(c)) this.goto = +c.slice(-1) || 0.001;
      if (c === 'Space' || c.startsWith('Shift')) this.once.dash = true;
      if (c === 'KeyV') this.fire('eye'); if (c === 'KeyP' || c === 'Escape') this.fire('pause'); if (c === 'KeyM') this.fire('sound');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.L = this.R = null; this.knobs(); });
    addEventListener('wheel', (e) => { if (e.target.closest && e.target.closest('.scroll')) return; this.wheel -= clamp(e.deltaY * (e.deltaMode ? 18 : 1), -120, 120); }, { passive: true });

    this.target = 1; this.span = [1, 4]; this.openW = false; this.line = this.locked = false; this.dragX = this.dragY = 0; this.wake = null;
    stage.addEventListener('pointerdown', (e) => {
      if (this.wake) this.wake();
      if (e.pointerType === 'touch') {
        this.setTouch(true);
        const t = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: e.timeStamp, tm: e.timeStamp, vy: 0, far: 0, axis: '', d0: this.target, tick: 0 };
        const r = this.rail;
        if (r && !this.locked && e.clientX > r.x - 30 && e.clientY > r.y1 - 24 && e.clientY < r.y0 + 24) t.tick = 1 + clamp(Math.round(this.span[0] + ((this.span[1] - this.span[0]) * (r.y0 - e.clientY)) / (r.y0 - r.y1)), this.span[0], this.span[1]);
        // left to steer and right for the dial; but while there is no dial to turn, whichever thumb comes down steers
        t.left = e.clientX < innerWidth * 0.55; const L = this.L;
        if (!t.tick && (t.left || this.locked) && !L) this.L = t; else if (t.left && L && !L.left && !this.R) { this.R = L; this.L = t; } else if (!this.R) this.R = t; else if (!this.L) this.L = t;
        this.knobs();
      } else { this.setTouch(false); this.move(e); this.mouse.t = performance.now(); if (e.button === 2) this.once.dash = true; else this.mouse.down = true; }
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') { this.move(e); return; }
      for (const t of [this.L, this.R]) if (t && t.id === e.pointerId) { const n = e.timeStamp; t.vy += ((e.clientY - t.y) / Math.max(4, n - t.tm) - t.vy) * 0.5; t.tm = n; t.x = e.clientX; t.y = e.clientY; t.far = Math.max(t.far, Math.hypot(t.x - t.x0, t.y - t.y0)); if (t === this.L) this.turn(t); }
      this.knobs();
    });
    const up = (e) => {
      if (e.pointerType !== 'touch') { this.mouse.down = false; return; }
      for (const s of ['L', 'R']) {
        const t = this[s]; if (!t || t.id !== e.pointerId) continue;
        const n = e.timeStamp, ms = n - t.t, dx = t.x - t.x0, dy = t.y - t.y0; this[s] = null;
        if (e.type === 'pointercancel') continue;
        if (t.far < 13) { if (t.tick) this.goto = t.tick - 1 || 0.001; else if (ms < 280) this.once.dash = true; }
        else if (s === 'R' && ms < 650 && n - t.tm < 70 && Math.abs(t.vy) > FLICK && t.vy * dy > 0 && Math.abs(dy) > 22 && Math.abs(dy) > 1.2 * Math.abs(dx)) this.goto = clamp(Math.round(t.d0) - Math.sign(dy) * (Math.abs(dy) > 170 ? 2 : 1), this.span[0], this.span[1]) || 0.001;
        else if (t.axis === 'd' && Math.abs(this.target - Math.round(this.target)) < 0.12) this.goto = clamp(Math.round(this.target), this.span[0], this.span[1]) || 0.001;      // settles on a whole number when you let go near one
      }
      this.knobs();
    };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    // Safari: no loupe, no double-tap zoom, no swipe back from the edge while you are flying
    stage.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    document.addEventListener('touchmove', (e) => { if (e.cancelable && !(e.target.closest && e.target.closest('.scroll'))) e.preventDefault(); }, { passive: false });
    document.addEventListener('dblclick', (e) => e.preventDefault());
    stage.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  fire(k) { if (this.on[k]) this.on[k](); }
  // On a line it is the way your thumb last went that counts, not how far it is from where it landed: a short stroke back and you
  // have turned round, and the stick comes with you.
  turn(t) {
    t.fy ??= t.y0; t.fd ??= 0; if (!this.line) { t.fy = t.y; t.fd = 0; return; }
    if (t.fd > 0) t.fy = Math.min(t.fy, t.y); else if (t.fd < 0) t.fy = Math.max(t.fy, t.y);
    const d = t.y - t.fy; if (t.fd === 0 ? Math.abs(d) > 9 : t.fd > 0 ? d > 15 : d < -15) { const was = t.fd; t.fd = d < 0 ? 1 : -1; t.fy = t.y; if (was) { t.y0 = t.y + 14 * t.fd; t.x0 = t.x; } }
  }
  move(e) { if (this.touch && !e.movementX && !e.movementY) return; if (Math.hypot(e.clientX - this.mouse.x, e.clientY - this.mouse.y) > 1) this.mouse.t = performance.now(); this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.seen = true; this.setTouch(false); }
  // a mouse that has just moved, or is held down, aims; left alone, it lets the craft aim for itself
  aiming() { const m = this.mouse; return !this.touch && m.seen && (m.down || performance.now() - m.t < 2400); }
  setTouch(v) { if (this.touch === v) return; this.touch = v; document.body.classList.toggle('touch', v); }
  knobs() {
    const L = this.L, R = this.R, a = this.knobL, b = this.knobR; if (!a || !b) return;
    a.classList.toggle('on', !!L); b.classList.toggle('on', !!R);
    if (L) { const x = L.x - L.x0, y = L.y - L.y0, k = Math.min(1, STICK / (Math.hypot(x, y) || 1)); a.style.transform = `translate(${L.x0}px, ${L.y0}px)`; a.style.setProperty('--x', x * k + 'px'); a.style.setProperty('--y', y * k + 'px'); }
    if (R) { b.style.transform = `translate(${R.x}px, ${R.y}px)`; b.dataset.axis = R.axis; }
  }

  // one frame's worth of intentions
  sample(dt) {
    const k = this.keys, h = (...c) => c.some((q) => k.has(q)), o = { mx: 0, my: 0, ws: 0, dial: 0, goto: this.goto, dash: !!this.once.dash, fire: true, aim: null };
    this.once = {}; this.goto = 0;
    o.mx = (h('KeyD', 'ArrowRight') ? 1 : 0) - (h('KeyA', 'ArrowLeft') ? 1 : 0);
    o.my = (h('KeyW', 'ArrowUp') ? 1 : 0) - (h('KeyS', 'ArrowDown') ? 1 : 0);
    o.ws = (h('KeyE') ? 1 : 0) - (h('KeyQ') ? 1 : 0);
    o.dial = ((h('KeyX', 'BracketRight') ? 1 : 0) - (h('KeyZ', 'BracketLeft') ? 1 : 0)) * 1.1 * dt + this.wheel * 0.0026; this.wheel = 0;
    // the dial has just come free, and the thumb over it was steering: from here on it turns the dial
    if (!this.locked && this.L && !this.L.left && !this.R) { const t = (this.R = this.L); this.L = null; t.x0 = t.lx = t.x; t.y0 = t.ly = t.y; t.t = performance.now(); t.far = 0; t.axis = ''; t.d0 = this.target; t.left = false; this.knobs(); }
    const L = this.L, R = this.R;
    if (L) {
      if (this.line && L.fd) o.face = L.fd;
      // a stick wherever your thumb lands; reach too far and it comes along
      let x = L.x - L.x0, y = L.y - L.y0; const l = Math.hypot(x, y), over = l - STICK * 1.25;
      if (over > 0) { L.x0 += (x / l) * over; L.y0 += (y / l) * over; x = L.x - L.x0; y = L.y - L.y0; this.knobs(); }
      const m = Math.hypot(x, y), k = clamp((m - 5) / (STICK - 5), 0, 1); if (k > 0) { o.mx = (x / m) * k; o.my = (-y / m) * k; }
    }
    if (R) {
      const dx = R.x - R.x0, dy = R.y - R.y0;
      if (!R.axis && R.far > 11) { R.axis = this.openW && Math.abs(dx) > Math.abs(dy) ? 'w' : 'd'; R.ax = R.x; R.ay = R.y; }
      // a long stroke the other way changes its mind
      if (R.axis && this.openW && (R.axis === 'd' ? Math.abs(R.x - R.ax) > 44 && Math.abs(R.y - R.ay) < 30 : Math.abs(R.y - R.ay) > 44 && Math.abs(R.x - R.ax) < 30)) { R.axis = R.axis === 'd' ? 'w' : 'd'; R.ax = R.x; R.ay = R.y; }
      if (R.axis === 'd') { o.dial += (R.ly - R.y) / DIAL; if (Math.abs(R.y - R.ay) > 60) R.ax = R.x; }
      if (R.axis === 'w') { o.wdrag = (R.x - R.lx) / SLIDE; if (Math.abs(R.x - R.ax) > 60) R.ay = R.y; }
      R.lx = R.x; R.ly = R.y;
    }
    return o;
  }
}
