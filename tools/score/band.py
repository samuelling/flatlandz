"""The players (players.c) from Python, the stage they sit on, and the hall."""
import ctypes, os, subprocess, pathlib, tempfile
import numpy as np
from scipy.signal import oaconvolve, butter, sosfilt, sosfiltfilt

SR = 48000
HERE = pathlib.Path(__file__).parent
SO = pathlib.Path(tempfile.gettempdir()) / 'flatlandz-players.so'
if not SO.exists() or SO.stat().st_mtime < (HERE / 'players.c').stat().st_mtime:
    subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-shared', '-fPIC', str(HERE / 'players.c'), '-o', str(SO), '-lm'], check=True)
C = ctypes.CDLL(str(SO)); D, I, U = ctypes.c_double, ctypes.c_int, ctypes.c_uint
FP, DP = np.ctypeslib.ndpointer(np.float32, flags='C'), np.ctypeslib.ndpointer(np.float64, flags='C')
C.felt.argtypes = [FP, I, D, D, D, D, D, U]; C.bar.argtypes = [FP, I, D, D, D, D, U]
C.bow.argtypes = [FP, I, D, I, DP, DP, DP, DP, DP, I, D, D, D, D, U]; C.horn.argtypes = [FP, I, D, I, DP, DP, DP, DP, DP, D, D, U]
C.sing.argtypes = [FP, I, D, I, DP, DP, DP, DP, DP, I, D, D, U]; C.glass.argtypes = [FP, I, D, D, D, D, D, U]
C.drum.argtypes = [FP, I, D, D, D, D, D, D, D, U]; C.shake.argtypes = [FP, I, D, D, D, D, D, U]; C.brush.argtypes = [FP, I, D, D, D, D, D, D, U]
for f in ('felt', 'bar', 'bow', 'horn', 'sing', 'glass', 'drum', 'shake', 'brush'): getattr(C, f).restype = None

buf = lambda secs: np.zeros(int(secs * SR), np.float32)
arr = lambda x: np.ascontiguousarray(x, np.float64)
db = lambda x: 10 ** (x / 20)

def line(notes):
    """notes: [(start, length, midi, dynamic, slurred from the last)] -> five arrays"""
    return (len(notes), *[arr([n[i] if i < len(n) else 0 for n in notes]) for i in range(5)])

def bow(secs, notes, kind, seed, att=.22, rel=.28, swell=.25, soft=1.0):
    b = buf(secs); C.bow(b, len(b), SR, *line(notes), kind, att, rel, swell, soft, seed); return b
def horn(secs, notes, seed, att=.09, rel=.16):
    b = buf(secs); C.horn(b, len(b), SR, *line(notes), att, rel, seed); return b
def sing(secs, notes, voice, seed, att=.42, rel=.5):
    b = buf(secs); C.sing(b, len(b), SR, *line(notes), voice, att, rel, seed); return b

def delay(x, secs):
    """a delay by any fraction of a sample"""
    d = secs * SR; i = int(np.floor(d)); f = d - i; y = np.zeros(len(x) + i + 1, np.float32); y[i:i + len(x)] += x * (1 - f); y[i + 1:i + 1 + len(x)] += x * f; return y[:len(x)]

class Stage:
    """Two microphones above the conductor, and the first reflections off floor, walls and ceiling. A player stands at (x, y) metres."""
    ROOM = (20.0, 26.0, 11.0); MIC = (0.0, 0.0, 3.2); C = 343.0
    def __init__(self, seed=3): self.r = np.random.default_rng(seed)
    def hear(self, x, px, py, pz=1.1, early=1.0):
        W, L, H = self.ROOM; out = np.zeros((len(x), 2), np.float32); hi = sosfilt(butter(1, 3200, 'low', fs=SR, output='sos'), x).astype(np.float32)
        # images: straight, floor, side walls, back wall, ceiling
        im = [(px, py, pz, 1.0, 0), (px, py, -pz, .42, 1), (-W - px, py, pz, .55, 1), (W - px, py, pz, .55, 1), (px, 2 * (L * .45) - py, pz, .5, 1), (px, py, 2 * H - pz, .4, 1), (-W - px, 2 * (L * .45) - py, pz, .3, 1), (W - px, 2 * (L * .45) - py, pz, .3, 1)]
        d0 = np.hypot(np.hypot(px, py), pz - self.MIC[2])
        for x_, y_, z_, g, k in im:
            for ch, mx in ((0, -.32), (1, .32)):
                d = np.sqrt((x_ - mx) ** 2 + y_ ** 2 + (z_ - self.MIC[2]) ** 2); az = np.arctan2(x_ - mx, y_); face = .5 + .5 * np.cos(az - (-.85 if ch == 0 else .85))      # two cardioids, splayed
                out[:, ch] += delay(hi if k else x, (d - d0) / self.C + .0015) * float(g * d0 / d * face * (early if k else 1) * 1.25)
        return out

def hall(secs=3.4, seed=7, rt=((63, 2.7), (125, 2.7), (250, 2.5), (500, 2.3), (1000, 2.0), (2000, 1.65), (4000, 1.15), (8000, .7), (16000, .4)), pre=.018):
    """A hall's tail, band by band: high sounds die first, low ones arrive at both ears together."""
    r = np.random.default_rng(seed); n = int(secs * SR); t = np.arange(n) / SR; out = np.zeros((n, 2)); mid = r.standard_normal(n)
    for f, T in rt:
        lo, hi = f / 2 ** .5, min(f * 2 ** .5, SR * .49); sos = butter(3, [lo, hi], 'band', fs=SR, output='sos') if hi < SR * .48 else butter(3, lo, 'high', fs=SR, output='sos')
        co = np.clip(1 - (f / 420), 0, .9)
        env = 10 ** (-3 * t / T) * (1 - np.exp(-t / .028))
        for ch in (0, 1): out[:, ch] += sosfilt(sos, np.sqrt(co) * mid + np.sqrt(1 - co) * r.standard_normal(n)) * env * db(-1.5 * max(0, np.log2(f / 1000)))
    p = int(pre * SR); out = np.vstack([np.zeros((p, 2)), out])[:n]; out[-4800:] *= np.linspace(1, 0, 4800)[:, None]
    return (out / np.sqrt((out ** 2).sum(0).mean())).astype(np.float32)

def wet(x, ir): return np.stack([oaconvolve(x[:, c] if x.ndim > 1 else x, ir[:, c])[:len(x)] for c in (0, 1)], 1).astype(np.float32)
def rms(x): return float(np.sqrt((np.asarray(x, np.float64) ** 2).mean()) + 1e-12)
def cut(x, f, kind='low', order=2): return sosfilt(butter(order, f, kind, fs=SR, output='sos'), x, axis=0).astype(np.float32)
