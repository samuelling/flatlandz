// Bulgeland: boot, loop, and the hand-off between the page views and the painted views.
import { clamp, smooth, lerp, eyeFov, eyeBand } from './util.js';
import { loadAssets, loadImage } from './assets.js';
import { newState, update, requestShift, spawnEnemy, startTide, startEdge, forceVd, setView } from './world.js';
import { Page } from './page.js';
import { Paint } from './paint.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Hud, TitleFigure } from './hud.js';
import { Director } from './director.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), glc = $('gl'), pageEl = $('page'), reticle = $('reticle'), threatL = $('threatL'), threatR = $('threatR');
let page, paint, input, sound, hud, director, fig;
let S = null, running = false, paused = false, last = 0, overTimer = 0, glShown = false, pageDpr = 0, pageClear = false;

async function boot() {
  const fonts = document.fonts ? Promise.all([
    document.fonts.load('12px ETBook'), document.fonts.load('italic 12px ETBook'), document.fonts.load('600 12px ETBook'),
  ]).catch(() => 0) : Promise.resolve();
  const [, brush, daubs] = await Promise.all([loadAssets(), loadImage('assets/brush.png'), loadImage('assets/daubs.png'), fonts]);
  page = new Page($('pageCanvas'));
  try { paint = new Paint(glc, { brush, daubs }); }
  catch (e) { console.error(e); paint = null; }
  input = new Input(stage);
  sound = new Sound();
  hud = new Hud();
  fig = new TitleFigure($('titleFig'));
  resize();
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 200));
  document.addEventListener('visibilitychange', () => { if (document.hidden && running) setPaused(true); });

  const go = $('btnBegin');
  go.disabled = false;
  go.textContent = paint ? 'Begin' : 'Begin (1D and 2D only: no WebGL here)';
  go.addEventListener('click', start);
  $('btnAgain').addEventListener('click', start);
  $('btnResume').addEventListener('click', () => setPaused(false));
  $('btnPause').addEventListener('click', () => setPaused(true));
  $('btnMute').addEventListener('click', toggleMute);
  $('btnEye').addEventListener('click', () => toggleView());

  S = newState();              // a quiet world behind the title page
  requestAnimationFrame(frame);
  window.__bulge = {
    get S() { return S; }, get paint() { return paint; }, get director() { return director; }, get input() { return input; },
    start, shift: (d) => requestShift(S, d, true), spawn: (t, o) => spawnEnemy(S, t, o),
    setDim: (d) => forceVd(S, d), view: (on) => setView(S, on), tide: (lo, hi, period, cycles) => startTide(S, lo, hi, period, cycles), edge: (other, hold, into) => startEdge(S, other, hold, into),
  };
}

function resize() {
  const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2.5);
  pageDpr = Math.min(dpr, 2);
  page.resize(W, H, pageDpr);
  if (paint) paint.resize(W, H, dpr);
}

function start() {
  sound.init();
  S = newState();
  if (paint) paint.tgt = undefined;
  director = new Director(S, hud, sound, () => input.touch);
  $('title').hidden = true; $('over').hidden = true; $('paused').hidden = true;
  $('btnEye').textContent = 'eye';
  hud.show(true);
  hud.warn(''); hud.hint('');
  sound.setDim(1);
  running = true; paused = false; overTimer = 0;
  director.begin();
}

function setPaused(p) {
  if (!running) return;
  paused = p;
  $('paused').hidden = !p;
  if (sound.ctx) p ? sound.ctx.suspend() : sound.ctx.resume();
}

// Step into the craft's own eye, or back out.
function toggleView() {
  if (!running || paused) return;
  setView(S, !S.fpTarget);
}

function toggleMute() {
  sound.setMuted(!sound.muted);
  $('btnMute').textContent = sound.muted ? 'sound off' : 'sound';
}

function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
  last = t;
  const W = innerWidth, H = innerHeight;

  if (!$('title').hidden) fig.draw(dt);

  const eye = S.fp > 0.5;
  const inp = input.sample(eye);
  if (inp.mute) toggleMute();
  if (inp.view) toggleView();
  if (inp.pause && running) setPaused(!paused);

  if (running && !paused) {
    if (inp.usePointer && eye) {
      // from the inside the pointer steers: the further from the middle, the faster the turn
      const xn = (input.pointer.x - W / 2) / (W / 2), m = Math.abs(xn);
      inp.turn = m < 0.14 ? 0 : Math.sign(xn) * Math.pow((m - 0.14) / 0.86, 1.4);
    } else if (inp.usePointer) {
      const P = S.player, ptr = input.pointer;
      if (S.vd <= 2 || !paint) {
        const dx = ptr.x - W / 2, dy = -(ptr.y - H / 2);
        if (Math.hypot(dx, dy) > 6) inp.aim = Math.atan2(dy, dx);
      } else {
        const a = paint.aimFrom(ptr.x, ptr.y, P);
        if (a !== null) inp.aim = a;
      }
    }
    if (inp.foldUp && !requestShift(S, 1) && S.foldEnabled && !S.shift) hud.hint(S.dim === 4 ? 'There is no fifth view here.' : 'No fold charge yet.', 1500);
    if (inp.foldDown && !requestShift(S, -1) && S.foldEnabled && !S.shift) hud.hint(S.dim === 1 ? 'Nothing below a line.' : 'No fold charge yet.', 1500);
    if (!paint && S.vd > 2) forceVd(S, 2);
    director.update(dt);
    update(S, inp, dt);
    for (const ev of S.events) {
      switch (ev.type) {
        case 'shot': sound.shot(); break;
        case 'hit': sound.hit(ev.boss); break;
        case 'kill': sound.kill(); break;
        case 'hurt': sound.hurt(); if (navigator.vibrate) navigator.vibrate(40); break;
        case 'enter': sound.enter(); break;
        case 'spine': sound.spine(); break;
        case 'shift': sound.shift(ev.from, ev.to, ev.dur); break;
        case 'tide': case 'edge': sound.swell(ev.lo, ev.hi); break;
        case 'view':
          sound.swoop(ev.fp);
          $('btnEye').textContent = ev.fp ? 'step out' : 'eye';
          if (ev.fp) hud.hint(input.touch ? 'From the inside: left thumb moves, right thumb turns and fires.' : 'From the inside: W S forward and back, A D strafe, the mouse or \u2190 \u2192 turn. V steps out.', 8000);
          break;
        case 'dead': overTimer = 1.8; break;
      }
    }
    S.events.length = 0;
    if (overTimer > 0) {
      overTimer -= dt;
      if (overTimer <= 0) {
        running = false;
        hud.show(false);
        hud.over(S, director.won ? 'The Bulge is resolved; the survey ends' : 'The survey ends');
      }
    }
    sound.setVd(S.vd);
    hud.frame(S);
  }

  // ------------------------------------------------ draw
  // Up to two dimensions: the page. Above three: the painting. Between two and three the
  // page is handed to the painter, who lays it in the scene as a sheet at your height;
  // or, seen from the inside, the painting is squeezed into the eye's band on the page.
  const vd = S.vd, e = smooth(0, 1, S.fp), inside = e >= 0.5;
  let clear = false;
  if (vd <= 2.0001 || !paint) {
    if (glShown) { glc.style.visibility = 'hidden'; glShown = false; }
    if (page.dpr !== pageDpr) page.resize(W, H, pageDpr);
    pageEl.style.opacity = 1; pageEl.style.display = '';
    page.draw(S, Math.min(vd, 2), 1, S.fp, 0);
  } else {
    if (!glShown) { glc.style.visibility = 'visible'; glShown = true; }
    const tau = clamp(vd - 2, 0, 1);
    if (inside) {
      paint.render(S, vd, dt, null);
      if (tau < 0.93) {
        if (page.dpr !== pageDpr) page.resize(W, H, pageDpr);
        page.draw(S, 2, 0, S.fp, tau);
        pageEl.style.display = ''; pageEl.style.opacity = 1 - smooth(0.6, 0.92, tau);
        clear = true;
      } else pageEl.style.display = 'none';
    } else {
      const sheet = tau < 0.97;
      if (sheet) {
        // the sheet is a texture now, so it need not be drawn at full retina size
        const d = Math.min(pageDpr, 1.5);
        if (page.dpr !== d) page.resize(W, H, d);
        page.draw(S, 2, 1 - smooth(0.1, 0.34, tau));
      }
      paint.render(S, vd, dt, sheet ? page.c : null);
      const a = 1 - smooth(0.015, 0.08, tau);
      if (a > 0.004) { pageEl.style.display = ''; pageEl.style.opacity = a; }
      else pageEl.style.display = 'none';
    }
  }
  if (clear !== pageClear) { pageClear = clear; pageEl.classList.toggle('clear', clear); }

  // first-person furniture over the painting: a reticle, and a mark for what is beside or behind you
  const fpPaint = running && e > 0.6 && vd > 2 && S.player.alive;
  const tauR = clamp(vd - 2, 0, 1);
  reticle.style.opacity = fpPaint ? smooth(0.35, 0.9, tauR) : 0;
  if (fpPaint) reticle.style.top = lerp(eyeBand(W, H).yc, H / 2, smooth(0.1, 1, tauR)).toFixed(1) + 'px';
  let tl = 0, tr = 0;
  if (fpPaint && vd > 2.6) {
    const P = S.player, hF = eyeFov(W, H).h;
    for (const en of S.enemies) {
      if (!en.present) continue;
      const dx = en.p[0] - P.p[0], dy = en.p[1] - P.p[1], d = Math.hypot(dx, dy);
      if (d > 18) continue;
      let rel = P.aim - Math.atan2(dy, dx);
      rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      if (Math.abs(rel) < hF * 0.45) continue;
      const k = clamp(1.25 - d / 18, 0, 1);
      if (rel > 0) tr = Math.max(tr, k); else tl = Math.max(tl, k);
    }
  }
  threatL.style.opacity = tl; threatR.style.opacity = tr;
}

boot().catch((e) => {
  console.error(e);
  const b = $('btnBegin');
  if (b) b.textContent = 'Could not load: ' + e.message;
});
