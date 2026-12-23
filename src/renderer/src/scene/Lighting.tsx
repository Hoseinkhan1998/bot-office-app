import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo } from 'react';
import { Color, Object3D, PMREMGenerator, Vector3 } from 'three';
import layout from '../../../../assets/layout.json';

const SUN = new Vector3(...(layout.light.toSun as [number, number, number]));
const SUN_COLOR = new Color().setRGB(...(layout.light.sunColor as [number, number, number]));

/**
 * Real-time light for robots and chairs, matched to the bake: the same sun, and
 * the baked room itself as the source of indirect light and reflections.
 */
export function Lighting() {
  const get = useThree((state) => state.get);
  const target = useMemo(() => {
    const object = new Object3D();
    object.position.set(0, 0, -9);
    object.updateMatrixWorld();
    return object;
  }, []);

  useLayoutEffect(() => {
    const { gl, scene } = get();
    const generator = new PMREMGenerator(gl);
    const movers = scene.getObjectByName('robots');
    if (movers) movers.visible = false;
    gl.shadowMap.needsUpdate = true;
    const background = scene.background;
    scene.background = new Color('#b9a58e');
    const capture = () => generator.fromScene(scene, 0.02, 0.1, 40, { size: 256, position: new Vector3(0, 1.5, -6.5) });
    // Twice, so that the captured room also contains its own reflections once.
    const first = capture();
    scene.environment = first.texture;
    const second = capture();
    scene.environment = second.texture;
    scene.background = background;
    if (movers) movers.visible = true;
    gl.shadowMap.needsUpdate = true;
    first.dispose();
    generator.dispose();
    return () => second.dispose();
  }, [get]);

  return (
    <>
      <directionalLight
        castShadow
        color={SUN_COLOR}
        intensity={layout.light.sunStrength * 0.5}
        position={[SUN.x * 16, SUN.y * 16, -9 + SUN.z * 16]}
        target={target}
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-camera-near={1}
        shadow-camera-far={34}
        shadow-bias={-0.0002}
        shadow-normalBias={0.02}
        shadow-radius={4}
      />
      {/* The open side of the room, as in the bake. */}
      <directionalLight color="#fff1e4" intensity={1.6} position={[1, 4, 3]} />
    </>
  );
}
