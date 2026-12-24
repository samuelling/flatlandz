"""
The brush texture for Flatlandz (numpy + Pillow):

    assets/brush.webp   three tileable fields, one above another: strokes, a second
                        coarser layer, and fine bristle grain. They are stored as
                        brightness because WebP blurs fine detail in colour, and
                        put back into red, green and blue when the game loads.
"""
import os, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets")
rnd = random.Random(1884)


def stroke_layer(size, n, length, width, blur):
    big = Image.new("L", (size * 3, size * 3), 128)
    d = ImageDraw.Draw(big)
    for _ in range(n):
        x, y = rnd.uniform(0, size), rnd.uniform(0, size)
        a = rnd.gauss(-0.5, 0.55)
        ln = length * rnd.uniform(0.5, 1.4)
        w = max(1, int(width * rnd.uniform(0.5, 1.4)))
        v = int(max(0, min(255, rnd.gauss(128, 46))))
        bend = rnd.uniform(-0.5, 0.5)
        pts = []
        for i in range(9):
            t = i / 8 - 0.5
            aa = a + bend * t
            pts.append((x + math.cos(aa) * ln * t, y + math.sin(aa) * ln * t))
        for ox in (0, 1, 2):
            for oy in (0, 1, 2):
                d.line([(px + ox * size, py + oy * size) for px, py in pts], fill=v, width=w, joint="curve")
    big = big.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(big.crop((size, size, size * 2, size * 2)), dtype=np.float32) / 255.0


def tile_noise(size, cells, seed):
    r = np.random.RandomState(seed)
    g = r.rand(cells, cells).astype(np.float32)
    img = Image.fromarray((g * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC)
    # wrap-safe: blend with a rolled copy
    a = np.asarray(img, dtype=np.float32) / 255.0
    return a


S = 512
r = stroke_layer(S, 900, 70, 13, 1.6)
g = stroke_layer(S, 260, 150, 30, 3.0)
# Bristle grain: noise smeared along the stroke direction. Built from wrapped shifts so it
# tiles, and so no corner of the tile is left empty (an earlier version rotated an image
# and left dark triangles in the corners, which showed as faint facets across the frame).
bristle = np.random.RandomState(3).rand(S, S).astype(np.float32)
ang = math.radians(-28)
b = np.zeros_like(bristle)
wsum = 0.0
for k in range(-14, 15):
    wgt = math.exp(-(k / 7.0) ** 2)
    b += wgt * np.roll(np.roll(bristle, int(round(k * math.cos(ang))), axis=1), int(round(k * math.sin(ang))), axis=0)
    wsum += wgt
b /= wsum


def norm(a):
    a = (a - a.mean()) / (a.std() + 1e-6)
    return np.clip(0.5 + a * 0.22, 0, 1)


rgb = np.stack([norm(r), norm(g), norm(b)], -1)
tall = np.concatenate([rgb[..., k] for k in range(3)], 0)
Image.fromarray((tall * 255).astype(np.uint8)).convert("RGB").save(os.path.join(OUT, "brush.webp"), quality=80, method=6)
