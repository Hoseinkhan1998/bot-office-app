"""Bakes the full diffuse light of the static room, bounces included.

Large surfaces get lightmaps on a second UV set; leaves, keycaps and the blanket
store their light per vertex. Office chairs are left out so they can move, and
robots are not in this scene at all.

Stored value = sqrt(light / range), where light is what a white surface would
reflect. The app multiplies it back onto the surface colour.

There are two sets. `light_*` is the office by day, lamps included, as it always
was. `lamps_*` is what the lamps alone give on a cosy evening with a trace of
night sky; the app adds the two in any mixture. Leaves and small things keep the
second set as one brightness in the alpha of their vertex colour.
"""
import math
import os
import time

import bpy
import numpy as np
from mathutils import Vector

import kit
import office

LIGHT = kit.LAYOUT["light"]
RANGE = LIGHT["lightmapRange"]

ARCH = {"plaster", "plasterWarm", "sill", "teal", "tealCabinet", "frameBlack", "walnut", "oakDark", "cork"}
UNBAKED = {"city", "glass", "jarGlass", "bulb"}
# planar lightmaps: (x0, x1, z0, z1) in scene metres
PLANAR = {"floorWood": ("floor", (-8.0, 8.0, -18.0, 2.0)), "rug": ("rug", (-1.9, 2.0, -9.05, -5.55))}


def v3(p):
    """Scene (y up) to Blender (z up)."""
    return Vector((p[0], -p[2], p[1]))


def material_of(obj):
    return obj.data.materials[0].name


def use_gpu(scene):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        for device in prefs.devices:
            device.use = device.type == kind
        if any(d.use for d in prefs.devices):
            scene.cycles.device = "GPU"
            print(f"baking with {kind}")
            return
    print("baking on CPU")


def light(kind, name, position, color, energy, aim=None, **extra):
    data = bpy.data.lights.new(name, kind)
    data.color = color
    data.energy = energy
    for key, value in extra.items():
        setattr(data, key, value)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = v3(position)
    if aim:
        obj.rotation_euler = v3(aim).normalized().to_track_quat("-Z", "Y").to_euler()
    return obj


def lights(scene):
    world = bpy.data.worlds.new("sky")
    scene.world = world
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0.72, 0.8, 1.0, 1)
    background.inputs["Strength"].default_value = 1.8

    to_sun = LIGHT["toSun"]
    light("SUN", "sun", (0, 10, 0), LIGHT["sunColor"], LIGHT["sunStrength"],
          aim=[-v for v in to_sun], angle=math.radians(1.4))
    # the open side of the room and a soft ceiling bounce
    light("AREA", "front", (0.5, 3.8, 1.5), (1.0, 0.94, 0.88), 280, aim=(0, -0.3, -1), shape="RECTANGLE", size=10, size_y=3.5)
    light("AREA", "ceiling", (0.3, 5.3, -9.0), (1.0, 0.91, 0.8), 260, aim=(0, -1, 0), shape="RECTANGLE", size=8, size_y=9)
    warm = (1.0, 0.68, 0.36)
    for i, p in enumerate(((-1.56, 2.95, -8.6), (1.57, 3.05, -8.0), (3.16, 2.85, -10.0))):
        light("POINT", f"pendant{i}", p, warm, 45, shadow_soft_size=0.2)
    light("POINT", "pmRoom", (1.3, 3.0, -16.0), (1.0, 0.86, 0.66), 70, shadow_soft_size=0.4)
    light("POINT", "ceoRoom", (4.7, 2.9, -16.2), (1.0, 0.72, 0.42), 75, shadow_soft_size=0.3)
    light("POINT", "wallLamp", kit.px(731, 193, 14.0), warm, 14, shadow_soft_size=0.12)
    light("POINT", "counter", (-1.9, 1.82, -14.15), warm, 6, shadow_soft_size=0.3)


def evening(scene):
    """The lamps alone, as strong as an evening needs."""
    background = scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0.25, 0.42, 1.0, 1)
    background.inputs["Strength"].default_value = 0.2
    for obj in list(scene.objects):
        if obj.type == "LIGHT":
            bpy.data.objects.remove(obj)
        elif obj.type == "MESH" and material_of(obj) == "bulb":
            obj.visible_shadow = False  # the lights sit in the bulbs
    warm = (1.0, 0.74, 0.46)
    for i, (u, v, depth) in enumerate(((505, 45, 11.6), (1052, 4, 11.0), (1226, 48, 13.0))):
        x, y, z = kit.px(u, v, depth)
        light("POINT", f"pendant{i}", (x, y - 0.13, z), warm, 150, shadow_soft_size=0.12)
    for i, (x, y, z) in enumerate(office.DESK_LAMPS):
        light("POINT", f"desk{i}", (x, y - 0.02, z), warm, 8, shadow_soft_size=0.04)
    light("POINT", "pmRoom", (1.3, 3.0, -16.0), (1.0, 0.8, 0.56), 60, shadow_soft_size=0.4)
    light("POINT", "ceoFloorLamp", (6.0, 1.9, -16.9), warm, 26, shadow_soft_size=0.12)
    light("POINT", "ceoRoom", (4.7, 2.9, -16.2), (1.0, 0.68, 0.38), 34, shadow_soft_size=0.3)
    light("POINT", "wallLamp", kit.px(731, 193, 14.0), warm, 18, shadow_soft_size=0.12)
    light("AREA", "counter", (-1.9, 1.86, -14.25), warm, 9, aim=(0, -1, 0.12), shape="RECTANGLE", size=1.9, size_y=0.12)
    light("POINT", "door", (office.RIGHT_X - 0.22, 2.78, -12.65), warm, 14, shadow_soft_size=0.09)
    light("POINT", "vestibule", (office.RIGHT_X + 1.4, 2.0, -12.65), warm, 14, shadow_soft_size=0.09)
    # lamps of the part of the room behind the camera
    light("AREA", "front", (0.5, 3.8, 1.5), (1.0, 0.76, 0.5), 130, aim=(0, -0.35, -1), shape="RECTANGLE", size=9, size_y=2.5)
    # what the shades and the ceiling give back, so that nothing falls into black
    light("AREA", "glow", (0.3, 5.3, -9.0), (1.0, 0.78, 0.54), 120, aim=(0, -1, 0), shape="RECTANGLE", size=8, size_y=9)


def roof():
    """Keeps the sun out except through the windows. The app uses it as a shadow caster."""
    b = kit.Builder()
    kit.mat("lightBlocker", "#777068", 1.0)
    outline = [(-8.5, 5.0), (10.0, 5.0), (10.0, -19.0), (-3.3, -19.0), (-3.3, -14.4)]
    b.add("lightBlocker", [(x, 5.47, z) for x, z in outline], [list(range(len(outline)))])
    b.build("roof")


def select(objects):
    for other in bpy.context.scene.objects:
        other.select_set(False)
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def lightmap_layer(obj):
    layer = obj.data.uv_layers.new(name="Lightmap")
    obj.data.uv_layers.active = layer
    return layer


def planar(obj, bounds):
    x0, x1, z0, z1 = bounds
    layer = lightmap_layer(obj)
    for loop in obj.data.loops:
        co = obj.data.vertices[loop.vertex_index].co
        layer.uv[loop.index].vector = ((co.x - x0) / (x1 - x0), (co.y - (-z1)) / (z1 - z0))


def unwrap(objects, size):
    for obj in objects:
        lightmap_layer(obj)
    select(objects)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=1.6 / size, shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT")


def encode(values, seed=1):
    out = np.sqrt(np.clip(values / RANGE, 0, 1))
    # a little noise hides 8 bit banding in smooth gradients
    out += (np.random.default_rng(seed).random(out.shape) - 0.5) / 255
    return np.clip(out, 0, 1)


def smooth(rgb, covered):
    """3x3 blur over baked texels only, to calm the remaining path tracing noise."""
    weight = covered.astype(np.float32)[..., None]
    total, norm = rgb * weight * 4, weight * 4
    for dy, dx, k in ((0, 1, 2), (1, 0, 2), (0, -1, 2), (-1, 0, 2), (1, 1, 1), (1, -1, 1), (-1, 1, 1), (-1, -1, 1)):
        total += np.roll(rgb * weight, (dy, dx), (0, 1)) * k
        norm += np.roll(weight, (dy, dx), (0, 1)) * k
    return np.where(weight > 0, total / np.maximum(norm, 1e-6), rgb)


def joined_copy(objects):
    """One temporary mesh of a whole group. Baking object by object re-syncs the
    scene each time, which takes many times longer than the bake itself."""
    copies = []
    for obj in objects:
        copy = obj.copy()
        copy.data = obj.data.copy()
        bpy.context.scene.collection.objects.link(copy)
        copies.append(copy)
        obj.hide_render = True
    select(copies)
    if len(copies) > 1:
        bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def bake_group(name, objects, size, kind="light"):
    image = bpy.data.images.new(f"bake_{name}", size, size, alpha=True, float_buffer=True)
    image.generated_color = (0, 0, 0, 0)
    added = []
    started = time.time()
    whole = joined_copy(objects)
    for material in set(whole.data.materials):
        nodes = material.node_tree.nodes
        node = nodes.new("ShaderNodeTexImage")
        node.image = image
        nodes.active = node
        added.append((nodes, node))
    select([whole])
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=6, use_clear=True)
    bpy.data.objects.remove(whole)
    for obj in objects:
        obj.hide_render = False
    pixels = np.empty(size * size * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(size, size, 4)
    rgb = smooth(pixels[..., :3], pixels[..., 3] > 0)
    result = bpy.data.images.new(f"{kind}_{name}", size, size, alpha=False)
    result.colorspace_settings.name = "Non-Color"
    out = np.ones((size, size, 4), dtype=np.float32)
    out[..., :3] = encode(rgb)
    result.pixels.foreach_set(out.ravel())
    result.file_format = "WEBP"
    result.filepath_raw = os.path.join(kit.OUT, f"{kind}_{name}.webp")
    result.save(quality=92)
    for nodes, node in added:
        nodes.remove(node)
    bpy.data.images.remove(image)
    print(f"{kind} {name}: {size}px, {len(objects)} meshes, {time.time() - started:.0f} s", flush=True)


def bake_vertices(objects, evening=False):
    layer = "lamps" if evening else "light"
    for obj in objects:
        attribute = obj.data.color_attributes.new(layer, "FLOAT_COLOR", "POINT")
        obj.data.color_attributes.active_color = attribute
    select(objects)
    bpy.context.scene.render.bake.target = "VERTEX_COLORS"
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})
    bpy.context.scene.render.bake.target = "IMAGE_TEXTURES"
    if evening:
        total = np.zeros(3)
        for obj in objects:
            lamps, day = obj.data.color_attributes["lamps"], obj.data.color_attributes["light"]
            values = np.empty(len(lamps.data) * 4, dtype=np.float32)
            lamps.data.foreach_get("color", values)
            rgb = values.reshape(-1, 4)[:, :3] * np.array(obj.data["tint"], dtype=np.float32).reshape(-1, 3)
            total += rgb.sum(0)
            day.data.foreach_get("color", values)
            values = values.reshape(-1, 4)
            values[:, 3] = encode(rgb @ np.array((0.2126, 0.7152, 0.0722)))
            day.data.foreach_set("color", values.ravel())
            obj.data.color_attributes.remove(obj.data.color_attributes["lamps"])
            obj.data.color_attributes.active_color = obj.data.color_attributes["light"]
            del obj.data["tint"]
        print("vertex lamps, colour at luminance 1:", (total / (total @ np.array((0.2126, 0.7152, 0.0722)))).round(3))
        return
    for obj in objects:
        data = obj.data.color_attributes["light"].data
        values = np.empty(len(data) * 4, dtype=np.float32)
        data.foreach_get("color", values)
        values = values.reshape(-1, 4)
        tint = np.array(obj.data["tint"], dtype=np.float32).reshape(-1, 3)
        values[:, :3] = encode(values[:, :3] * tint)
        values[:, 3] = 1
        data.foreach_set("color", values.ravel())
    print(f"vertex light: {len(objects)} meshes")


def bake(fast):
    scene = bpy.context.scene
    use_gpu(scene)
    scene.cycles.samples = 48 if fast else 640
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 4
    scene.cycles.sample_clamp_indirect = 8
    lights(scene)
    roof()

    groups = {"floor": [], "rug": [], "arch": [], "props": [], "vertex": []}
    for obj in scene.objects:
        if obj.type != "MESH":
            continue
        name = material_of(obj)
        if obj.parent and obj.parent.name.startswith(("chair_", "hand_", "item_")):
            # chairs, clock hands and loose desk things move, so they are neither baked
            # nor allowed to leave a shadow behind
            obj.hide_render = True
        elif name == "lightBlocker":
            continue
        elif name.startswith("logo_"):
            # a print must not shade the mug it is printed on
            obj.hide_render = True
        elif name in UNBAKED or name.startswith("screen_"):
            # glass and the painted backdrop must not block the sun
            obj.hide_render = name != "bulb" and not name.startswith("screen_")
            obj.visible_diffuse = False
        else:
            group = PLANAR[name][0] if name in PLANAR else "vertex" if name in kit.VERTEX_LIT else "arch" if name in ARCH else "props"
            groups[group].append(obj)
            obj["lm"] = group

    for name, (group, bounds) in PLANAR.items():
        for obj in groups[group]:
            planar(obj, bounds)
    scale = 4 if fast else 1
    sizes = {"floor": 2048 // scale, "rug": 1024 // scale, "arch": 4096 // scale, "props": 4096 // scale}
    started = time.time()
    unwrap(groups["arch"], sizes["arch"])
    unwrap(groups["props"], sizes["props"])
    print(f"unwrapped in {time.time() - started:.0f} s", flush=True)
    for group, size in sizes.items():
        bake_group(group, groups[group], size)
    bake_vertices(groups["vertex"])

    evening(scene)
    # soft light needs fewer texels, and the second set must stay small
    for group, size in {"floor": 1024, "rug": 512, "arch": 2048, "props": 1792}.items():
        bake_group(group, groups[group], size // scale, "lamps")
    bake_vertices(groups["vertex"], evening=True)

    for obj in scene.objects:
        obj.hide_render = False
        if obj.type == "LIGHT":
            bpy.data.objects.remove(obj)
