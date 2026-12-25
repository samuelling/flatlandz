// Runs the loop and turns the pages.
import { clamp, smooth, smoother } from './core.js';
import { Sim } from './sim.js';
import { Director, PLATES, PART2 } from './script.js';
import { loadModels, loadBrush } from './view/assets.js';
import { Painter } from './view/painter.js';
import { Overlay } from './view/overlay.js';
import { Fx } from './view/fx.js';
import { Input } from './input.js';
import { UI, chart } from './ui.js';
import { Sound } from './audio.js';
import { APP, INFO, ready, keep, awake, feel, ratchet } from './app.js';

const $ = (id) => document.getElementById(id), body = document.body, Q = new URLSearchParams(location.search);
// (the app keeps a second copy, for the day iOS clears the first)
const store = { get() { try { return JSON.parse(localStorage.getItem('flatlandz')) || INFO.saved || {}; } catch { return INFO.saved || {}; } }, set(o) { const all = { ...this.get(), ...o }; keep(all); try { localStorage.setItem('flatlandz', JSON.stringify(all)); } catch { /* private window */ } } };

const input = new Input($('stage')), ui = new UI(input), sound = new Sound(), ov = new Overlay($('ov'));
const phone = Q.has('phone') || Math.min(screen.width, screen.height) < 600;
let painter, G, D, fx, state = 'title', last = 0, demo = 0, clip = 0, clipTo = 0, seen = store.get(), over = 0, plate0 = 0, pace = 1 / 60;
sound.on = seen.sound !== false; ov.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ================================================================ sizes
const probe = $('probe');
function resize() {
  const W = innerWidth, H = innerHeight, d = Math.min(devicePixelRatio || 1, 3), c = getComputedStyle(probe), px = (k) => parseFloat(c[k]) || 0;
  painter.resize(W, H, d); ov.resize(W, H, Math.min(d, phone ? 3 : 2), { t: px('paddingTop'), r: px('paddingRight'), b: px('paddingBottom'), l: px('paddingLeft') }); input.rail = ov.rail; frameFig();
}
let fig = { x: 0, y: 0, w: 1, h: 1 };
function frameFig() { const r = $('fig').getBoundingClientRect(); fig = { x: r.left, y: r.top, w: Math.max(40, r.width), h: Math.max(40, r.height) }; }

// The title page has a window onto the flying valley. Beginning opens it to the whole screen.
function window_() {
  const W = innerWidth, H = innerHeight, k = 1 - smoother(clip), c = $('gl');
  if (k <= 0.0005) { if (c.style.clipPath) c.style.clipPath = ''; painter.shift = [0, 0]; ov.win = null; return; }
  ov.win = [fig.x * k, fig.y * k, W - (W - fig.x - fig.w) * k, H - (H - fig.y - fig.h) * k];
  c.style.clipPath = `inset(${fig.y * k}px ${(W - fig.x - fig.w) * k}px ${(H - fig.y - fig.h) * k}px ${fig.x * k}px)`;
  painter.shift = [((fig.x + fig.w / 2) / W * 2 - 1) * k, (1 - (fig.y + fig.h / 2) / H * 2) * k];
}

// ================================================================ the figure on the title page flies itself
function attract() {
  G = new Sim(1884 + ((Math.random() * 60) | 0), PLATES[0].land, PLATES[0].opts); G.god = true; G.quiet = true; D = null; fx = new Fx(); demo = 0; G.reach = [1, 4]; G.P.p[1] = -20; G.jump(3); G.P.base = 8; ui.G = G; ui.D = null; ui.clear();
  for (let i = 0; i < 50; i++) G.step({ mx: 0, my: 0.4, ws: 0, dial: 0, goto: 0, fire: false }, 1 / 60); G.events.length = 0;
}
const TOUR = [[4, 9], [3, 7], [2, 9], [1, 6], [2, 6], [3, 6]];
function pilot(dt) {
  demo += dt;
  const P = G.P.p, d = (G.helper ||= Object.assign(Object.create(Director.prototype), { G }));
  if (!G.motion && demo > (G.nextT || 6)) { const i = (G.tour = ((G.tour ?? -1) + 1) % TOUR.length); G.foldTo(TOUR[i][0], 6); G.nextT = demo + 6 + TOUR[i][1]; }
  if (demo > (G.nextW || 1.6)) {
    G.nextW = demo + (G.foes.length > 9 ? 2 : 4.6); const n = G.foes.length > 9 ? -1 : (G.wave = (G.wave ?? -1) + 1) % 5;
    if (n === 0) d.around('glome', 7, { r: 24, h: 8, v: 5 }); else if (n === 1) { d.at('ring', { r: 17, a: 0.3, h: 9 }); d.at('keep', { r: 18, a: -0.6, h: 7 }); } else if (n === 2) d.worm(14, { r: 28, a: 0.8, h: 9 }); else if (n === 3) { d.at('shell', { r: 16, a: 0.4, h: 10 }); d.pack('glome', 6, { r: 25, a: -1, h: 8 }); } else d.flock('glome', 16, { h: 9 });
  }
  // a wide slow loop through the valley, giving way to whatever gets too close
  let x = 25 * Math.sin(demo * 0.19) - P[0], y = 25 * Math.sin(demo * 0.27 + 1.2) - P[1]; const l = Math.max(9, Math.hypot(x, y)); x /= l; y /= l;
  for (const f of G.foes) if (f.present && !f.dead) { const a = P[0] - f.p[0], b = P[1] - f.p[1], q = Math.hypot(a, b) || 1, r = f.R + 6; if (q < r) { x += (a / q) * 1.6 * (1 - q / r); y += (b / q) * 1.6 * (1 - q / r); } }
  return { mx: 0.7 * (x * G.R[0] + y * G.R[1]), my: 0.7 * (x * G.F[0] + y * G.F[1]), ws: G.a[3] > 0.5 ? 0.55 * Math.sin(demo * 0.33) : 0, dial: 0, goto: 0, dash: false, fire: true, aim: null };
}
function caption() {
  const v = G.vd, r = Math.round(v), at = Math.abs(v - r) < 0.03;
  const t = at ? ['', 'One valley in one dimension: a line. What stands on it is everything the line passes through.', 'The same valley in two dimensions: a page. Every outline is a cut through a solid thing.', 'The same valley in three.', 'The same valley in four. To the left is its winter and to the right its autumn, both as real as here.'][r]
    : v < 2 ? `${v.toFixed(1)} dimensions. The slit in the page is opening.` : v < 3 ? `${v.toFixed(1)} dimensions. The page is sinking through the valley like a tide going out.` : `${v.toFixed(1)} dimensions. The seasons are coming apart.`;
  ui.put('cap', t, (x) => { $('cap').textContent = x; });
}

// ================================================================ turning pages
function begin(i = 0, endless = false) {
  if (state !== 'title' && state !== 'dead' && state !== 'fin') return;
  sound.start(); body.classList.add('going'); plate0 = i; clipTo = 1; over = 0;
  $('veil').classList.add('on');
  setTimeout(() => launch(i, endless), 520);
}
function launch(i, endless, seed = 1884 + ((Math.random() * 400) | 0)) {
  const p = PLATES[i]; G = new Sim(seed, p.land, p.opts); G.season = G.P.p[3] = endless ? 0 : p.season || 0; fx = new Fx(); D = new Director(G, ui, i, endless); G.jump(endless ? 3 : p.dim);
  if (i || endless) { G.P.base = 7; for (let k = 1; k <= Math.min(i, 5); k++) handout(); }
  ui.G = G; ui.D = D; ui.held = false; ui.clear(); ui.was = {}; ov.trace.length = 0; ov.filled = 0; clip = clipTo = 1; state = 'play';
  body.className = 'play' + (input.touch ? ' touch' : ''); $('end').hidden = true; $('veil').classList.remove('on');
}
// starting late, you are given what you would have picked up on the way
function handout() { const pool = D.constructor.TOOLS.filter((t) => (D.tools[t.id] || 0) < t.max), t = pool[(G.rand() * pool.length) | 0]; if (t) { D.tools[t.id] = (D.tools[t.id] || 0) + 1; t.on(G.mods, G); } }

function revive() {
  // the same flight goes on from the head of the plate you were on
  $('end').hidden = true; body.classList.remove('over'); state = 'play'; if (D) D.lawless(); G.selves.length = 0; G.P.swing = 0;
  const P = G.P; P.alive = true; P.hp = P.hpMax; P.inv = 3; P.v = [0, 0, 0, 0]; G.foes = []; G.bolts = []; G.shots = []; G.pull = 0; G.point = 0; G.tension = 1; G.continues++; G.freeTension = false; G.motion = null; G.eyeTarget = 0;
  const old = D, i = Math.max(0, Math.min(PLATES.length - 1, old.i)); D = new Director(G, ui, old.endless || old.won ? 0 : i, old.endless || old.won); D.tools = old.tools; ui.D = D; ui.clear();
}

function finish(won) {
  const n = G.kills.reduce((a, b) => a + b, 0), best = Math.max(seen.best || 0, G.score), hi = G.score > (seen.best || 0) && (seen.best || 0) > 0; seen.best = best; store.set({ best, done: seen.done || won });
  if (won) seen.done = true;
  const p = D.plate || PLATES[0], where = p.no.startsWith('App') ? p.no : `Plate ${p.no}, ${p.name}`;
  $('endH').textContent = won ? 'Flatlandz, entire' : 'Here the line ends';
  $('endP').textContent = `${won ? 'The whole of it, down to a point and out again.' : `You reached ${where}.`} ${Math.round(G.score).toLocaleString('en-US')} points, ${n} broken, ${G.hits} ${G.hits === 1 ? 'hit' : 'hits'} taken${G.threaded ? `, ${G.threaded} ${G.threaded === 1 ? 'ring' : 'rings'} threaded` : ''}${G.continues ? `, continued ${G.continues === 1 ? 'once' : G.continues + ' times'}` : ''}.${hi ? ' Your best yet.' : ''}`;
  $('again').textContent = won ? 'Keep flying' : D.endless || D.won ? 'Go again' : `Again from plate ${p.no}`;
  $('end').hidden = false; $('end').classList.toggle('won', won); body.classList.add('over');
  $('chart').innerHTML = chart(G, Math.round($('chart').clientWidth || 700)); state = won ? 'fin' : 'dead';
}
ui.onFin = () => finish(true);
ui.onPlate = (i) => { if (i > (seen.far || 0)) { seen.far = i; store.set({ far: i }); } };

function toTitle() {
  $('veil').classList.add('on');
  setTimeout(() => { $('end').hidden = $('pause').hidden = true; body.className = 'title' + (input.touch ? ' touch' : ''); attract(); state = 'title'; clip = clipTo = 0; contents(); frameFig(); window_(); $('veil').classList.remove('on'); sound.pause(false); }, 480);
}
function contents() {
  // every plate is open from the start, as in any book; the ones you have reached are in ink
  const far = Q.has('all') ? 99 : seen.far || 0, box = $('plates'); box.textContent = ''; document.documentElement.classList.toggle('known', far > 0); $('endless').hidden = !(seen.done || Q.has('all'));
  for (const [name, a, b] of [['Part I, This World', 0, PART2], ['Part II, Other Worlds', PART2, PLATES.length]]) { const p = document.createElement('p'), s = document.createElement('span'); s.className = 'lbl'; s.textContent = name; p.append(s); for (let i = a; i < b; i++) { const q = document.createElement('button'); q.textContent = PLATES[i].no; q.title = PLATES[i].name; q.setAttribute('aria-label', `Plate ${PLATES[i].no}, ${PLATES[i].name}`); if (i > far) q.className = 'new'; q.onclick = () => begin(i); p.append(q); } box.append(p); }
}
function pause(on) {
  if (on && state === 'play') { state = 'pause'; $('pause').hidden = false; body.classList.add('over'); sound.pause(true); label(); rate(); }
  else if (!on && state === 'pause') { state = 'play'; $('pause').hidden = true; body.classList.remove('over'); sound.pause(false); last = 0; }
}
// builds under test say how fast they run, since that can only be learned on the phone itself
function rate() { $('rate').hidden = !INFO.test; if (INFO.test) $('rate').textContent = `${Math.round(1 / pace)} frames a second, painted at ${(painter.rw * painter.rh / 1e6).toFixed(2)} megapixels. Version ${INFO.version}.`; }
const label = () => { $('sound').textContent = sound.on ? 'Sound on' : 'Sound off'; };
const flip = () => { sound.set(!sound.on); store.set({ sound: sound.on }); label(); };
function eye() { if (state === 'play') G.eyeTarget = G.eyeTarget ? 0 : 1; }

$('begin').onclick = () => begin(0); $('endless').onclick = () => begin(0, true); $('again').onclick = () => { if (state === 'fin') { ui.held = false; $('end').hidden = true; body.classList.remove('over'); state = 'play'; } else revive(); };
$('home').onclick = $('quit').onclick = toTitle; $('resume').onclick = () => pause(false); $('sound').onclick = flip; $('bPause').onclick = () => pause(true); $('bEye').onclick = eye;
input.wake = () => sound.wake(); $('fig').onclick = () => { if (state === 'title') begin(0); };
input.on = { eye, sound: flip, pause: () => (state === 'pause' ? pause(false) : pause(true)) };
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(true); sound.pause(true); } else if (state === 'title') sound.pause(false); });
$('gl').addEventListener('webglcontextlost', (e) => { e.preventDefault(); pause(true); }); $('gl').addEventListener('webglcontextrestored', () => location.reload());
// on an iPhone the only way to the whole screen is the Home Screen
if (!APP && /iPhone|iPod/.test(navigator.userAgent) && !navigator.standalone) $('home_').hidden = false;
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// ================================================================ the loop
// Bars are counted by the music when there is any, so that what lands on the beat lands on the one you hear.
let lead = null; const BAR = 2.4;
function tempo(dtr) {
  const b = state === 'play' ? sound.clock() : null; if (b === null) { lead = null; G.beatOutside = false; if (G.barOff) { G.beatOutside = true; G.bar += dtr / BAR; } return; }
  if (!G.beatOutside || lead === null) lead = Math.round(G.bar - b); G.beatOutside = true; G.barOff = true; const to = b + lead, e = to - G.bar; if (Math.abs(e) > 0.75) lead = Math.round(G.bar - b); G.bar += Math.max(0, dtr / BAR + clamp(e, -0.3, 0.3) * Math.min(1, dtr * 3.5));
}
function advance(dtr, inp) {
  tempo(dtr); const dt = G.step(inp, dtr); G.dtLast = dt;
  if (D && !(ui.held && D.won && G.point <= 0 && !G.motion)) D.step(dt);
  for (const e of G.events) { if (e.type === 'wrap') { painter.cx += e.d[0]; painter.cy += e.d[1]; } fx.event(e, G); sound.event(e, G); feel(e, G); if (e.type === 'kill') buzz(e); }
  G.events.length = 0; ratchet(G); fx.step(dt, dtr, G);
}
let buzzT = 0; function buzz(e) { if (input.touch && navigator.vibrate && e.big && performance.now() - buzzT > 200) { buzzT = performance.now(); navigator.vibrate(18); } }

function tick(dtr) {
  if (state === 'title') { advance(dtr, pilot(dtr)); caption(); }
  else if (state !== 'pause') {
    input.target = G.tide + G.pull; input.openW = G.a[3] > 0.25; input.span = G.span; input.line = G.P.fwd !== 0; input.locked = G.reach[0] === G.reach[1] && !(G.law && G.law.phi > 0);
    const inp = input.sample(dtr);
    ui.aiming = input.aiming() && G.a[1] > 0.3;
    if (state === 'play' && G.P.alive) { if (ui.aiming) { inp.aim = painter.aim(input.mouse.x, input.mouse.y, G); inp.pick = painter.pick(input.mouse.x, input.mouse.y, G); } } else { inp.mx = inp.my = inp.ws = inp.dial = inp.goto = 0; inp.dash = inp.fire = false; inp.wdrag = null; }
    advance(dtr, inp);
    if (state === 'play' && !G.P.alive && (over += dtr) > 2.3) { over = 0; finish(false); }
  }
  clip = clamp(clip + Math.sign(clipTo - clip) * (dtr / 1.5), 0, 1);
}
function draw(dtr) { window_(); painter.render(G, fx, dtr); ov.draw(G, painter, fx, ui, dtr); if (state !== 'title') ui.frame(G, dtr); }

function loop(t) {
  requestAnimationFrame(loop);
  if (last && t - last < 10.5) return;             // a 120 Hz screen gets every other frame: same picture, half the battery
  const dtr = last ? clamp((t - last) / 1000, 0.001, 1 / 24) : 1 / 60; last = t; awake(state === 'play');
  if (state === 'pause') return;
  if (state === 'play') pace += (dtr - pace) * 0.02;
  tick(dtr); draw(dtr); sound.dark = !!(D && (D.hearts || (G.law && G.law.kind === 'one'))); sound.update(G, dtr);
}

// ================================================================ go
try {
  const [, brush] = await Promise.all([loadModels(), loadBrush('assets/brush.webp')]);
  painter = new Painter($('gl'), { brush }, Q.has('q') ? +Q.get('q') : phone ? 1 : 2, phone); painter.adapt = !Q.has('q');
  ui.lineX = () => painter.lineX - painter.band - 8;
  attract(); resize(); contents(); label(); addEventListener('resize', resize); new ResizeObserver(resize).observe(probe, { box: 'border-box' });   // (the notch can make itself known late)
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(frameFig);
  if (matchMedia('(pointer: coarse)').matches) input.setTouch(true);
  // meet every shader once now, so no fold ever stutters on its first appearance
  if (!Q.has('still')) { painter.warm = true; for (const v of [2.5, 2, 4, 3]) { G.jump(v); draw(1 / 60); } painter.warm = false; painter.stale = true; } G.jump(3);
  body.classList.remove('loading');
  window.T = { painter, ov, ui, input, sound, begin, launch, finish, pause, toTitle, tick, draw, advance, get G() { return G; }, get D() { return D; }, get fx() { return fx; }, get state() { return state; }, set(s) { state = s; }, ready: true };
  if (!Q.has('still')) requestAnimationFrame(loop);
  ready(); sound.load();
} catch (e) {
  console.error(e);
  $('cap').textContent = 'This needs WebGL 2, and this browser did not provide it.';
}
