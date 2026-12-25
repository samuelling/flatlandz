#!/usr/bin/env python3
"""render.py [out folder] [sections]: plays the score and writes it to assets/sound/ as the game wants it.

One tune, and as many voices as there are dimensions. On the line a felt piano; on the page a second, wooden voice; in space a bowed
ensemble, low strings and horns; past space a choir and wet glasses. Four sections of eight bars: A (the tune), B (its other side),
C (the tune upside down, step for step about the A in the middle of it, for the Other Worlds) and D (the same tune when something is wrong). Every section is rendered as separate parts that the game mixes by dimension (js/audio.js)."""
import sys, json, pathlib, subprocess, tempfile
import numpy as np, soundfile as sf
from scipy.signal import resample_poly
from band import *

BPM, BARS = 100, 8
Q = 60 / BPM; BAR = 4 * Q; LEN = BARS * BAR            # seconds in a beat, a bar, a section
PRE, TAIL = .15, 3.2                                   # what sounds before the first bar line, and after the last
N = PRE + LEN + TAIL
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else HERE.parent.parent / 'assets/sound'); OUT.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------- the score. chords: root, four notes; tunes: (beat, length, note)
A = dict(root=[41, 40, 38, 34, 31, 33, 34, 36],
  chord=[[57, 60, 65, 67], [55, 60, 64, 67], [57, 62, 65, 69], [58, 62, 65, 69], [58, 62, 65, 67], [57, 60, 65, 69], [58, 62, 65, 70], [55, 60, 65, 67]],
  tune=[[(0, 1.5, 72), (1.5, .5, 69), (2, 2, 77)], [(0, 1.5, 76), (1.5, .5, 72), (2, 2, 67)], [(0, 1, 69), (1, 1, 74), (2, 1, 77), (3, 1, 81)], [(0, 1.5, 79), (1.5, .5, 77), (2, 2, 74)],
        [(0, 1, 70), (1, 1, 74), (2, 1.5, 79), (3.5, .5, 77)], [(0, .5, 76), (.5, .5, 77), (1, 3, 72)], [(0, 1, 74), (1, 1, 77), (2, 1.5, 82), (3.5, .5, 81)], [(0, 2, 79), (2, 1, 77), (3, 1, 76)]],
  v2=[[(0, 4, 60)], [(0, 4, 64)], [(0, 4, 65)], [(0, 4, 65)], [(0, 4, 65)], [(0, 4, 65)], [(0, 4, 65)], [(0, 3, 65), (3, 1, 64)]],
  va=[[(0, 4, 57)], [(0, 4, 60)], [(0, 4, 60)], [(0, 2, 57), (2, 2, 62)], [(0, 4, 58)], [(0, 4, 60)], [(0, 4, 62)], [(0, 4, 60)]],
  vc=[[(0, 4, 53)], [(0, 4, 55)], [(0, 2, 57), (2, 2, 53)], [(0, 4, 53)], [(0, 2, 50), (2, 2, 53)], [(0, 4, 53)], [(0, 2, 53), (2, 2, 50)], [(0, 4, 55)]],
  choir=[[(72, 69, 60, 53)], [(72, 67, 64, 52)], [(72, 69, 65, 50)], [(74, 69, 62, 46)], [(74, 70, 65, 43)], [(77, 72, 60, 45)], [(77, 70, 62, 46)], [(79, 72, 65, 48), (76, 72, 64, 48)]],
  glass=[(0, 4, 84), (4, 2, 79), (6, 2, 76), (8, 4, 81), (12, 2, 77), (14, 2, 74), (16, 3, 82), (19, 1, 79), (20, 4, 81), (24, 2, 77), (26, 2, 82), (28, 3, 79), (31, 1, 76)])
B = dict(root=[38, 34, 33, 36, 37, 39, 41, 36],
  chord=[[57, 60, 64, 65], [57, 62, 65, 69], [57, 60, 65, 67], [55, 60, 64, 67], [56, 60, 65, 68], [55, 58, 63, 65], [57, 60, 65, 67], [55, 60, 65, 67]],
  tune=[[(0, 3, 69), (3, 1, 72)], [(0, 2, 74), (2, 1, 72), (3, 1, 69)], [(0, 3, 72), (3, 1, 69)], [(0, 4, 67)], [(0, 1, 68), (1, 1, 72), (2, 2, 77)], [(0, 2, 79), (2, 1, 77), (3, 1, 75)], [(0, 3, 77), (3, 1, 72)], [(0, 2, 67), (2, 1, 70), (3, 1, 72)]],
  v2=[[(0, 4, 64)], [(0, 4, 65)], [(0, 4, 65)], [(0, 4, 64)], [(0, 4, 65)], [(0, 4, 67)], [(0, 4, 67)], [(0, 3, 65), (3, 1, 64)]],
  va=[[(0, 4, 60)], [(0, 4, 62)], [(0, 4, 60)], [(0, 4, 60)], [(0, 4, 60)], [(0, 4, 63)], [(0, 4, 60)], [(0, 4, 60)]],
  vc=[[(0, 4, 53)], [(0, 4, 53)], [(0, 4, 53)], [(0, 4, 55)], [(0, 4, 56)], [(0, 4, 55)], [(0, 4, 57)], [(0, 4, 55)]],
  choir=[[(72, 69, 65, 50)], [(74, 69, 65, 46)], [(72, 69, 65, 45)], [(76, 67, 64, 48)], [(77, 72, 68, 49)], [(79, 70, 67, 51)], [(77, 72, 69, 53)], [(77, 72, 65, 48), (76, 70, 64, 48)]],
  glass=[(0, 4, 81), (4, 4, 77), (8, 4, 84), (12, 4, 79), (16, 4, 84), (20, 4, 82), (24, 4, 81), (28, 4, 79)])
# every step up is a step down: C5 A4 F5 becomes F5 A5 C5
C_ = dict(root=[38, 34, 33, 36, 40, 41, 33, 31], drive=True,
  chord=[[57, 60, 65, 69], [57, 62, 65, 70], [55, 60, 64, 69], [55, 60, 64, 70], [58, 60, 64, 67], [57, 60, 65, 69], [57, 60, 64, 67], [58, 62, 65, 67]],
  tune=[[(0, 1.5, 77), (1.5, .5, 81), (2, 2, 72)], [(0, 1.5, 74), (1.5, .5, 77), (2, 2, 82)], [(0, 1, 81), (1, 1, 76), (2, 1, 72), (3, 1, 69)], [(0, 1.5, 70), (1.5, .5, 72), (2, 2, 76)],
        [(0, 1, 79), (1, 1, 76), (2, 1.5, 70), (3.5, .5, 72)], [(0, .5, 74), (.5, .5, 72), (1, 3, 77)], [(0, 1, 76), (1, 1, 72), (2, 1.5, 67), (3.5, .5, 69)], [(0, 2, 70), (2, 1, 72), (3, 1, 74)]],
  v2=[[(0, 4, 65)], [(0, 4, 65)], [(0, 4, 64)], [(0, 4, 64)], [(0, 4, 64)], [(0, 4, 65)], [(0, 4, 64)], [(0, 3, 65), (3, 1, 64)]],
  va=[[(0, 4, 60)], [(0, 4, 62)], [(0, 4, 60)], [(0, 4, 60)], [(0, 4, 60)], [(0, 4, 60)], [(0, 4, 60)], [(0, 4, 58)]],
  vc=[[(0, 4, 57)], [(0, 4, 58)], [(0, 4, 57)], [(0, 4, 55)], [(0, 4, 55)], [(0, 4, 57)], [(0, 4, 55)], [(0, 2, 55), (2, 2, 50)]],
  choir=[[(74, 69, 65, 50)], [(74, 70, 65, 46)], [(76, 72, 64, 45)], [(76, 70, 67, 48)], [(79, 72, 64, 52)], [(77, 72, 69, 53)], [(76, 72, 67, 45)], [(74, 70, 67, 43)]],
  glass=[(0, 4, 81), (4, 2, 82), (6, 2, 77), (8, 4, 76), (12, 4, 79), (16, 3, 84), (19, 1, 82), (20, 4, 81), (24, 4, 79), (28, 3, 77), (31, 1, 79)])
D = dict(root=[38, 39, 38, 34, 31, 34, 39, 33],
  chord=[[57, 62, 65, 69], [58, 63, 67, 70], [57, 62, 65, 69], [58, 62, 65, 70], [58, 62, 67, 70], [58, 62, 65, 69], [58, 63, 67, 70], [57, 61, 64, 67]],
  tune=[[(0, 1.5, 74), (1.5, .5, 77), (2, 2, 81)], [(0, 1.5, 79), (1.5, .5, 75), (2, 2, 70)], [(0, 1, 69), (1, 1, 74), (2, 1, 77), (3, 1, 76)], [(0, 3, 74), (3, 1, 70)],
        [(0, 1, 70), (1, 1, 74), (2, 1.5, 79), (3.5, .5, 77)], [(0, 1, 77), (1, 1, 74), (2, 2, 81)], [(0, 1.5, 82), (1.5, .5, 79), (2, 2, 75)], [(0, 2, 76), (2, 1, 73), (3, 1, 76)]],
  v2=[[(0, 4, 65)], [(0, 4, 67)], [(0, 4, 65)], [(0, 4, 65)], [(0, 4, 67)], [(0, 4, 65)], [(0, 4, 67)], [(0, 4, 64)]],
  va=[[(0, 4, 62)], [(0, 4, 63)], [(0, 4, 62)], [(0, 4, 62)], [(0, 4, 62)], [(0, 4, 62)], [(0, 4, 63)], [(0, 4, 61)]],
  vc=[[(0, 4, 57)], [(0, 4, 58)], [(0, 4, 57)], [(0, 4, 58)], [(0, 4, 58)], [(0, 4, 57)], [(0, 4, 55)], [(0, 4, 57)]],
  choir=[[(69, 65, 62, 50)], [(70, 67, 63, 51)], [(69, 65, 62, 50)], [(70, 65, 62, 46)], [(70, 67, 62, 43)], [(69, 65, 62, 46)], [(70, 67, 63, 51)], [(69, 64, 61, 45)]],
  glass=[(0, 4, 81), (4, 4, 82), (8, 4, 81), (12, 4, 77), (16, 4, 79), (20, 4, 81), (24, 4, 82), (28, 2, 81), (30, 2, 79)])
SECTIONS = dict(a=A, b=B, d=D, c=C_)
# how each bar of a phrase is leaned on
SWELL = [.80, .72, .86, .78, .84, .80, 1.0, .82]

def run_of(part, dyn, tr=0, early=0.0, slur=True, gap=.985):
    """bars of (beat, length, note) -> one long line, slurred inside the bar"""
    o = []
    for b, notes in enumerate(part):
        for i, (q, l, m) in enumerate(notes): o.append((PRE + b * BAR + q * Q - early, l * Q * gap + (early if i == len(notes) - 1 else 0) * .5, m + tr, dyn * SWELL[b], 1 if (i and slur) else 0))
    return o

def section(name, S, r):
    st = Stage(); out = {}; dark = name == 'd'; drive = S.get('drive', False); r = np.random.default_rng(r)
    # I. felt piano, one microphone: the tune, a low note under each half bar, the pedal changed with the harmony
    x = buf(N)
    for b, notes in enumerate(S['tune']):
        for q, l, m in notes:
            v = (.50 + .10 * (l >= 1.5) - .08 * (l < 1) + .05 * (q == 0)) * (.86 + .22 * SWELL[b]); end = (4 - q) * Q + .10
            C.felt(x, len(x), SR, PRE + b * BAR + q * Q + r.normal(0, .005), end, m - 12, v, int(r.integers(1 << 20)))
        lo = S['root'][b]; lo += 12 if lo < 38 else 0; ch = S['chord'][b]; ten = next((c - 12 for c in ch[::-1] if (c - lo) % 12 in (3, 4) and c - 12 > lo), ch[0] - (12 if ch[0] - 12 > lo + 5 else 0))
        C.felt(x, len(x), SR, PRE + b * BAR + .012 + r.normal(0, .004), BAR + .08, lo, .42, int(r.integers(1 << 20))); C.felt(x, len(x), SR, PRE + b * BAR + 2 * Q + .010 + r.normal(0, .006), 2 * Q + .08, ten, .30, int(r.integers(1 << 20)))
    out['piano'] = x
    # II. the wooden voice: broken chords that lean three, three, two
    x = np.zeros((int(N * SR), 2), np.float32); G = [[(0, 0, .52), (1.5, 2, .40), (2, 1, .28), (3, 3, .42)], [(0, 1, .46), (1, 2, .26), (1.5, 0, .40), (3, 2, .42), (3.5, 1, .24)]]
    if dark: G = [[(0, 0, .60), (.5, 0, .26), (1.5, 1, .48), (2.5, 0, .28), (3, 2, .52)], [(0, 0, .58), (1.5, 2, .46), (2, 1, .28), (3, 0, .50), (3.5, 1, .30)]]
    if drive: G = [[(0, 0, .56), (.5, 2, .26), (1.5, 1, .46), (2, 3, .28), (3, 2, .50), (3.5, 1, .26)], [(0, 1, .52), (1, 3, .30), (1.5, 0, .46), (2.5, 2, .28), (3, 1, .48)]]
    for b in range(BARS):
        for q, i, v in G[b % 2]:
            m = S['chord'][b][i] - (12 if dark and i < 2 else 0); y = buf(2.6); C.bar(y, len(y), SR, .01, m, v * (.9 + .2 * SWELL[b]), int(r.integers(1 << 20))); s = st.hear(y, (m - 60) * .10 + .2, 2.6, .9, .7); i0 = int((PRE + b * BAR + q * Q + r.normal(0, .006) - .01) * SR); e = min(len(x), i0 + len(s)); x[max(0, i0):e] += s[max(0, -i0):e - i0]
    out['wood'] = x
    # III. the ensemble: seconds, violas, cellos, basses, muted, each player in a chair of their own
    x = np.zeros((int(N * SR), 2), np.float32); base = [[(0, 4, (m + 12 if m < 34 else m))] for m in S['root']]
    for part, n, kind, tr, (x0, x1), (y0, y1), dyn, g in ((S['v2'], 7, 0, 0, (-3.4, -.6), (3.4, 5.0), .62, .80), (S['va'], 6, 1, 0, (.3, 2.6), (3.4, 5.0), .66, .95), (S['vc'], 5, 2, 0, (2.0, 4.4), (2.6, 4.2), .66, .80), (base, 3, 3, 0, (3.8, 5.6), (4.6, 6.0), .70, .40)):
        for i in range(n):
            y = bow(N, run_of(part, dyn * (1.12 if dark else 1), tr, .07), kind, int(r.integers(1 << 20)), att=.30 if not dark else .20, rel=.34, swell=.42, soft=1.0); u = (i + .5) / n; x += st.hear(y, x0 + (x1 - x0) * u, y0 + (y1 - y0) * ((i * .618) % 1)) * g / n ** .5
    out['strings'] = cut(x, 48, 'high')
    # the engine: cellos and a bass, short bows, the same three, three, two
    x = buf(N); acc = [.95, .34, .42, .80, .34, .42, .78, .46] if not drive else [.98, .30, .62, .86, .30, .66, .90, .40]
    for i in range(4):
        notes = []
        for b in range(BARS):
            lo = S['root'][b]; lo += 12 if lo < 36 else 0
            for k in range(8): notes.append((PRE + b * BAR + k * Q / 2 - .012 + r.normal(0, .004), .15 if acc[k] > .7 else .11, lo + (12 if i < 2 and not dark else 0), acc[k] * SWELL[b] * (1 + .1 * r.normal()), 0))
        x += bow(N, notes, 2 if i < 3 else 3, int(r.integers(1 << 20)), att=.030, rel=.055, swell=0, soft=.95) * (.5 if i < 3 else .7)
    out['pulse'] = cut(cut(x, 3400), 105, 'high')
    # the tune in space: three horns low, the firsts over them
    x = np.zeros((int(N * SR), 2), np.float32)
    for i in range(3): x += st.hear(horn(N, run_of(S['tune'], .62 if not dark else .80, -12, .02), int(r.integers(1 << 20))), -2.6 + i * .9, 6.6, 1.2) * .26
    for i in range(8): x += st.hear(bow(N, run_of(S['tune'], .64, 0, .05), 0, int(r.integers(1 << 20)), att=.17, rel=.24, swell=.30, soft=1.0), -4.2 + i * .36, 2.6 + (i % 3) * .8) * .115 * (1 if not dark else .8)
    out['lead'] = x
    # IV. twenty singers and a wet finger on a row of glasses
    x = np.zeros((int(N * SR), 2), np.float32)
    for v in range(4):
        part = [[(i * 4 / len(c) if len(c) < 2 else (0, 3)[i], 4 if len(c) < 2 else (3, 1)[i], h[v]) for i, h in enumerate(c)] for c in S['choir']]; notes = run_of(part, .8, 0, .10)
        notes = [(a, d, m, y, (.75 if b % 2 else .38) if not dark else .22) for b, (a, d, m, y, _) in enumerate(notes)]
        for i in range(5): x += st.hear(sing(N, notes, v, int(r.integers(1 << 20))), (-4.6 + 2.6 * v if v < 2 else -1.2 + 2.6 * (v - 2)) + i * .55, 8.2 + (i % 2) * .8, 1.6) * (.050 if v < 2 else .044)
    out['choir'] = x
    x = buf(N); [C.glass(x, len(x), SR, PRE + q * Q + r.normal(0, .02), l * Q * .96, m, .5, int(r.integers(1 << 20))) for q, l, m in S['glass']]; out['glass'] = cut(x, 5200)
    return out

# what each part is worth in the mix, in decibels of its own loudness, and at what rate it is kept
PARTS = dict(piano=(-23.0, 32000), wood=(-28.0, 32000), strings=(-28.0, 32000), pulse=(-29.0, 24000), lead=(-26.0, 32000), choir=(-29.0, 24000), glass=(-34.0, 24000))

def loud(x):
    """how loud it seems: weighted for the ear, silence left out"""
    x = x if x.ndim > 1 else x[:, None]; y = sosfilt(butter(1, 1700, 'high', fs=SR, output='sos'), x, axis=0) * .8 + sosfilt(butter(2, 90, 'high', fs=SR, output='sos'), x, axis=0) * .75
    w = int(.4 * SR); p = np.array([(y[i:i + w] ** 2).sum(1).mean() for i in range(0, len(y) - w, w // 2)]); p = p[p > p.max() * 1e-3]; return 10 * np.log10(p.mean() / x.shape[1] * 2 / 2 + 1e-12)

CLICK, HEAD = .10, .25                                 # every file opens with a click, so that the game can find its true beginning whatever the decoder adds
def write(name, x, rate, q=4):
    x = np.asarray(x, np.float32); x = x if x.ndim > 1 else x[:, None]; y = resample_poly(x, rate // 8000, SR // 8000, axis=0) if rate != SR else x
    h = np.zeros((int(HEAD * rate), y.shape[1]), np.float32); h[int(CLICK * rate)] = .9; y = np.vstack([h, y]); pk = np.abs(y).max()
    if pk > .98: print('   too loud:', name, round(float(pk), 2))
    with tempfile.NamedTemporaryFile(suffix='.wav') as t:
        sf.write(t.name, y, rate, subtype='FLOAT'); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', t.name, '-c:a', 'libmp3lame', '-q:a', str(q), '-ar', str(rate), str(OUT / f'{name}.mp3')], check=True)
    return (OUT / f'{name}.mp3').stat().st_size

def kit():
    """single sounds, for drums and for everything that happens in the game"""
    toc, x, at = {}, [], 0.0
    def put(kind, key, secs, fn, peak):
        nonlocal at
        b = buf(secs); fn(b); f = int(.012 * SR); b[-f * 4:] *= np.linspace(1, 0, f * 4); b = b / np.abs(b).max() * peak; x.append(b); x.append(buf(.05)); toc.setdefault(kind, []).append([key, round(at, 4), secs]); at += secs + .05
    n = lambda b: len(b)
    for m in range(45, 85, 3): put('wood', m, 1.5, lambda b: C.bar(b, n(b), SR, .004, m, .5, m), .5)
    for m in (41, 48, 53, 57, 60, 65, 69, 72, 77, 81): put('piano', m, 2.8, lambda b: C.felt(b, n(b), SR, .004, 2.6, m, .5, m), .5)
    for m in (60, 65, 72, 77, 84): put('glass', m, 2.4, lambda b: C.glass(b, n(b), SR, .004, .9, m, .5, m), .4)
    for i in range(2): put('boom', i, 1.5, lambda b: C.drum(b, n(b), SR, .004, 56 + i, .9, 1.15, .06, .30, 5 + i), .85)
    for i in range(3): put('low', i, .9, lambda b: C.drum(b, n(b), SR, .004, 80 + 2 * i, .9, .62, .12, .62, 15 + i), .8)
    for i in range(3): put('mid', i, .6, lambda b: C.drum(b, n(b), SR, .004, 118 + 16 * i, .9, .40, .09, .60, 25 + i), .7)
    for i in range(4): put('seeds', i, .22, lambda b: C.shake(b, n(b), SR, .004, .050 + .014 * (i % 2), 1, 2900 + 160 * i, 35 + i), .3)
    for i in range(3): put('brush', i, .5, lambda b: C.brush(b, n(b), SR, .004, .34 + .06 * i, 1, 700, 2100, 45 + i), .3)
    def tap(b, i): C.drum(b, n(b), SR, .003, 172 + 9 * i, .9, .070, .25, .20, 55 + i); b[:] = cut(b, 1100)
    for i in range(4): put('tap', i, .13, lambda b: tap(b, i), .5)
    def crumple(b, i):
        r = np.random.default_rng(65 + i)
        for _ in range(26): C.brush(b, n(b), SR, .003 + .24 * r.random() ** 1.6, .012 + .03 * r.random(), .3 + .7 * r.random(), 1100 + 1500 * r.random(), 700 + 900 * r.random(), int(r.integers(1 << 20)))
        b[:] = cut(b, 3600)
    for i in range(3): put('paper', i, .34, lambda b: crumple(b, i), .4)
    return toc, np.concatenate(x)

if __name__ == '__main__':
    only = sys.argv[2] if len(sys.argv) > 2 else ''          # just these, and the rest of the score as it was
    size = 0; meta = json.loads((OUT / 'score.json').read_text()) if only else dict(beat=Q, bars=BARS, pre=PRE, head=HEAD, click=CLICK, sections={})
    for k, (name, S) in enumerate(SECTIONS.items()):
        if only and name not in only: continue
        parts = section(name, S, 1884 + k); meta['sections'][name] = dict(root=S['root'], chord=S['chord'])
        for p, x in parts.items():
            want, rate = PARTS[p]; x = x * db(want - loud(x)); np.save(f'{tempfile.gettempdir()}/flz-{name}-{p}.npy', x); size += write(f'{name}-{p}', x, rate, 5 if rate < 32000 else 4)
    if only: (OUT / 'score.json').write_text(json.dumps(meta, separators=(',', ':'))); print(f'{size / 1e6:.2f} MB more in', OUT); sys.exit()
    toc, x = kit(); meta['kit'] = toc; size += write('kit', x, 32000); np.save(f'{tempfile.gettempdir()}/flz-kit.npy', x)
    ir = hall(); np.save(f'{tempfile.gettempdir()}/flz-hall.npy', ir); size += write('hall', ir[:int(2.9 * SR)] / np.abs(ir).max() * .9, 48000, 3)
    (OUT / 'score.json').write_text(json.dumps(meta, separators=(',', ':'))); print(f'{size / 1e6:.2f} MB in', OUT)
