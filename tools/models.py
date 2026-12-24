"""
Flatlandz asset build. Run with Blender's Python module:

    pip install bpy
    python3 tools/models.py

writes assets/models.bin + models.json (what the game loads) and
assets/src/flatlandz.blend + .glb (what you would edit by hand).

Creatures face -y, toward the player. Most are hollow, with a nucleus, because the
page views cut them open: a closed ring wall in Flatland is an open bowl in Spaceland,
and a closed shell in Spaceland is open from the fourth dimension.
"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from blendkit import *

PLUM, WINE, MAGENTA, CORAL = (0.23, 0.07, 0.30), (0.13, 0.04, 0.20), (0.66, 0.13, 0.46), (1.0, 0.46, 0.38)
IVORY, GLOW = (0.96, 0.90, 0.80), (1.0, 0.56, 0.20)


# ---------------------------------------------------------------- the player's craft
def build_craft():
    """A hand-carved swallow of a glider: canvas wings, forked tail, a small lantern at the stern."""
    hull = to_y(lathe([(0, -0.99), (0.065, -0.97), (0.098, -0.90), (0.098, -0.80), (0.15, -0.66), (0.235, -0.30), (0.27, 0.08),
                       (0.235, 0.48), (0.15, 0.84), (0.06, 1.10), (0, 1.17)], 28))
    reshape(hull, lambda p: (p.x, p.y, p.z * 0.92))
    parts = [hull]
    wing = chaikin([(0.08, 0.50), (0.08, -0.36), (0.55, -0.32), (1.05, -0.56), (1.50, -0.70), (1.46, -0.44), (1.04, 0.04), (0.50, 0.38)])
    tail = chaikin([(0.03, -0.46), (0.03, -0.80), (0.40, -1.22), (0.62, -1.30), (0.54, -1.02), (0.24, -0.62)])
    for sx in (-1, 1):
        for shape, t0, t1 in ((wing, 0.058, 0.030), (tail, 0.036, 0.024)):
            pts = [(x * sx, y) for x, y in shape]
            if sx > 0:
                pts = pts[::-1]
            parts.append(plank(pts[::-1] if sx < 0 else pts[::-1], lambda x, y: t0 + (t1 - t0) * min(1, abs(x) / 1.3)))
    fin = plank(chaikin([(0.0, -0.34), (0.0, -0.78), (0.34, -0.98), (0.42, -0.86)]), lambda x, y: 0.026)
    fin.data.transform(Matrix.Translation((0, 0, 0.08)) @ Matrix.Rotation(-math.radians(90), 4, "Y"))
    parts.append(fin)
    parts.append(uv_sphere(0.14, loc=(0, 0.36, 0.20), scale=(0.95, 1.8, 0.8)))      # cockpit glass
    parts.append(cone(0.045, 0.5, (0, 0.95, 0), (0, 1, 0), seg=10))                  # bowsprit
    ob = join(parts, "craft")
    remesh(ob, 0.0175)
    smooth(ob, 2, 0.5)
    decimate(ob, 9000)

    def paint(p, n):
        ax = abs(p.x)
        e = 0.0
        if ax > 0.24 and p.y > -0.76 - 0.1 * (ax > 0.9) and abs(p.z) < 0.12:  # canvas wings with ribs
            c = mix((0.93, 0.85, 0.68), (0.99, 0.94, 0.82), 0.5 + 0.5 * fbm(p, 4))
            rib = smoothstep(0.75, 1.0, math.sin(ax * 30) * 0.5 + 0.5)
            c = mix(c, (0.62, 0.44, 0.26), rib * 0.55)
            lead = p.y - (0.50 - ax * 0.66)
            c = mix(c, (0.80, 0.24, 0.13), smoothstep(-0.13, -0.03, lead))
            c = mix(c, (0.08, 0.40, 0.45), smoothstep(1.12, 1.22, ax))
        elif p.y < -0.50 and (ax > 0.13 or p.z > 0.14):                       # tail and fin
            c = mix((0.95, 0.88, 0.72), (0.80, 0.24, 0.13), smoothstep(-0.80, -0.98, p.y) if ax > 0.1 else 1.0)
            c = mix(c, (0.08, 0.40, 0.45), smoothstep(-1.14, -1.20, p.y))
        else:                                                                 # carved hull
            grain = 0.5 + 0.5 * math.sin(math.atan2(p.z, p.x) * 11 + 5 * fbm(p, 1.6))
            c = mix((0.42, 0.21, 0.10), (0.74, 0.43, 0.19), 0.25 + 0.6 * grain + 0.25 * fbm(p, 3))
            c = mix(c, (0.88, 0.62, 0.30), smoothstep(-0.1, 0.3, p.z) * 0.45)
            c = mix(c, IVORY, smoothstep(0.80, 0.98, p.y))
            c = mix(c, (0.08, 0.40, 0.45), smoothstep(0.03, 0.0, abs(p.y - 0.70)) * 0.9)
        if p.y < -0.79 and math.hypot(p.x, p.z) < 0.115:                      # stern lantern
            c, e = (1.0, 0.70, 0.30), 1.0
        if p.z > 0.20 and 0.04 < p.y < 0.66 and ax < 0.15:                    # cockpit
            c, e = (1.0, 0.82, 0.50), 0.45
        return (*c, e)

    export(ob, "craft", paint)
    return ob


def build_gyro():
    """The brass ring around the hull. It shows which dimension the craft is set to."""
    parts = [torus(0.66, 0.036, seg=56, tube=10)]
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        parts.append(uv_sphere(0.075, loc=(0.66 * math.cos(a), 0.66 * math.sin(a), 0), seg=14, rings=10))
    ob = to_y(join(parts, "gyro"))
    remesh(ob, 0.02)
    smooth(ob, 1, 0.5)
    decimate(ob, 2200)

    def paint(p, n):
        c = mix((0.60, 0.38, 0.12), (0.98, 0.78, 0.36), 0.5 + 0.5 * fbm(p, 3))
        bead = min((p - Vector((0.66 * math.cos(a), 0, -0.66 * math.sin(a)))).length for a in (math.pi / 4 + k * math.pi / 2 for k in range(4)))
        c = mix(c, (0.12, 0.50, 0.50), smoothstep(0.10, 0.07, bead))
        return (*c, 0.0)

    export(ob, "gyro", paint)
    return ob


# ---------------------------------------------------------------- creatures of the Bulge
def arc(r, a0, a1, n):
    """Points (radius, axial) on a circle; the angle is measured from the -axis."""
    return [(r * math.sin(a0 + (a1 - a0) * i / (n - 1)), -r * math.cos(a0 + (a1 - a0) * i / (n - 1))) for i in range(n)]


def build_glome():
    """Common swimmer. Cut through the middle it is an eye: wall, pupil, lens, nerve."""
    ap = math.radians(33)
    outer = arc(1.0, math.pi, ap, 20)
    inner = arc(0.80, ap + 0.05, math.pi, 16)
    lip = [(0.62, -0.93), (0.56, -0.84)]
    body = lathe(outer + lip + inner, 54)

    def lobe(p):
        a, r = math.atan2(p.y, p.x), math.hypot(p.x, p.y)
        k = 1 + 0.075 * math.cos(6 * a) * smoothstep(0.1, 0.8, r)
        return (p.x * k, p.y * k, p.z * 1.05)

    reshape(body, lobe)
    parts = [to_y(body)]
    nerve = to_y(lathe([(0, 0.8), (0.30, 0.86), (0.20, 1.12), (0.13, 1.45), (0.08, 1.8), (0, 1.95)], 16))
    reshape(nerve, lambda p: (p.x, p.y, p.z + 0.16 * smoothstep(1.0, 1.95, p.y)))
    parts.append(nerve)
    for k in range(3):
        a = math.pi / 2 + k * 2 * math.pi / 3
        f = plank(chaikin([(0.80, 0.25), (1.18, 0.55), (1.52, 1.18), (1.20, 1.02), (0.74, 0.78)]), lambda x, y: 0.055)
        f.data.transform(Matrix.Rotation(-a, 4, "Y"))
        parts.append(f)
    ob = join(parts, "glome")
    remesh(ob, 0.044)
    smooth(ob, 1, 0.5)
    decimate(ob, 2600)

    def paint(p, n):
        r = math.hypot(p.x, p.z)
        inside = p.length < 0.9 and n.dot(p) < 0
        if inside:
            return (*mix((0.95, 0.30, 0.30), (1.0, 0.62, 0.30), 0.5 + 0.5 * fbm(p, 2)), 0.55)
        seam = smoothstep(0.55, 1.0, math.cos(6 * math.atan2(-p.z, p.x)) * -0.5 + 0.5)
        c = mix(PLUM, MAGENTA, 0.35 + 0.5 * fbm(p, 1.8) + 0.25 * seam)
        c = mix(c, CORAL, smoothstep(1.0, 1.7, max(r, p.y)) * 0.9)
        rim = smoothstep(-0.70, -0.92, p.y) * smoothstep(0.75, 0.5, r)
        c = mix(c, (1.0, 0.72, 0.50), rim)
        return (*c, 0.35 * rim)

    export(ob, "glome", paint)
    return ob


def build_nucleus():
    ob = ico(4)
    reshape(ob, lambda p: p * (1 + 0.10 * noise.noise(p * 2.3 + Vector((3, 1, 7)))))

    def paint(p, n):
        return (*mix((1.0, 0.36, 0.26), (1.0, 0.80, 0.36), 0.5 + 0.8 * fbm(p, 1.6)), 1.0)

    export(ob, "nucleus", paint)
    return ob


def build_shard():
    """Fast dart. Convex, so every cut is one crisp polygon."""
    bm = bmesh.new()
    pts = [(0, -1.55, 0), (0, 0.85, 0)]
    for k in range(6):
        a = k * math.pi / 3
        pts.append((0.40 * math.cos(a), 0.10 + 0.12 * (k % 2), 0.27 * math.sin(a)))
        pts.append((0.20 * math.cos(a + 0.5), -0.8, 0.14 * math.sin(a + 0.5)))
    vs = [bm.verts.new(p) for p in pts]
    bmesh.ops.convex_hull(bm, input=vs)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    parts = [from_bm(bm, "core")]
    for sx in (-1, 1):
        b = plank([(0.30, 0.16), (1.05, 0.98), (0.92, 1.05), (0.24, 0.62)], lambda x, y: 0.05, 0.2)
        b.data.transform(Matrix.Diagonal((sx, 1, 1, 1)))
        if sx < 0:
            b.data.flip_normals()
        parts.append(b)
    ob = triangulated(join(parts, "shard"))

    def paint(p, n):
        k = 0.5 + 0.5 * math.sin(n.x * 7.1 + n.y * 4.3 + n.z * 9.7)
        c = mix((0.10, 0.16, 0.42), (0.30, 0.62, 0.80), k)
        c = mix(c, (0.98, 0.52, 0.66), smoothstep(-0.7, -1.5, p.y))
        c = mix(c, (0.72, 0.92, 0.96), smoothstep(0.6, 1.0, abs(p.x)))
        return (*c, 0.5 * smoothstep(-0.8, -1.5, p.y))

    export(ob, "shard", paint, flat=True)
    return ob


def build_ring():
    """A hoop you can thread. In Flatland it is two discs that move as one."""
    R, r = 0.80, 0.15
    parts = [torus(R, r, seg=64, tube=14)]
    for i in range(10):
        a = 2 * math.pi * i / 10
        parts.append(uv_sphere(0.155, loc=(R * math.cos(a) * 1.10, R * math.sin(a) * 1.10, 0), scale=(1, 1, 1.15), seg=14, rings=10))
    ob = to_y(join(parts, "ring"))
    remesh(ob, 0.032)
    smooth(ob, 1, 0.5)
    decimate(ob, 3000)

    def paint(p, n):
        rr = math.hypot(p.x, p.z)
        bead = smoothstep(0.55, 0.95, 0.5 + 0.5 * math.cos(10 * math.atan2(-p.z, p.x))) * smoothstep(0.84, 0.94, rr)
        c = mix((0.36, 0.08, 0.34), (0.80, 0.20, 0.44), 0.5 + 0.5 * fbm(p, 2.4))
        c = mix(c, (1.0, 0.72, 0.34), bead)
        return (*c, 0.85 * bead)

    export(ob, "ring", paint)
    return ob


def build_keep():
    """A cup. Closed all the way round in the plane; open from above."""
    prof = [(0, -1.30), (0.16, -1.28), (0.20, -1.12), (0.34, -1.02), (0.66, -0.80), (0.94, -0.42), (1.03, 0.0), (1.05, 0.34), (1.10, 0.56),
            (1.02, 0.66), (0.93, 0.56), (0.87, 0.30), (0.85, 0.0), (0.74, -0.34), (0.44, -0.62), (0, -0.72)]
    ob = lathe(prof, 72)

    def petal(p):
        a, r = math.atan2(p.y, p.x), math.hypot(p.x, p.y)
        up = smoothstep(0.1, 0.6, p.z)
        k = 1 + 0.03 * math.cos(24 * a) * smoothstep(0.4, 0.9, r) * (1 - up) + 0.07 * up * math.cos(8 * a)
        return (p.x * k, p.y * k, p.z + 0.17 * up * math.cos(8 * a))

    reshape(ob, petal)
    triangulated(ob)

    def paint(p, n):
        r = math.hypot(p.x, p.y)
        inside = n.x * p.x + n.y * p.y < 0 and p.z > -0.8 and r < 0.96
        if inside:
            return (*mix((0.90, 0.28, 0.32), (1.0, 0.70, 0.36), smoothstep(0.5, -0.6, p.z)), 0.5)
        flute = 0.5 + 0.5 * math.cos(24 * math.atan2(p.y, p.x))
        c = mix((0.30, 0.09, 0.34), (0.58, 0.14, 0.46), flute)
        c = mix(c, IVORY, smoothstep(0.25, 0.68, p.z) * 0.9)
        c = mix(c, WINE, smoothstep(-0.7, -1.2, p.z))
        return (*c, 0.0)

    export(ob, "keep", paint)
    return ob


def build_shell():
    """Closed in every direction you know. Slide along w and the wall runs out before the nucleus does."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    # dual: one plate per vertex gives hexagons and twelve pentagons
    faces = {}
    for v in bm.verts:
        ring = [f.calc_center_median().normalized() for f in v.link_faces]
        nrm = v.co.normalized()
        ref = (ring[0] - nrm * ring[0].dot(nrm)).normalized()
        bin_ = nrm.cross(ref)
        ring.sort(key=lambda c: math.atan2(c.dot(bin_), c.dot(ref)))
        faces[v.index] = (nrm, ring)
    bm.free()
    bm = bmesh.new()
    key = {}

    def vert(c, r):
        k = (round(c.x, 4), round(c.y, 4), round(c.z, 4), r)
        if k not in key:
            key[k] = bm.verts.new(c * r)
        return key[k]

    for nrm, ring in faces.values():
        base = [vert(c, 0.93) for c in ring]
        lip = [bm.verts.new((c * 0.84 + nrm * 0.16).normalized() * 0.945) for c in ring]
        top = [bm.verts.new((c * 0.70 + nrm * 0.30).normalized() * 1.0) for c in ring]
        n = len(ring)
        for lo, hi in ((base, lip), (lip, top)):
            for i in range(n):
                bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
        cap = bm.verts.new(nrm * 1.13)
        for i in range(n):
            bm.faces.new((top[i], top[(i + 1) % n], cap))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    outer = from_bm(bm, "outer")
    inner = flip(ico(4, 0.80))
    ob = triangulated(join([outer, inner], "shell"))

    def paint(p, n):
        if n.dot(p) < 0:
            return (0.95, 0.40, 0.32, 0.5)
        groove = smoothstep(0.965, 0.935, p.length)
        c = mix((0.26, 0.09, 0.36), (0.50, 0.16, 0.50), 0.5 + 0.6 * fbm(p, 1.4))
        c = mix(c, (0.92, 0.50, 0.58), smoothstep(1.0, 1.13, p.length) * 0.85)
        c = mix(c, (1.0, 0.60, 0.34), groove)
        return (*c, 0.7 * groove)

    export(ob, "shell", paint, sharp_deg=30)
    return ob


def build_urchin():
    """It spikes. In the plane it arrives as an archipelago."""
    parts = [uv_sphere(0.50, seg=24, rings=16)]
    for d in ico_dirs():
        parts.append(cone(0.15, 1.02, d * 0.36, d, seg=12))
    for d in dodeca_dirs():
        parts.append(cone(0.11, 0.40, d * 0.40, d, seg=10))
    ob = join(parts, "urchin")
    remesh(ob, 0.034)
    smooth(ob, 1, 0.4)
    decimate(ob, 3400)

    def paint(p, n):
        t = p.length
        c = mix(WINE, (0.34, 0.12, 0.52), 0.5 + 0.5 * fbm(p, 3))
        c = mix(c, (0.92, 0.30, 0.52), smoothstep(0.55, 0.95, t))
        c = mix(c, (1.0, 0.86, 0.56), smoothstep(1.05, 1.35, t))
        pore = smoothstep(0.15, 0.5, fbm(p, 3.4)) * smoothstep(0.6, 0.5, t)
        c = mix(c, GLOW, pore)
        return (*c, 0.8 * pore)

    export(ob, "urchin", paint)
    return ob


def build_bead():
    """One segment of a worm."""
    ob = to_y(lathe([(0, -0.92), (0.42, -0.84), (0.66, -0.62), (0.70, -0.50), (0.94, -0.30), (1.0, 0.0), (0.94, 0.30), (0.70, 0.50),
                     (0.66, 0.62), (0.42, 0.84), (0, 0.92)], 26))
    triangulated(ob)

    def paint(p, n):
        r = math.hypot(p.x, p.z)
        band = smoothstep(0.42, 0.56, abs(p.y)) * smoothstep(0.76, 0.62, abs(p.y))
        c = mix(PLUM, (0.72, 0.20, 0.44), smoothstep(0.6, 1.0, r) + 0.3 * fbm(p, 2))
        c = mix(c, (1.0, 0.66, 0.32), band)
        return (*c, 0.75 * band)

    export(ob, "bead", paint)
    return ob


def build_spine():
    """What the creatures throw."""
    ob = ico(2)

    def paint(p, n):
        return (1.0, 0.30, 0.52, 1.0)

    export(ob, "bolt", paint)
    return ob


# ---------------------------------------------------------------- the Bulge itself
def build_mantle():
    """A folded sheet around a hollow, in two hemispheres. Cut it level and it reads like a scan."""
    def fold(n):
        q = n * 1.9
        w = Vector((noise.noise(q), noise.noise(q + Vector((7.7, 1.3, 4.1))), noise.noise(q + Vector((2.9, 8.8, 6.2)))))
        v = noise.noise(n * 3.7 + w * 1.25 + Vector((abs(n.x) * 0.8, 5.0, 2.0)))
        s = smoothstep(0.17, 0.0, abs(v))
        mid = smoothstep(0.15, 0.02, abs(n.x)) * smoothstep(-0.55, 0.1, n.z)
        return s, mid

    def body(p):
        return Vector((p.x * 0.96, p.y * 1.16, p.z * 0.84))

    def pial(p):
        n = p.normalized()
        s, mid = fold(n)
        return body(n * (1.0 - 0.20 * s - 0.42 * mid))

    def white(p):
        n = p.normalized()
        s, mid = fold(n)
        return body(n * (0.80 - 0.10 * s - 0.40 * mid))

    outer = reshape(ico(6), pial)
    smooth(outer, 1, 0.35)
    decimate(outer, 13000)
    inner = flip(reshape(ico(5), white))
    ob = join([outer, inner], "mantle")

    def paint(p, n):
        q = Vector((p.x / 0.96, p.y / 1.16, p.z / 0.84))
        d = q.normalized()
        s, mid = fold(d)
        if n.dot(p) < 0 and q.length < 0.84:
            return (*mix((0.86, 0.30, 0.36), (1.0, 0.62, 0.36), 0.5 + 0.5 * fbm(p, 2)), 0.45)
        c = mix((0.46, 0.13, 0.40), (0.86, 0.42, 0.52), 0.45 + 0.5 * fbm(p, 2.2))
        c = mix(c, IVORY, smoothstep(0.92, 1.02, q.length) * 0.35)
        deep = smoothstep(0.93, 0.80, q.length)
        c = mix(c, (1.0, 0.40, 0.22), deep * 0.9)
        return (*c, 0.85 * smoothstep(0.3, 1.0, deep))

    export(ob, "mantle", paint)
    return ob


# ---------------------------------------------------------------- the valley
def skin_tree(name, nodes, edges, tris, paint, extra):
    bm = bmesh.new()
    lay = bm.verts.layers.skin.verify()
    vs = []
    for p, r in nodes:
        v = bm.verts.new(p)
        v[lay].radius = (r, r)
        vs.append(v)
    vs[0][lay].use_root = True
    for a, b in edges:
        bm.edges.new((vs[a], vs[b]))
    ob = from_bm(bm, name)
    mod(ob, "SKIN", use_smooth_shade=True)
    mod(ob, "SUBSURF", levels=1)
    bake(ob)
    triangulated(ob)
    decimate(ob, tris)
    export(ob, name, paint, extra=extra)
    return ob


def bark(dark, light, moss=0.0, scars=False):
    def paint(p, n):
        c = mix(dark, light, 0.5 + 0.45 * fbm(Vector((p.x * 3, p.y * 3, p.z * 0.35)), 1.4))
        if scars:
            k = noise.noise(Vector((p.x * 2, p.y * 2, p.z * 3.1)))
            c = mix(c, (0.16, 0.14, 0.15), smoothstep(0.24, 0.42, k))
        c = mix(c, (0.30, 0.44, 0.16), moss * smoothstep(3.2, 0.0, p.z) * smoothstep(-0.3, 0.7, n.y))
        return (*c, 0.0)
    return paint


def build_oak(seed, name):
    rng = random.Random(seed)
    nodes = [((0, 0, -0.9), 0.78), ((0.06, 0, 0.5), 0.52), ((0.16, 0.06, 2.4), 0.40), ((-0.06, 0.12, 4.6), 0.34),
             ((0.08, 0.02, 6.6), 0.26), ((0.14, 0.0, 8.6), 0.13)]
    edges = [(i, i + 1) for i in range(5)]
    a0 = rng.uniform(0, 6.28)
    for k, at in enumerate((3, 3, 4, 4, 2)):
        a = a0 + k * 2.4 + rng.uniform(-0.3, 0.3)
        base = Vector(nodes[at][0])
        reach, rise = rng.uniform(2.0, 2.8), rng.uniform(1.8, 2.8)
        mid = base + Vector((math.cos(a) * reach * 0.5, math.sin(a) * reach * 0.5, rise * 0.62))
        tip = base + Vector((math.cos(a) * reach, math.sin(a) * reach, rise))
        nodes += [(tuple(mid), 0.17), (tuple(tip), 0.08)]
        edges += [(at, len(nodes) - 2), (len(nodes) - 2, len(nodes) - 1)]
    return skin_tree(name, nodes, edges, 1100, bark((0.24, 0.15, 0.15), (0.56, 0.40, 0.30), 0.8), {"trunk": [0.42, 8.6]})


def build_birch():
    nodes = [((0, 0, -0.8), 0.27), ((0.03, 0, 1.4), 0.20), ((0.12, 0.05, 4.0), 0.17), ((0.02, 0.10, 6.8), 0.13), ((0.16, 0.0, 9.4), 0.07), ((0.12, 0, 11.2), 0.03)]
    edges = [(i, i + 1) for i in range(5)]
    for at, a, reach, rise in ((2, 0.6, 1.3, 1.9), (3, 2.7, 1.5, 1.7), (3, 4.9, 1.3, 1.6), (4, 1.5, 0.9, 1.1)):
        base = Vector(nodes[at][0])
        nodes.append((tuple(base + Vector((math.cos(a) * reach, math.sin(a) * reach, rise))), 0.04))
        edges.append((at, len(nodes) - 1))
    return skin_tree("birch", nodes, edges, 800, bark((0.80, 0.78, 0.72), (0.97, 0.95, 0.88), 0.2, True), {"trunk": [0.2, 11]})


def build_pine():
    nodes = [((0, 0, -0.9), 0.50), ((0, 0, 1.0), 0.36), ((0.04, 0, 6.0), 0.25), ((0, 0.04, 11.0), 0.13), ((0, 0, 15.4), 0.04)]
    edges = [(i, i + 1) for i in range(4)]
    for k in range(5):
        a = k * 2.3
        nodes.append(((math.cos(a) * 0.9, math.sin(a) * 0.9, 1.7 + k * 0.42), 0.035))
        edges.append((1, len(nodes) - 1) if k < 2 else (2, len(nodes) - 1))
    return skin_tree("pine", nodes, edges, 700, bark((0.24, 0.13, 0.12), (0.50, 0.30, 0.22), 0.5), {"trunk": [0.32, 15]})


def leafy(paint_var=0.5):
    def paint(p, n):
        # vertex colour carries variation only (r: hue shift, g: value); the season picks the actual colour
        return (0.5 + 0.5 * fbm(p, 0.35), 0.5 + 0.5 * fbm(p + Vector((9, 3, 1)), 0.8), 0.5, 0.0)
    return paint


def build_canopy(seed, name, r0, n_sat, spread, rs, flat, tris, h):
    rng = random.Random(seed)
    els = [(0, 0, 0, r0)]
    for i in range(n_sat):
        a = i * 2.4 + rng.uniform(-0.4, 0.4)
        d = rng.uniform(*spread)
        els.append((math.cos(a) * d, math.sin(a) * d, rng.uniform(-0.35, 0.6) * r0 * flat, rng.uniform(*rs)))
    ob = metaball(els, name, resolution=r0 * 0.13)
    reshape(ob, lambda p: (p.x, p.y, p.z * flat))
    smooth(ob, 1, 0.5)
    decimate(ob, tris)
    export(ob, name, leafy(), extra={"h": h})
    return ob


def build_pine_body():
    prof = [(0, 3.0)]
    tiers = 7
    for i in range(tiers):
        z0 = 3.0 + i * 1.72
        r1 = 3.05 * (1 - i / (tiers + 0.6)) + 0.25
        prof += [(r1, z0 - 0.35), (r1 * 0.93, z0 + 0.05), (r1 * 0.40, z0 + 1.55)]
    prof += [(0.10, 15.4), (0, 15.9)]
    ob = lathe(prof, 26)

    def jag(p):
        a, r = math.atan2(p.y, p.x), math.hypot(p.x, p.y)
        k = 1 + 0.13 * math.cos(9 * a + p.z * 1.3) * smoothstep(0.3, 1.5, r)
        return (p.x * k, p.y * k, p.z + 0.16 * math.cos(9 * a + p.z * 1.3) * smoothstep(0.6, 2.4, r))

    reshape(ob, jag)
    triangulated(ob)
    export(ob, "pine_body", leafy(), extra={"h": 0})
    return ob


def far_copy(ob, name, tris, paint, extra):
    """A light stand-in for things seen from a distance."""
    me = ob.data.copy()
    me.materials.clear()
    lo = link(me, name)
    decimate(lo, tris)
    export(lo, name, paint, extra=extra)
    return lo


def stone_paint(moss=0.8):
    def paint(p, n):
        c = mix((0.27, 0.25, 0.33), (0.54, 0.50, 0.50), 0.5 + 0.5 * fbm(p, 1.5))
        c = mix(c, (0.80, 0.74, 0.66), smoothstep(0.1, 0.9, n.z) * 0.55)
        strata = 0.5 + 0.5 * math.sin(p.z * 9 + 3 * fbm(p, 1.0))
        c = mix(c, (0.40, 0.33, 0.36), strata * 0.22)
        c = mix(c, (0.36, 0.50, 0.20), moss * smoothstep(0.50, 0.86, n.z + 0.3 * fbm(p, 2.6)))
        return (*c, 0.0)
    return paint


def build_rock(seed, name, squash=0.8):
    """A boulder struck from planes, so it has the big flat facets a painter would block in."""
    rng = random.Random(seed)
    off = Vector((rng.uniform(0, 50), rng.uniform(0, 50), rng.uniform(0, 50)))
    planes = []
    while len(planes) < 15:
        d = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.4, 1)))
        if 0.2 < d.length < 1:
            planes.append((d.normalized(), rng.uniform(0.66, 0.96)))

    def carve(p):
        d = p.normalized()
        r = 1.12
        for n, h in planes:
            k = d.dot(n)
            if k > 0.05:
                r = min(r, h / k)
        r *= 1 + 0.05 * fbm(d + off, 2.6, 3)
        q = Vector((d.x * r, d.y * r, d.z * r * squash))
        if q.z < -0.34:
            q.z = -0.34 + (q.z + 0.34) * 0.1
        return q

    ob = reshape(ico(5), carve)
    decimate(ob, 620)
    export(ob, name, stone_paint(), sharp_deg=26)
    return ob


def build_arch():
    """A natural arch that spans the river."""
    els = []
    for i in range(19):
        t = math.pi * i / 18
        x, z = 14.0 * math.cos(t), 13.4 * math.sin(t) ** 0.75
        els.append((x, 0.8 * math.sin(i * 1.7), z, 7.4 - 2.4 * math.sin(t)))
    for sx in (-1, 1):
        els += [(15.4 * sx, 0.5, -2.0, 9.0), (14.8 * sx, 1.4, 3.4, 8.0)]
    ob = metaball(els, "arch", resolution=0.6)
    off = Vector((4.1, 9.2, 2.2))

    def carve(p):
        d = Vector((noise.noise(p * 0.19 + off), noise.noise(p * 0.19 + off * 2), noise.noise(p * 0.19 + off * 3)))
        lay = p.z * 0.62 + 0.9 * noise.noise(p * 0.12)
        ledge = (lay - math.floor(lay) - 0.5) * 0.75
        out = Vector((0, p.y, 0)).normalized() if abs(p.y) > 0.01 else Vector((0, 0, 0))
        return p + d * 1.9 + out * ledge

    reshape(ob, carve)
    remesh(ob, 0.42)
    decimate(ob, 3600)
    export(ob, "arch", stone_paint(), sharp_deg=30)
    return ob


def build_stake():
    """A survey stake. On the page it is a tick on the axis; in the valley it is this."""
    pole = lathe([(0, -1.0), (0.10, -1.0), (0.10, 3.4), (0.16, 3.42), (0.16, 3.6), (0, 3.72)], 10)
    flag = plank([(0.05, -0.02), (1.05, -0.02), (0.86, 0.33), (1.05, 0.68), (0.05, 0.68)], lambda x, y: 0.03, 0.06)
    flag.data.transform(Matrix.Translation((0, 0, 2.62)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    ob = triangulated(join([pole, flag], "stake"))

    def paint(p, n):
        if p.x > 0.2:
            return (0.80, 0.20, 0.14, 0.0)
        band = int((p.z + 1.0) / 0.55) % 2
        return (*((0.95, 0.92, 0.84) if band else (0.80, 0.20, 0.14)), 0.0)

    export(ob, "stake", paint, sharp_deg=30)
    return ob


if __name__ == "__main__":
    print("building models")
    objs = [
        build_craft(), build_gyro(),
        build_glome(), build_nucleus(), build_shard(), build_ring(), build_keep(), build_shell(), build_urchin(), build_bead(), build_spine(),
        build_mantle(),
        build_oak(3, "oak_a"), build_oak(12, "oak_b"), build_birch(), build_pine(),
        build_canopy(11, "canopy_a", 5.0, 9, (1.6, 2.5), (2.6, 3.8), 0.88, 1500, 9.0),
        build_canopy(29, "canopy_b", 4.4, 11, (2.1, 3.2), (2.3, 3.4), 0.72, 1500, 8.5),
        build_canopy(41, "canopy_c", 2.7, 8, (0.6, 1.2), (1.6, 2.3), 1.9, 1100, 8.2),
        build_canopy(53, "bush", 1.4, 6, (0.4, 0.8), (0.8, 1.2), 0.8, 500, 0.35),
        build_pine_body(),
        build_rock(5, "rock_a"), build_rock(9, "rock_b", 0.62), build_rock(23, "rock_c", 1.35), build_arch(), build_stake(),
    ]
    by = {o.name: o for o in objs}
    for n, t in (("canopy_a", 220), ("canopy_b", 220), ("canopy_c", 170), ("bush", 90), ("pine_body", 300)):
        objs.append(far_copy(by[n], n + "_lo", t, leafy(), {"h": MODELS[n]["h"]}))
    oak, bir, pin = bark((0.24, 0.15, 0.15), (0.56, 0.40, 0.30), 0.8), bark((0.80, 0.78, 0.72), (0.97, 0.95, 0.88), 0.2, True), bark((0.24, 0.13, 0.12), (0.50, 0.30, 0.22), 0.5)
    for n, t, pt in (("oak_a", 300, oak), ("oak_b", 300, oak), ("birch", 200, bir), ("pine", 120, pin)):
        objs.append(far_copy(by[n], n + "_lo", t, pt, {}))
    finish(objs)
