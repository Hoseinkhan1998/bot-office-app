"""The static office set. Positions are taken from the reference picture."""
import math
import random

import bpy

from kit import (CAM, LAYOUT, Builder, add3, bush, capsule, cyl, lathe, leaf, leaf_materials,
                 mat, monstera, mul3, norm, on, place, pot, prism, px, quad, rbox, rot,
                 sphere, sub3, superellipsoid, torus, tube, vine)

GLASS_Z = -14.4   # front of the two glass rooms
BACK_Z = -17.6    # their rear wall
WALLS = {w["id"]: w for w in LAYOUT["walls"]}
WALL_A = tuple(WALLS["left"]["from"])    # window wall, near end (x, z)
WALL_B = tuple(WALLS["left"]["to"])      # window wall, far end
RIGHT_X = WALLS["right"]["from"][0]
FRONT_Z = WALLS["front"]["from"][1]
DOOR_Z0, DOOR_Z1 = WALLS["right"]["gap"]  # entrance door, far and near edge
TILT = math.radians


class Parts:
    """Builders keyed by cut group: what hides together when the camera is behind it."""

    def __init__(self):
        self.groups = {}

    def __getitem__(self, cut):
        return self.groups.setdefault(cut, Builder())

    def build(self):
        for cut, builder in self.groups.items():
            for obj in builder.build(f"set_{cut}" if cut else "set"):
                if cut:
                    obj["cut"] = cut


def node(name, pivot, builder, cut=None, swing=None):
    """A named, separately movable object whose origin is `pivot` on the floor."""
    obj = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = (pivot[0], -pivot[2], pivot[1])
    if swing is not None:
        obj["swing"] = swing  # radians about y that opens it
    for child in builder.build(name, obj, pivot):
        if cut:
            child["cut"] = cut
    return obj


def pane(name, cut, corners, plane, uv):
    """A window showing the city. The app draws it as if the picture lay far behind."""
    b = Builder()
    b.add("city", corners, [[0, 1, 2, 3]], [(0, 0), (1, 0), (1, 1), (0, 1)], orient=False)
    for obj in b.build(name):
        obj["cut"] = cut
        obj["plane"] = [float(v) for vector in plane for v in vector]
        obj["uvRect"] = [float(v) for v in uv]


def materials():
    leaf_materials()
    mat("floorWood", "#8a6048", 0.3)
    mat("rug", "#efe3cc", 0.95)
    mat("plaster", "#eadcc3", 0.85)
    mat("plasterWarm", "#d8b992", 0.85)
    mat("sill", "#7a4b2d", 0.6)
    mat("teal", "#5d969d", 0.5, 0.1)
    mat("tealCabinet", "#5a827f", 0.45)
    mat("frameBlack", "#3d4a52", 0.45, 0.4)
    mat("glass", "#cfe6ee", 0.04, 0.0, alpha=0.11)
    mat("oak", "#c88a4c", 0.42)
    mat("oakDark", "#8a5530", 0.45)
    mat("walnut", "#5b3720", 0.45)
    mat("brass", "#e0a92e", 0.24, 0.85)
    mat("bulb", "#fff1c9", 0.4, emit="#ffd98a", strength=4.0)
    mat("chrome", "#c9ced3", 0.2, 1.0)
    mat("steelDark", "#3a3f46", 0.35, 0.8)
    mat("plasticDark", "#23272e", 0.35)
    mat("plasticGrey", "#9aa0a8", 0.4)
    mat("keycap", "#e7e4dd", 0.45)
    mat("chairTeal", "#2d5a63", 0.85)
    mat("sofaTeal", "#265967", 0.9)
    mat("mustard", "#e2a01c", 0.9)
    mat("mustardKnit", "#e3bd5c", 1.0)
    mat("creamFabric", "#e6d8c2", 0.95)
    mat("leafFabric", "#e9dcc0", 0.95)
    mat("greenFabric", "#2f6253", 0.95)
    mat("white", "#f6f4f0", 0.25)
    mat("terracotta", "#b9633a", 0.75)
    mat("potWhite", "#e8e1d4", 0.4)
    mat("red", "#c32d22", 0.22, 0.2)
    mat("mugBlue", "#3f7d8c", 0.25)
    mat("mugYellow", "#f0b526", 0.25)
    mat("mugGreen", "#77a93a", 0.25)
    mat("mugBlack", "#1d2025", 0.25)
    mat("mugRed", "#c8371f", 0.25)
    mat("coffee", "#3a2010", 0.15)
    mat("cork", "#b8854f", 0.95)
    mat("paper", "#f3eee2", 0.8)
    mat("petal", "#fbf7ee", 0.6)
    mat("pollen", "#f2b51d", 0.6)
    mat("bookRed", "#a9402f", 0.7)
    mat("bookBlue", "#2f5d86", 0.7)
    mat("bookGreen", "#3f7258", 0.7)
    mat("bookGold", "#c9932f", 0.7)
    mat("bookPink", "#c96a7d", 0.7)
    mat("noteYellow", "#ffd84d", 0.8)
    mat("notePink", "#ff7fae", 0.8)
    mat("noteBlue", "#63c3f0", 0.8)
    mat("noteGreen", "#9bd85a", 0.8)
    mat("screenGlow", "#10131f", 0.25)
    mat("globe", "#c9962f", 0.3, 0.7)
    mat("shade", "#f6dfae", 0.7, emit="#ffd38a", strength=1.1)
    mat("jarGlass", "#dfeff0", 0.05, alpha=0.3)
    mat("cookie", "#c28a45", 0.8)
    for kind in ("charts", "code", "art", "cube", "ui", "brain"):
        mat(f"screen_{kind}", "#20263a", 0.3)
    for logo in ("robot", "leaf", "smile"):
        mat(f"logo_{logo}", "#f5f0e6", 0.4)
    mat("sign_pm", "#f7efdd", 0.5)
    mat("sign_ceo", "#f7efdd", 0.5)
    mat("gantt", "#f7f5ef", 0.5)
    mat("city", "#a9c4dd", 1.0)
    mat("poster", "#e8d9bd", 0.7)
    mat("plinth", "#4a3022", 0.8)
    mat("scarf", "#c9543c", 0.95)
    mat("picture", "#d9b47c", 0.7)


# ------------------------------------------------------------------ shell

def floor_and_rug():
    outline = [tuple(p) for p in LAYOUT["footprint"]]
    ground = Builder()
    ground.add("floorWood", [(x, 0, z) for x, z in outline], [list(range(len(outline)))],
               [((x + 11) / 22, (3 - z) / 21) for x, z in outline], orient=False)
    ground.build("floor")
    # the base of the model, seen from outside
    n = len(outline)
    base = Builder()
    verts = [(x, -0.004, z) for x, z in outline] + [(x, -0.42, z) for x, z in outline]
    faces = [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)]
    faces.append([n + i for i in range(n)][::-1])
    base.add("plinth", verts, faces, orient=False)
    base.build("base")

    rug = Builder()
    cx, cz, rx, rz = 0.05, -7.3, 1.93, 1.72
    n = 96
    verts = [(cx + rx * math.cos(math.tau * i / n), 0.022, cz - rz * math.sin(math.tau * i / n)) for i in range(n)]
    uvs = [(0.5 + 0.5 * math.cos(math.tau * i / n), 0.5 + 0.5 * math.sin(math.tau * i / n)) for i in range(n)]
    rug.add("rug", verts, [list(range(n))], uvs)
    # soft thick edge
    edge = [(x, 0.012, z) for x, _, z in verts] + [(verts[0][0], 0.012, verts[0][2])]
    tube(rug, "creamFabric", edge, 0.014, 6, caps=False)
    rug.build("rugset")


def wall_point(t, y, out=0.0):
    """Point on the window wall; t runs 0..1 from the near end, `out` moves into the room."""
    dx, dz = WALL_B[0] - WALL_A[0], WALL_B[1] - WALL_A[1]
    length = math.hypot(dx, dz)
    nx, nz = -dz / length, dx / length  # points into the room (+x)
    return (WALL_A[0] + dx * t + nx * out, y, WALL_A[1] + dz * t + nz * out)


def window_wall(parts):
    b = parts["left"]
    dx, dz = WALL_B[0] - WALL_A[0], WALL_B[1] - WALL_A[1]
    length = math.hypot(dx, dz)
    yaw = math.atan2(-dz, dx)  # local x along the wall

    def along(material, t, y, w, h, d, out=0.0, r=0.008):
        rbox(b, material, wall_point(t, y, out), (w, h, d), r, yaw=yaw, seg=1)

    def rail(material, y, h, d, out=0.0):
        along(material, 0.5, y, length, h, d, out)

    rail("plasterWarm", 0.36, 0.72, 0.14)
    rail("sill", 0.75, 0.07, 0.3, 0.06)
    rail("teal", 5.25, 0.45, 0.2, 0.03)
    bay = 0.86 / length
    i = 0
    while 1 - i * bay > 0:
        along("frameBlack", 1 - i * bay, 3.0, 0.055 if i % 3 == 0 else 0.026, 4.5, 0.08)
        i += 1
    for y, thick in ((0.82, 0.07), (2.25, 0.04), (3.55, 0.026), (4.75, 0.06)):
        rail("frameBlack", y, thick, 0.075)
    # teal steel columns with rivets
    for t in (0.02, (-4.6 - WALL_A[1]) / dz, (-11.65 - WALL_A[1]) / dz, (-14.3 - WALL_A[1]) / dz):
        along("teal", t, 2.75, 0.3, 5.5, 0.24, 0.1, 0.02)
        for i in range(18):
            for off in (-0.095, 0.095):
                sphere(b, "teal", wall_point(t + off / length, 0.3 + i * 0.3, 0.225), 0.02, 8, 5)
    # a steel rail high on the wall, which the diagonal braces hold up
    rail("teal", 3.62, 0.2, 0.16, 0.13)
    for z in (-11.65, -14.3):
        t0 = (z - WALL_A[1]) / dz
        for side in (-1, 1):
            if t0 + side * 0.9 / length <= 1.02:
                tube(b, "teal", [wall_point(t0, 2.75, 0.16), wall_point(t0 + side * 0.85 / length, 3.56, 0.16)], 0.06, 8)

    # the city lies 1.6 m behind the glass; its picture spans t -0.15..1.4
    o = wall_point(-0.15, -0.5, -1.6)
    u = sub3(wall_point(1.4, -0.5, -1.6), o)
    pane("cityLeft", "left", [wall_point(0, 0.76, -0.03), wall_point(1, 0.76, -0.03), wall_point(1, 5.05, -0.03),
                             wall_point(0, 5.05, -0.03)], (o, u, (0, 6.7, 0)), (0, 0, 0.62, 1))


def back_walls(parts):
    # wall behind the coffee counter
    b = parts["backCoffee"]
    x0, x1 = -3.45, -0.5
    z = -14.55
    mid = (x0 + x1) / 2
    rbox(b, "plaster", (mid, 1.6, z - 0.06), (x1 - x0, 3.2, 0.12), 0.01, seg=1)
    rbox(b, "plaster", (mid, 5.42, z - 0.06), (x1 - x0, 0.2, 0.12), 0.01, seg=1)
    rbox(b, "teal", (mid, 3.3, z + 0.04), (x1 - x0 + 0.2, 0.22, 0.22), 0.02)
    # high windows above it
    pane("cityBack", "backCoffee", [(x0, 3.4, z - 0.04), (x1, 3.4, z - 0.04), (x1, 5.32, z - 0.04), (x0, 5.32, z - 0.04)],
         ((mid - 2.5, 3.15, z - 1.2), (4.6, 0, 0), (0, 2.6, 0)), (0.66, 0.42, 1.0, 0.85))
    for i in range(6):
        rbox(b, "frameBlack", (x0 + i * (x1 - x0) / 5, 4.35, z), (0.05, 1.9, 0.06), 0.008, seg=1)
    for y in (4.0, 4.75, 5.3):
        rbox(b, "frameBlack", (mid, y, z), (x1 - x0, 0.045, 0.06), 0.008, seg=1)

    # rear wall of the glass rooms
    b = parts["backRooms"]
    rbox(b, "plaster", (1.29, 1.7, BACK_Z - 0.06), (3.58, 3.4, 0.12), 0.01, seg=1)
    rbox(b, "walnut", (4.77, 1.7, BACK_Z - 0.06), (3.36, 3.4, 0.12), 0.01, seg=1)
    # the rooms' side walls
    rbox(parts["pmSide"], "plaster", (-0.5, 1.7, (GLASS_Z + BACK_Z) / 2), (0.1, 3.4, GLASS_Z - BACK_Z), 0.01, seg=1)
    rbox(parts["divider"], "plaster", (3.08, 1.7, (GLASS_Z + BACK_Z) / 2), (0.1, 3.4, GLASS_Z - BACK_Z), 0.01, seg=1)
    # upper floor behind the beam
    b = parts["upper"]
    rbox(b, "plasterWarm", (2.98, 4.45, BACK_Z - 0.08), (6.95, 2.1, 0.1), 0.01, seg=1)
    for x in (-0.3, 1.0, 2.3, 3.6, 4.9, 6.2):
        rbox(b, "frameBlack", (x, 4.45, BACK_Z), (0.06, 2.0, 0.05), 0.008, seg=1)


def right_wall(parts):
    b = parts["right"]
    x = RIGHT_X + 0.09
    near, far = FRONT_Z, BACK_Z
    # solid either side of the entrance, and above it
    for z0, z1 in ((DOOR_Z1, near), (far, DOOR_Z0)):
        rbox(b, "plaster", (x, 2.75, (z0 + z1) / 2), (0.18, 5.5, abs(z1 - z0)), 0.01, seg=1)
    rbox(b, "plaster", (x, 3.975, (DOOR_Z0 + DOOR_Z1) / 2), (0.18, 3.05, DOOR_Z1 - DOOR_Z0), 0.01, seg=1)
    face = RIGHT_X
    # wainscot and teal steel, like the other walls
    for z0, z1 in ((DOOR_Z1 + 0.12, near - 0.05), (far + 0.05, DOOR_Z0 - 0.12)):
        rbox(b, "tealCabinet", (face - 0.012, 0.5, (z0 + z1) / 2), (0.03, 1.0, abs(z1 - z0)), 0.006, seg=1)
        rbox(b, "sill", (face - 0.03, 1.02, (z0 + z1) / 2), (0.07, 0.05, abs(z1 - z0)), 0.01, seg=1)
    for z in (-1.2, -6.4, -10.9, -14.4):
        rbox(b, "teal", (face - 0.07, 2.75, z), (0.14, 5.5, 0.26), 0.02)
        for i in range(18):
            sphere(b, "teal", (face - 0.145, 0.3 + i * 0.3, z), 0.022, 8, 5)
    rbox(b, "teal", (face - 0.04, 5.3, (near + far) / 2), (0.1, 0.3, near - far), 0.02, seg=1)

    # door frame
    for z in (DOOR_Z0 - 0.045, DOOR_Z1 + 0.045):
        rbox(b, "frameBlack", (face - 0.01, 1.22, z), (0.14, 2.44, 0.09), 0.012)
    rbox(b, "teal", (face - 0.03, 2.5, (DOOR_Z0 + DOOR_Z1) / 2), (0.16, 0.16, DOOR_Z1 - DOOR_Z0 + 0.3), 0.02)
    # a lamp over the door
    sphere(b, "bulb", (face - 0.2, 2.82, (DOOR_Z0 + DOOR_Z1) / 2), 0.09)
    tube(b, "brass", [(face, 2.98, (DOOR_Z0 + DOOR_Z1) / 2), (face - 0.2, 3.02, (DOOR_Z0 + DOOR_Z1) / 2),
                      (face - 0.2, 2.9, (DOOR_Z0 + DOOR_Z1) / 2)], 0.02, 8)

    # shelves with books and trailing plants, fixed on brackets
    rnd = random.Random(31)

    def shelf(z, y, length, seed, trail):
        rbox(b, "oak", (face - 0.19, y, z), (0.38, 0.05, length), 0.012)
        for dz in (-length / 2 + 0.12, length / 2 - 0.12):
            tube(b, "steelDark", [(face - 0.01, y - 0.22, z + dz), (face - 0.3, y - 0.03, z + dz)], 0.014, 6)
        zz = z - length / 2 + 0.1
        while zz < z - 0.05:
            w, h = rnd.uniform(0.045, 0.08), rnd.uniform(0.22, 0.34)
            rbox(b, ("bookRed", "bookBlue", "bookGreen", "bookGold", "paper")[rnd.randrange(5)],
                 (face - 0.17, y + 0.025 + h / 2, zz), (0.22, h, w - 0.008), 0.006, seg=1)
            zz += w
        at = (face - 0.2, y + 0.025, z + length / 2 - 0.25)
        pot(b, "terracotta", at, 0.14, 0.2)
        bush(b, (at[0], at[1] + 0.18, at[2]), 0.16, 40, 0.19, seed)
        for i in range(trail):
            vine(b, (face - 0.34, at[1] + 0.18, at[2] - 0.12 + 0.1 * i), 0.5 + 0.25 * i, seed + 7 + i, 0.12, 0.05)

    shelf(-3.6, 2.35, 1.6, 201, 3)
    shelf(-2.6, 3.25, 1.4, 205, 1)
    shelf(-8.6, 2.9, 1.8, 211, 3)
    shelf(-15.9, 2.55, 1.2, 217, 2)
    # framed posters
    for z, y, w, h in ((-5.2, 2.3, 1.1, 1.4), (-8.6, 1.9, 1.0, 0.75), (-10.0, 2.3, 0.6, 0.8)):
        rbox(b, "oakDark", (face - 0.02, y, z), (0.04, h + 0.09, w + 0.09), 0.01)
        quad(b, "poster" if h > 1 else "picture", (face - 0.045, y, z), w, h, yaw=TILT(-90))
    # wall clock
    cyl(b, "walnut", (face - 0.05, 3.3, -11.7), 0.3, 0.05, 32, roll=TILT(-90))
    cyl(b, "paper", (face - 0.07, 3.3, -11.7), 0.26, 0.02, 32, roll=TILT(-90))
    tube(b, "plasticDark", [(face - 0.1, 3.3, -11.7), (face - 0.1, 3.47, -11.7)], 0.012, 6)
    tube(b, "plasticDark", [(face - 0.1, 3.3, -11.7), (face - 0.1, 3.3, -11.82)], 0.012, 6)


def entrance(parts):
    """The glazed front door on its hinge, a mat, and the landing outside."""
    mid = (DOOR_Z0 + DOOR_Z1) / 2
    width = DOOR_Z1 - DOOR_Z0 - 0.02
    hinge = (RIGHT_X + 0.05, 0, DOOR_Z0 + 0.01)
    d = Builder()
    for z, w in ((DOOR_Z0 + 0.06, 0.09), (DOOR_Z1 - 0.06, 0.09)):
        rbox(d, "teal", (hinge[0], 1.2, z), (0.06, 2.34, w), 0.012)
    for y, h in ((0.14, 0.22), (1.0, 0.07), (2.33, 0.1)):
        rbox(d, "teal", (hinge[0], y, mid), (0.06, h, width), 0.012)
    rbox(d, "frameBlack", (hinge[0], 1.68, mid), (0.035, 1.3, 0.03), 0.006, seg=1)
    quad(d, "glass", (hinge[0], 1.2, mid), width - 0.1, 2.26, yaw=TILT(-90))
    for dx in (-0.075, 0.075):
        z = DOOR_Z1 - 0.17
        tube(d, "brass", [(hinge[0] + dx, 0.92, z), (hinge[0] + dx, 1.32, z)], 0.022, 8)
        for y in (0.94, 1.3):
            tube(d, "brass", [(hinge[0], y, z), (hinge[0] + dx, y, z)], 0.014, 6)
    node("door_entrance", hinge, d, cut="right", swing=TILT(-95))  # opens into the office

    mat_builder = Builder()
    rbox(mat_builder, "greenFabric", (RIGHT_X - 0.55, 0.012, mid), (0.8, 0.022, 1.1), 0.01, seg=1)
    mat_builder.build("doormat")

    base = Builder()
    rbox(base, "oakDark", (RIGHT_X + 0.93, -0.06, mid), (1.5, 0.11, 1.9), 0.015, seg=1)
    rbox(base, "plinth", (RIGHT_X + 0.93, -0.26, mid), (1.46, 0.32, 1.86), 0.01, seg=1)
    rbox(base, "greenFabric", (RIGHT_X + 0.6, 0.006, mid), (0.6, 0.012, 1.0), 0.004, seg=1)
    base.build("landing")
    # a small lit vestibule; its open side is where a robot comes and goes
    v = parts["vestibule"]
    rbox(v, "plasterWarm", (RIGHT_X + 1.64, 1.3, mid), (0.1, 2.6, 1.9), 0.01, seg=1)
    rbox(v, "plasterWarm", (RIGHT_X + 0.93, 1.3, DOOR_Z0 - 0.33), (1.46, 2.6, 0.1), 0.01, seg=1)
    rbox(v, "teal", (RIGHT_X + 1.55, 2.62, mid), (0.2, 0.12, 2.0), 0.02)
    sphere(v, "bulb", (RIGHT_X + 1.5, 2.05, mid), 0.08)
    cyl(v, "brass", (RIGHT_X + 1.55, 2.14, mid), 0.1, 0.03)
    quad(v, "picture", (RIGHT_X + 1.58, 1.45, mid), 0.6, 0.48, yaw=TILT(-90))


def front_wall(parts):
    b = parts["front"]
    x0, x1 = WALLS["front"]["from"][0], RIGHT_X
    z = FRONT_Z
    face = z - 0.001  # the room side
    mid = (x0 + x1) / 2
    rbox(b, "plaster", (mid, 2.75, z + 0.08), (x1 - x0, 5.5, 0.16), 0.01, seg=1)
    rbox(b, "tealCabinet", (mid, 0.5, face - 0.012), (x1 - x0, 1.0, 0.03), 0.006, seg=1)
    rbox(b, "sill", (mid, 1.02, face - 0.03), (x1 - x0, 0.05, 0.07), 0.01, seg=1)
    rbox(b, "teal", (mid, 5.3, face - 0.04), (x1 - x0, 0.3, 0.1), 0.02, seg=1)
    for x in (x0 + 0.15, -2.55, 2.55, x1 - 0.15):
        rbox(b, "teal", (x, 2.75, face - 0.07), (0.26, 5.5, 0.14), 0.02)
        for i in range(18):
            sphere(b, "teal", (x, 0.3 + i * 0.3, face - 0.145), 0.022, 8, 5)

    # two tall windows
    for i, (a, c) in enumerate(((-5.9, -3.25), (3.25, 5.75))):
        pane(f"cityFront{i}", "front", [(c, 1.2, face - 0.012), (a, 1.2, face - 0.012), (a, 4.4, face - 0.012),
                                        (c, 4.4, face - 0.012)],
             (((a + c) / 2 + 4.5, -0.5, z + 1.4), (-9.0, 0, 0), (0, 6.7, 0)),
             (0.04 + 0.3 * i, 0.0, 0.34 + 0.3 * i, 1.0))
        w = c - a
        for k in range(4):
            rbox(b, "frameBlack", (a + k * w / 3, 2.8, face - 0.035), (0.07 if k in (0, 3) else 0.04, 3.27, 0.06), 0.008, seg=1)
        for y in (1.2, 2.3, 3.4, 4.4):
            rbox(b, "frameBlack", ((a + c) / 2, y, face - 0.035), (w + 0.07, 0.07 if y in (1.2, 4.4) else 0.035, 0.06), 0.008, seg=1)
        rbox(b, "oak", ((a + c) / 2, 1.15, face - 0.1), (w + 0.2, 0.06, 0.2), 0.012)
        for k, x in enumerate((a + 0.3, c - 0.35)):
            pot(b, "terracotta" if k == i else "potWhite", (x, 1.18, face - 0.11), 0.09, 0.14)
            bush(b, (x, 1.31, face - 0.11), 0.09, 26, 0.13, 301 + 2 * i + k, upward=1.0)

    # pinboard with notes
    rbox(b, "oakDark", (-1.35, 2.35, face - 0.025), (1.75, 1.25, 0.04), 0.012)
    rbox(b, "cork", (-1.35, 2.35, face - 0.045), (1.62, 1.12, 0.02), 0.006, seg=1)
    rnd = random.Random(77)
    notes = ("noteYellow", "notePink", "noteBlue", "noteGreen", "paper")
    for row in range(3):
        for col in range(5):
            if rnd.random() < 0.82:
                quad(b, notes[rnd.randrange(5)], (-1.93 + col * 0.29 + rnd.uniform(-0.03, 0.03),
                     2.7 - row * 0.34 + rnd.uniform(-0.03, 0.03), face - 0.058), 0.2, 0.22,
                     yaw=TILT(180), roll=TILT(rnd.uniform(-7, 7)))
    # big poster
    rbox(b, "walnut", (0.35, 2.55, face - 0.025), (1.14, 1.54, 0.04), 0.012)
    quad(b, "poster", (0.35, 2.55, face - 0.05), 1.04, 1.44, yaw=TILT(180))
    # coat rack
    rbox(b, "oakDark", (1.75, 1.85, face - 0.03), (1.15, 0.14, 0.05), 0.012)
    for k in range(5):
        x = 1.3 + k * 0.22
        tube(b, "brass", [(x, 1.85, face - 0.05), (x, 1.83, face - 0.14), (x, 1.89, face - 0.16)], 0.018, 8)
    tube(b, "scarf", [(1.3, 1.84, face - 0.14), (1.27, 1.5, face - 0.11), (1.29, 1.12, face - 0.1)], [0.05, 0.085, 0.07], 10)
    superellipsoid(b, "mustard", (2.18, 1.48, face - 0.13), (0.19, 0.2, 0.09), 0.6, 0.6)
    tube(b, "walnut", [(2.08, 1.64, face - 0.13), (2.18, 1.85, face - 0.13), (2.28, 1.64, face - 0.13)], 0.016, 6)
    # shelves above the rack
    for y in (2.55, 3.15):
        rbox(b, "oak", (1.75, y, face - 0.17), (1.2, 0.05, 0.33), 0.012)
        x = 1.22
        while x < 1.75:
            w, h = rnd.uniform(0.045, 0.08), rnd.uniform(0.22, 0.34)
            rbox(b, ("bookRed", "bookBlue", "bookGreen", "bookGold", "paper")[rnd.randrange(5)],
                 (x, y + 0.025 + h / 2, face - 0.16), (w - 0.008, h, 0.22), 0.006, seg=1)
            x += w
        pot(b, "potWhite", (2.1, y + 0.025, face - 0.18), 0.11, 0.17)
        bush(b, (2.1, y + 0.18, face - 0.18), 0.12, 32, 0.15, int(y * 100) + 5)
        if y > 3:
            for k in range(2):
                vine(b, (2.0 + 0.16 * k, y + 0.16, face - 0.34), 0.45 + 0.3 * k, 330 + k, 0.11, 0.04)


def beams(parts):
    z = GLASS_Z + 0.05
    b = parts["upper"]
    for y, h in ((3.42, 0.24), (4.55, 0.16)):
        rbox(b, "teal", (2.98, y, z), (6.95, h, 0.22), 0.02)
    low = parts["glass"]
    for x in (-0.46, 3.07, 6.33):
        rbox(low, "teal", (x, 1.7, z), (0.27, 3.4, 0.25), 0.025)
        rbox(b, "teal", (x, 4.45, z), (0.27, 2.1, 0.25), 0.025)
        for i in range(17):
            for off in (-0.08, 0.08):
                y = 0.25 + i * 0.3
                sphere(low if y < 3.3 else b, "teal", (x + off, y, z + 0.135), 0.022, 8, 5)
        for side in (-1, 1):
            if x + side * 0.75 < RIGHT_X:
                tube(low, "teal", [(x, 2.75, z + 0.05), (x + side * 0.75, 3.4, z + 0.05)], 0.065, 8)
    for i in range(35):
        sphere(b, "teal", (-0.4 + i * 0.195, 3.42, z + 0.12), 0.02, 8, 5)
    # planters and leaves on the upper floor
    rnd = random.Random(5)
    for i, x in enumerate((0.1, 0.75, 1.35, 2.3, 3.8, 5.0, 5.7)):
        rbox(b, "oakDark", (x, 3.66, z - 0.15), (0.5, 0.22, 0.25), 0.03)
        bush(b, (x, 3.78, z - 0.1), 0.25, 45, 0.2, 100 + i)
        if rnd.random() < 0.6:
            vine(b, (x + rnd.uniform(-0.2, 0.2), 3.7, z + 0.15), rnd.uniform(0.25, 0.45), 200 + i, 0.09)


DOORS = {"pm": (-0.45, 0.62), "ceo": (3.13, 4.3)}


def glass_rooms(parts):
    z = GLASS_Z
    b = parts["glass"]
    for x in (2.36, 2.72, 5.35, 6.2):
        rbox(b, "frameBlack", (x, 1.63, z), (0.05, 3.3, 0.07), 0.008, seg=1)
    for x0, x1 in DOORS.values():
        for x in (x0, x1):
            rbox(b, "frameBlack", (x, 1.63, z), (0.055, 3.3, 0.08), 0.008, seg=1)
        rbox(b, "frameBlack", ((x0 + x1) / 2, 2.73, z), (x1 - x0, 0.06, 0.08), 0.008, seg=1)
    for y, h in ((2.73, 0.05), (3.26, 0.08)):
        rbox(b, "frameBlack", (2.95, y, z), (6.85, h, 0.08), 0.008, seg=1)
    # a low sill everywhere except across the doorways
    for x0, x1 in ((DOORS["pm"][1], DOORS["ceo"][0]), (DOORS["ceo"][1], 6.38)):
        rbox(b, "frameBlack", ((x0 + x1) / 2, 0.03, z), (x1 - x0, 0.06, 0.08), 0.008, seg=1)
    glass = Builder()
    for x0, x1 in ((DOORS["pm"][1], 3.02), (DOORS["ceo"][1], 6.38)):
        quad(glass, "glass", ((x0 + x1) / 2, 1.63, z - 0.01), x1 - x0, 3.26)
    for x0, x1 in DOORS.values():
        quad(glass, "glass", ((x0 + x1) / 2, 3.0, z - 0.01), x1 - x0, 0.5)
    for obj in glass.build("glazing"):
        obj["cut"] = "glass"

    # the doors, each on a hinge at its left edge
    for name, (x0, x1) in DOORS.items():
        a, c = x0 + 0.04, x1 - 0.04
        d = Builder()
        for x in (a + 0.025, c - 0.025):
            rbox(d, "frameBlack", (x, 1.36, z), (0.05, 2.66, 0.05), 0.008, seg=1)
        for y in (0.06, 2.66):
            rbox(d, "frameBlack", ((a + c) / 2, y, z), (c - a, 0.07, 0.05), 0.008, seg=1)
        quad(d, "glass", ((a + c) / 2, 1.36, z), c - a - 0.08, 2.54)
        for dz in (-0.07, 0.07):
            hx = c - 0.11
            tube(d, "brass", [(hx, 0.92, z + dz), (hx, 1.28, z + dz)], 0.02, 8)
            for y in (0.95, 1.25):
                tube(d, "brass", [(hx, y, z), (hx, y, z + dz)], 0.012, 6)
        node(f"door_{name}", (a, 0, z), d, cut="glass", swing=TILT(92))

    # hanging signs
    for u, v, width, material in ((937, 106, 136, "sign_pm"), (1277, 104, 110, "sign_ceo")):
        d = -z - 0.2
        c = px(u, v, d)
        w = width * d / CAM["focal"]
        rbox(parts["glass"], "oakDark", c, (w + 0.05, 0.33, 0.05), 0.02)
        quad(parts["glass"], material, (c[0], c[1], c[2] + 0.028), w, 0.28)


TIE = 4.5


def pendant(b, u, v, depth, radius):
    c = px(u, v, depth)
    lathe(b, "brass", c, [(radius, -0.1), (radius * 1.02, -0.07), (radius * 0.86, 0.06), (radius * 0.55, 0.16),
                          (radius * 0.2, 0.2), (0.04, 0.26), (0.001, 0.27)], 36)
    lathe(b, "shade", c, [(0.001, -0.06), (radius * 0.93, -0.085)], 36)
    sphere(b, "bulb", (c[0], c[1] - 0.09, c[2]), radius * 0.28, 14, 10)
    tube(b, "frameBlack", [(c[0], c[1] + 0.26, c[2]), (c[0], TIE, c[2])], 0.012, 6)
    near_left = WALL_A[0] + (WALL_B[0] - WALL_A[0]) * (c[2] - WALL_A[1]) / (WALL_B[1] - WALL_A[1])
    rbox(b, "teal", ((near_left + RIGHT_X) / 2, TIE + 0.05, c[2]), (RIGHT_X - near_left, 0.1, 0.09), 0.015, seg=1)


# ---------------------------------------------------------------- coffee

def coffee_corner(parts):
    b = parts[None]
    z = -13.95
    x0, x1 = -3.2, -0.62
    mid, w = (x0 + x1) / 2, x1 - x0
    rbox(b, "tealCabinet", (mid, 0.53, z), (w, 0.94, 0.62), 0.02)
    rbox(b, "plasticDark", (mid, 0.04, z + 0.02), (w - 0.1, 0.08, 0.54), 0.005, seg=1)
    rbox(b, "oak", (mid, 1.05, z + 0.02), (w + 0.1, 0.08, 0.7), 0.02)
    for i in range(5):
        x = x0 + (i + 0.5) * w / 5
        rbox(b, "tealCabinet", (x, 0.52, z + 0.32), (w / 5 - 0.05, 0.82, 0.025), 0.01)
        rbox(b, "brass", (x, 0.84, z + 0.345), (0.14, 0.025, 0.02), 0.008)

    # red espresso machine
    m = px(529, 268, 13.9)
    rbox(b, "red", (m[0], 1.43, -13.95), (0.9, 0.62, 0.4), 0.08, seg=3)
    rbox(b, "chrome", (m[0], 1.15, -13.82), (0.92, 0.09, 0.48), 0.02)
    rbox(b, "plasticDark", (m[0], 1.33, -13.74), (0.72, 0.28, 0.02), 0.008)
    rbox(b, "chrome", (m[0], 1.62, -13.74), (0.8, 0.1, 0.02), 0.008)
    for i in (-0.18, 0.18):
        cyl(b, "chrome", (m[0] + i, 1.38, -13.68), 0.07, 0.07)
        tube(b, "plasticDark", [(m[0] + i, 1.39, -13.66), (m[0] + i + 0.14, 1.35, -13.55)], 0.022, 8)
        cyl(b, "white", (m[0] + i, 1.19, -13.66), 0.055, 0.09)
    for i in range(5):
        cyl(b, "plasticDark", (m[0] - 0.3 + i * 0.15, 1.6, -13.73), 0.025, 0.04, pitch=TILT(90))
        cyl(b, "white", (m[0] - 0.32 + i * 0.16, 1.74, -13.8), 0.07, 0.12)
    for i in range(3):
        cyl(b, "mugYellow" if i != 1 else "white", (m[0] + 0.58 + i * 0.13, 1.09, -13.75), 0.05, 0.11)

    g = px(632, 265, 13.9)  # grinder
    cyl(b, "plasticDark", (g[0], 1.09, -13.95), 0.15, 0.26)
    cyl(b, "coffee", (g[0], 1.35, -13.95), 0.11, 0.18)
    cyl(b, "jarGlass", (g[0], 1.35, -13.95), 0.13, 0.26)
    cyl(b, "plasticDark", (g[0], 1.6, -13.95), 0.14, 0.05)
    j = px(682, 278, 13.9)  # cookie jar
    cyl(b, "jarGlass", (j[0], 1.09, -13.9), 0.18, 0.36)
    cyl(b, "oakDark", (j[0], 1.45, -13.9), 0.13, 0.05)
    rnd = random.Random(8)
    for _ in range(14):
        cyl(b, "cookie", (j[0] + rnd.uniform(-0.1, 0.1), 1.11 + rnd.uniform(0, 0.2), -13.9 + rnd.uniform(-0.1, 0.1)),
            0.065, 0.03, roll=rnd.uniform(-0.6, 0.6), pitch=rnd.uniform(-0.6, 0.6))

    # two wall shelves
    b = parts["backCoffee"]
    for y, a, c in ((1.95, 564, 684), (2.6, 556, 690)):
        xa, xb = px(a, 0, 14.4)[0], px(c, 0, 14.4)[0]
        rbox(b, "oak", ((xa + xb) / 2, y, -14.36), (xb - xa, 0.07, 0.34), 0.015)
        for i in range(4):
            x = xa + 0.45 + i * 0.13
            if y < 2.2:
                cyl(b, ("white", "mugBlue", "white", "terracotta")[i], (x, y + 0.035, -14.32), 0.055, 0.12 + 0.03 * (i % 2))
            else:
                cyl(b, ("chrome", "potWhite", "oakDark", "chrome")[i], (x + 0.05, y + 0.035, -14.32), 0.065, 0.22)
        pot(b, "terracotta", (xa + 0.18, y + 0.035, -14.3), 0.12, 0.2)
        bush(b, (xa + 0.18, y + 0.22, -14.28), 0.16, 35, 0.16, int(y * 100))
    for i, u in enumerate((690, 706)):
        p = px(u, 135, 14.1)
        pot(b, "potWhite", (p[0], 2.63, -14.3), 0.11, 0.18)
        bush(b, (p[0], 2.82, -14.25), 0.2, 45, 0.18, 61 + i)
        vine(b, (p[0] - 0.05, 2.75, -14.1), 0.75 + 0.2 * i, 62 + i, 0.13)

    # wall lamp between the counter and the glass rooms
    p = px(731, 193, 14.2)
    sphere(b, "bulb", p, 0.12)
    tube(b, "brass", [(p[0] - 0.02, p[1] + 0.16, p[2] - 0.2), (p[0], p[1] + 0.2, p[2]), (p[0], p[1] + 0.1, p[2])], 0.022, 8)


# ----------------------------------------------------------------- lounge

def sofa_spine(t, forward=0.0):
    x = 0.46 + 1.3 * t
    z = -9.66 + 0.55 * t * t
    n = norm((-1.1 * t, 0, 1.3))  # toward the viewer
    return (x + n[0] * forward, 0, z + n[2] * forward)


def sofa(b):
    def yaw_at(t):
        return math.atan2(-1.1 * t, 1.3)

    def seat(y, forward, ry, rz):
        steps, seg = 48, 20
        verts = []
        for i in range(steps + 1):
            t = -1.0 + 2.0 * i / steps
            base = sofa_spine(t, forward)
            for k in range(seg):
                a = math.tau * k / seg
                c, sn = math.cos(a), math.sin(a)
                off = rot((0, math.copysign(abs(sn) ** 0.45, sn) * ry, math.copysign(abs(c) ** 0.45, c) * rz), yaw_at(t))
                verts.append((base[0] + off[0], y + off[1], base[2] + off[2]))
        faces = [[i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k]
                 for i in range(steps) for k in range(seg)]
        faces.append(list(range(seg)))
        faces.append([steps * seg + k for k in range(seg)][::-1])
        b.add("sofaTeal", verts, faces)

    seat(0.255, 0.16, 0.135, 0.44)
    seat(0.445, 0.22, 0.095, 0.41)

    # centre line of the back, running on into both arms
    path = []
    for k in range(14):                      # left arm, front to back
        f = 0.54 - 0.54 * k / 14
        path.append((sofa_spine(-1.0, f - 0.06), 0.0))
    for k in range(161):
        t = -1.0 + 2.0 * k / 160
        round_off = 0.06 * max(0, (abs(t) - 0.8) / 0.2) ** 2
        path.append((sofa_spine(t, -0.12 + round_off), t))
    for k in range(1, 15):                   # right arm
        f = 0.54 * k / 14
        path.append((sofa_spine(1.0, f - 0.06), 0.0))
    lengths = [0.0]
    for i in range(1, len(path)):
        a, c = path[i - 1][0], path[i][0]
        lengths.append(lengths[-1] + math.hypot(c[0] - a[0], c[2] - a[2]))
    total = lengths[-1]

    def smooth(x):
        x = max(0.0, min(1.0, x))
        return x * x * (3 - 2 * x)

    seg = 36
    verts = []
    for i, (p, _) in enumerate(path):
        dist = lengths[i]
        edge = min(dist, total - dist)
        lift = smooth((edge - 0.45) / 0.55)
        height = 0.68 + 0.33 * lift
        cap = smooth(edge / 0.11) * 0.45 + 0.55
        prev, nxt = path[max(0, i - 1)][0], path[min(len(path) - 1, i + 1)][0]
        tx, tz = nxt[0] - prev[0], nxt[2] - prev[2]
        tl = math.hypot(tx, tz) or 1
        inward = (-tz / tl, tx / tl)
        if inward[1] * -1 + inward[0] * (0.46 - p[0]) < 0 and abs(tz) < abs(tx):
            inward = (-inward[0], -inward[1])
        if inward[0] * (0.46 - p[0]) + inward[1] * (-8.9 - p[2]) < 0:
            inward = (-inward[0], -inward[1])
        half = 0.125 * cap
        channel = 1 - abs(math.sin(math.pi * (dist / 0.155))) ** 0.4
        for k in range(seg):
            a = math.tau * k / seg
            c, sn = math.cos(a), math.sin(a)
            n = math.copysign(abs(c) ** 0.7, c) * half
            if sn >= 0:
                y = height - half + abs(sn) ** 0.85 * half
                y = y if abs(c) < 0.999 else height - half
                y = 0.5 + (y - 0.5) * (1 if sn > 0.3 else (sn / 0.3) * 0.5 + 0.5)
            else:
                y = 0.15 + (1 - abs(sn) ** 0.5) * 0.06
            if c > 0.2 and sn >= -0.05 and y > 0.5:
                n -= 0.028 * channel * lift * smooth((height - 0.02 - y) / 0.08)
            verts.append((p[0] + inward[0] * n, y, p[2] + inward[1] * n))
    faces = [[i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k]
             for i in range(len(path) - 1) for k in range(seg)]
    faces.append(list(range(seg))[::-1])
    faces.append([(len(path) - 1) * seg + k for k in range(seg)])
    b.add("sofaTeal", verts, faces)

    for t in (-0.9, -0.3, 0.3, 0.9):
        for f in (-0.1, 0.46):
            p = sofa_spine(t, f)
            lathe(b, "walnut", (p[0], 0, p[2]), [(0.001, 0), (0.025, 0), (0.042, 0.13), (0.001, 0.13)], 12)

    def cushion(material, u, v, depth, w, h, roll, yaw):
        superellipsoid(b, material, px(u, v, depth), (w / 2, h / 2, 0.105), 0.55, 0.5, 32, 20,
                       yaw=yaw, pitch=TILT(-13), roll=roll)

    cushion("mustard", 712, 432, 9.4, 0.5, 0.43, TILT(-7), TILT(18))
    cushion("creamFabric", 782, 434, 9.44, 0.5, 0.41, TILT(4), 0)
    cushion("leafFabric", 890, 441, 9.32, 0.52, 0.44, TILT(-14), TILT(-16))
    centre = px(890, 441, 9.17)
    for k, (ox, oy, lean) in enumerate(((-0.13, -0.14, 0.5), (0.02, -0.17, -0.1), (0.14, -0.1, -0.6))):
        for i in range(4):
            p = add3(centre, (ox + math.sin(lean) * i * 0.068, oy + math.cos(lean) * i * 0.072, 0.004 * k))
            for side in (-1, 1):
                leaf(b, "greenFabric", p, (side * 0.8 + math.sin(lean), 0.75, 0.0), 0.082, 0.048, 0.0, fold=0.0,
                     face=(0, 0, 1))


def blanket(b):
    """A knitted blanket laid over the right end of the sofa: from behind the back,
    down the inside, across the seat and over the front edge to just above the rug."""
    # cross-section of the sofa plus the blanket's own clearance: (forward, height)
    profile = [(-0.285, 0.70), (-0.285, 0.93), (-0.235, 1.035), (-0.12, 1.065), (-0.015, 1.03), (0.04, 0.90),
               (0.045, 0.70), (0.07, 0.595), (0.18, 0.575), (0.36, 0.568), (0.54, 0.568), (0.655, 0.545),
               (0.705, 0.47), (0.722, 0.33), (0.73, 0.20), (0.745, 0.105)]
    seg_len = [math.dist(profile[i], profile[i + 1]) for i in range(len(profile) - 1)]
    total = sum(seg_len)

    def at(d):
        for i, l in enumerate(seg_len):
            if d <= l or i == len(seg_len) - 1:
                f = min(1.0, d / l)
                return tuple(profile[i][k] * (1 - f) + profile[i + 1][k] * f for k in range(2))
            d -= l
        return profile[-1]

    def normal(d):
        a, c = at(max(0, d - 0.04)), at(min(total, d + 0.04))
        tf, ty = c[0] - a[0], c[1] - a[1]
        l = math.hypot(tf, ty) or 1
        return (-ty / l, tf / l)

    rows, cols = 230, 101
    ribs, stitches = 8, 0.062

    def point(r, c):
        v = r / (rows - 1)
        d = v * total
        a = c / (cols - 1) * 2 - 1
        half = 0.27 + 0.025 * math.sin(v * 7.3 + 0.6) - 0.02 * v
        # it was tossed on, so it drifts diagonally and its width wanders
        centre = 0.70 - 0.2 * v + 0.028 * math.sin(v * 9.0)
        t = centre + a * half / 1.42
        f, y = at(d)
        nf, ny = normal(d)
        across = (a + 1) / 2 * ribs
        rib = abs(math.sin(math.pi * across)) ** 0.55
        chevron = abs(((across % 1.0) - 0.5) * 2)
        stitch = abs(math.sin(math.pi * (d / stitches + chevron * 0.55))) ** 0.5
        bump = 0.03 * rib * (0.45 + 0.55 * stitch)
        hanging = max(0.0, (d - total * 0.62) / (total * 0.38))
        fold = (0.012 + 0.04 * hanging) * max(0.0, math.sin(a * 5.2 + v * 3.1)) ** 1.5 + 0.012 * max(0.0, math.sin(v * 23 + a * 2))
        lift = bump + fold
        nl = norm((-1.1 * t, 0, 1.3))
        base = sofa_spine(t, f + nf * lift)
        yy = y + ny * lift
        if hanging > 0:
            yy += hanging * hanging * 0.035 * math.sin(a * 3.4 + 1.0)
        return (base[0], yy, base[2]), nl

    verts, uvs = [], []
    for r in range(rows):
        for c in range(cols):
            p, _ = point(r, c)
            verts.append(p)
            uvs.append((c / (cols - 1), r / (rows - 1)))
    faces = [[r * cols + c, (r + 1) * cols + c, (r + 1) * cols + c + 1, r * cols + c + 1]
             for r in range(rows - 1) for c in range(cols - 1)]
    # where it lies flat on the seat the faces must look up
    probe = faces[(rows * 7 // 10) * (cols - 1) + cols // 2]
    e1, e2 = sub3(verts[probe[1]], verts[probe[0]]), sub3(verts[probe[3]], verts[probe[0]])
    if e1[2] * e2[0] - e1[0] * e2[2] < 0:
        faces = [f[::-1] for f in faces]
    b.add("mustardKnit", verts, faces, uvs, orient=False)
    # rolled side edges give it thickness
    for c in (0, cols - 1):
        tube(b, "mustardKnit", [verts[r * cols + c] for r in range(0, rows, 4)], 0.018, 7)
    for r in (0, rows - 1):
        tube(b, "mustardKnit", [verts[r * cols + c] for c in range(0, cols, 4)], 0.017, 7)
    # tasselled hem
    rnd = random.Random(14)
    for c in range(3, cols - 2, 7):
        top = verts[(rows - 1) * cols + c]
        knot = (top[0], top[1] - 0.022, top[2] + 0.006)
        sphere(b, "mustardKnit", knot, 0.016, 8, 6)
        for _ in range(4):
            end = (knot[0] + rnd.uniform(-0.022, 0.022), max(0.034, knot[1] - rnd.uniform(0.05, 0.075)),
                   knot[2] + rnd.uniform(-0.012, 0.016))
            tube(b, "mustardKnit", [knot, end], [0.007, 0.003], 4)


def armchair(b, center, yaw, cushion_side, size=1.0):
    def L(p):
        return add3(center, rot(mul3(p, size), yaw))

    # seat drum and cushion
    superellipsoid(b, "mustard", L((0, 0.34, 0.02)), (0.42, 0.13, 0.39), 0.4, 0.75, 32, 14, yaw=yaw)
    superellipsoid(b, "mustard", L((0, 0.45, 0.05)), (0.33, 0.08, 0.32), 0.55, 0.65, 28, 12, yaw=yaw)
    # wrap-around back, higher in the middle
    steps, seg = 28, 16
    verts = []
    for i in range(steps + 1):
        a = TILT(-20) + TILT(220) * i / steps  # from right arm, round the back, to left arm
        mid = math.sin(math.pi * i / steps)
        base = (0.39 * math.cos(a), 0, -0.34 * math.sin(a))
        top = 0.62 + 0.26 * mid ** 1.4
        bottom = 0.27
        cy, ry = (top + bottom) / 2, (top - bottom) / 2
        end = min(i, steps - i)
        k = 0.55 if end == 0 else 0.85 if end == 1 else 1.0
        radial = norm(base)
        for s in range(seg):
            t = math.tau * s / seg
            c, sn = math.cos(t), math.sin(t)
            rr = math.copysign(abs(c) ** 0.6, c) * 0.085 * k
            yy = math.copysign(abs(sn) ** 0.6, sn) * ry * k
            flare = 0.05 * max(0, yy / ry) * mid
            p = (base[0] + radial[0] * (rr + flare), cy + yy, base[2] + radial[2] * (rr + flare))
            verts.append(L(p))
    faces = []
    for i in range(steps):
        for s in range(seg):
            a, c = i * seg + s, i * seg + (s + 1) % seg
            faces.append([a, a + seg, c + seg, c])
    faces.append(list(range(seg))[::-1])
    faces.append([steps * seg + s for s in range(seg)])
    b.add("mustard", verts, faces)
    for sx in (-1, 1):
        for sz in (-1, 1):
            tube(b, "walnut", [L((sx * 0.34, 0.0, sz * 0.3)), L((sx * 0.27, 0.25, sz * 0.23))], [0.018, 0.035], 10)
    superellipsoid(b, "greenFabric", L((cushion_side * 0.06, 0.64, -0.19)), (0.2, 0.17, 0.08), 0.45, 0.45, 24, 14,
                   yaw=yaw, pitch=TILT(-14), roll=TILT(10 * cushion_side))


def coffee_table(b):
    c = (-0.03, 0.0, -7.05)
    n = 48
    outline = [(c[0] + 0.7 * math.cos(math.tau * i / n), c[2] + 0.42 * math.sin(math.tau * i / n)) for i in range(n)]
    prism(b, "oakDark", outline, 0.37, 0.435, 0.02)
    for sx in (-1, 1):
        for sz in (-1, 1):
            tube(b, "oakDark", [(c[0] + sx * 0.52, 0, c[2] + sz * 0.3), (c[0] + sx * 0.4, 0.38, c[2] + sz * 0.2)],
                 [0.022, 0.042], 10)
    top = 0.438
    # daisies
    v = (0.05, top, -7.08)
    lathe(b, "white", v, [(0.001, 0), (0.07, 0), (0.115, 0.07), (0.11, 0.15), (0.065, 0.22), (0.075, 0.25)], 28)
    torus(b, "white", (v[0] + 0.12, top + 0.13, v[2]), 0.05, 0.012)
    rnd = random.Random(4)
    for i in range(24):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(0.02, 0.22)
        head = (v[0] + math.cos(a) * r, top + 0.39 + rnd.uniform(-0.05, 0.09) - r * 0.2, v[2] + math.sin(a) * r * 0.7)
        tube(b, "stem", [(v[0], top + 0.2, v[2]), head], 0.005, 4)
        for k in range(9):
            t = math.tau * k / 9
            leaf(b, "petal", head, (math.cos(t), math.sin(t) * 0.8 + 0.15, 0.45), 0.052, 0.022, 0.0)
        sphere(b, "pollen", (head[0], head[1], head[2] + 0.015), 0.017, 8, 6)
    for i in range(10):
        a = rnd.uniform(0, math.tau)
        leaf(b, "leafDark", (v[0], top + 0.24, v[2]), (math.cos(a), 0.5, math.sin(a)), 0.18, 0.07, 0.4)
    mug(b, "mugBlue", (-0.27, top, -7.22), 0.062, 0.13)
    mug(b, "mugYellow", (0.44, top, -6.98), 0.062, 0.13)
    for i, material in enumerate(("bookBlue", "paper", "bookGold")):
        rbox(b, material, (-0.38, top + 0.012 + i * 0.022, -6.93), (0.36 - i * 0.02, 0.022, 0.25), 0.004, yaw=TILT(12 - i * 8), seg=1)
    rbox(b, "noteBlue", (-0.38, top + 0.072, -6.93), (0.3, 0.008, 0.2), 0.003, yaw=TILT(-4), seg=1)


def mug(b, material, base, r=0.045, h=0.1, scale=1.0, logo=None):
    r, h = r * scale, h * scale
    lathe(b, material, base, [(0.001, 0), (r * 0.9, 0), (r, h * 0.12), (r, h), (r * 0.86, h), (r * 0.84, h * 0.7)], 24)
    lathe(b, "coffee", base, [(r * 0.85, h * 0.82), (0.001, h * 0.84)], 24)
    torus(b, material, (base[0] + r * 1.02, base[1] + h * 0.52, base[2]), h * 0.27, r * 0.17,
          TILT(-90), TILT(90), mseg=8)
    if logo:
        steps, half = 10, TILT(52)
        verts, uvs = [], []
        for j, (y, vv) in enumerate(((h * 0.2, 0.0), (h * 0.82, 1.0))):
            for i in range(steps + 1):
                a = -half + 2 * half * i / steps
                verts.append((base[0] + math.sin(a) * (r + 0.0016), base[1] + y, base[2] + math.cos(a) * (r + 0.0016)))
                uvs.append((i / steps, vv))
        n = steps + 1
        b.add(f"logo_{logo}", verts, [[i, i + 1, n + i + 1, n + i] for i in range(steps)], uvs, orient=False)


# ----------------------------------------------------------------- desks

def chair(name, L, yaw, s, material="chairTeal"):
    """One office chair as a separate named node, so it can roll and turn later."""
    b = Builder()
    superellipsoid(b, material, L((0, 0.45, -0.04)), (0.24 * s, 0.055 * s, 0.235 * s), 0.55, 0.65, 32, 14, yaw=yaw)
    superellipsoid(b, material, L((0, 0.77, -0.31)), (0.215 * s, 0.215 * s, 0.05 * s), 0.7, 0.75, 40, 22,
                   yaw=yaw, pitch=TILT(-8), bend=0.085 * s)
    tube(b, "steelDark", [L((0, 0.42, -0.15)), L((0, 0.45, -0.31)), L((0, 0.62, -0.32))], 0.026 * s, 8)
    for side in (-1, 1):
        tube(b, "chrome", [L((side * 0.21, 0.45, -0.12)), L((side * 0.285, 0.52, -0.1)), L((side * 0.285, 0.62, -0.08))], 0.016 * s, 8)
        rbox(b, "plasticDark", L((side * 0.285, 0.645, -0.02)), (0.06 * s, 0.032 * s, 0.22 * s), 0.014 * s, yaw=yaw)
    seat = L((0, 0.42, -0.02))
    tube(b, "chrome", [(seat[0], 0.09, seat[2]), seat], 0.03 * s, 10)
    for i in range(5):
        a = math.tau * i / 5 + yaw
        end = (seat[0] + math.sin(a) * 0.28 * s, 0.065, seat[2] + math.cos(a) * 0.28 * s)
        tube(b, "chrome", [(seat[0], 0.11, seat[2]), end], [0.028 * s, 0.017 * s], 8)
        sphere(b, "plasticDark", (end[0], 0.036, end[2]), 0.035 * s, 10, 8)
    pivot = (seat[0], 0.0, seat[2])
    node = bpy.data.objects.new(f"chair_{name}", None)
    bpy.context.scene.collection.objects.link(node)
    node.location = (pivot[0], -pivot[2], 0)
    b.build(f"chair_{name}", node, pivot)


def monitor(b, spec, origin, yaw, s, desk_y):
    m = spec["monitor"]
    c = add3(origin, rot((0, 0, 0.62 * s), yaw))
    d = -c[2]
    face = TILT(m["yaw"])
    w = m["widthPx"] * d / CAM["focal"] / max(0.6, math.cos(face))
    w = min(w, 0.78)
    h = w * 0.68
    y = max(desk_y + h / 2 + 0.085, CAM["eyeHeight"] - (m["v"] - CAM["horizonY"]) * d / CAM["focal"])
    y = min(y, desk_y + h / 2 + 0.2)
    c = (c[0], y, c[2])
    front = (math.sin(face), 0, math.cos(face))
    rbox(b, "plasticDark", sub3(c, mul3(front, 0.022)), (w + 0.035, h + 0.035, 0.035), 0.012, yaw=face)
    quad(b, f"screen_{m['screen']}", add3(c, mul3(front, 0.002)), w, h, yaw=face)
    back = sub3(c, mul3(front, 0.07))
    foot = (back[0], desk_y, back[2])
    tube(b, "plasticDark", [sub3(c, mul3(front, 0.04)), (back[0], c[1] - h * 0.3, back[2]), foot], 0.022, 8)
    cyl(b, "plasticDark", foot, min(0.11, w * 0.22), 0.015)


def desk_lamp(b, base, aim, scale=1.0):
    cyl(b, "brass", base, 0.07 * scale, 0.02 * scale)
    elbow = add3(base, (-aim[0] * 0.06 * scale, 0.34 * scale, -aim[2] * 0.06 * scale))
    head = add3(base, (aim[0] * 0.17 * scale, 0.45 * scale, aim[2] * 0.17 * scale))
    tube(b, "brass", [base, elbow, head], 0.012 * scale, 8)
    lathe(b, "brass", head, [(0.085 * scale, -0.085 * scale), (0.065 * scale, -0.01), (0.035 * scale, 0.04 * scale),
                             (0.001, 0.05 * scale)], 24, roll=TILT(-28 * (1 if aim[0] >= 0 else -1)), pitch=TILT(-15))
    sphere(b, "bulb", (head[0] + aim[0] * 0.02, head[1] - 0.055 * scale, head[2] + aim[2] * 0.02), 0.04 * scale, 12, 8)


def slab(b, material, outline, y0, y1, bevel=0.012):
    """Extrude any simple outline of (x, z) points, with a small chamfer."""
    n = len(outline)
    area = sum(outline[i - 1][0] * outline[i][1] - outline[i][0] * outline[i - 1][1] for i in range(n))
    pts = outline if area < 0 else outline[::-1]

    def inward(i):
        (ax, az), (bx, bz), (cx, cz) = pts[i - 1], pts[i], pts[(i + 1) % n]

        def normal(px_, pz, qx, qz):
            d = math.hypot(qx - px_, qz - pz)
            return ((qz - pz) / d, -(qx - px_) / d)

        n0, n1 = normal(ax, az, bx, bz), normal(bx, bz, cx, cz)
        k = 1 + n0[0] * n1[0] + n0[1] * n1[1]
        return ((n0[0] + n1[0]) / k, (n0[1] + n1[1]) / k)

    moves = [inward(i) for i in range(n)]

    def ring(y, inset):
        return [(x + moves[i][0] * inset, y, z + moves[i][1] * inset) for i, (x, z) in enumerate(pts)]

    verts = ring(y0, bevel) + ring(y0 + bevel, 0) + ring(y1 - bevel, 0) + ring(y1, bevel)
    faces = [[r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i] for r in range(3) for i in range(n)]
    faces.append(list(range(n))[::-1])
    faces.append([3 * n + i for i in range(n)])
    b.add(material, verts, faces)


def books(b, base, yaw, colors, scale=1.0):
    y = base[1]
    for i, material in enumerate(colors):
        w, h, d = (0.25 - i * 0.015) * scale, 0.032 * scale, (0.18 - i * 0.008) * scale
        a = yaw + TILT((i % 2) * 9 - 4)
        rbox(b, material, (base[0], y + h / 2, base[2]), (w, h, d), 0.006, yaw=a)
        rbox(b, "paper", (base[0] + 0.004, y + h / 2, base[2]), (w + 0.002, h * 0.62, d - 0.012), 0.002, yaw=a, seg=1)
        y += h


def rocket(b, base):
    lathe(b, "white", base, [(0.001, 0.05), (0.05, 0.06), (0.058, 0.13), (0.045, 0.2), (0.001, 0.24)], 20)
    lathe(b, "red", base, [(0.046, 0.198), (0.022, 0.236), (0.001, 0.262)], 20)
    sphere(b, "noteBlue", (base[0], base[1] + 0.15, base[2] + 0.052), 0.022, 10, 8)
    for i in range(3):
        a = math.tau * i / 3 + 0.3
        tube(b, "red", [(base[0] + math.cos(a) * 0.04, base[1] + 0.1, base[2] + math.sin(a) * 0.04),
                        (base[0] + math.cos(a) * 0.085, base[1], base[2] + math.sin(a) * 0.085)], [0.02, 0.012], 8)


def lucky_cat(b, base):
    superellipsoid(b, "white", add3(base, (0, 0.07, 0)), (0.06, 0.072, 0.052))
    sphere(b, "white", add3(base, (0, 0.17, 0)), 0.058, 20, 14)
    for s in (-1, 1):
        lathe(b, "white", add3(base, (s * 0.035, 0.205, 0)), [(0.022, 0), (0.001, 0.045)], 8)
        sphere(b, "plasticDark", add3(base, (s * 0.022, 0.178, 0.052)), 0.007, 8, 6)
    capsule(b, "white", add3(base, (0.055, 0.09, 0.02)), add3(base, (0.078, 0.18, 0.03)), 0.022)
    torus(b, "red", add3(base, (0, 0.122, 0)), 0.045, 0.009, pitch=TILT(90))
    sphere(b, "brass", add3(base, (0, 0.112, 0.05)), 0.014, 10, 8)


def figurine(b, base):
    superellipsoid(b, "white", add3(base, (0, 0.17, 0)), (0.064, 0.055, 0.055), 0.8, 0.8)
    superellipsoid(b, "plasticDark", add3(base, (0, 0.17, 0.038)), (0.043, 0.034, 0.022), 0.6, 0.6, 20, 12)
    for s in (-1, 1):
        sphere(b, "noteBlue", add3(base, (s * 0.018, 0.176, 0.06)), 0.008, 8, 6)
        capsule(b, "white", add3(base, (s * 0.025, 0.02, 0)), add3(base, (s * 0.025, 0.05, 0)), 0.018)
        capsule(b, "white", add3(base, (s * 0.058, 0.1, 0)), add3(base, (s * 0.068, 0.07, 0.01)), 0.014)
    superellipsoid(b, "white", add3(base, (0, 0.09, 0)), (0.046, 0.042, 0.038), 0.8, 0.8)


def pencil_cup(b, base):
    cyl(b, "oakDark", base, 0.055, 0.12)
    rnd = random.Random(11)
    for i, material in enumerate(("mugYellow", "noteBlue", "red", "noteGreen", "brass", "notePink", "plasticDark")):
        a = math.tau * i / 7
        tube(b, material, [add3(base, (math.cos(a) * 0.02, 0.06, math.sin(a) * 0.02)),
                           add3(base, (math.cos(a) * 0.05, 0.19 + rnd.uniform(0, 0.04), math.sin(a) * 0.05))], 0.008, 6)


DESK_TOP = 0.70  # robot units; hands rest just above it


def station(spec):
    """One seat: its chair (movable), its single desk top with legs, and what a desk carries."""
    sid = spec["id"]
    boss = spec["size"] == "boss"
    s = LAYOUT["robotScale"][spec["size"]]
    origin = (spec["at"][0], 0.0, spec["at"][1])
    yaw = TILT(spec["yaw"])
    near = 1 if origin[0] < 0 else -1  # which local side faces the viewer

    def L(p):
        return add3(origin, rot(mul3(p, s), yaw))

    chair(sid, L, yaw, s, "mustard" if sid == "pm" else "walnut" if sid == "ceo" else "chairTeal")

    b = Builder()
    top = DESK_TOP * s
    wood = "walnut" if sid == "ceo" else "oak"
    frame = "walnut" if boss else "steelDark"
    if boss:
        outline = [(-0.68, 0.27), (0.68, 0.27), (0.68, 0.84), (-0.68, 0.84)]
        legs = [(-0.62, 0.33), (0.62, 0.33), (-0.62, 0.78), (0.62, 0.78)]
    else:
        big = sid in ("green", "red")  # the two desks in the foreground
        end, back = (1.34, -0.44) if big else (1.12, -0.3)
        outline = [(-0.8, 0.26), (0.44, 0.26), (0.44, back), (end, back), (end, 0.86), (-0.8, 0.86)]
        legs = [(-0.74, 0.32), (-0.74, 0.8), (0.5, back + 0.06), (end - 0.06, back + 0.06), (end - 0.06, 0.8)]
    flip = 1 if boss else near
    points = [(L((flip * x, 0, z))[0], L((flip * x, 0, z))[2]) for x, z in outline]
    slab(b, wood, points, top - 0.055, top)
    for x, z in legs:
        p = L((flip * x, 0, z))
        rbox(b, frame, (p[0], (top - 0.05) / 2, p[2]), (0.05 * s, top - 0.05, 0.05 * s), 0.008, yaw=yaw)
    if boss:
        p = L((0, 0, 0.74))
        rbox(b, "walnut", (p[0], top * 0.56, p[2]), (1.24 * s, top * 0.62, 0.04), 0.01, yaw=yaw)  # modesty panel
    else:
        for x0, z0, x1, z1 in ((-0.74, 0.8, 1.0, 0.8), (-0.74, 0.32, -0.74, 0.8)):
            a, c = L((flip * x0, 0, z0)), L((flip * x1, 0, z1))
            tube(b, "steelDark", [(a[0], top - 0.11, a[2]), (c[0], top - 0.11, c[2])], 0.018, 6)

    def at(x, z, lift=0.0):
        """A spot on the desk; positive x is toward the viewer's side."""
        p = L((flip * x, 0, z))
        return (p[0], top + lift, p[2])

    if boss:
        laptop(b, at(0.02 if sid == "pm" else -0.06, 0.52), yaw)
    else:
        # keyboard and mouse
        k = L((0, 0, 0.42))
        rbox(b, "plasticDark", (k[0], top + 0.011, k[2]), (0.42 * s, 0.022, 0.16 * s), 0.008, yaw=yaw)
        for row in range(4):
            for col in range(12):
                p = L(((col - 5.5) * 0.032, 0, 0.42 + (row - 1.5) * 0.034))
                rbox(b, "keycap", (p[0], top + 0.026, p[2]), (0.025 * s, 0.01, 0.026 * s), 0.003, yaw=yaw, seg=1)
        m = L((-near * 0.3, 0, 0.42))
        superellipsoid(b, "plasticGrey", (m[0], top + 0.012, m[2]), (0.033, 0.022, 0.05), 0.8, 0.8, 16, 10, yaw=yaw)
        monitor(b, spec, origin, yaw, s, top)
    dress(b, sid, at, yaw, origin, s)
    node(f"desk_{sid}", (origin[0], 0, origin[2]), b)


def dress(b, sid, at, yaw, origin, s):
    """Personal things on each desk."""
    def toward(p):
        """Unit vector from a lamp's foot to the work in front of the robot."""
        k = add3(origin, rot((0, 0, 0.42 * s), yaw))
        return norm((k[0] - p[0], 0, k[2] - p[2]))

    def lamp(x, z, scale=1.0):
        p = at(x, z)
        desk_lamp(b, p, toward(p), scale)

    def coaster(x, z, material, logo):
        p = at(x, z)
        cyl(b, "cork", p, 0.072, 0.012)
        mug(b, material, (p[0], p[1] + 0.012, p[2]), 0.052, 0.115, logo=logo)

    def plant(x, z, seed, size=0.13):
        p = at(x, z)
        pot(b, "potWhite", p, 0.085, 0.14)
        bush(b, (p[0], p[1] + 0.13, p[2]), 0.09, 34, size, seed, upward=1.0)

    if sid == "green":
        coaster(0.72, 0.2, "mugGreen", "leaf")
        books(b, at(1.02, -0.06), yaw + 0.3, ("paper", "greenFabric"), 0.95)
        lamp(0.62, 0.72)
        plant(1.16, 0.66, 401, 0.17)
    elif sid == "red":
        coaster(0.68, 0.14, "mugRed", "robot")
        figurine(b, at(0.9, 0.34))
        books(b, at(1.06, -0.14), yaw - 0.35, ("bookBlue", "bookPink"))
        lamp(0.6, 0.72)
        plant(1.16, 0.66, 402, 0.16)
    elif sid == "blue":
        mug(b, "mugBlack", at(0.62, 0.34), 0.058, 0.125, logo="robot")
        books(b, at(0.92, 0.44), yaw + 0.3, ("bookBlue", "bookGold", "mustard"))
        rocket(b, at(0.92, 0.44, 0.096))
    elif sid == "pink":
        lucky_cat(b, at(0.62, 0.42))
        mug(b, "white", at(0.56, 0.02), 0.045, 0.09)
        lamp(0.92, 0.7, 1.2)
    elif sid == "orange":
        mug(b, "mugYellow", at(0.62, 0.22), 0.06, 0.125, logo="smile")
        pencil_cup(b, at(0.86, 0.46))
        lamp(0.66, 0.72)
    elif sid == "purple":
        books(b, at(0.8, 0.1), yaw - 0.2, ("bookPink", "paper"))
        mug(b, "white", at(0.58, 0.3), 0.045, 0.095)
        plant(0.9, 0.62, 403)
    elif sid == "pm":
        lamp(-0.52, 0.66, 1.1)
        plant(0.52, 0.66, 404, 0.09)
        mug(b, "mugYellow", at(0.42, 0.42), 0.045, 0.1)
    else:
        lamp(0.5, 0.66, 1.1)
        books(b, at(-0.48, 0.56), yaw + 0.25, ("bookGreen", "bookGold"))
        mug(b, "mugBlue", at(0.4, 0.42), 0.045, 0.1)


def private_rooms(parts):
    b = parts["backRooms"]
    # sticky notes and Gantt board
    rnd = random.Random(21)
    notes = ("noteYellow", "notePink", "noteBlue", "noteGreen")
    for u, v in ((772, 152), (803, 155), (826, 150), (862, 160), (780, 183), (807, 186), (834, 180),
                 (771, 215), (796, 210), (820, 219), (848, 205), (800, 235)):
        p = px(u, v, 17.5)
        quad(b, notes[rnd.randrange(4)], (p[0], p[1], BACK_Z + 0.02), 0.24, 0.26, roll=TILT(rnd.uniform(-6, 6)))
    c = px(967, 196, 17.5)
    rbox(b, "chrome", (c[0], c[1], BACK_Z + 0.02), (1.82, 1.2, 0.04), 0.015)
    quad(b, "gantt", (c[0], c[1], BACK_Z + 0.045), 1.74, 1.12)

    # CEO bookcase across the whole back wall
    books_materials = ("bookRed", "bookBlue", "bookGreen", "bookGold", "paper", "walnut")
    x0, x1 = 3.2, 6.25
    rbox(b, "oakDark", ((x0 + x1) / 2, 1.7, BACK_Z + 0.04), (x1 - x0, 3.35, 0.05), 0.01, seg=1)
    shelves = (0.1, 0.62, 1.14, 1.66, 2.18, 2.7, 3.22)
    globe = px(1318, 168, 17.25)
    frame = px(1330, 222, 17.3)
    for y in shelves:
        rbox(b, "oak", ((x0 + x1) / 2, y, BACK_Z + 0.22), (x1 - x0, 0.055, 0.38), 0.008, seg=1)
        if y > 3.0:
            continue
        x = x0 + 0.07
        while x < x1 - 0.1:
            w = rnd.uniform(0.045, 0.09)
            h = rnd.uniform(0.27, 0.43)
            mid = (x + w / 2, y + 0.3)
            clear = any(abs(mid[0] - q[0]) < 0.34 and abs(mid[1] - q[1]) < 0.36 for q in (globe, frame))
            if not clear and rnd.random() < 0.86:
                lean = rnd.uniform(-0.2, 0.2) if rnd.random() < 0.07 else 0.0
                rbox(b, books_materials[rnd.randrange(6)], (x + w / 2, y + 0.03 + h / 2, BACK_Z + 0.24), (w - 0.008, h, 0.27), 0.006, roll=lean, seg=1)
            x += w
    for x in (x0, 4.75, x1):
        rbox(b, "oakDark", (x, 1.66, BACK_Z + 0.22), (0.07, 3.2, 0.4), 0.01, seg=1)
    g = (globe[0], globe[1], BACK_Z + 0.3)
    sphere(b, "globe", g, 0.22, 24, 18)
    torus(b, "brass", g, 0.265, 0.013, TILT(-60), TILT(120))
    tube(b, "brass", [(g[0], g[1] - 0.3, g[2]), (g[0], g[1] - 0.22, g[2])], 0.022, 8)
    cyl(b, "walnut", (g[0], g[1] - 0.34, g[2]), 0.11, 0.05)
    p = (frame[0], frame[1], BACK_Z + 0.34)
    rbox(b, "brass", p, (0.38, 0.32, 0.04), 0.012)
    quad(b, "picture", (p[0], p[1], p[2] + 0.025), 0.31, 0.25)
    # a trailing plant standing on a bracket shelf in front of the books
    p = px(1253, 150, 16.8)
    shelf_y = p[1] - 0.04
    rbox(b, "walnut", (p[0], shelf_y, BACK_Z + 0.6), (0.44, 0.05, 0.5), 0.012)
    pot(b, "potWhite", (p[0], shelf_y + 0.025, BACK_Z + 0.62), 0.15, 0.2)
    bush(b, (p[0], shelf_y + 0.22, BACK_Z + 0.62), 0.22, 55, 0.2, 33)
    for i in range(6):
        vine(b, (p[0] - 0.22 + i * 0.09, shelf_y + 0.2, BACK_Z + 0.82), 0.4 + 0.08 * (i % 3), 340 + i, 0.13, 0.04)

    # floor lamp
    b = parts[None]
    lamp = (6.0, 0, -16.9)
    lathe(b, "shade", (lamp[0], 1.95, lamp[2]), [(0.26, -0.17), (0.19, 0.19)], 28)
    tube(b, "brass", [(lamp[0], 0, lamp[2]), (lamp[0], 1.95, lamp[2])], 0.022, 8)
    cyl(b, "brass", lamp, 0.18, 0.04)
    sphere(b, "bulb", (lamp[0], 1.87, lamp[2]), 0.08)

    # rugs inside the rooms
    for x in (1.3, 4.8):
        n = 48
        for r, material, y in ((1.3, "creamFabric", 0.012), (1.05, "plasticGrey", 0.016), (0.8, "creamFabric", 0.02)):
            b.add(material, [(x + r * math.cos(math.tau * i / n), y, -15.7 - 0.75 * r * math.sin(math.tau * i / n)) for i in range(n)],
                  [list(range(n))])


def laptop(b, base, yaw):
    def L(p):
        return add3(base, rot(p, yaw))

    rbox(b, "plasticGrey", L((0, 0.012, 0)), (0.48, 0.024, 0.32), 0.008, yaw=yaw)
    rbox(b, "plasticGrey", L((0, 0.175, 0.19)), (0.48, 0.32, 0.018), 0.008, yaw=yaw, pitch=TILT(14))
    sphere(b, "white", L((0, 0.19, 0.205)), 0.025, 10, 8)


# ---------------------------------------------------------------- plants

def stand(b, x, z, height, radius):
    """A plant stand: three splayed legs, a ring and a round top."""
    for i in range(3):
        a = math.tau * i / 3 + 0.5
        tube(b, "walnut", [(x + math.cos(a) * radius * 1.25, 0.0, z + math.sin(a) * radius * 1.25),
                           (x + math.cos(a) * radius * 0.6, height - 0.03, z + math.sin(a) * radius * 0.6)], [0.022, 0.032], 8)
    torus(b, "walnut", (x, height * 0.35, z), radius * 1.0, 0.016, pitch=TILT(90))
    cyl(b, "walnut", (x, height - 0.04, z), radius, 0.04, 28)


def etagere(b, x, z0, z1):
    """An open steel-and-oak shelf unit that carries the greenery on the right."""
    w = 0.42
    height = 2.9
    for dx in (-w / 2, w / 2):
        for z in (z0, z1):
            rbox(b, "teal", (x + dx, height / 2, z), (0.05, height, 0.05), 0.008, seg=1)
    rnd = random.Random(55)
    levels = (0.12, 0.82, 1.52, 2.22, height)
    for k, y in enumerate(levels):
        rbox(b, "oak", (x, y, (z0 + z1) / 2), (w + 0.04, 0.045, z1 - z0 + 0.05), 0.01)
        if k in (0, 2):
            z = z0 + 0.1
            while z < z0 + 0.7:
                t, h = rnd.uniform(0.045, 0.08), rnd.uniform(0.22, 0.34)
                rbox(b, ("bookRed", "bookBlue", "bookGreen", "bookGold", "paper")[rnd.randrange(5)],
                     (x, y + 0.023 + h / 2, z), (0.24, h, t - 0.008), 0.006, seg=1)
                z += t
        for i, z in enumerate((z1 - 0.25, z0 + 0.3) if k == len(levels) - 1 else (z1 - 0.3,)):
            pot(b, "terracotta" if (k + i) % 2 else "potWhite", (x, y + 0.023, z), 0.13, 0.2)
            bush(b, (x, y + 0.2, z), 0.17, 44, 0.2, 500 + 10 * k + i)
            if k >= 2:
                for j in range(3 if k == len(levels) - 1 else 1):
                    vine(b, (x - w / 2 - 0.05, y + 0.18, z - 0.16 + 0.16 * j), 0.55 + 0.3 * ((j + i) % 3),
                         520 + 10 * k + 3 * i + j, 0.14, 0.05)


def plants(parts):
    b = parts[None]
    # tall monstera beside the counter, and the one raised on a stand behind it
    p = px(424, 0, 12.7)
    pot(b, "terracotta", (p[0], 0, p[2]), 0.3, 0.6)
    monstera(b, (p[0], 0.55, p[2]), 1.25, 0.6, 11, 0.55, 41)
    p = px(442, 0, 13.6)
    stand(b, p[0], p[2], 1.51, 0.24)
    pot(b, "terracotta", (p[0], 1.51, p[2]), 0.25, 0.44)
    monstera(b, (p[0], 1.9, p[2]), 1.1, 0.75, 12, 0.6, 42)

    # plants along the window sill; they go down with that wall
    sill = parts["left"]
    for i, (t, size, r) in enumerate(((0.55, 0.3, 0.2), (0.64, 0.19, 0.12), (0.74, 0.22, 0.13), (0.84, 0.2, 0.12),
                                      (0.2, 0.22, 0.13), (0.32, 0.26, 0.15))):
        p = wall_point(t, 0.785, 0.14)
        pot(sill, "terracotta" if i % 2 == 0 else "potWhite", p, r * 0.8, r * 1.4)
        bush(sill, (p[0] + 0.03, p[1] + r * 1.2, p[2]), r, 45, size, 50 + i, upward=1.0)

    # on stands by the windows
    stand(b, -4.6, -9.2, 1.45, 0.24)
    pot(b, "terracotta", (-4.6, 1.45, -9.2), 0.24, 0.38)
    monstera(b, (-4.6, 1.77, -9.2), 0.8, 0.55, 8, 0.44, 57)
    stand(b, -4.55, -6.9, 1.15, 0.22)
    pot(b, "terracotta", (-4.55, 1.15, -6.9), 0.21, 0.32)
    monstera(b, (-4.55, 1.42, -6.9), 0.75, 0.45, 9, 0.38, 112)
    pot(b, "terracotta", (-5.9, 0, -2.0), 0.3, 0.55)
    monstera(b, (-5.9, 0.5, -2.0), 1.2, 0.55, 10, 0.5, 113)
    pot(b, "potWhite", (5.85, 0, -1.6), 0.26, 0.55)
    bush(b, (5.85, 0.5, -1.6), 0.3, 90, 0.34, 114, upward=1.0)

    # beside the glass rooms, clear of both doorways
    # low enough that no leaf crosses the faces behind them
    for i, (x, r, h, count, size) in enumerate(((1.95, 0.18, 0.42, 65, 0.22), (2.68, 0.18, 0.42, 65, 0.22),
                                                (4.6, 0.19, 0.42, 65, 0.22), (6.12, 0.18, 0.42, 60, 0.22))):
        pot(b, "potWhite", (x, 0, -13.95), r, h)
        bush(b, (x, h * 0.9, -13.95), r, count, size, 70 + i, upward=1.0)

    etagere(parts["right"], 5.3, -10.1, -8.8)


def pendants(parts):
    b = parts["overhead"]
    pendant(b, 505, 45, 8.6, 0.33)
    pendant(b, 1052, 4, 8.0, 0.34)
    pendant(b, 1226, 48, 10.0, 0.37)


def build():
    materials()
    floor_and_rug()
    parts = Parts()
    window_wall(parts)
    back_walls(parts)
    right_wall(parts)
    front_wall(parts)
    entrance(parts)
    beams(parts)
    glass_rooms(parts)
    pendants(parts)
    coffee_corner(parts)
    b = parts[None]
    sofa(b)
    blanket(b)
    armchair(b, (-1.34, 0, -8.35), TILT(48), 1)
    armchair(b, (1.47, 0, -6.55), TILT(-58), -1, 0.92)
    coffee_table(b)
    for spec in LAYOUT["stations"]:
        station(spec)
    private_rooms(parts)
    plants(parts)
    parts.build()
