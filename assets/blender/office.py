"""The static office set. Positions are taken from the reference picture."""
import math
import random

import bpy

from kit import (CAM, LAYOUT, Builder, add3, bush, capsule, cyl, lathe, leaf, leaf_materials,
                 mat, monstera, mul3, norm, on, place, pot, prism, px, quad, rbox, rot,
                 sphere, sub3, superellipsoid, torus, tube, vine)

GLASS_Z = -14.4   # front of the two glass rooms
BACK_Z = -17.6    # their rear wall
WALL_A = (-6.9, -1.0)    # window wall, visible near end (x, z)
WALL_B = (-3.3, -14.4)   # window wall, far end
RIGHT_X = 6.45
TILT = math.radians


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
    mat("picture", "#d9b47c", 0.7)


# ------------------------------------------------------------------ shell

def floor_and_rug():
    ground = Builder()
    x0, x1, z0, z1 = -11.0, 11.0, -18.0, 3.0
    ground.add("floorWood", [(x0, 0, z1), (x1, 0, z1), (x1, 0, z0), (x0, 0, z0)], [[0, 1, 2, 3]],
               [(0, 0), (1, 0), (1, 1), (0, 1)])
    ground.build("floor")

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


def window_wall(b):
    dx, dz = WALL_B[0] - WALL_A[0], WALL_B[1] - WALL_A[1]
    length = math.hypot(dx, dz)
    yaw = math.atan2(-dz, dx)  # local x along the wall
    t_near = -0.45             # windows continue past the camera so the sun has openings

    def along(material, t, y, w, h, d, out=0.0, r=0.008):
        rbox(b, material, wall_point(t, y, out), (w, h, d), r, yaw=yaw, seg=1)

    def rail(material, y, h, d, out=0.0):
        along(material, (t_near + 1) / 2, y, length * (1 - t_near), h, d, out)

    rail("plasterWarm", 0.36, 0.72, 0.14)
    rail("sill", 0.75, 0.07, 0.3, 0.06)
    rail("teal", 5.25, 0.45, 0.2, 0.03)
    bay = 0.86 / length
    i = 0
    while 1 - i * bay > t_near:
        along("frameBlack", 1 - i * bay, 3.0, 0.055 if i % 3 == 0 else 0.026, 4.5, 0.08)
        i += 1
    for y, thick in ((0.82, 0.07), (2.25, 0.04), (3.55, 0.026), (4.75, 0.06)):
        rail("frameBlack", y, thick, 0.075)
    # teal steel columns with rivets
    for z in (-4.6, -11.65, -14.3):
        t = (z - WALL_A[1]) / dz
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

    # city seen through the glass
    city = Builder()
    pts = [wall_point(-0.15, -0.5, -1.6), wall_point(1.4, -0.5, -1.6), wall_point(1.4, 6.2, -1.6), wall_point(-0.15, 6.2, -1.6)]
    city.add("city", pts, [[0, 1, 2, 3]], [(0, 0), (0.62, 0), (0.62, 1), (0, 1)])
    city.build("backdrop")


def back_walls(b):
    # wall behind the coffee counter
    x0, x1 = -3.45, -0.5
    z = -14.55
    rbox(b, "plaster", ((x0 + x1) / 2, 1.6, z - 0.06), (x1 - x0, 3.2, 0.12), 0.01, seg=1)
    rbox(b, "teal", ((x0 + x1) / 2, 3.3, z + 0.04), (x1 - x0 + 0.2, 0.22, 0.22), 0.02)
    # high windows above it
    city = Builder()
    cx, cz = (x0 + x1) / 2 - 0.2, z - 1.2
    city.add("city", [(cx - 2.3, 3.15, cz), (cx + 2.3, 3.15, cz), (cx + 2.3, 5.75, cz), (cx - 2.3, 5.75, cz)],
             [[0, 1, 2, 3]], [(0.66, 0.42), (1.0, 0.42), (1.0, 0.85), (0.66, 0.85)])
    city.build("backdropUp")
    for i in range(6):
        rbox(b, "frameBlack", (x0 + i * (x1 - x0) / 5, 4.35, z), (0.05, 1.9, 0.06), 0.008, seg=1)
    for y in (4.0, 4.75, 5.3):
        rbox(b, "frameBlack", ((x0 + x1) / 2, y, z), (x1 - x0, 0.045, 0.06), 0.008, seg=1)

    # rear wall of the glass rooms
    rbox(b, "plaster", (1.3, 1.7, BACK_Z - 0.06), (3.6, 3.4, 0.12), 0.01, seg=1)
    rbox(b, "walnut", (4.85, 1.7, BACK_Z - 0.06), (3.5, 3.4, 0.12), 0.01, seg=1)
    # wall between the rooms and the outer room wall
    rbox(b, "plaster", (3.08, 1.7, (GLASS_Z + BACK_Z) / 2), (0.1, 3.4, GLASS_Z - BACK_Z), 0.01, seg=1)
    rbox(b, "plaster", (-0.5, 1.7, (GLASS_Z + BACK_Z) / 2), (0.1, 3.4, GLASS_Z - BACK_Z), 0.01, seg=1)
    # upper floor behind the beam
    rbox(b, "plasterWarm", (3.0, 4.7, BACK_Z - 0.2), (8.0, 2.6, 0.1), 0.01, seg=1)
    for x in (-0.3, 1.0, 2.3, 3.6, 4.9, 6.2):
        rbox(b, "frameBlack", (x, 4.6, BACK_Z - 0.1), (0.06, 2.0, 0.05), 0.008, seg=1)

    # right side wall
    rbox(b, "plaster", (RIGHT_X + 0.1, 3.0, -8.0), (0.2, 6.0, 22.0), 0.01, seg=1)


def beams(b):
    z = GLASS_Z + 0.05
    for y, h in ((3.42, 0.24), (4.55, 0.16)):
        rbox(b, "teal", (2.95, y, z), (7.2, h, 0.22), 0.02)
    for x in (-0.46, 3.07, 6.4):
        rbox(b, "teal", (x, 2.75, z), (0.27, 5.5, 0.25), 0.025)
        for i in range(17):
            for off in (-0.08, 0.08):
                sphere(b, "teal", (x + off, 0.25 + i * 0.3, z + 0.135), 0.022, 8, 5)
        for side in (-1, 1):
            tube(b, "teal", [(x, 2.75, z + 0.05), (x + side * 0.75, 3.4, z + 0.05)], 0.065, 8)
    for i in range(36):
        sphere(b, "teal", (-0.4 + i * 0.195, 3.42, z + 0.12), 0.02, 8, 5)
    # planters and leaves on the upper floor
    rnd = random.Random(5)
    for i, x in enumerate((0.1, 0.75, 1.35, 2.3, 3.8, 5.0, 5.7)):
        rbox(b, "oakDark", (x, 3.66, z - 0.15), (0.5, 0.22, 0.25), 0.03)
        bush(b, (x, 3.78, z - 0.1), 0.25, 45, 0.2, 100 + i)
        if rnd.random() < 0.6:
            vine(b, (x + rnd.uniform(-0.2, 0.2), 3.7, z + 0.15), rnd.uniform(0.25, 0.45), 200 + i, 0.09)


def glass_rooms(b):
    z = GLASS_Z
    for u in (727, 762, 1006, 1040, 1098, 1192, 1398):
        x = px(u, 0, -z)[0]
        rbox(b, "frameBlack", (x, 1.63, z), (0.05, 3.3, 0.07), 0.008, seg=1)
    for y, h in ((0.03, 0.06), (2.73, 0.05), (3.26, 0.08)):
        rbox(b, "frameBlack", (2.95, y, z), (6.85, h, 0.08), 0.008, seg=1)
    for u in (840, 857, 1180, 1204):  # door handles
        x = px(u, 0, -z)[0]
        tube(b, "steelDark", [(x, 0.95, z + 0.07), (x, 1.45, z + 0.07)], 0.018, 8)
    glass = Builder()
    for x, w in ((1.29, 3.45), (4.75, 3.25)):
        quad(glass, "glass", (x, 1.63, z - 0.01), w, 3.26)
    glass.build("glazing")

    # hanging signs
    for u, v, width, material in ((937, 106, 136, "sign_pm"), (1277, 104, 110, "sign_ceo")):
        d = -z - 0.2
        c = px(u, v, d)
        w = width * d / CAM["focal"]
        rbox(b, "oakDark", c, (w + 0.05, 0.33, 0.05), 0.02)
        quad(b, material, (c[0], c[1], c[2] + 0.028), w, 0.28)


def pendant(b, u, v, depth, radius):
    c = px(u, v, depth)
    lathe(b, "brass", c, [(radius, -0.1), (radius * 1.02, -0.07), (radius * 0.86, 0.06), (radius * 0.55, 0.16),
                          (radius * 0.2, 0.2), (0.04, 0.26), (0.001, 0.27)], 36)
    lathe(b, "shade", c, [(0.001, -0.06), (radius * 0.93, -0.085)], 36)
    sphere(b, "bulb", (c[0], c[1] - 0.09, c[2]), radius * 0.28, 14, 10)
    tube(b, "frameBlack", [(c[0], c[1] + 0.26, c[2]), (c[0], 6.2, c[2])], 0.012, 6)


# ---------------------------------------------------------------- coffee

def coffee_corner(b):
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


def monitor(b, spec, desk_y):
    d = spec["depth"]
    c = px(spec["at"][0], spec["at"][1], d)
    yaw = TILT(spec["yaw"])
    w = spec["widthPx"] * d / CAM["focal"] / max(0.6, math.cos(yaw))
    h = w * 0.68
    front = (math.sin(yaw), 0, math.cos(yaw))
    rbox(b, "plasticDark", sub3(c, mul3(front, 0.022)), (w + 0.035, h + 0.035, 0.035), 0.012, yaw=yaw)
    quad(b, f"screen_{spec['screen']}", add3(c, mul3(front, 0.002)), w, h, yaw=yaw)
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


def lamp_at(b, head, desk_y, reach, scale=1.0):
    """Lamp whose shade sits at `head`, standing `reach` metres to one side."""
    base = (head[0] + reach, desk_y, head[2] - 0.08)
    elbow = (base[0] + reach * 0.15, (desk_y + head[1]) / 2 + 0.08 * scale, base[2])
    top = (head[0] + reach * 0.15, head[1] + 0.07 * scale, head[2] - 0.02)
    cyl(b, "brass", base, 0.075 * scale, 0.022 * scale)
    tube(b, "brass", [base, elbow, top, head], 0.012 * scale, 8)
    sphere(b, "brass", elbow, 0.02 * scale, 10, 8)
    tilt = TILT(32 if reach < 0 else -32)
    lathe(b, "brass", head, [(0.082 * scale, -0.07 * scale), (0.07 * scale, -0.025 * scale), (0.04 * scale, 0.03 * scale),
                             (0.001, 0.045 * scale)], 28, roll=tilt)
    sphere(b, "bulb", (head[0] - math.sin(tilt) * -0.05 * scale, head[1] - 0.06 * scale, head[2] + 0.02), 0.04 * scale, 12, 8)


def front_table(b, pixels, top):
    """Foreground corner of a desk, outlined in picture pixels."""
    points = [on(u, v, top) for u, v in pixels]
    prism(b, "oak", [(p[0], p[2]) for p in points], top - 0.057, top - 0.002, 0.012)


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


def station(b, spec):
    s = spec["scale"]
    head = px(spec["head"][0], spec["head"][1], spec["depth"])
    origin = (head[0], head[1] - 1.12 * s, head[2])
    mon = px(spec["monitor"]["at"][0], spec["monitor"]["at"][1], spec["monitor"]["depth"])
    yaw = math.atan2(mon[0] - head[0], mon[2] - head[2])
    near = 1 if head[0] < 0 else -1  # which local side faces the viewer

    def L(p):
        return add3(origin, rot(mul3(p, s), yaw))

    desk_y = origin[1] + 0.72 * s
    chair(spec["id"], L, yaw, s)

    def outline(points):
        return [(L((x, 0, z))[0], L((x, 0, z))[2]) for x, z in points]

    top = desk_y
    prism(b, "oak", outline([(-0.82, 0.2), (0.82, 0.2), (0.82, 0.86), (-0.82, 0.86)]), top - 0.055, top, 0.012)
    wing = [(near * 0.34, -0.32), (near * 1.12, -0.32), (near * 1.12, 0.86), (near * 0.34, 0.86)]
    prism(b, "oak", outline(wing), top - 0.056, top - 0.001, 0.012)
    for x, z in ((-near * 0.76, 0.26), (-near * 0.76, 0.8), (near * 1.06, -0.26), (near * 1.06, 0.8)):
        p = L((x, 0, z))
        rbox(b, "steelDark", (p[0], (top - 0.05) / 2, p[2]), (0.045, top - 0.05, 0.045), 0.008, yaw=yaw)
    for x0, z0, x1, z1 in ((-0.76, 0.8, 0.76, 0.8), (near * 1.06, -0.26, near * 1.06, 0.8)):
        a, c = L((x0, 0, z0)), L((x1, 0, z1))
        tube(b, "steelDark", [(a[0], top - 0.12, a[2]), (c[0], top - 0.12, c[2])], 0.018, 6)

    # keyboard and mouse
    k = L((0, 0, 0.42))
    rbox(b, "plasticDark", (k[0], top + 0.011, k[2]), (0.42 * s, 0.022, 0.16 * s), 0.008, yaw=yaw)
    for row in range(4):
        for col in range(12):
            p = L(((col - 5.5) * 0.032, 0, 0.42 + (row - 1.5) * 0.034))
            rbox(b, "keycap", (p[0], top + 0.026, p[2]), (0.025 * s, 0.01, 0.026 * s), 0.003, yaw=yaw, seg=1)
    m = L((-near * 0.3, 0, 0.42))
    superellipsoid(b, "plasticGrey", (m[0], top + 0.012, m[2]), (0.033, 0.022, 0.05), 0.8, 0.8, 16, 10, yaw=yaw)
    monitor(b, spec["monitor"], top)
    return L, top, yaw, near


def desks(b):
    frames = {st["id"]: station(b, st) for st in LAYOUT["stations"] if "monitor" in st}

    def at(sid, x, z, lift=0.0):
        L, top, _, _ = frames[sid]
        p = L((x, 0, z))
        return (p[0], top + lift, p[2])

    def pixel(sid, u, v, lift=0.0):
        p = on(u, v, frames[sid][1] + lift)
        return p

    def top_of(sid):
        return frames[sid][1]

    def pixel_coaster(sid, u, v, material):
        p = pixel(sid, u, v)
        cyl(b, "cork", p, 0.072, 0.012)
        mug(b, material, (p[0], p[1] + 0.012, p[2]), 0.052, 0.115, logo="leaf" if sid == "green" else "robot")

    front_table(b, ((20, 862), (388, 932), (300, 1090), (-60, 1090)), top_of("green"))
    pixel_coaster("green", 172, 962, "mugGreen")
    books(b, pixel("green", 258, 1002), TILT(-24), ("paper", "greenFabric"), 0.95)
    lamp_at(b, px(76, 708, 3.3), top_of("green"), -0.22)

    mug(b, "mugBlack", at("blue", 0.58, 0.06), 0.058, 0.125, logo="robot")
    books(b, at("blue", 0.9, 0.12), 0.3, ("bookBlue", "bookGold", "mustard"))
    rocket(b, at("blue", 0.9, 0.12, 0.096))

    lucky_cat(b, at("pink", 0.56, 0.22))
    mug(b, "white", at("pink", 0.5, -0.06), 0.045, 0.09)
    lamp_at(b, px(122, 262, 8.3), top_of("pink"), -0.4, 1.6)

    front_table(b, ((1236, 988), (1330, 885), (1640, 880), (1640, 1100), (1270, 1100)), top_of("red"))
    pixel_coaster("red", 1362, 946, "mugRed")
    figurine(b, pixel("red", 1442, 958))
    books(b, pixel("red", 1510, 1000), TILT(20), ("bookBlue", "bookPink"))
    lamp_at(b, px(1458, 638, 3.45), top_of("red"), 0.2)

    mug(b, "mugYellow", at("orange", -0.56, 0.12), 0.06, 0.125, logo="smile")
    pencil_cup(b, at("orange", -0.72, 0.32))
    lamp_at(b, px(1500, 470, 7.0), top_of("orange"), 0.25)

    books(b, at("purple", -0.7, 0.1), -0.2, ("bookPink", "paper"))
    mug(b, "white", at("purple", -0.5, 0.15), 0.045, 0.095)


def private_rooms(b):
    spec = {st["id"]: st for st in LAYOUT["stations"]}
    for sid, turn in (("pm", 12), ("ceo", -12)):
        st = spec[sid]
        s = st["scale"]
        head = px(st["head"][0], st["head"][1], st["depth"])
        origin = (head[0], head[1] - 1.12 * s, head[2])
        yaw = TILT(turn)

        def L(p, origin=origin, yaw=yaw, s=s):
            return add3(origin, rot(mul3(p, s), yaw))

        chair(sid, L, yaw, s, "mustard" if sid == "pm" else "walnut")

    # product manager desk
    d = -14.95
    rbox(b, "oak", (1.66, 0.84, d), (1.5, 0.07, 0.72), 0.02)
    for x in (0.99, 2.33):
        rbox(b, "walnut", (x, 0.4, d), (0.07, 0.8, 0.6), 0.015)
    rbox(b, "walnut", (1.66, 0.45, d + 0.3), (1.36, 0.72, 0.05), 0.012)
    laptop(b, (1.98, 0.875, -14.92), TILT(-18))
    desk_lamp(b, (2.3, 0.875, -14.85), (-1, 0, 0.1), 1.15)
    pot(b, "potWhite", (2.08, 0.875, -14.72), 0.07, 0.12)
    bush(b, (2.08, 0.99, -14.72), 0.08, 20, 0.09, 31)

    # CEO desk
    rbox(b, "walnut", (5.02, 0.84, d), (1.65, 0.08, 0.75), 0.02)
    rbox(b, "walnut", (5.02, 0.42, d + 0.28), (1.55, 0.78, 0.08), 0.02)
    for x in (4.3, 5.74):
        rbox(b, "walnut", (x, 0.4, d), (0.1, 0.8, 0.65), 0.015)
    laptop(b, (4.62, 0.885, -14.95), TILT(20))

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
    x0, x1 = 3.2, 6.3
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
    # floor lamp
    p = px(1366, 196, 15.3)
    lathe(b, "shade", p, [(0.26, -0.17), (0.19, 0.19)], 28)
    tube(b, "brass", [(p[0], 0, p[2]), (p[0], p[1], p[2])], 0.022, 8)
    cyl(b, "brass", (p[0], 0, p[2]), 0.18, 0.04)
    sphere(b, "bulb", (p[0], p[1] - 0.08, p[2]), 0.08)
    p = px(1253, 150, 16.8)
    pot(b, "potWhite", p, 0.17, 0.22)
    bush(b, (p[0], p[1] + 0.2, p[2]), 0.26, 60, 0.22, 33)
    for i in range(6):
        vine(b, (p[0] - 0.25 + i * 0.1, p[1] + 0.2, p[2] + 0.1), 0.45 + 0.08 * (i % 3), 340 + i, 0.14)
    tube(b, "frameBlack", [(p[0], p[1] + 0.2, p[2]), (p[0], 3.5, p[2])], 0.008, 5)

    # rugs inside the rooms
    for x in (1.6, 4.9):
        n = 48
        for r, material, y in ((1.3, "creamFabric", 0.012), (1.05, "plasticGrey", 0.016), (0.8, "creamFabric", 0.02)):
            b.add(material, [(x + r * math.cos(math.tau * i / n), y, -15.3 - 0.75 * r * math.sin(math.tau * i / n)) for i in range(n)],
                  [list(range(n))])


def laptop(b, base, yaw):
    def L(p):
        return add3(base, rot(p, yaw))

    rbox(b, "plasticGrey", L((0, 0.012, 0)), (0.48, 0.024, 0.32), 0.008, yaw=yaw)
    rbox(b, "plasticGrey", L((0, 0.175, 0.19)), (0.48, 0.32, 0.018), 0.008, yaw=yaw, pitch=TILT(14))
    sphere(b, "white", L((0, 0.19, 0.205)), 0.025, 10, 8)


# ---------------------------------------------------------------- plants

def floor_plant(b, u, v_base, depth, pot_material, pot_r, pot_h, leaves, size, seed, lift=0.0):
    p = px(u, v_base, depth)
    base = (p[0], lift, p[2])
    pot(b, pot_material, base, pot_r, pot_h)
    bush(b, (base[0], lift + pot_h * 0.9, base[2]), pot_r, leaves, size, seed, upward=1.0)


def plants(b):
    # tall monstera beside the counter, and the one raised on a stand behind it
    p = px(424, 0, 12.7)
    pot(b, "terracotta", (p[0], 0, p[2]), 0.3, 0.6)
    monstera(b, (p[0], 0.55, p[2]), 1.25, 0.6, 11, 0.55, 41)
    p = px(442, 0, 13.6)
    cyl(b, "walnut", (p[0], 0, p[2]), 0.05, 1.5)
    cyl(b, "walnut", (p[0], 1.46, p[2]), 0.24, 0.05)
    pot(b, "terracotta", (p[0], 1.51, p[2]), 0.25, 0.44)
    monstera(b, (p[0], 1.9, p[2]), 1.1, 0.75, 12, 0.6, 42)

    # plants along the window sill
    for i, (t, size, r) in enumerate(((0.55, 0.3, 0.2), (0.64, 0.19, 0.12), (0.74, 0.22, 0.13), (0.84, 0.2, 0.12))):
        p = wall_point(t, 0.79, 0.28)
        pot(b, "terracotta" if i % 2 == 0 else "potWhite", p, r, r * 1.6)
        bush(b, (p[0], p[1] + r * 1.4, p[2]), r, 45, size, 50 + i, upward=1.0)
    p = px(12, 372, 8.8)
    pot(b, "terracotta", (p[0], p[1], p[2]), 0.27, 0.42)
    monstera(b, (p[0], p[1] + 0.35, p[2]), 0.8, 0.55, 8, 0.44, 57)
    cyl(b, "walnut", (p[0], 0, p[2]), 0.14, p[1])

    # beside the glass rooms
    floor_plant(b, 776, 0, 14.0, "potWhite", 0.2, 0.55, 80, 0.3, 70)
    floor_plant(b, 1042, 0, 13.9, "potWhite", 0.2, 0.55, 75, 0.28, 71)
    floor_plant(b, 1131, 0, 13.9, "potWhite", 0.23, 0.6, 85, 0.32, 72)
    floor_plant(b, 1392, 0, 13.6, "potWhite", 0.2, 0.55, 70, 0.28, 73)

    # hanging greenery on the right
    for i, (u, v, d, length) in enumerate(((1440, 40, 8.6, 0.9), (1480, 20, 8.2, 1.25), (1520, 60, 7.6, 1.5),
                                            (1455, 0, 9.4, 1.4), (1420, 0, 10.5, 0.8), (1530, 0, 7.0, 0.7),
                                            (1500, 100, 8.4, 1.0))):
        p = px(u, v, d)
        vine(b, (p[0], p[1] + 0.25, p[2]), length, 80 + i, 0.17, 0.12)
    for i, (u, v, d) in enumerate(((1490, 25, 8.4), (1450, -5, 9.6))):
        p = px(u, v, d)
        pot(b, "terracotta", p, 0.2, 0.3)
        bush(b, (p[0], p[1] + 0.25, p[2]), 0.3, 60, 0.26, 90 + i)
    # shelf on the right wall
    for v, d in ((150, 9.0), (265, 9.0)):
        p = px(1540, v, d)
        rbox(b, "oakDark", (p[0] + 0.3, p[1] - 0.05, p[2]), (0.9, 0.06, 1.4), 0.015)
        bush(b, (p[0] + 0.1, p[1], p[2]), 0.2, 40, 0.22, 95)

    # foreground plants that frame the view
    p = px(-70, 1100, 3.0)
    pot(b, "terracotta", (p[0], 0, p[2]), 0.16, max(0.3, p[1]))
    monstera(b, (p[0], max(0.3, p[1]) - 0.05, p[2]), 0.36, 0.2, 9, 0.24, 110)
    p = px(1530, 905, 3.0)
    cyl(b, "walnut", (p[0], 0, p[2]), 0.1, max(0.1, p[1] - 0.16))
    pot(b, "potWhite", (p[0], p[1] - 0.17, p[2]), 0.1, 0.17)
    bush(b, (p[0], p[1], p[2]), 0.12, 45, 0.13, 111, upward=1.0)
    # tall leafy plant at the near left, by the windows
    p = px(-5, 320, 6.6)
    cyl(b, "walnut", (p[0], 0, p[2]), 0.05, p[1] - 0.6)
    pot(b, "terracotta", (p[0], p[1] - 0.65, p[2]), 0.2, 0.32)
    monstera(b, (p[0], p[1] - 0.4, p[2]), 0.75, 0.45, 9, 0.38, 112)


def pendants(b):
    pendant(b, 505, 45, 8.6, 0.33)
    pendant(b, 1052, 4, 8.0, 0.34)
    pendant(b, 1226, 48, 10.0, 0.37)


def build():
    materials()
    floor_and_rug()
    b = Builder()
    window_wall(b)
    back_walls(b)
    beams(b)
    glass_rooms(b)
    pendants(b)
    coffee_corner(b)
    sofa(b)
    blanket(b)
    armchair(b, (-1.34, 0, -8.35), TILT(48), 1)
    armchair(b, (1.47, 0, -6.55), TILT(-58), -1, 0.92)
    coffee_table(b)
    desks(b)
    private_rooms(b)
    plants(b)
    b.build("set")
