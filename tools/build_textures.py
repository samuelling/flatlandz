"""
Paint textures for Bulgeland (numpy + Pillow):

    assets/brush.png  tileable brush-stroke field. R = stroke value, G = a second,
                      coarser layer, B = fine bristle grain
    assets/daubs.png  2x2 atlas of single brush daubs (alpha in every channel)
    assets/paper.png  tileable paper tooth for the page views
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
Image.fromarray((rgb * 255).astype(np.uint8)).save(os.path.join(OUT, "brush.png"), optimize=True)

# ---- daubs: four brush marks
A = 256
atlas = Image.new("L", (A * 2, A * 2), 0)
for k in range(4):
    im = Image.new("L", (A, A), 0)
    d = ImageDraw.Draw(im)
    n_br = 46
    lean = rnd.uniform(-0.12, 0.12)
    for i in range(n_br):
        t = i / (n_br - 1) - 0.5
        half = math.sqrt(max(0.0, 0.25 - t * t)) * 2
        y0 = A * (0.5 + t * (0.50 + 0.1 * k / 3))
        x_start = A * (0.5 - 0.40 * half * rnd.uniform(0.8, 1.05) + lean * t)
        x_end = A * (0.5 + 0.40 * half * rnd.uniform(0.6, 1.12) + lean * t)
        v = int(255 * rnd.uniform(0.72, 1.0))
        wob = rnd.uniform(-3, 3)
        d.line([(x_start, y0 + wob), ((x_start + x_end) / 2, y0 - wob * 0.5), (x_end, y0 + wob * 0.3)],
               fill=v, width=rnd.randint(4, 8), joint="curve")
    im = im.filter(ImageFilter.GaussianBlur(1.3))
    a = np.asarray(im, dtype=np.float32) / 255.0
    grain = np.asarray(Image.fromarray((np.random.RandomState(k).rand(A // 4, A).astype(np.float32) * 255)
                                       .astype(np.uint8)).resize((A, A), Image.BICUBIC), dtype=np.float32) / 255.0
    a = np.clip(a * (0.80 + 0.35 * grain), 0, 1)
    atlas.paste(Image.fromarray((a * 255).astype(np.uint8)), ((k % 2) * A, (k // 2) * A))
atlas.save(os.path.join(OUT, "daubs.png"), optimize=True)

# ---- paper tooth
P = 256
rs = np.random.RandomState(9)
fine = rs.rand(P, P).astype(np.float32)
fib = np.asarray(Image.fromarray((rs.rand(P // 8, P).astype(np.float32) * 255).astype(np.uint8))
                 .resize((P, P), Image.BICUBIC), dtype=np.float32) / 255.0
paper = 0.5 + (fine - 0.5) * 0.5 + (fib - 0.5) * 0.5
paper = np.asarray(Image.fromarray((np.clip(paper, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)),
                   dtype=np.float32) / 255.0
paper = (paper - paper.mean()) / (paper.std() + 1e-6)
# very quiet: a warm off-white with about one percent of tooth
rgbp = np.stack([np.clip(1.0 + paper * 0.006, 0, 1), np.clip(1.0 + paper * 0.006, 0, 1), np.clip(0.972 + paper * 0.007, 0, 1)], -1)
Image.fromarray((rgbp * 255).astype(np.uint8)).save(os.path.join(OUT, "paper.png"), optimize=True)
print("textures written")
