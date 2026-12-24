"""
Helpers for building Flatlandz's models with Blender's Python module.
Blender is Z-up and so is the game: (x east, y forward, z height).
Every exported mesh is closed, so a plane cut through it gives clean, closed outlines.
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

    q8 = lambda c: max(0, min(255, int(round(c * 255))))
    for v in verts:
        BLOB_V.extend(struct.pack("<3f4b4B", v[0], v[1], v[2],
                                  *(max(-127, min(127, int(round(c * 127)))) for c in (v[3], v[4], v[5], v[9])),
                                  q8(v[6]), q8(v[7]), q8(v[8]), q8(v[10])))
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




# ---------------------------------------------------------------- more shapes
def to_y(ob):
    """Turn a z-axis solid so that its axis points forward (+y)."""
    ob.data.transform(Matrix.Rotation(-math.pi / 2, 4, "X"))
    return ob


def chaikin(pts, it=2):
    for _ in range(it):
        out = []
        for i in range(len(pts)):
            a, b = pts[i], pts[(i + 1) % len(pts)]
            out += [(a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25), (a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75)]
        pts = out
    return pts


def plank(outline, thick, inset=0.1):
    """A thin board with a rounded edge. outline is counter-clockwise; thick(x, y) is its half thickness."""
    bm = bmesh.new()
    n = len(outline)
    cx, cy = sum(p[0] for p in outline) / n, sum(p[1] for p in outline) / n
    rings = []
    for k, zf in ((1 - inset, -1), (1, -0.4), (1, 0.4), (1 - inset, 1)):
        rings.append([bm.verts.new((cx + (x - cx) * k, cy + (y - cy) * k, zf * thick(x, y))) for x, y in outline])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bm(bm, "plank")


def reshape(ob, fn):
    for v in ob.data.vertices:
        v.co = Vector(fn(v.co))
    ob.data.update()
    return ob


def flip(ob):
    ob.data.flip_normals()
    return ob


def ico(sub, r=1.0):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    return from_bm(bm, "ico")


def triangulated(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def ico_dirs():
    t = (1 + 5 ** 0.5) / 2
    raw = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t),
           (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    return [Vector(v).normalized() for v in raw]


def dodeca_dirs():
    t = (1 + 5 ** 0.5) / 2
    a, b = 1 / t, t
    raw = [(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    raw += [(0, y * a, z * b) for y in (-1, 1) for z in (-1, 1)]
    raw += [(x * a, y * b, 0) for x in (-1, 1) for y in (-1, 1)]
    raw += [(x * b, 0, z * a) for x in (-1, 1) for z in (-1, 1)]
    return [Vector(v).normalized() for v in raw]


def finish(objs):
    with open(os.path.join(OUT, "models.bin"), "wb") as f:
        f.write(BLOB_V)
        f.write(BLOB_I)
    with open(os.path.join(OUT, "models.json"), "w") as f:
        json.dump({"stride": 20, "nv": N_V, "ni": N_I, "models": MODELS}, f, separators=(",", ":"))
    print("wrote models.bin  %d verts, %d tris, %.0f kB" % (N_V, N_I // 3, (len(BLOB_V) + len(BLOB_I)) / 1024))
    mat = bpy.data.materials.new("paint")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    x = y = row = 0.0
    for ob in objs:
        r = max(v.co.length for v in ob.data.vertices)
        if x > 60:
            x, y, row = 0.0, y - row - 4, 0.0
        ob.location = (x + r, y, 0)
        x += 2 * r + 1.5
        row = max(row, 2 * r)
        ob.data.materials.append(mat)
        for p in ob.data.polygons:
            p.use_smooth = True
    for fn, call in (("flatlandz.blend", lambda p: bpy.ops.wm.save_as_mainfile(filepath=p, compress=True)),
                     ("flatlandz.glb", lambda p: bpy.ops.export_scene.gltf(filepath=p, export_format="GLB"))):
        try:
            call(os.path.join(SRC, fn))
            print("wrote", fn)
        except Exception as e:
            print(fn, "failed:", e)
