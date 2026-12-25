"""Checks the built office: nothing cuts through anything at any seat, everyone
stands on the floor, and every place a robot must walk to can be reached from
the entrance. A failure stops the asset build."""
import json
import math
import os

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import kit
import robot

CELL = 0.06
BODY = 0.27          # half the width of a robot
BAND = (0.1, 1.25)   # heights at which something is in a walker's way


def world(obj):
    """(vertices, triangles) of a mesh object in scene axes (y up)."""
    mesh = obj.data
    mesh.calc_loop_triangles()
    verts = []
    for v in mesh.vertices:
        p = obj.matrix_world @ v.co
        verts.append((p.x, p.z, -p.y))
    return verts, [tuple(t.vertices) for t in mesh.loop_triangles]


def tree(meshes):
    verts, tris = [], []
    for v, t in meshes:
        base = len(verts)
        verts.extend(Vector(p) for p in v)
        tris.extend(tuple(base + i for i in tri) for tri in t)
    return BVHTree.FromPolygons(verts, tris)


def under(root):
    return [o for o in root.children_recursive if o.type == "MESH"]


def robot_parts():
    """Builds one robot, returns its meshes at the origin, and removes it again."""
    before = set(bpy.context.scene.objects)
    robot.build()
    bpy.context.view_layer.update()  # the bones' transforms
    made = [o for o in bpy.context.scene.objects if o not in before]
    meshes = [world(o) for o in made if o.type == "MESH"]
    for o in made:
        bpy.data.objects.remove(o)
    return meshes


def placed(meshes, spec):
    s = kit.LAYOUT["robotScale"][spec["size"]]
    yaw = math.radians(spec["yaw"])
    ox, oz = spec["at"]
    return [([(*kit.add3((ox, 0, oz), kit.rot(kit.mul3(p, s), yaw)),) for p in v], t) for v, t in meshes]


def check():
    bpy.context.view_layer.update()
    scene = bpy.context.scene
    bot = robot_parts()
    problems = []
    stations = kit.LAYOUT["stations"]
    desks = {s["id"]: [world(o) for o in under(scene.objects[f"desk_{s['id']}"])
                       if not o.name.endswith(("_keycap", "_plasticDark", "_plasticGrey"))]
             + [world(o) for n in scene.objects if n.name.startswith(f"item_{s['id']}_") for o in under(n)]
             for s in stations}
    chairs = {s["id"]: [world(o) for o in under(scene.objects[f"chair_{s['id']}"])] for s in stations}
    seated = {s["id"]: placed(bot, s) for s in stations}

    for spec in stations:
        sid = spec["id"]
        low_robot = min(p[1] for v, _ in seated[sid] for p in v)
        low_chair = min(p[1] for v, _ in chairs[sid] for p in v)
        for what, low in (("feet", low_robot), ("chair wheels", low_chair)):
            if not -0.01 <= low <= 0.05:
                problems.append(f"{sid}: {what} at height {low:.3f}")
        desk_tree = tree(desks[sid])
        for what, parts in (("chair", chairs[sid]), ("robot", seated[sid])):
            hits = len(desk_tree.overlap(tree(parts)))
            if hits:
                problems.append(f"{sid}: {what} cuts through its desk ({hits} triangle pairs)")
        for other in stations:
            oid = other["id"]
            if oid == sid:
                continue
            for what, parts in (("desk", desks[oid]), ("chair", chairs[oid]), ("robot", seated[oid])):
                if desk_tree.overlap(tree(parts)):
                    problems.append(f"{sid}: desk cuts into {oid}'s {what}")

    problems += walkways(stations)
    floor_plan()
    print(f"checked {len(stations)} seats: {len(problems)} problems", flush=True)
    if problems:
        raise RuntimeError("room check failed:\n" + "\n".join(problems))


def rasterise(skip):
    """The floor as a grid; a cell is solid when something stands in a walker's way."""
    xs = [p[0] for p in kit.LAYOUT["footprint"]]
    x0, x1, z0, z1 = min(xs), 8.2, -17.8, -0.8
    nx, nz = int((x1 - x0) / CELL) + 1, int((z1 - z0) / CELL) + 1
    solid = bytearray(nx * nz)

    def cell(x, z):
        return int((x - x0) / CELL), int((z - z0) / CELL)

    def movable(o):
        while o:
            if o.name.startswith(skip):
                return True
            o = o.parent
        return False

    for obj in bpy.context.scene.objects:
        if obj.type != "MESH" or movable(obj):
            continue
        if obj.name.startswith(("city", "floor", "rugset", "doormat", "landing", "base", "roof")) or obj.name.endswith("_rug"):
            continue
        verts, tris = world(obj)
        for tri in tris:
            a, b, c = (Vector(verts[i]) for i in tri)
            if max(a.y, b.y, c.y) < BAND[0] or min(a.y, b.y, c.y) > BAND[1]:
                continue
            n = max(1, int(max((b - a).length, (c - a).length, (c - b).length) / (CELL * 0.7)) + 1)
            for i in range(n + 1):
                for j in range(n + 1 - i):
                    p = a + (b - a) * (i / n) + (c - a) * (j / n)
                    if BAND[0] <= p.y <= BAND[1]:
                        cx, cz = cell(p.x, p.z)
                        if 0 <= cx < nx and 0 <= cz < nz:
                            solid[cz * nx + cx] = 1
    return x0, z0, nx, nz, solid, cell


def floor_plan():
    """What the app's robots walk around. Chairs and doors move, so the app adds them itself."""
    x0, z0, nx, nz, solid, _ = rasterise(("door_", "chair_", "hand_", "item_"))
    rows = ["".join("1" if solid[cz * nx + cx] else "0" for cx in range(nx)) for cz in range(nz)]
    path = os.path.join(kit.ROOT, "assets", "floorplan.json")
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump({"cell": CELL, "x0": round(x0, 4), "z0": z0, "rows": rows}, fh, indent=0)


def walkways(stations):
    x0, z0, nx, nz, solid, cell = rasterise(("door_",))
    reach = int(BODY / CELL)
    disc = [(i, j) for i in range(-reach, reach + 1) for j in range(-reach, reach + 1) if i * i + j * j <= reach * reach]
    blocked = bytearray(nx * nz)
    for cz in range(nz):
        for cx in range(nx):
            if solid[cz * nx + cx]:
                for i, j in disc:
                    if 0 <= cx + i < nx and 0 <= cz + j < nz:
                        blocked[(cz + j) * nx + cx + i] = 1

    start = cell(7.3, -12.65)  # the landing outside the entrance
    seen = {start}
    todo = [start]
    while todo:
        cx, cz = todo.pop()
        for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q = (cx + i, cz + j)
            if 0 <= q[0] < nx and 0 <= q[1] < nz and q not in seen and not blocked[q[1] * nx + q[0]]:
                seen.add(q)
                todo.append(q)

    goals = {"coffee counter": (-1.9, -13.0), "lounge": (1.9, -8.6), "front wall": (0.0, -1.55),
             "PM room": (0.1, -16.2), "CEO room": (4.0, -16.2)}
    for spec in stations:
        s = kit.LAYOUT["robotScale"][spec["size"]]
        back = kit.add3((spec["at"][0], 0, spec["at"][1]), kit.rot((0, 0, -0.8 * s), math.radians(spec["yaw"])))
        goals[f"seat of {spec['id']}"] = (back[0], back[2])
    problems = []
    near = int(0.25 / CELL)
    for name, (x, z) in goals.items():
        cx, cz = cell(x, z)
        if not any((cx + i, cz + j) in seen for i in range(-near, near + 1) for j in range(-near, near + 1)):
            problems.append(f"no walking route from the entrance to the {name}")
    print(f"walkways: {len(goals) - len(problems)} of {len(goals)} places reachable", flush=True)
    return problems
