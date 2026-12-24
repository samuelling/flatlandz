// Keyboard, mouse and thumbs, folded into one sample a frame.
import { clamp } from './core.js';

const DIAL = 150;                                  // points of thumb for one whole dimension
const FLICK = 0.26;                                // points a millisecond at release: faster than this is a flick, one dimension exactly
const SLIDE = 22;                                  // points of thumb for one unit of w

export class Input {
  constructor(stage) {
    this.keys = new Set(); this.mouse = { x: innerWidth / 2, y: innerHeight * 0.4, seen: false };
    this.touch = false; this.L = null; this.R = null; this.wheel = 0; this.tapped = false; this.once = {}; this.goto = 0; this.rail = null; this.on = {}; this.idle = 0;
    this.knobL = document.getElementById('thumbL'); this.knobR = document.getElementById('thumbR');

    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const c = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c) && !(e.target.closest && e.target.closest('button, a'))) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(c);
      if (/^(Digit|Numpad)[1-4]$/.test(c)) this.goto = +c.slice(-1);
      if (c === 'Space' || c.startsWith('Shift')) this.once.dash = true;
      if (c === 'KeyV') this.fire('eye'); if (c === 'KeyP' || c === 'Escape') this.fire('pause'); if (c === 'KeyM') this.fire('sound');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.L = this.R = null; this.knobs(); });
    addEventListener('wheel', (e) => { if (e.target.closest && e.target.closest('.scroll')) return; this.wheel -= clamp(e.deltaY * (e.deltaMode ? 18 : 1), -120, 120); }, { passive: true });

    this.target = 1; this.openW = false; this.dragX = this.dragY = 0; this.wake = null;
    stage.addEventListener('pointerdown', (e) => {
      if (this.wake) this.wake();
      if (e.pointerType === 'touch') {
        this.setTouch(true);
        const t = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: e.timeStamp, tm: e.timeStamp, vy: 0, far: 0, axis: '', d0: this.target, tick: 0 };
        const r = this.rail;
        if (r && e.clientX > r.x - 30 && e.clientY > r.y1 - 24 && e.clientY < r.y0 + 24) t.tick = clamp(Math.round(1 + (3 * (r.y0 - e.clientY)) / (r.y0 - r.y1)), 1, 4);
        if (!t.tick && e.clientX < innerWidth * 0.55 && !this.L) this.L = t; else if (!this.R) this.R = t; else if (!this.L) this.L = t;
        this.knobs();
      } else { this.setTouch(false); this.move(e); if (e.button === 2) this.once.dash = true; }
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') { this.move(e); return; }
      for (const t of [this.L, this.R]) if (t && t.id === e.pointerId) { const n = e.timeStamp; t.vy += ((e.clientY - t.y) / Math.max(4, n - t.tm) - t.vy) * 0.5; t.tm = n; t.x = e.clientX; t.y = e.clientY; t.far = Math.max(t.far, Math.hypot(t.x - t.x0, t.y - t.y0)); }
      this.knobs();
    });
    const up = (e) => {
      if (e.pointerType !== 'touch') return;
      for (const s of ['L', 'R']) {
        const t = this[s]; if (!t || t.id !== e.pointerId) continue;
        const n = e.timeStamp, ms = n - t.t, dx = t.x - t.x0, dy = t.y - t.y0; this[s] = null;
        if (e.type === 'pointercancel') continue;
        if (t.far < 13) { if (t.tick) this.goto = t.tick; else if (ms < 280) this.once.dash = true; }
        else if (s === 'R' && ms < 650 && n - t.tm < 70 && Math.abs(t.vy) > FLICK && t.vy * dy > 0 && Math.abs(dy) > 22 && Math.abs(dy) > 1.2 * Math.abs(dx)) this.goto = clamp(Math.round(t.d0) - Math.sign(dy) * (Math.abs(dy) > 170 ? 2 : 1), 1, 4);
        else if (t.axis === 'd' && Math.abs(this.target - Math.round(this.target)) < 0.12) this.goto = clamp(Math.round(this.target), 1, 4);      // settles on a whole number when you let go near one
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
  move(e) { if (this.touch && !e.movementX && !e.movementY) return; this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.seen = true; this.setTouch(false); }
  setTouch(v) { if (this.touch === v) return; this.touch = v; document.body.classList.toggle('touch', v); }
  knobs() { for (const [t, el] of [[this.L, this.knobL], [this.R, this.knobR]]) { if (!el) continue; el.classList.toggle('on', !!t); if (t) { el.style.transform = `translate(${t.x}px, ${t.y}px)`; el.dataset.axis = t.axis; } } }

  // one frame's worth of intentions
  sample(dt) {
    const k = this.keys, h = (...c) => c.some((q) => k.has(q)), o = { mx: 0, my: 0, ws: 0, dial: 0, goto: this.goto, dash: !!this.once.dash, fire: true, aim: null };
    this.once = {}; this.goto = 0;
    o.mx = (h('KeyD', 'ArrowRight') ? 1 : 0) - (h('KeyA', 'ArrowLeft') ? 1 : 0);
    o.my = (h('KeyW', 'ArrowUp') ? 1 : 0) - (h('KeyS', 'ArrowDown') ? 1 : 0);
    o.ws = (h('KeyE') ? 1 : 0) - (h('KeyQ') ? 1 : 0);
    o.dial = ((h('KeyX', 'BracketRight') ? 1 : 0) - (h('KeyZ', 'BracketLeft') ? 1 : 0)) * 1.1 * dt + this.wheel * 0.0026; this.wheel = 0;
    const L = this.L, R = this.R;
    if (L) { o.drag = [L.x - L.lx, L.ly - L.y]; L.lx = L.x; L.ly = L.y; }                     // the craft goes where the finger goes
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
