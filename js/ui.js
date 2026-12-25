// Words, numbers and the sheets of paper that come and go over the picture.
import { clamp, smooth } from './core.js';

const $ = (id) => document.getElementById(id);
const comma = (n) => Math.round(n).toLocaleString('en-US');

export class UI {
  constructor(input) {
    this.input = input; this.markD = 0; this.gates = null; $('offer').hidden = true; this.aiming = false; this.D = null; this.G = null; this.held = false;
    this.no = $('no'); this.name = $('name'); this.card = $('card'); this.sayE = $('say'); this.hintE = $('hint'); this.scoreE = $('score'); this.times = $('times'); this.pips = [...document.querySelectorAll('#mult i')]; this.hull = $('hull'); this.root = document.documentElement.style;
    this.was = {}; this.shown = 0; this.t = { say: 0, hint: 0, card: 0 }; this.onFin = null; this.onPlate = null;
  }
  get mouse() { return this.input.mouse; }
  get touch() { return this.input.touch; }

  // ---------------------------------------------------------------- what the script asks for
  plate(p, i) {
    this.no.textContent = p.no; this.name.textContent = p.name; const c = this.card.firstElementChild.children; c[0].textContent = p.no.startsWith('App') ? p.no : 'Plate ' + p.no; c[1].textContent = p.name; c[1].style.setProperty('--len', p.name.length);
    this.show('card', p.law ? 2.3 : 4.6); this.hush('say'); if (this.G) this.G.ev('plate'); if (this.onPlate) this.onPlate(i);
  }
  // (on a phone the name of the plate stands where the words go, so they wait for it)
  say(text, secs) { this.sayE.textContent = text; this.show('say', secs + Math.max(0, this.t.card)); }
  hint(keys, touch, secs) { if (!secs) { this.hush('hint'); return; } this.hintE.textContent = this.touch ? touch : keys; this.show('hint', secs + Math.max(0, this.t.card)); }
  mark(d) { this.markD = d; }
  // three instruments, named in the order they hang, with the one you are nearest to in red
  offer(gates) {
    this.gates = gates; this.was.near = -1; $('offer').hidden = !gates;
    if (!gates) return;
    this.hush('say'); this.hush('hint');
    $('offer').innerHTML = '<p>Fly into the one you want.</p>' + gates.map((f) => `<div><b>${f.tool.name}</b>${f.tool.text}</div>`).join('');
  }
  fin() { this.held = true; if (this.onFin) this.onFin(); }
  bars() { const D = this.D; if (!D || !D.hearts) return null; D.hearts.label = D.hearts.name || (D.hearts.length > 2 ? 'the last of it' : 'the Bulge'); return D.hearts; }

  show(k, secs) { this.t[k] = secs; ({ say: this.sayE, hint: this.hintE, card: this.card })[k].classList.add('on'); }
  hush(k) { this.t[k] = 0; ({ say: this.sayE, hint: this.hintE, card: this.card })[k].classList.remove('on'); }
  clear() { for (const k of ['say', 'hint', 'card']) this.hush(k); this.markD = 0; this.gates = null; this.shown = this.G ? this.G.score : 0; }

  put(k, v, fn) { if (this.was[k] !== v) { this.was[k] = v; fn(v); } }

  frame(G, dt) {
    for (const k in this.t) if (this.t[k] > 0 && (this.t[k] -= dt) <= 0) this.hush(k);
    const no = G.law && G.law.kind === 'nought', k = Math.round(Math.max(smooth(0.12, 0.45, clamp(G.vd - 2, 0, 1)), no ? smooth(0, 0.3, G.point) : 0) * 24) / 24;
    this.put('k', k, () => { this.root.setProperty('--shade', k); });
    this.put('fade', no ? 1 : Math.round((1 - smooth(0, 0.3, G.point)) * 20) / 20, (v) => { this.root.setProperty('--there', v); });
    // on a line the words keep to the side of it, and nothing is said of dimensions until there is another
    const line = !G.quiet && G.vd < 1.3 && G.point < 0.5 && !!this.lineX, W = innerWidth; this.put('line', line, (v) => { document.body.classList.toggle('line', v); }); if (line) this.put('col', Math.round(this.lineX()), (v) => { this.root.setProperty('--col', v + 'px'); }); this.put('bare', !!(G.law && G.law.few), (v) => { document.body.classList.toggle('bare', v); }); void W;
    const pts = Math.max(0, G.score - (G.law && G.law.struck || 0)); this.shown += (pts - this.shown) * Math.min(1, dt * 9); if (Math.abs(pts - this.shown) < 1) this.shown = pts;
    this.put('score', Math.round(this.shown), (v) => { this.scoreE.textContent = comma(v); });
    G.recent = G.recent.filter((r) => G.t - r.t < 14); const ds = new Set(G.recent.map((r) => r.d)), key = [0, 1, 2, 3, 4, 5].map((d) => +ds.has(d)).join('') + G.span;
    this.put('mult', key, () => { this.times.textContent = ds.size > 1 ? '×' + ds.size : ''; this.pips.forEach((p, i) => { p.classList.toggle('on', ds.has(i)); p.hidden = i < G.span[0] || i > G.span[1]; }); });
    if (this.gates) { const P = G.P.p, far = (f) => Math.hypot(f.p[0] - P[0], f.p[1] - P[1]); let n = 0; this.gates.forEach((f, i) => { if (far(f) < far(this.gates[n])) n = i; }); this.put('near', n, () => { document.querySelectorAll('#offer div').forEach((d, i) => d.classList.toggle('near', i === n)); }); }
    this.put('boss', !!(this.D && this.D.hearts), (v) => { document.body.classList.toggle('boss', v); });
    this.put('hull', G.P.hp + '/' + G.P.hpMax, () => { this.hull.innerHTML = Array.from({ length: G.P.hpMax }, (_, i) => `<i class="${i < G.P.hp ? 'on' : ''}"></i>`).join(''); });
  }
}

// ================================================================ the run, as Minard drew Napoleon's army
export function chart(G, W) {
  const L = G.log; if (L.length < 4) return '';
  const small = W < 620, H = small ? 250 : 300, l = 24, r = small ? 10 : 66, t = 34, b = 46, y0 = L[0][0], y1 = L[L.length - 1][0], X = (y) => l + ((y - y0) / Math.max(1, y1 - y0)) * (W - l - r), lo = Math.min(1, ...L.map((q) => Math.round(q[1]))), hi = Math.max(4, ...L.map((q) => Math.round(q[1]))), Y = (v) => H - b - ((v - lo) / (hi - lo)) * (H - t - b), all = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const f = (n) => n.toFixed(1), clock = (s) => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0'), step = Math.max(1, Math.floor(L.length / 620)), P = L.filter((_, i) => i % step === 0 || i === L.length - 1);
  let s = `<svg viewBox="0 0 ${W} ${H}" font-family="ETBook, Palatino, Georgia, serif" font-size="${small ? 14 : 16}" fill="#16140f" role="img" aria-label="Dimension over the course of the flight">`;
  for (const v of all) s += `<text x="${l - 12}" y="${f(Y(v) + 5)}" text-anchor="end">${v}</text><path d="M${l - 7} ${f(Y(v))}h5" stroke="#16140f" stroke-width=".8"/>`;
  s += `<path d="M${l - 2} ${f(Y(lo))}V${f(Y(hi))}" stroke="#16140f" stroke-width=".8"/>`;
  let last = -99;
  for (const m of G.marks) if (m.k === 'plate') { const x = X(m.y), lab = m.no.replace('Appendix', 'A.'); s += `<path d="M${f(x)} ${t - 8}V${H - b + 8}" stroke="#c9c5b8" stroke-width=".7"/>`; if (x - last > (small ? 20 : 26)) { s += `<text x="${f(x + 3)}" y="${t - 13}" fill="#8d897e">${lab}</text>`; last = x; } }
  s += `<path d="M${P.map((q) => f(X(q[0])) + ' ' + f(Y(q[2]))).join('L')}" fill="none" stroke="#a5a196" stroke-width="1"/>`;
  // the band: its width is the hull
  const w = (hp) => Math.max(0.6, hp * (small ? 1.5 : 2.1)), up = [], dn = [];
  P.forEach((q, i) => { const a = P[Math.max(0, i - 1)], c = P[Math.min(P.length - 1, i + 1)], dx = X(c[0]) - X(a[0]) || 1, dy = Y(c[1]) - Y(a[1]), n = Math.hypot(dx, dy), k = w(q[3]) / 2; up.push(f(X(q[0]) - (dy / n) * k) + ' ' + f(Y(q[1]) + (dx / n) * k)); dn.push(f(X(q[0]) + (dy / n) * k) + ' ' + f(Y(q[1]) - (dx / n) * k)); });
  s += `<path d="M${up.join('L')}L${dn.reverse().join('L')}Z" fill="#a8261d" fill-opacity=".82"/>`;
  s += `<path d="${G.marks.filter((m) => m.k === 'kill' && m.y <= y1 + 1).map((m) => `M${f(Math.min(W - r, X(m.y)))} ${H - b + 14}v${m.f === 'glome' || m.f === 'bead' ? 7 : 13}`).join('')}" stroke="#16140f" stroke-width=".7" stroke-opacity=".6"/>`;
  for (const m of G.marks) if (m.k === 'hit') s += `<path d="M${f(X(m.y) - 3.5)} ${f(Y(m.d) - 3.5)}l7 7m0 -7l-7 7" stroke="#16140f" stroke-width="1.3"/>`;
  const e = L[L.length - 1]; if (!small) s += `<text x="${f(X(e[0]) + 10)}" y="${f(Y(e[1]) + 5)}" fill="#a8261d">${comma(G.score)}</text>`;
  s += `<text x="${l}" y="${H - 6}" fill="#8d897e">${clock(y0)}</text><text x="${W - r}" y="${H - 6}" text-anchor="end" fill="#8d897e">${clock(y1)}</text>`;
  return s + '</svg>';
}
