"""Rebuilds every GLB and baked texture. Run through `npm run assets`."""
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import kit  # noqa: E402
import office  # noqa: E402
import robot  # noqa: E402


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


def bake_ao(object_name, filename, size, distance):
    scene = bpy.context.scene
    scene.world.light_settings.distance = distance
    obj = bpy.data.objects[object_name]
    image = bpy.data.images.new(filename, size, size, alpha=False)
    nodes = obj.active_material.node_tree.nodes
    node = nodes.new("ShaderNodeTexImage")
    node.image = image
    nodes.active = node
    for other in scene.objects:
        other.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type="AO", margin=8)
    image.filepath_raw = os.path.join(kit.OUT, filename)
    image.file_format = "PNG"
    image.save()
    nodes.remove(node)


def main():
    os.makedirs(kit.OUT, exist_ok=True)

    kit.reset()
    office.build()
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("world")
    use_gpu(scene)
    scene.cycles.samples = 192
    bake_ao("floor_floorWood", "floor_ao.png", 2048, 0.9)
    bake_ao("rugset_rug", "rug_ao.png", 1024, 0.7)
    kit.export("office.glb")

    kit.reset()
    robot.build()
    kit.export("robot.glb")
    print("assets built")


main()
