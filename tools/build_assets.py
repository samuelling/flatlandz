"""
Bulgeland asset build. Run with Blender's Python module:

    pip install bpy
    python3 tools/build_assets.py

Models are made in Blender (metaballs, skin modifier, voxel remesh, decimate,
convex hulls), painted per vertex, given baked ambient occlusion, and written to

    assets/models.bin   vertex + index data
    assets/models.json  table of contents, bounding radii, colliders
    assets/src/bulgeland.blend, assets/src/bulgeland.glb   editable sources

Blender is Z-up, and so is the game: (x east, y north, z height).
Every mesh is a closed manifold so that a plane cut through it gives clean,
closed outlines. The 2D and 1D views are cut live from these same meshes.
"""
import bpy, bmesh, math, random, json, struct, os, sys
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets")
SRC = os.path.join(OUT, "src")
os.makedirs(SRC, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
coll = scene.collection


# ---------------------------------------------------------------- helpers
def link(mesh, name):
    ob = bpy.data.objects.new(name, mesh)
    coll.objects.link(ob)
    return ob


def bake(ob):
    """Apply all modifiers and return the object with plain mesh data."""
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    if old.users == 0 and isinstance(old, bpy.types.Mesh):
        bpy.data.meshes.remove(old)
    return ob


def mod(ob, kind, **kw):
    m = ob.modifiers.new(kind.lower(), kind)
    for k, v in kw.items():
        setattr(m, k, v)
    return m


def from_bm(bm, name):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(me, name)


def metaball(elements, name, resolution=0.09, threshold=0.6):
    mb = bpy.data.metaballs.new(name + "_mb")
    mb.resolution = resolution
    mb.render_resolution = resolution
    mb.threshold = threshold
    for (x, y, z, r) in elements:
        el = mb.elements.new()
        el.co = (x, y, z)
        el.radius = r
    ob = bpy.data.objects.new(name + "_mb", mb)
    coll.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    bpy.data.metaballs.remove(mb)
    me.name = name
    return link(me, name)


def join(objs, name):
    bm = bmesh.new()
    for ob in objs:
        tmp = bmesh.new()
        tmp.from_mesh(ob.data)
        tmp.transform(ob.matrix_world)
        me = bpy.data.meshes.new("tmp")
        tmp.to_mesh(me)
        tmp.free()
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        bpy.data.objects.remove(ob)
    return from_bm(bm, name)


def uv_sphere(r, loc=(0, 0, 0), scale=(1, 1, 1), rot=None, seg=20, rings=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    m = Matrix.Translation(loc) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((*scale, 1))
    bm.transform(m)
    return from_bm(bm, "sph")


def cone(r, depth, base, direction, seg=14):
    """Cone with its base centre at `base`, pointing along `direction`."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg,
                          radius1=r, radius2=0.0, depth=depth)
    d = Vector(direction).normalized()
    rot = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()
    m = Matrix.Translation(Vector(base) + d * depth * 0.5) @ rot
    bm.transform(m)
    return from_bm(bm, "cone")


def torus(R, r, rot=None, loc=(0, 0, 0), seg=40, tube=14):
    bm = bmesh.new()
    verts = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        row = []
        for j in range(tube):
            b = 2 * math.pi * j / tube
            x = (R + r * math.cos(b)) * math.cos(a)
            y = (R + r * math.cos(b)) * math.sin(a)
            z = r * math.sin(b)
            row.append(bm.verts.new((x, y, z)))
        verts.append(row)
    for i in range(seg):
        for j in range(tube):
            a, b = verts[i][j], verts[(i + 1) % seg][j]
            c, d = verts[(i + 1) % seg][(j + 1) % tube], verts[i][(j + 1) % tube]
            bm.faces.new((a, b, c, d))
    bm.normal_update()
    m = Matrix.Translation(loc) @ (rot or Matrix.Identity(4))
    bm.transform(m)
    return from_bm(bm, "torus")


def lathe(profile, steps=28):
    bm = bmesh.new()
    vs = [bm.verts.new((r, 0, z)) for r, z in profile]
    es = [bm.edges.new((vs[i], vs[i + 1])) for i in range(len(vs) - 1)]
    bmesh.ops.spin(bm, geom=vs + es, cent=(0, 0, 0), axis=(0, 0, 1),
                   angle=2 * math.pi, steps=steps, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bm(bm, "lathe")


def remesh(ob, voxel):
    mod(ob, "REMESH", mode="VOXEL", voxel_size=voxel, use_smooth_shade=True)
    return bake(ob)


def decimate(ob, tris):
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if n > tris:
        mod(ob, "DECIMATE", ratio=tris / n)
        bake(ob)
    return ob


def smooth(ob, it=2, f=0.5):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for _ in range(it):
        bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=f, use_axis_x=True,
                              use_axis_y=True, use_axis_z=True)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def normalise(ob, colliders=None, target=1.0, recentre=True):
    me = ob.data
    if recentre:
        c = sum((v.co for v in me.vertices), Vector()) / len(me.vertices)
    else:
        c = Vector()
    rmax = max((v.co - c).length for v in me.vertices)
    s = target / rmax
    for v in me.vertices:
        v.co = (v.co - c) * s
    if colliders:
        for sp in colliders.get("spheres", []):
            sp[0] = (sp[0] - c.x) * s
            sp[1] = (sp[1] - c.y) * s
            sp[2] = (sp[2] - c.z) * s
            sp[3] *= s
        if "torus" in colliders:
            colliders["torus"] = [colliders["torus"][0] * s, colliders["torus"][1] * s]
    return s


def is_manifold(me):
    bm = bmesh.new()
    bm.from_mesh(me)
    ok = all(len(e.link_faces) == 2 for e in bm.edges)
    bm.free()
    return ok


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def fbm(p, f=1.0, oct=3):
    v, amp, tot = 0.0, 1.0, 0.0
    q = Vector(p) * f
    for _ in range(oct):
        v += amp * noise.noise(q)
        tot += amp
        amp *= 0.5
        q = q * 2.03 + Vector((11.3, 7.1, 3.7))
    return v / tot  # roughly -1..1


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- export
MODELS = {}
BLOB_V = bytearray()
BLOB_I = bytearray()
N_V = 0
N_I = 0


def export(ob, name, paint, flat=False, sharp_deg=None, colliders=None, extra=None):
    """paint(pos, normal) -> (r, g, b, emit)."""
    global N_V, N_I
    me = ob.data
    me.calc_loop_triangles()
    if not is_manifold(me):
        print("  !! %s is not a closed manifold" % name)
    polys = [tuple(p.vertices) for p in me.polygons]
    co = [v.co.copy() for v in me.vertices]
    bvh = BVHTree.FromPolygons(co, polys)
    vnorm = [v.normal.copy() for v in me.vertices]
    cos_sharp = math.cos(math.radians(sharp_deg)) if sharp_deg else None

    rnd = random.Random(7)
    dirs = []
    while len(dirs) < 40:
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))
        if 0.05 < d.length <= 1:
            dirs.append(d.normalized())
    rmax = max(c.length for c in co)

    def ao_at(p, n):
        hit, tot = 0.0, 0.0
        for d in dirs:
            w = d.dot(n)
            if w <= 0.05:
                continue
            tot += w
            loc, _, _, dist = bvh.ray_cast(p + n * (0.012 * rmax), d, 0.9 * rmax)
            if loc is not None:
                hit += w * (1.0 - 0.5 * dist / (0.9 * rmax))
        return 1.0 - hit / max(tot, 1e-6)

    index = {}
    verts = []
    tris = []
    for lt in me.loop_triangles:
        fn = lt.normal
        tri = []
        for vi in lt.vertices:
            if flat:
                n = fn
            elif cos_sharp is not None and vnorm[vi].dot(fn) < cos_sharp:
                n = fn
            else:
                n = vnorm[vi]
            key = (vi, round(n.x, 2), round(n.y, 2), round(n.z, 2))
            j = index.get(key)
            if j is None:
                j = len(verts)
                index[key] = j
                p = co[vi]
                r, g, b, e = paint(p, n)
                verts.append((p.x, p.y, p.z, n.x, n.y, n.z, r, g, b, ao_at(p, n), e))
            tri.append(j)
        tris.append(tri)

    for v in verts:
        BLOB_V.extend(struct.pack("<11f", *v))
    for t in tris:
        BLOB_I.extend(struct.pack("<3I", *t))
    entry = {
        "v0": N_V, "nv": len(verts), "i0": N_I, "ni": len(tris) * 3,
        "radius": round(rmax, 4),
        "zmin": round(min(c.z for c in co), 4), "zmax": round(max(c.z for c in co), 4),
    }
    if colliders:
        entry["colliders"] = {
            k: ([[round(x, 4) for x in s] for s in v] if k == "spheres" else [round(x, 4) for x in v])
            for k, v in colliders.items()
        }
    if extra:
        entry.update(extra)
    MODELS[name] = entry
    N_V += len(verts)
    N_I += len(tris) * 3
    ob.name = name
    me.name = name
    # keep a paint layer on the Blender object so the .blend / .glb show it too
    attr = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    seen = {}
    for (vi, *_), j in index.items():
        seen.setdefault(vi, j)
    for vi, j in seen.items():
        v = verts[j]
        attr.data[vi].color = (v[6] * v[9], v[7] * v[9], v[8] * v[9], 1.0)
    print("  %-10s %5d verts %5d tris  manifold=%s" % (name, len(verts), len(tris), is_manifold(me)))


# calibrate how big a metaball of radius 1 really comes out
_cal = metaball([(0, 0, 0, 1.0)], "cal")
MB = max(v.co.length for v in _cal.data.vertices)
bpy.data.objects.remove(_cal)
print("metaball surface factor: %.3f" % MB)


# ---------------------------------------------------------------- models
def build_craft():
    """The player: a hovering wooden top with a patina ring, a beak and two fins."""
    body = lathe([(0.0, -0.86), (0.16, -0.66), (0.38, -0.34), (0.54, -0.04), (0.56, 0.16),
                  (0.46, 0.40), (0.28, 0.56), (0.0, 0.62)])
    parts = [body]
    parts.append(cone(0.2, 0.52, (0, 0.44, 0.06), (0, 1, 0.0)))
    for sx in (-1, 1):
        rot = Matrix.Rotation(math.radians(-24 * sx), 4, "Z") @ Matrix.Rotation(math.radians(18 * sx), 4, "Y")
        parts.append(uv_sphere(1.0, loc=(0.34 * sx, -0.40, 0.30), scale=(0.075, 0.30, 0.22), rot=rot))
    parts.append(uv_sphere(0.17, loc=(0, 0, 0.70)))
    parts.append(torus(0.84, 0.085, rot=Matrix.Rotation(math.radians(10), 4, "X")))
    # three little struts so the ring is part of one solid
    for a in (90, 210, 330):
        ar = math.radians(a)
        p = Vector((math.cos(ar) * 0.5, math.sin(ar) * 0.5 * math.cos(math.radians(10)),
                    math.sin(ar) * 0.5 * math.sin(math.radians(10))))
        d = Vector((math.cos(ar), math.sin(ar) * math.cos(math.radians(10)), math.sin(ar) * math.sin(math.radians(10))))
        s = cone(0.05, 0.36, p, d, seg=8)
        parts.append(s)
    ob = join(parts, "craft")
    remesh(ob, 0.026)
    smooth(ob, 2, 0.5)
    decimate(ob, 3000)
    col = {"spheres": [[0, 0, 0.0, 0.58], [0, 0.55, 0.05, 0.2]], "torus": [0.84, 0.085]}
    normalise(ob, col, recentre=False)

    wood = (0.80, 0.52, 0.22)
    wood_d = (0.52, 0.30, 0.14)
    patina = (0.20, 0.56, 0.52)
    cream = (0.96, 0.90, 0.74)
    ember = (1.0, 0.62, 0.18)

    def paint(p, n):
        rxy = math.hypot(p.x, p.y)
        grain = 0.5 + 0.5 * math.sin(p.z * 34 + 3.0 * fbm(p, 2.2))
        c = mix(wood_d, wood, 0.35 + 0.5 * grain + 0.25 * fbm(p, 3.0))
        c = mix(c, (0.93, 0.74, 0.40), smoothstep(0.1, 0.55, p.z) * 0.45)
        e = 0.0
        if rxy > 0.70 and abs(p.z) < 0.3:                      # ring
            c = mix(patina, (0.36, 0.70, 0.60), 0.5 + 0.5 * fbm(p, 6.0))
        elif p.y > 0.55 and rxy > 0.5:                          # beak
            c = mix(cream, (0.98, 0.78, 0.42), smoothstep(0.6, 1.0, p.y))
        elif p.y < -0.25 and p.z > 0.12 and abs(p.x) > 0.2:     # fins
            c = mix(cream, (0.92, 0.50, 0.30), smoothstep(-0.3, -0.75, p.y))
        if (p - Vector((0, 0, 0.74))).length < 0.26 and p.z > 0.6:   # lantern
            c = ember
            e = 1.0
        return (*c, e)

    export(ob, "craft", paint, colliders=col)
    return ob


def build_glome(rng):
    """Blob enemy: a lumpy plum mass. The classic sphere-through-a-plane."""
    els = [(0, 0, 0, 1.0)]
    for i in range(9):
        d = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))).normalized()
        rr = rng.uniform(0.42, 0.62)
        els.append((*(d * rng.uniform(0.55, 0.78)), rr))
    ob = metaball(els, "glome", resolution=0.085)
    smooth(ob, 2, 0.5)
    decimate(ob, 1700)
    col = {"spheres": [[x, y, z, r * MB] for x, y, z, r in els]}
    normalise(ob, col)
    plum = (0.42, 0.10, 0.34)
    wine = (0.26, 0.05, 0.25)
    rose = (0.86, 0.36, 0.52)

    def paint(p, n):
        tip = smoothstep(0.62, 1.0, p.length)
        c = mix(wine, plum, 0.5 + 0.5 * fbm(p, 2.0))
        c = mix(c, rose, tip * (0.65 + 0.35 * fbm(p, 4.0)))
        c = mix(c, (0.98, 0.62, 0.55), smoothstep(0.93, 1.0, p.length) * 0.6)
        return (*c, 0.0)

    export(ob, "glome", paint, colliders=col)
    return ob


def build_shard(rng):
    """Crystal enemy: a convex faceted gem, so every cut is a convex polygon."""
    bm = bmesh.new()
    pts = [(0, 0, 1.0), (0, 0, -1.0)]
    for i in range(7):
        a = 2 * math.pi * (i + rng.uniform(-0.25, 0.25)) / 7
        r = rng.uniform(0.42, 0.56)
        pts.append((r * math.cos(a), r * math.sin(a), rng.uniform(0.18, 0.5)))
    for i in range(6):
        a = 2 * math.pi * (i + 0.5 + rng.uniform(-0.25, 0.25)) / 6
        r = rng.uniform(0.38, 0.52)
        pts.append((r * math.cos(a), r * math.sin(a), rng.uniform(-0.55, -0.15)))
    vs = [bm.verts.new(p) for p in pts]
    res = bmesh.ops.convex_hull(bm, input=vs)
    junk = [g for g in res.get("geom_interior", []) + res.get("geom_unused", []) if isinstance(g, bmesh.types.BMVert)]
    if junk:
        bmesh.ops.delete(bm, geom=junk, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    ob = from_bm(bm, "shard")
    col = {"spheres": [[0, 0, 0.42, 0.46], [0, 0, 0.0, 0.5], [0, 0, -0.42, 0.42]]}
    normalise(ob, col, recentre=False)
    deep = (0.08, 0.30, 0.42)
    teal = (0.20, 0.60, 0.66)
    ice = (0.78, 0.94, 0.92)

    def paint(p, n):
        k = 0.5 + 0.5 * math.sin(n.x * 7.1 + n.y * 4.3 + n.z * 9.7)
        c = mix(deep, teal, k)
        c = mix(c, ice, smoothstep(0.55, 1.0, abs(p.z)) * 0.7 + 0.15 * k)
        return (*c, 0.0)

    export(ob, "shard", paint, flat=True, colliders=col)
    return ob


def build_ring(rng):
    """Torus enemy: cut it and one creature becomes two."""
    R, r = 0.74, 0.21
    parts = [torus(R, r, seg=48, tube=16)]
    for i in range(7):
        a = 2 * math.pi * i / 7 + 0.2
        parts.append(uv_sphere(0.17, loc=((R + r * 0.8) * math.cos(a), (R + r * 0.8) * math.sin(a), 0.0),
                               scale=(1, 1, 0.8)))
    ob = join(parts, "ring")
    remesh(ob, 0.03)
    smooth(ob, 2, 0.5)
    decimate(ob, 2400)
    col = {"torus": [R, r * 1.08]}
    normalise(ob, col, recentre=False)
    amber = (0.92, 0.56, 0.14)
    rust = (0.62, 0.22, 0.10)
    gold = (1.0, 0.84, 0.42)

    def paint(p, n):
        rxy = math.hypot(p.x, p.y)
        out = smoothstep(0.72, 1.0, rxy)
        c = mix(rust, amber, 0.4 + 0.6 * (0.5 + 0.5 * fbm(p, 2.6)))
        c = mix(c, gold, out * 0.8)
        c = mix(c, rust, smoothstep(0.62, 0.45, rxy) * 0.6)
        return (*c, 0.0)

    export(ob, "ring", paint, colliders=col)
    return ob


def ico_dirs():
    t = (1 + 5 ** 0.5) / 2
    raw = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t),
           (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    return [Vector(v).normalized() for v in raw]


def build_urchin(rng):
    """Spiked enemy: cut it off-centre and it arrives as an archipelago."""
    parts = [uv_sphere(0.5, seg=24, rings=16)]
    for d in ico_dirs():
        parts.append(cone(0.17, 0.62, d * 0.40, d, seg=12))
    ob = join(parts, "urchin")
    remesh(ob, 0.027)
    smooth(ob, 1, 0.4)
    decimate(ob, 2600)
    col = {"spheres": [[0, 0, 0, 0.60]]}
    normalise(ob, col, recentre=False)
    ink = (0.13, 0.12, 0.34)
    violet = (0.36, 0.26, 0.62)
    straw = (0.98, 0.88, 0.48)

    def paint(p, n):
        t = smoothstep(0.55, 1.0, p.length)
        c = mix(ink, violet, 0.5 + 0.5 * fbm(p, 3.0))
        c = mix(c, straw, t)
        return (*c, 0.0)

    export(ob, "urchin", paint, colliders=col)
    return ob


def build_spine():
    """What the urchin throws."""
    bm = bmesh.new()
    pts = [(0, 1.0, 0), (0, -0.7, 0)] + [(0.3 * math.cos(a), -0.1, 0.3 * math.sin(a))
                                           for a in [i * math.pi * 2 / 6 for i in range(6)]]
    vs = [bm.verts.new(p) for p in pts]
    bmesh.ops.convex_hull(bm, input=vs)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    ob = from_bm(bm, "spine")

    def paint(p, n):
        return (*mix((0.98, 0.88, 0.48), (1.0, 0.55, 0.3), smoothstep(-0.7, 1.0, p.y)), 0.6)

    export(ob, "spine", paint, flat=True, colliders={"spheres": [[0, 0.1, 0, 0.4]]})
    return ob


def build_boss(rng):
    """The Bulge itself."""
    els = [(0, 0, 0, 1.0)]
    for i in range(14):
        d = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.8, 0.8))).normalized()
        els.append((*(d * rng.uniform(0.5, 0.8)), rng.uniform(0.4, 0.66)))
    body = metaball(els, "bossbody", resolution=0.07)
    rb = max(v.co.length for v in body.data.vertices)
    parts = [body]
    dirs = ico_dirs()
    for d in dirs:
        if abs(d.z) < 0.2:
            continue
        parts.append(cone(0.16 * rb, 0.55 * rb, d * rb * 0.72, d, seg=12))
    RR, rr = rb * 1.32, rb * 0.11
    parts.append(torus(RR, rr, seg=56, tube=14))
    for a in (0, 72, 144, 216, 288):
        ar = math.radians(a)
        d = Vector((math.cos(ar), math.sin(ar), 0))
        parts.append(cone(0.09 * rb, RR - rb * 0.55, d * rb * 0.6, d, seg=8))
    ob = join(parts, "boss")
    remesh(ob, 0.034 * rb)
    smooth(ob, 2, 0.5)
    decimate(ob, 6000)
    col = {"spheres": [[x, y, z, r * MB] for x, y, z, r in els], "torus": [RR, rr * 1.2]}
    normalise(ob, col, recentre=False)
    plum = (0.36, 0.07, 0.30)
    night = (0.14, 0.05, 0.22)
    amber = (0.96, 0.60, 0.16)
    rose = (0.92, 0.40, 0.50)
    Rn = col["torus"][0]

    def paint(p, n):
        rxy = math.hypot(p.x, p.y)
        c = mix(night, plum, 0.5 + 0.5 * fbm(p, 2.4))
        c = mix(c, rose, smoothstep(0.42, 0.62, p.length) * (0.5 + 0.4 * fbm(p, 5.0)))
        if abs(p.z) < 0.14 and rxy > Rn * 0.62:
            c = mix(amber, (1.0, 0.86, 0.5), smoothstep(Rn * 0.85, Rn, rxy))
        elif p.length > 0.66:
            c = mix(c, (1.0, 0.9, 0.6), smoothstep(0.66, 0.95, p.length))
        e = 0.0
        return (*c, e)

    export(ob, "boss", paint, colliders=col)
    return ob


def build_trunk(seed, name):
    rng = random.Random(seed)
    nodes = [((0, 0, -0.5), 0.36), ((0.04, 0.0, 0.5), 0.27), ((0.10, 0.05, 1.5), 0.21),
             ((-0.04, 0.10, 2.6), 0.17), ((0.06, 0.02, 3.7), 0.13), ((0.10, 0.0, 4.7), 0.09)]
    edges = [(i, i + 1) for i in range(len(nodes) - 1)]
    for at, ang, rise, reach in ((3, rng.uniform(0, 6.28), 1.0, 1.0), (2, rng.uniform(0, 6.28), 0.9, 0.8),
                                 (4, rng.uniform(0, 6.28), 0.8, 0.8)):
        base = Vector(nodes[at][0])
        tip = base + Vector((math.cos(ang) * reach, math.sin(ang) * reach, rise))
        mid = base.lerp(tip, 0.5) + Vector((0, 0, 0.12))
        nodes.append((tuple(mid), 0.085))
        nodes.append((tuple(tip), 0.055))
        edges.append((at, len(nodes) - 2))
        edges.append((len(nodes) - 2, len(nodes) - 1))
    bm = bmesh.new()
    lay = bm.verts.layers.skin.verify()
    vs = []
    for (p, r) in nodes:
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
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    decimate(ob, 900)
    bark = (0.36, 0.24, 0.22)
    bark_l = (0.62, 0.44, 0.34)
    moss = (0.30, 0.42, 0.18)

    def paint(p, n):
        c = mix(bark, bark_l, 0.45 + 0.4 * fbm(Vector((p.x * 3, p.y * 3, p.z * 0.6)), 1.6) + 0.12 * p.z / 4.7)
        c = mix(c, moss, smoothstep(1.4, 0.0, p.z) * smoothstep(-0.2, 0.6, n.y) * 0.8)
        return (*c, 0.0)

    export(ob, name, paint, colliders={"capsule": [0.24, 4.7]})
    return ob


def build_canopy(seed, name, warm=False):
    rng = random.Random(seed)
    els = [(0, 0, 0, 1.5)]
    for i in range(rng.randint(4, 6)):
        a = rng.uniform(0, 6.28)
        d = rng.uniform(0.8, 1.5)
        els.append((math.cos(a) * d, math.sin(a) * d, rng.uniform(-0.5, 0.9), rng.uniform(0.9, 1.4)))
    ob = metaball(els, name, resolution=0.2)
    smooth(ob, 1, 0.5)
    decimate(ob, 1300)
    col = {"spheres": [[x, y, z, r * MB] for x, y, z, r in els]}
    normalise(ob, col)
    if warm:
        dark, mid, light, patch = (0.34, 0.20, 0.12), (0.78, 0.44, 0.14), (0.98, 0.76, 0.30), (0.62, 0.56, 0.20)
    else:
        dark, mid, light, patch = (0.07, 0.24, 0.20), (0.22, 0.46, 0.20), (0.62, 0.74, 0.26), (0.16, 0.44, 0.38)

    def paint(p, n):
        up = 0.5 + 0.5 * n.z
        c = mix(dark, mid, smoothstep(0.1, 0.6, up))
        c = mix(c, light, smoothstep(0.55, 1.0, up) * (0.6 + 0.4 * fbm(p, 2.0)))
        c = mix(c, patch, smoothstep(0.1, 0.6, fbm(p + Vector((5, 1, 2)), 1.3)) * 0.55)
        return (*c, 0.0)

    export(ob, name, paint, colliders=col)
    return ob


def build_rock(seed, name):
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    off = Vector((rng.uniform(0, 50), rng.uniform(0, 50), rng.uniform(0, 50)))
    sx, sy, sz = rng.uniform(0.85, 1.2), rng.uniform(0.8, 1.1), rng.uniform(0.6, 0.85)
    for v in bm.verts:
        d = v.co.normalized()
        k = 1.0 + 0.28 * fbm(d + off, 1.1, 2) + 0.10 * noise.noise(d * 3.1 + off)
        cell = noise.voronoi(d * 2.2 + off, distance_metric="DISTANCE", exponent=2.5)[0][0]
        k -= 0.16 * smoothstep(0.25, 0.0, cell)
        v.co = Vector((d.x * sx, d.y * sy, d.z * sz)) * k
        if v.co.z < -0.34:
            v.co.z = -0.34 - (v.co.z + 0.34) * -0.1
    bmesh.ops.triangulate(bm, faces=bm.faces)
    ob = from_bm(bm, name)
    mod(ob, "DECIMATE", decimate_type="DISSOLVE", angle_limit=math.radians(14))
    bake(ob)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    col = {"spheres": [[0, 0, 0.05, 0.78]]}
    normalise(ob, col, recentre=False)
    stone = (0.50, 0.47, 0.46)
    stone_l = (0.76, 0.72, 0.64)
    stone_d = (0.30, 0.28, 0.34)
    moss = (0.34, 0.50, 0.20)

    def paint(p, n):
        c = mix(stone_d, stone, 0.5 + 0.5 * fbm(p, 1.8))
        c = mix(c, stone_l, smoothstep(0.2, 0.9, n.z) * 0.6)
        m = smoothstep(0.55, 0.9, n.z + 0.25 * fbm(p, 3.0))
        c = mix(c, moss, m * 0.85)
        return (*c, 0.0)

    export(ob, name, paint, sharp_deg=32, colliders=col)
    return ob


def build_shot():
    """The player's shot: a small ember. A ball in every dimension."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    ob = from_bm(bm, "shot")

    def paint(p, n):
        return (1.0, 0.72, 0.30, 1.0)

    export(ob, "shot", paint, colliders={"spheres": [[0, 0, 0, 1.0]]})
    return ob


print("building models")
rng = random.Random(1884)   # the year Flatland was published
objs = [
    build_craft(), build_glome(rng), build_shard(rng), build_ring(rng), build_urchin(rng),
    build_spine(), build_boss(rng),
    build_trunk(3, "trunk"),
    build_canopy(11, "canopy_a"), build_canopy(23, "canopy_b"), build_canopy(37, "canopy_c", warm=True),
    build_rock(5, "rock_a"), build_rock(9, "rock_b"), build_rock(14, "rock_c"),
    build_shot(),
]

with open(os.path.join(OUT, "models.bin"), "wb") as f:
    f.write(BLOB_V)
    f.write(BLOB_I)
with open(os.path.join(OUT, "models.json"), "w") as f:
    json.dump({"stride": 11, "nv": N_V, "ni": N_I, "models": MODELS}, f, separators=(",", ":"))
print("wrote models.bin  %d verts, %d tris, %.0f kB" % (N_V, N_I // 3, (len(BLOB_V) + len(BLOB_I)) / 1024))

# lay the objects out in a row and give them a vertex-colour material, for the .blend / .glb
mat = bpy.data.materials.new("paint")
mat.use_nodes = True
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
vc = nt.nodes.new("ShaderNodeVertexColor")
vc.layer_name = "Color"
nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
for i, ob in enumerate(objs):
    ob.location = ((i % 5) * 3.0, -(i // 5) * 3.5, 0)
    ob.data.materials.append(mat)
    for p in ob.data.polygons:
        p.use_smooth = True
try:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SRC, "bulgeland.blend"), compress=True)
    print("wrote bulgeland.blend")
except Exception as e:
    print("blend save failed:", e)
try:
    bpy.ops.export_scene.gltf(filepath=os.path.join(SRC, "bulgeland.glb"), export_format="GLB")
    print("wrote bulgeland.glb")
except Exception as e:
    print("glb export failed:", e)
