// Keyboard, mouse and two-thumb touch, folded into one sample per frame.
export class Input {
  constructor(stage) {
    this.keys = new Set();
    this.pointer = { x: 0, y: 0, down: false, seen: false };
    this.aimSrc = 'mouse';
    this.edges = { foldUp: false, foldDown: false, pause: false, mute: false, view: false };
    this.held = { up: false, down: false, ana: false, kata: false };
    this.L = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.R = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.touch = false;
    this.stickL = document.getElementById('stickL');
    this.stickR = document.getElementById('stickR');

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const c = e.code;
      this.keys.add(c);
      if (c === 'KeyX' || c === 'BracketRight') this.edges.foldUp = true;
      if (c === 'KeyZ' || c === 'BracketLeft') this.edges.foldDown = true;
      if (c === 'KeyP' || c === 'Escape') this.edges.pause = true;
      if (c === 'KeyM') this.edges.mute = true;
      if (c === 'KeyV') this.edges.view = true;
      if (c.startsWith('Arrow')) this.aimSrc = 'keys';
      if (c === 'Space' || c.startsWith('Arrow')) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.pointer.down = false; });

    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, .sheet')) return;
      if (e.pointerType === 'touch') {
        this.setTouch();
        const side = e.clientX < innerWidth / 2 ? this.L : this.R;
        if (side.id === null) {
          side.id = e.pointerId; side.ox = side.x = e.clientX; side.oy = side.y = e.clientY;
          this.showStick(side);
        }
        e.preventDefault();
      } else {
        this.pointer.down = true; this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.seen = true;
        this.aimSrc = 'mouse';
      }
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') {
        for (const s of [this.L, this.R]) if (s.id === e.pointerId) { s.x = e.clientX; s.y = e.clientY; this.showStick(s); }
      } else {
        this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.seen = true;
        if (Math.abs(e.movementX) + Math.abs(e.movementY) > 0) this.aimSrc = 'mouse';
      }
    });
    const up = (e) => {
      if (e.pointerType === 'touch') {
        for (const s of [this.L, this.R]) if (s.id === e.pointerId) { s.id = null; this.showStick(s); }
      } else this.pointer.down = false;
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    stage.addEventListener('contextmenu', (e) => e.preventDefault());

    for (const b of document.querySelectorAll('#touch button')) {
      const act = b.dataset.act;
      const on = (e) => {
        e.preventDefault(); e.stopPropagation();
        this.setTouch();
        b.classList.add('down');
        if (act === 'foldUp' || act === 'foldDown') this.edges[act] = true; else this.held[act] = true;
      };
      const off = (e) => { e.preventDefault(); b.classList.remove('down'); if (act in this.held) this.held[act] = false; };
      b.addEventListener('pointerdown', on);
      b.addEventListener('pointerup', off);
      b.addEventListener('pointercancel', off);
      b.addEventListener('pointerleave', off);
    }
  }

  setTouch() {
    if (!this.touch) { this.touch = true; document.body.classList.add('touch'); }
  }

  showStick(s) {
    const el = s === this.L ? this.stickL : this.stickR;
    el.classList.toggle('on', s.id !== null);
    if (s.id === null) return;
    el.style.left = s.ox + 'px'; el.style.top = s.oy + 'px';
    let dx = s.x - s.ox, dy = s.y - s.oy;
    const l = Math.hypot(dx, dy), m = 46;
    if (l > m) { dx *= m / l; dy *= m / l; }
    el.firstElementChild.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  // `eye` is true while the view is first person: arrows and the right thumb then turn
  // the heading instead of pointing it.
  sample(eye = false) {
    const k = this.keys, has = (c) => k.has(c);
    const o = { mx: 0, my: 0, aim: null, fire: false, lift: 0, wshift: 0, foldUp: this.edges.foldUp, foldDown: this.edges.foldDown,
      pause: this.edges.pause, mute: this.edges.mute, view: this.edges.view, usePointer: false, turn: 0 };
    this.edges.foldUp = this.edges.foldDown = this.edges.pause = this.edges.mute = this.edges.view = false;
    o.mx = (has('KeyD') ? 1 : 0) - (has('KeyA') ? 1 : 0);
    o.my = (has('KeyW') ? 1 : 0) - (has('KeyS') ? 1 : 0);
    o.lift = (has('Space') || has('KeyR') || this.held.up ? 1 : 0) - (has('ShiftLeft') || has('ShiftRight') || has('KeyF') || has('KeyC') || this.held.down ? 1 : 0);
    o.wshift = (has('KeyE') || this.held.ana ? 1 : 0) - (has('KeyQ') || this.held.kata ? 1 : 0);
    const ax = (has('ArrowRight') ? 1 : 0) - (has('ArrowLeft') ? 1 : 0), ay = (has('ArrowUp') ? 1 : 0) - (has('ArrowDown') ? 1 : 0);
    if (eye && (ax || ay)) { o.turn = ax; o.fire = true; }
    else if (ax || ay) { o.aim = Math.atan2(ay, ax); o.fire = true; }
    else if (this.aimSrc === 'mouse' && this.pointer.seen && !this.touch) { o.usePointer = true; o.fire = this.pointer.down; }
    const dead = 9, full = 46;
    if (this.L.id !== null) {
      const dx = this.L.x - this.L.ox, dy = this.L.y - this.L.oy, l = Math.hypot(dx, dy);
      if (l > dead) { const m = Math.min(1, (l - dead) / (full - dead)); o.mx = (dx / l) * m; o.my = (-dy / l) * m; }
    }
    if (this.R.id !== null) {
      const dx = this.R.x - this.R.ox, dy = this.R.y - this.R.oy, l = Math.hypot(dx, dy);
      if (eye) { o.turn = Math.max(-1, Math.min(1, dx / full)); o.fire = true; o.usePointer = false; }
      else if (l > dead) { o.aim = Math.atan2(-dy, dx); o.fire = true; o.usePointer = false; }
    }
    return o;
  }
}
