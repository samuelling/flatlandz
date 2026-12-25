"""
The elephant of Plate XII, in the pieces she walks in. Run with Blender's Python module, like models.py:

    python3 tools/elephant.py

writes assets/herd.bin + herd.json and assets/src/elephant.blend.
She looks along +y and stands on z = 0; fourteen high at the shoulder, so that the page goes through her at the knee.
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blendkit as K
from blendkit import *

HIDE, DARK, DUST, PINK, IVORY = (0.47, 0.43, 0.49), (0.28, 0.25, 0.33), (0.66, 0.53, 0.42), (0.78, 0.55, 0.52), (0.97, 0.91, 0.78)


def hide(low=0.0, pink=None):
    """Grey with violet in the folds and dust from the ground up; `pink` says where the skin is thin."""
    def paint(p, n):
        w = fbm((p.x * 0.55, p.y * 0.55, p.z * 1.5), 1.5, 4)
        c = mix(DARK, HIDE, 0.62 + 0.55 * w)
        c = mix(c, (0.62, 0.57, 0.60), smoothstep(0.25, 0.95, n.z) * 0.6)
        fold = smoothstep(0.42, 0.62, abs(math.sin(p.z * 3.4 + 2.2 * fbm(p, 0.6))) ** 3)
        c = mix(c, DARK, fold * 0.35)
        c = mix(c, DUST, smoothstep(2.6, -0.4, p.z - low) * (0.45 + 0.3 * w))
        if pink:
            c = mix(c, PINK, pink(p, n))
        return (*c, 0.0)
    return paint


def carve(ob, amp, f=0.8):
    def fn(p):
        d = noise.noise(Vector((p.x * f, p.y * f, p.z * f * 2.1)))
        l = p.length or 1
        return p + (p / l) * d * amp
    return reshape(ob, fn)


def fit(ob, lo, hi):
    """Metaballs come out as big as they like; this says how big."""
    v = ob.data.vertices
    a = [min(p.co[k] for p in v) for k in range(3)]
    b = [max(p.co[k] for p in v) for k in range(3)]
    return reshape(ob, lambda p: Vector(tuple(lo[k] + (p[k] - a[k]) / (b[k] - a[k]) * (hi[k] - lo[k]) for k in range(3))))


def ball(x, y, z, r):
    return (x, y, z, r / K.MB)


def build_body():
    els = [ball(0, 1.4, 10.7, 3.3), ball(0, -1.6, 10.5, 3.5), ball(0, -4.2, 11.2, 3.0), ball(0, 4.2, 11.7, 3.0), ball(0, 6.4, 12.5, 2.2)]
    for sx in (-1, 1):
        els += [ball(1.7 * sx, -4.5, 9.2, 2.1), ball(1.7 * sx, 3.9, 9.4, 2.0), ball(1.1 * sx, -5.3, 10.6, 1.8)]
    ob = metaball(els, "ele_body", resolution=0.36)
    fit(ob, (-3.15, -6.9, 7.1), (3.15, 8.3, 14.7))
    reshape(ob, lambda p: Vector((p.x * 0.96, p.y, p.z + 0.32 * math.sin((p.y + 5) * 0.42) * smoothstep(12, 15, p.z))))
    carve(ob, 0.16)
    decimate(ob, 2400)
    print([round(min(v.co[k] for v in ob.data.vertices), 1) for k in range(3)], [round(max(v.co[k] for v in ob.data.vertices), 1) for k in range(3)])
    export(ob, "ele_body", hide(4.0))
    return ob


def build_head():
    """Turns about the neck."""
    els = [ball(0, 1.5, 1.2, 3.1), ball(0, 2.5, -0.1, 2.7), ball(0, 3.5, -0.9, 1.9), ball(0, 0.2, 0.6, 2.7), ball(0, 1.0, 2.5, 2.1), ball(0, 2.2, -1.9, 1.5), ball(0, 4.1, -1.7, 1.35)]
    for sx in (-1, 1):
        els += [ball(1.1 * sx, 1.6, 2.4, 1.7), ball(1.45 * sx, 2.3, 0.2, 1.6), ball(0.95 * sx, 3.2, -1.6, 1.15)]
    skull = metaball(els, "ele_head", resolution=0.34)
    fit(skull, (-2.35, -1.6, -3.3), (2.35, 5.0, 3.6))
    parts = [skull]
    for sx in (-1, 1):
        steps = 9
        for i in range(steps):                                                 # tusks: they come down, and forward, and up
            t = i / (steps - 1)
            a = 0.9 - 1.55 * t
            x, y, z = (1.0 + 0.5 * math.sin(t * 2.6)) * sx, 3.0 + 3.6 * t, -2.0 - 2.1 * math.sin(t * 2.0) * (1.25 - 0.55 * t)
            parts.append(uv_sphere(0.40 * (1.05 - 0.78 * t), loc=(x, y, z), scale=(1, 1.5, 1), seg=12, rings=8))
    for sx in (-1, 1):
        parts.append(uv_sphere(0.30, loc=(1.62 * sx, 3.15, 0.55), seg=12, rings=8))
    ob = join(parts, "ele_head")
    remesh(ob, 0.15)
    smooth(ob, 1, 0.4)
    decimate(ob, 2600)
    base = hide(-9.0, lambda p, n: 0.35 * smoothstep(2.6, 3.8, p.y) * smoothstep(-0.2, -1.8, p.z))

    def paint(p, n):
        ax = abs(p.x)
        if Vector((ax - 1.66, p.y - 3.17, p.z - 0.55)).length < 0.38:
            hi = smoothstep(0.55, 0.8, n.dot(Vector((0.3, 0.3, 0.9)).normalized()))
            return (*mix((0.10, 0.05, 0.05), (1, 0.95, 0.85), hi), 0.0)
        if p.y > 3.0 and p.z < -1.7 and ax > 0.72 and (p.y > 4.1 or p.z < -3.2 or ax > 1.32):
            return (*mix(IVORY, DUST, 0.35 * smoothstep(4.6, 3.2, p.y)), 0.0)
        return base(p, n)

    export(ob, "ele_head", paint)
    return ob


def build_ear(sx, name):
    """Hangs from its front edge, at the origin."""
    n = 26
    rim = []
    for i in range(n):
        a = 2 * math.pi * i / n
        r = 3.0 + 0.36 * math.sin(a * 2 + 0.6) + 0.14 * math.sin(a * 5)
        rim.append((-2.3 + r * 1.02 * math.cos(a), -0.9 + r * 1.2 * math.sin(a) - 0.7 * max(0, math.cos(a + 2.4))))
    ob = plank(rim, lambda x, y: 0.15 + 0.16 * smoothstep(-2.6, 0.4, x), 0.16)

    def shape(p):                                                              # (along the ear, down the ear, through it) -> out from the head, backward
        back, up, thru = -p.x, p.y, p.z
        bow = 0.10 * back * back * 0.6 + 0.22 * math.sin(up * 1.7) * smoothstep(1.0, 3.6, back)
        out = 0.5 + 0.74 * back - bow + thru
        return Vector((sx * out, 0.3 - back * 0.66, up))
    reshape(ob, shape)
    ob = triangulated(ob)
    if sx < 0:
        flip(ob)
    subdiv = hide(-20.0, lambda p, n: 0.55 * smoothstep(0.1, 0.8, n.y) + 0.28 * smoothstep(-1.4, -3.4, p.z))
    export(ob, name, subdiv, sharp_deg=50)
    return ob


def build_leg(name, L, r0, r1, foot):
    """A length of leg, hanging from its joint."""
    prof = [(0, 0.95), (r0 * 0.72, 0.78), (r0 * 1.0, 0.2), (r0 * 0.98, -L * 0.3), (lerp(r0, r1, 0.62), -L * 0.6), (r1, -L * 0.86)]
    prof += [(r1 * 1.02, -L + 0.42), (r1 * 1.16, -L + 0.12), (r1 * 1.12, -L - 0.10), (0, -L - 0.12)] if foot else [(r1 * 0.95, -L + 0.1), (r1 * 0.6, -L - 0.55), (0, -L - 0.72)]
    ob = lathe(prof[::-1], 22)
    ob = triangulated(ob)
    remesh(ob, 0.24)
    smooth(ob, 1, 0.4)
    carve(ob, 0.09, 1.1)
    decimate(ob, 560)
    base = hide(-L if foot else -L - 3.0)

    def paint(p, n):
        if foot and p.z < -L + 0.42 and p.y > 0.35 * r1 and math.sin(math.atan2(p.x, p.y) * 5.2 + 1.57) > 0.35:
            return (*mix(IVORY, DUST, 0.3), 0.0)
        return base(p, n)

    export(ob, name, paint)
    return ob


def lerp(a, b, t):
    return a + (b - a) * t


if __name__ == "__main__":
    objs = [build_body(), build_head(), build_ear(1, "ele_earR"), build_ear(-1, "ele_earL"), build_leg("ele_thigh", 4.6, 1.72, 1.30, False), build_leg("ele_shin", 4.35, 1.28, 1.22, True)]
    with open(os.path.join(K.OUT, "herd.bin"), "wb") as f:
        f.write(K.BLOB_V)
        f.write(K.BLOB_I)
    with open(os.path.join(K.OUT, "herd.json"), "w") as f:
        json.dump({"stride": 20, "nv": K.N_V, "ni": K.N_I, "models": K.MODELS}, f, separators=(",", ":"))
    print("wrote herd.bin", (len(K.BLOB_V) + len(K.BLOB_I)) // 1024, "kB")
    for ob in objs:
        ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
    try:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(K.SRC, "elephant.blend"), compress=True)
    except Exception as e:
        print("no blend", e)
