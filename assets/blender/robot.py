"""The one robot model, facing +z, built of jointed bones and posed seated.

Head centre of the seated robot is at (0, 1.12, 0).

Variants are separate named nodes the app shows or hides; the accent colour and
the face are materials the app replaces per robot.
"""
import json
import math
import os

import bpy
from mathutils import Vector

from kit import ROOT, Builder, capsule, cyl, leaf, mat, rbox, sphere, superellipsoid, torus, tube

with open(os.path.join(ROOT, "assets", "rig.json"), encoding="utf-8") as fh:
    RIG = json.load(fh)

HEAD = (0.0, 1.12, 0.0)
RADII = (0.235, 0.198, 0.205)
E1, E2 = 0.82, 0.86


def materials():
    mat("robotWhite", "#f3f1ee", 0.16, 0.05)
    mat("joint", "#30343c", 0.35, 0.55)
    mat("accent", "#f45c95", 0.22, 0.05)
    mat("visor", "#06080d", 0.08, 0.2)
    mat("face", "#06080d", 0.1)
    mat("gold", "#d79a22", 0.25, 0.9)
    mat("leafMid", "#4f9c2e", 0.4)


def surface_z(x, y):
    rest = max(0.0, 1 - abs(y / RADII[1]) ** (2 / E1))
    inner = max(0.0, rest ** (E1 / E2) - abs(x / RADII[0]) ** (2 / E2))
    return RADII[2] * inner ** (E2 / 2)


def face_patch(b, material, half_w, half_h, lift):
    """A rounded rectangle wrapped onto the front of the head."""
    rows, cols = 48, 40
    verts, uvs = [], []
    for r in range(rows + 1):
        t = math.sin((r / rows - 0.5) * math.pi)
        span = half_w * (1 - abs(t) ** 3.6) ** (1 / 3.6)
        span = max(span, half_w * 0.3)
        for c in range(cols + 1):
            x = (c / cols * 2 - 1) * span
            y = t * half_h - 0.008
            verts.append((HEAD[0] + x, HEAD[1] + y, HEAD[2] + surface_z(x, y) + lift))
            uvs.append((0.5 + x / (2 * half_w), 0.5 + t / 2))
    n = cols + 1
    faces = [[r * n + c, r * n + c + 1, (r + 1) * n + c + 1, (r + 1) * n + c] for r in range(rows) for c in range(cols)]
    b.add(material, verts, faces, uvs)


def empty(name, pivot, parent=None, parent_pivot=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    x, y, z = (pivot[i] - parent_pivot[i] for i in range(3))
    obj.location = (x, -z, y)
    return obj


def part(name, pivot, parent, parent_pivot, fill):
    node = empty(name, pivot, parent, parent_pivot)
    b = Builder()
    fill(b)
    b.build(name, node, pivot)
    return node


def pelvis(b):
    superellipsoid(b, "joint", (0, 0.56, -0.01), (0.115, 0.07, 0.095), 0.7, 0.8)


def torso(b):
    superellipsoid(b, "robotWhite", (0, 0.745, -0.01), (0.15, 0.175, 0.125), 0.85, 0.9, 32, 22)
    torus(b, "joint", (0, 0.63, -0.01), 0.118, 0.014, pitch=math.radians(90))
    superellipsoid(b, "accent", (0, 0.765, 0.108), (0.04, 0.035, 0.012), 0.8, 0.8, 20, 12)
    cyl(b, "joint", (0, 0.895, -0.005), 0.062, 0.05)
    # the back is seen when a robot walks away: a service hatch and two vents
    superellipsoid(b, "joint", (0, 0.77, -0.128), (0.078, 0.088, 0.016), 0.55, 0.6, 24, 14)
    superellipsoid(b, "accent", (0, 0.805, -0.143), (0.048, 0.012, 0.006), 0.7, 0.7, 16, 8)
    for y in (0.765, 0.74):
        rbox(b, "robotWhite", (0, y, -0.144), (0.085, 0.008, 0.006), 0.002, seg=1)


def head(b):
    superellipsoid(b, "robotWhite", HEAD, RADII, E1, E2, 56, 34)
    face_patch(b, "visor", 0.182, 0.138, 0.0035)
    face_patch(b, "face", 0.168, 0.124, 0.0062)
    for s in (-1, 1):
        cyl(b, "joint", (s * 0.222, HEAD[1], 0), 0.064, 0.02, roll=math.radians(-90 * s))
    superellipsoid(b, "joint", (0, HEAD[1] - 0.055, -0.196), (0.075, 0.036, 0.014), 0.55, 0.6, 24, 12)


def cups(b):
    for s in (-1, 1):
        roll = math.radians(-90 * s)
        cyl(b, "accent", (s * 0.228, HEAD[1], 0), 0.088, 0.062, 32, 0.028, roll=roll)
        torus(b, "joint", (s * 0.232, HEAD[1], 0), 0.078, 0.016, yaw=math.radians(90))


def band(b):
    torus(b, "accent", (0, HEAD[1], -0.015), 0.256, 0.022, 0.05, math.pi - 0.05)
    torus(b, "joint", (0, HEAD[1], 0.014), 0.249, 0.012, 0.3, math.pi - 0.3)


def antenna_ball(b):
    top = HEAD[1] + RADII[1]
    cyl(b, "joint", (0, top - 0.012, 0), 0.03, 0.025)
    tube(b, "joint", [(0, top, 0), (0, top + 0.095, 0)], 0.009, 8)
    sphere(b, "accent", (0, top + 0.13, 0), 0.043, 20, 14)


def antenna_sprout(b):
    top = HEAD[1] + RADII[1]
    tube(b, "accent", [(0, top - 0.01, 0), (0.008, top + 0.05, 0), (0, top + 0.085, 0)], 0.012, 8)
    for s in (-1, 1):
        for lift in (0.0, 0.004):
            leaf(b, "accent", (0, top + 0.08 + lift, 0), (s, 0.55, 0.15), 0.135, 0.095, 0.15, fold=0.28)


def glasses(b):
    z = HEAD[2] + RADII[2] + 0.014
    for s in (-1, 1):
        torus(b, "joint", (s * 0.072, HEAD[1], z - 0.008), 0.062, 0.0085, yaw=math.radians(13 * s))
        tube(b, "joint", [(s * 0.133, HEAD[1], z - 0.026), (s * 0.228, HEAD[1], 0.07)], 0.007, 6)
    tube(b, "joint", [(-0.012, HEAD[1] + 0.012, z), (0.012, HEAD[1] + 0.012, z)], 0.007, 6)


def star(b):
    x = 0.294
    pts = []
    for i in range(10):
        a = math.tau * i / 10 + math.pi / 2
        r = 0.05 if i % 2 == 0 else 0.022
        pts.append((x, HEAD[1] + math.sin(a) * r, -math.cos(a) * r))
    verts = pts + [(x + 0.008, HEAD[1], 0)]
    b.add("gold", verts, [[i, (i + 1) % 10, 10] for i in range(10)])


def bowtie(b):
    for s in (-1, 1):
        superellipsoid(b, "accent", (s * 0.05, 0.865, 0.122), (0.045, 0.03, 0.016), 0.5, 0.7, 20, 12,
                       roll=math.radians(8 * s))
    sphere(b, "joint", (0, 0.865, 0.128), 0.019)


def quaternion(a, b):
    """The turn that points a segment hanging down (-y) from joint a to joint b."""
    d = Vector((b[0] - a[0], -(b[2] - a[2]), b[1] - a[1]))
    return Vector((0, 0, -1)).rotation_difference(d.normalized())


def length(a, b):
    return math.dist(a, b)


def joint(name, location, parent, turn, fill=None):
    """A bone: an empty at `location` in its parent's frame, turned by `turn`."""
    node = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(node)
    node.parent = parent
    node.location = (location[0], -location[2], location[1])
    node.rotation_mode = "QUATERNION"
    node.rotation_quaternion = turn
    if fill:
        b = Builder()
        fill(b)
        b.build(name, node)
    return node


def segment(radius, size, ball):
    def fill(b):
        sphere(b, "joint", (0, 0, 0), ball)
        capsule(b, "robotWhite", (0, -radius * 0.7, 0), (0, -size + radius * 0.7, 0), radius)
    return fill


def hand(s):
    def fill(b):
        sphere(b, "joint", (0, 0, 0), 0.027)
        z = RIG["palm"]
        superellipsoid(b, "robotWhite", (-s * 0.012, -0.004, z), (0.04, 0.022, 0.045), 0.8, 0.8, 16, 10)
        for i in range(3):
            x = -s * 0.012 + (i - 1) * 0.024
            capsule(b, "joint", (x, -0.004, z + 0.037), (x, -0.018, z + 0.06), 0.01, 8)
        capsule(b, "joint", (-s * 0.047, -0.01, z - 0.005), (-s * 0.07, -0.02, z + 0.025), 0.01, 8)
    return fill


def foot(b):
    superellipsoid(b, "robotWhite", (0, -0.06, 0.03), (0.062, 0.048, 0.098), 0.7, 0.8)
    superellipsoid(b, "joint", (0, -0.095, 0.03), (0.064, 0.022, 0.1), 0.5, 0.8)


def limbs(s, side, hips, torso_node, hips_pivot):
    """One arm and one leg, posed as if seated at a desk."""
    def at(key):
        p = RIG[key]
        return (p[0] * s, p[1], p[2])

    def rel(p, q):
        return (p[0] - q[0], p[1] - q[1], p[2] - q[2])

    shoulder, elbow, wrist = at("shoulder"), at("elbow"), at("wrist")
    upper, fore = quaternion(shoulder, elbow), quaternion(elbow, wrist)
    a = joint(f"Shoulder{side}", rel(shoulder, hips_pivot), torso_node, upper,
              segment(0.041, length(shoulder, elbow), 0.043))
    b = joint(f"Elbow{side}", (0, -length(shoulder, elbow), 0), a, upper.inverted() @ fore,
              segment(0.039, length(elbow, wrist), 0.036))
    joint(f"Wrist{side}", (0, -length(elbow, wrist), 0), b, fore.inverted(), hand(s))

    hip, knee, ankle = at("hip"), at("knee"), at("ankle")
    thigh, shin = quaternion(hip, knee), quaternion(knee, ankle)
    a = joint(f"Hip{side}", rel(hip, hips_pivot), hips, thigh, segment(0.052, length(hip, knee), 0.045))
    b = joint(f"Knee{side}", (0, -length(hip, knee), 0), a, thigh.inverted() @ shin,
              segment(0.045, length(knee, ankle), 0.045))
    joint(f"Ankle{side}", (0, -length(knee, ankle), 0), b, shin.inverted(), foot)


def build():
    materials()
    root = empty("Robot", (0, 0, 0))
    hips_pivot = tuple(RIG["hips"])
    hips = part("Hips", hips_pivot, root, (0, 0, 0), pelvis)
    torso_node = part("Torso", hips_pivot, hips, hips_pivot, torso)
    neck = tuple(RIG["neck"])
    head_node = part("Head", neck, torso_node, hips_pivot, head)
    for name, fill in (("Cups", cups), ("Band", band), ("AntennaBall", antenna_ball),
                       ("AntennaSprout", antenna_sprout), ("Glasses", glasses), ("Star", star)):
        part(name, neck, head_node, neck, fill)
    part("BowTie", hips_pivot, torso_node, hips_pivot, bowtie)
    for s, side in ((1, "L"), (-1, "R")):
        limbs(s, side, hips, torso_node, hips_pivot)
