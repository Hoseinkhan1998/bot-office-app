"""Rebuilds every GLB and baked texture. Run through `npm run assets`."""
import os
import sys
import time

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True

import bake  # noqa: E402
import check  # noqa: E402
import kit  # noqa: E402
import office  # noqa: E402
import robot  # noqa: E402


def main():
    started = time.time()
    os.makedirs(kit.OUT, exist_ok=True)

    kit.reset()
    office.build()
    check.check()
    if "--check" in sys.argv:
        return
    bake.bake("--fast" in sys.argv)
    kit.export("office.glb")

    kit.reset()
    robot.build()
    kit.export("robot.glb")
    print(f"assets built in {time.time() - started:.0f} s")


main()
