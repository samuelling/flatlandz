// The same page also runs inside the iPhone app (ios/). What a web view cannot do by itself goes
// through the app there: knocks you feel in your hand, a copy of your progress that iOS will not
// clear away, a screen that stays lit while you fly. In a browser all of this does nothing.
const W = globalThis.window || {}, port = W.webkit && W.webkit.messageHandlers && W.webkit.messageHandlers.flatlandz;
export const APP = !!(W.FLATLANDZ && port), INFO = W.FLATLANDZ || {};
const say = (m) => { if (APP) port.postMessage(m); };

export const ready = () => say({ t: 'ready' });
export const keep = (all) => say({ t: 'keep', v: JSON.stringify(all) });
let lit = false;
export function awake(on) { if (on !== lit) { lit = on; say({ t: 'awake', on }); } }

// ---------------------------------------------------------------- what you feel
// Each knock is [which, how hard, milliseconds from now]. `gap` keeps a crowd of small ones from
// running together into a buzz; the ones that matter always get through.
let last = -1e9;
function knock(list, gap = 0) { const n = performance.now(); if (n - last < gap) return; last = n; say({ t: 'feel', k: list }); }

export function feel(e, G) {
  if (!APP || G.quiet) return;
  const yours = G.yours > 0;
  switch (e.type) {
    case 'dim': knock([['rigid', yours ? 0.9 : 0.5]]); break;                                  // the world clicks over from one dimension to the next
    case 'pulse': knock([['heavy', 0.85]]); break;                                             // and lands
    case 'arrive': if (!e.yours) knock([['soft', 0.7]]); break;
    case 'snap': knock([['rigid', 1], ['heavy', 0.8, 60]]); break;
    case 'kill': if (e.big) knock([['heavy', 1], ['soft', 0.8, 90], ['soft', 0.5, 180]]); else knock([['light', 0.6]], 70); break;
    case 'graze': knock([['light', 0.3]], 90); break;
    case 'dash': knock([['soft', 0.55]]); break;
    case 'about': knock([['rigid', 0.4]]); break;
    case 'through': knock([['rigid', 0.9], ['light', 0.5, 50]]); break;
    case 'press': knock([['heavy', 0.35 + 0.5 * e.n]]); break;
    case 'bump': knock([['light', 0.5]], 120); break;
    case 'hurt': knock([['heavy', 1], ['rigid', 0.9, 70], ['heavy', 0.6, 150]]); break;
    case 'dead': case 'burst': knock([0, 1, 2, 3, 4, 5, 6].map((i) => ['heavy', 1 - i * 0.12, i * 110])); break;
    case 'roar': knock([0, 1, 2, 3, 4, 5, 6, 7].map((i) => ['soft', 1 - i * 0.09, i * 95])); break;
    case 'thread': knock([['light', 0.7], ['light', 0.85, 60], ['rigid', 0.7, 120]]); break;
    case 'tool': case 'insight': case 'unhurt': knock([['good', 1]]); break;
    case 'nought': if (e.k === 'come') { if (e.you) knock([['light', 0.5, e.at * 1000 - 60], ['light', 0.5, e.at * 1000 + 40]]); else knock([['soft', 0.9, e.at * 1000]]); } else if (e.k === 'hit') knock([['rigid', 0.6 + 0.13 * e.q]]); break;      // in Pointland you can go by touch alone
    case 'rank': case 'across': case 'home': knock([['rigid', e.type === 'home' ? 0.3 : 0.7]], e.type === 'home' ? 60 : 0); break;
    case 'step': knock([['heavy', 0.5]], 60); break;
    case 'side': if (e.corner) knock([['rigid', 0.9], ['soft', 0.6, 50]]); break;
    case 'perhaps': knock([['soft', 0.9], ['soft', 0.4, 120]]); break;
    case 'clang': case 'stop': case 'amen': knock([['heavy', 1], ['rigid', 0.8, 45]]); break;
    case 'flip': knock([0, 1, 2, 3, 4].map((i) => ['light', 0.4 + i * 0.12, i * 110])); break;
    case 'crunch': knock([['heavy', 1], ['heavy', 0.8, 60], ['heavy', 0.6, 120]]); break;
    case 'trumpet': knock([0, 1, 2, 3, 4, 5].map((i) => ['soft', 0.9 - i * 0.1, i * 130])); break;
    case 'fall': case 'fell': knock([0, 1, 2, 3, 4].map((i) => ['heavy', 1 - i * 0.16, i * 90])); break;
    case 'mend': case 'clean': knock([['light', 0.8], ['light', 0.8, 110]]); break;
  }
}

// Turning the dimension yourself runs over a ratchet: a small tooth at every eighth.
let tooth = 0;
export function ratchet(G) {
  if (!APP || G.quiet) return;
  const n = Math.floor(G.vd * 8 + 1e-6); if (n === tooth) return; tooth = n;
  if (G.yours > 0 && Math.abs(G.vdv) > 0.04) knock([['turn', 1]], 40);
}
