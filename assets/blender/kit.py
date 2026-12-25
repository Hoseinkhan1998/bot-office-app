"""Small geometry kit for the Bot Office assets.

All coordinates here are three.js style (x right, y up, z toward the viewer).
They are converted to Blender's z-up space only when a mesh is created, so the
exported GLB lands back in the same numbers.
"""
import json
import math
import os
import random

import bmesh
import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "src", "renderer", "public", "models")
with open(os.path.join(ROOT, "assets", "layout.json"), encoding="utf-8") as fh:
    LAYOUT = json.load(fh)
CAM = LAYOUT["camera"]


def px(u, v, depth):
    """World point that appears at reference pixel (u, v) at the given depth."""
    k = depth / CAM["focal"]
    return ((u - CAM["centerX"]) * k, CAM["eyeHeight"] - (v - CAM["horizonY"]) * k, -depth)


def on(u, v, y):
    """World point on the horizontal plane `y` that appears at pixel (u, v)."""
    depth = (CAM["eyeHeight"] - y) * CAM["focal"] / (v - CAM["horizonY"])
    return px(u, v, depth)


# ---------------------------------------------------------------- materials

def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb(hexcolor):
    h = hexcolor.lstrip("#")
    return tuple(_lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


_materials = {}


def mat(name, color="#ffffff", rough=0.6, metal=0.0, emit=None, strength=1.0, alpha=1.0):
    if name in _materials:
        return name
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb(color), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*rgb(emit), 1)
        b.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    m.use_backface_culling = False
    _materials[name] = m
    return name


# ------------------------------------------------------------------ builder

TILED = {"sofaTeal", "chairTeal", "mustard", "mustardKnit", "creamFabric", "greenFabric", "leafFabric",
         "oak", "oakDark", "walnut", "teal", "tealCabinet", "plaster", "plasterWarm", "terracotta"}


# organic or tiny things: their baked light is stored per vertex, not in a lightmap
VERTEX_LIT = {"leafDark", "leafMid", "leafLight", "stem", "petal", "pollen", "soil", "keycap", "mustardKnit"}


def signed_volume(verts, faces):
    """Positive when a closed shape's faces point outward; zero for flat ones."""
    n = len(verts) or 1
    c = tuple(sum(v[i] for v in verts) / n for i in range(3))
    total = 0.0
    for f in faces:
        a = sub3(verts[f[0]], c)
        for i in range(1, len(f) - 1):
            p, q = sub3(verts[f[i]], c), sub3(verts[f[i + 1]], c)
            x = cross(p, q)
            total += a[0] * x[0] + a[1] * x[1] + a[2] * x[2]
    return total / 6


def box_uv(verts, face):
    """Planar UVs in metres along the face's dominant axis."""
    a, b, c = (verts[face[i]] for i in (0, 1, 2))
    n = cross(sub3(b, a), sub3(c, a))
    axis = max(range(3), key=lambda i: abs(n[i]))
    u, v = ((2, 1), (0, 2), (0, 1))[axis]
    return [(verts[i][u], verts[i][v]) for i in face]

class Builder:
    """Collects geometry per material, then writes one mesh per material."""

    def __init__(self):
        self.parts = {}

    def add(self, material, verts, faces, uvs=None, tint=(1.0, 1.0, 1.0), orient=True):
        # Solids must face outward, or their baked side is the inside and comes out black.
        if orient and signed_volume(verts, faces) < -1e-10:
            faces = [f[::-1] for f in faces]
        part = self.parts.setdefault(material, ([], [], [], []))
        base = len(part[0])
        part[0].extend(verts)
        part[3].extend([tint] * len(verts))
        part[1].extend([[base + i for i in f] for f in faces])
        for f in faces:
            if material in TILED:
                part[2].extend(box_uv(verts, f))
            else:
                part[2].extend([uvs[i] if uvs else (0.0, 0.0) for i in f])

    def build(self, prefix, parent=None, origin=(0, 0, 0), sharp=42):
        objects = []
        for material, (verts, faces, loop_uvs, tints) in self.parts.items():
            name = f"{prefix}_{material}" if prefix else material
            mesh = bpy.data.meshes.new(name)
            ox, oy, oz = origin
            mesh.from_pydata([(x - ox, -(z - oz), y - oy) for x, y, z in verts], [], faces)
            layer = mesh.uv_layers.new(name="UVMap")
            for i, uv in enumerate(loop_uvs):
                layer.uv[i].vector = uv
            face_solids_outward(mesh)  # flips carry the UVs with them
            mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
            mesh.set_sharp_from_angle(angle=math.radians(sharp))
            mesh.materials.append(_materials[material])
            mesh.update()
            if material in VERTEX_LIT:
                # baked lighting goes here; the tint varies colour from leaf to leaf
                mesh["tint"] = [c for t in tints for c in t]
            obj = bpy.data.objects.new(name, mesh)
            bpy.context.scene.collection.objects.link(obj)
            if parent:
                obj.parent = parent
            objects.append(obj)
        return objects


def face_solids_outward(mesh):
    """Make the winding of every closed shell consistent and outward, end caps
    included. Open sheets keep the direction they were given."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    seen = set()
    for first in bm.faces:
        if first in seen:
            continue
        shell, todo, closed = [], [first], True
        seen.add(first)
        while todo:
            face = todo.pop()
            shell.append(face)
            for edge in face.edges:
                if len(edge.link_faces) != 2:
                    closed = False
                for other in edge.link_faces:
                    if other not in seen:
                        seen.add(other)
                        todo.append(other)
        if closed and len(shell) > 3:
            bmesh.ops.recalc_face_normals(bm, faces=shell)
    bm.to_mesh(mesh)
    bm.free()


# --------------------------------------------------------------- transforms

def rot(p, yaw=0.0, pitch=0.0, roll=0.0):
    """Rotate about z (roll), then x (pitch), then y (yaw). Radians."""
    x, y, z = p
    if roll:
        c, s = math.cos(roll), math.sin(roll)
        x, y = x * c - y * s, x * s + y * c
    if pitch:
        c, s = math.cos(pitch), math.sin(pitch)
        y, z = y * c - z * s, y * s + z * c
    if yaw:
        c, s = math.cos(yaw), math.sin(yaw)
        x, z = x * c + z * s, -x * s + z * c
    return (x, y, z)


def add3(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def sub3(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def mul3(a, k):
    return (a[0] * k, a[1] * k, a[2] * k)


def norm(a):
    d = math.sqrt(a[0] ** 2 + a[1] ** 2 + a[2] ** 2) or 1.0
    return (a[0] / d, a[1] / d, a[2] / d)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def place(points, center, yaw=0.0, pitch=0.0, roll=0.0):
    return [add3(rot(p, yaw, pitch, roll), center) for p in points]


# ------------------------------------------------------------------- shapes

def _grid_faces(rows, cols, wrap_cols=False, flip=False):
    faces = []
    span = cols if wrap_cols else cols - 1
    for r in range(rows - 1):
        for c in range(span):
            a = r * cols + c
            b = r * cols + (c + 1) % cols
            f = [a, b, b + cols, a + cols]
            faces.append(f[::-1] if flip else f)
    return faces


def rbox(b, material, center, size, radius=0.02, yaw=0.0, pitch=0.0, roll=0.0, seg=2):
    """Box with rounded edges."""
    half = [s / 2 for s in size]
    r = min(radius, *[h * 0.98 for h in half])
    inner = [h - r for h in half]
    if r <= 0.001:
        seg = 0

    def axis_samples(i):
        if seg == 0:
            return [-half[i], half[i]]
        out = [-inner[i] - r * math.tan(math.pi / 4 * (seg - k) / seg) for k in range(seg)]
        out += [-inner[i], inner[i]]
        out += [inner[i] + r * math.tan(math.pi / 4 * k / seg) for k in range(1, seg + 1)]
        return out

    verts, faces, index = [], [], {}

    def vert(p):
        if seg:
            q = [max(-inner[i], min(inner[i], p[i])) for i in range(3)]
            d = norm((p[0] - q[0], p[1] - q[1], p[2] - q[2]))
            p = (q[0] + d[0] * r, q[1] + d[1] * r, q[2] + d[2] * r)
        key = (round(p[0], 6), round(p[1], 6), round(p[2], 6))
        if key not in index:
            index[key] = len(verts)
            verts.append(tuple(p))
        return index[key]

    for axis in range(3):
        u_axis, v_axis = (axis + 1) % 3, (axis + 2) % 3
        us, vs = axis_samples(u_axis), axis_samples(v_axis)
        for sign in (-1, 1):
            for i in range(len(us) - 1):
                for j in range(len(vs) - 1):
                    quad = []
                    for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        p = [0.0, 0.0, 0.0]
                        p[axis] = sign * half[axis]
                        p[u_axis] = us[i + du]
                        p[v_axis] = vs[j + dv]
                        quad.append(vert(p))
                    if len(set(quad)) >= 3:
                        unique = list(dict.fromkeys(quad))
                        faces.append(unique if sign > 0 else unique[::-1])
    b.add(material, place(verts, center, yaw, pitch, roll), faces)


def lathe(b, material, center, profile, seg=24, yaw=0.0, pitch=0.0, roll=0.0):
    """Revolve [(radius, height), ...] (listed bottom to top) around y."""
    verts = []
    for radius, h in profile:
        for i in range(seg):
            a = math.tau * i / seg
            verts.append((radius * math.cos(a), h, -radius * math.sin(a)))
    b.add(material, place(verts, center, yaw, pitch, roll), _grid_faces(len(profile), seg, True))


def cyl(b, material, center, radius, height, seg=20, bevel=0.008, **kw):
    """Capped cylinder standing on `center`."""
    e = min(bevel, radius * 0.5, height * 0.4)
    profile = [(0.001, 0), (radius - e, 0), (radius, e), (radius, height - e), (radius - e, height), (0.001, height)]
    lathe(b, material, center, profile, seg, **kw)


def superellipsoid(b, material, center, radii, e1=1.0, e2=1.0, seg=32, rings=20,
                   yaw=0.0, pitch=0.0, roll=0.0, bend=0.0):
    def p(v, e):
        return math.copysign(abs(v) ** e, v)

    verts = []
    for r in range(rings + 1):
        lat = -math.pi / 2 + math.pi * r / rings
        for i in range(seg):
            lon = math.tau * i / seg
            verts.append((radii[0] * p(math.cos(lat), e1) * p(math.cos(lon), e2),
                          radii[1] * p(math.sin(lat), e1),
                          -radii[2] * p(math.cos(lat), e1) * p(math.sin(lon), e2)))
    if bend:
        verts = [(x, y, z + bend * (x / radii[0]) ** 2) for x, y, z in verts]
    b.add(material, place(verts, center, yaw, pitch, roll), _grid_faces(rings + 1, seg, True))


def sphere(b, material, center, radius, seg=16, rings=10):
    superellipsoid(b, material, center, (radius, radius, radius), seg=seg, rings=rings)


def tube(b, material, points, radius, seg=10, caps=True):
    """Round tube along a polyline. `radius` may be a number or a list."""
    n = len(points)
    radii = radius if isinstance(radius, list) else [radius] * n
    verts = []
    ref = None
    for i in range(n):
        t = norm(sub3(points[min(i + 1, n - 1)], points[max(i - 1, 0)]))
        if ref is None:
            ref = (0, 1, 0) if abs(t[1]) < 0.9 else (1, 0, 0)
        side = norm(cross(t, ref))
        up = norm(cross(side, t))
        ref = up
        for k in range(seg):
            a = math.tau * k / seg
            d = add3(mul3(side, math.cos(a)), mul3(up, math.sin(a)))
            verts.append(add3(points[i], mul3(d, radii[i])))
    faces = _grid_faces(n, seg, True)
    if caps:
        faces.append(list(range(seg))[::-1])
        faces.append([(n - 1) * seg + k for k in range(seg)])
    b.add(material, verts, faces)


def capsule(b, material, p0, p1, radius, seg=12):
    axis = norm(sub3(p1, p0))
    points = [sub3(p0, mul3(axis, radius * 0.9)), sub3(p0, mul3(axis, radius * 0.55)), p0,
              p1, add3(p1, mul3(axis, radius * 0.55)), add3(p1, mul3(axis, radius * 0.9))]
    tube(b, material, points, [radius * 0.45, radius * 0.84, radius, radius, radius * 0.84, radius * 0.45], seg)


def torus(b, material, center, major, minor, start=0.0, end=math.tau, seg=40, mseg=10,
          yaw=0.0, pitch=0.0, roll=0.0):
    """Arc of a ring in the local x-y plane."""
    steps = max(4, int(seg * (end - start) / math.tau))
    points = [(major * math.cos(start + (end - start) * i / steps),
               major * math.sin(start + (end - start) * i / steps), 0) for i in range(steps + 1)]
    tube(b, material, place(points, center, yaw, pitch, roll), minor, mseg, caps=end - start < math.tau - 0.01)


def quad(b, material, center, width, height, yaw=0.0, pitch=0.0, roll=0.0):
    """Flat textured rectangle facing +z before rotation."""
    w, h = width / 2, height / 2
    verts = place([(-w, -h, 0), (w, -h, 0), (w, h, 0), (-w, h, 0)], center, yaw, pitch, roll)
    b.add(material, verts, [[0, 1, 2, 3]], [(0, 0), (1, 0), (1, 1), (0, 1)])


def prism(b, material, outline, y0, y1, bevel=0.012):
    """Extrude a convex outline of (x, z) points between y0 and y1."""
    cx = sum(p[0] for p in outline) / len(outline)
    cz = sum(p[1] for p in outline) / len(outline)
    area = sum(outline[i - 1][0] * outline[i][1] - outline[i][0] * outline[i - 1][1] for i in range(len(outline)))
    pts = outline if area < 0 else outline[::-1]

    def ring(y, inset):
        out = []
        for x, z in pts:
            dx, dz = x - cx, z - cz
            d = math.hypot(dx, dz) or 1
            out.append((x - dx / d * inset, y, z - dz / d * inset))
        return out

    n = len(pts)
    verts = ring(y0, bevel) + ring(y0 + bevel, 0) + ring(y1 - bevel, 0) + ring(y1, bevel)
    faces = _grid_faces(4, n, True)
    faces.append(list(range(n))[::-1])
    faces.append([3 * n + i for i in range(n)])
    b.add(material, verts, faces)


# ------------------------------------------------------------------- plants

def leaf(b, material, base, direction, length, width, droop=0.3, notches=0, fold=0.18,
         face=(0.0, 0.75, 0.66), tint=None):
    """A curved leaf blade starting at `base` and heading along `direction`."""
    d = norm(direction)
    side = cross(d, face)
    side = norm(side) if sum(v * v for v in side) > 0.01 else (1, 0, 0)
    rows, cols = (41, 17) if notches else (8, 5)
    verts, uvs = [], []
    for r in range(rows):
        t = r / (rows - 1)
        spread = math.sin(math.pi * min(0.97, t * 0.86 + 0.1)) ** (0.6 if notches else 0.8) * (1 - 0.3 * t * t)
        for c in range(cols):
            s = c / (cols - 1) * 2 - 1
            w = s * width / 2 * spread
            lift = abs(s) * fold * width * spread - droop * length * t * t
            p = add3(base, add3(mul3(d, length * t), mul3(side, w)))
            verts.append((p[0], p[1] + lift, p[2]))
            uvs.append(((s + 1) / 2, t))
    faces = []
    for f in _grid_faces(rows, cols):
        if notches:
            column = f[0] % cols
            s = (column + 0.5) / (cols - 1) * 2 - 1
            t = (f[0] // cols + 0.5) / (rows - 1)
            # deep splits running from the edge toward the midrib, slanted like the veins
            phase = (t * 4.6 - abs(s) * 0.7) % 1.0
            if 0.2 < t < 0.92 and abs(s) > 0.3 and phase < 0.1 + 0.24 * abs(s):
                continue
        a, c_, d_ = verts[f[0]], verts[f[1]], verts[f[3]]
        n = cross(sub3(c_, a), sub3(d_, a))
        faces.append(f if n[0] * face[0] + n[1] * face[1] + n[2] * face[2] >= 0 else f[::-1])
    if tint is None:
        k = random.Random(int((base[0] * 977 + base[1] * 7919 + base[2] * 131 + direction[0] * 37) * 1000)).random()
        tint = (0.8 + 0.5 * k, 0.86 + 0.3 * k, 0.8 + 0.15 * k) if material in VERTEX_LIT and material != "petal" else (1, 1, 1)
    b.add(material, verts, faces, uvs, tint=tint, orient=False)


LEAVES = ("leafDark", "leafMid", "leafLight")


def leaf_materials():
    mat("leafDark", "#2f7a2c", 0.5)
    mat("leafMid", "#4f9c2e", 0.48)
    mat("leafLight", "#86bd35", 0.45)
    mat("stem", "#4c6b25", 0.7)


def bush(b, center, radius, count, size, seed, droop=0.45, upward=0.6):
    """Leafy clump growing out of a pot mouth at `center`."""
    rnd = random.Random(seed)
    for i in range(count):
        a = rnd.uniform(0, math.tau)
        lift = rnd.uniform(0.05, 1.0)
        start = add3(center, (math.cos(a) * radius * rnd.random() * 0.7, lift * radius * upward * 1.6,
                              math.sin(a) * radius * rnd.random() * 0.7))
        direction = (math.cos(a), rnd.uniform(-0.2, 1.1) * upward, math.sin(a))
        leaf(b, LEAVES[rnd.randrange(3)], start, direction, size * rnd.uniform(0.7, 1.15),
             size * rnd.uniform(0.45, 0.65), droop * rnd.uniform(0.5, 1.4))


def monstera(b, base, height, spread, count, size, seed):
    rnd = random.Random(seed)
    for i in range(count):
        a = math.tau * i / count + rnd.uniform(-0.4, 0.4)
        h = height * (0.35 + 0.65 * (i / count)) * rnd.uniform(0.85, 1.1)
        r = spread * rnd.uniform(0.35, 1.0)
        tip = add3(base, (math.cos(a) * r, h, math.sin(a) * r * 0.7))
        mid = add3(base, (math.cos(a) * r * 0.35, h * 0.72, math.sin(a) * r * 0.25))
        tube(b, "stem", [base, mid, tip], 0.012 * max(1, height), 5)
        # blades tip toward the viewer so their shape reads
        direction = (math.cos(a), rnd.uniform(-0.35, 0.25), math.sin(a) + 0.5)
        leaf(b, LEAVES[rnd.randrange(3) if i % 3 else 1], tip, direction, size * rnd.uniform(0.85, 1.15),
             size * rnd.uniform(0.8, 1.0), 0.35, notches=1, fold=0.06)


def vine(b, start, length, seed, size=0.11, sway=0.08):
    """Hanging pothos string."""
    rnd = random.Random(seed)
    points = [start]
    n = max(3, int(length / 0.09))
    x, y, z = start
    for i in range(n):
        x += rnd.uniform(-sway, sway) * 0.5
        z += rnd.uniform(-sway, sway) * 0.4
        y -= length / n
        points.append((x, y, z))
        for k in range(4):
            a = rnd.uniform(0, math.tau)
            leaf(b, LEAVES[rnd.randrange(3)], (x, y + rnd.uniform(-0.03, 0.03), z),
                 (math.cos(a), rnd.uniform(-0.5, 0.2), abs(math.sin(a)) * 0.8 + 0.1),
                 size * rnd.uniform(0.7, 1.2), size * rnd.uniform(0.6, 0.85), 0.3)
    tube(b, "stem", points, 0.006, 4)


def pot(b, material, base, radius, height):
    lathe(b, material, base, [(0.001, 0), (radius * 0.72, 0), (radius * 0.98, height * 0.86),
                              (radius * 1.08, height * 0.87), (radius * 1.08, height),
                              (radius * 0.9, height), (radius * 0.86, height * 0.9)], 22)
    mat("soil", "#3b2616", 0.95)
    lathe(b, "soil", base, [(radius * 0.9, height * 0.9), (0.001, height * 0.93)], 22)


# ------------------------------------------------------------------- scene

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _materials.clear()


def export(filename):
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, filename),
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_extras=True,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_active_vertex_color_when_no_material=True,
    )
