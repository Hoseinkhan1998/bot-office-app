import { Environment, Lightformer } from '@react-three/drei';
import { useMemo } from 'react';
import { CanvasTexture, DoubleSide, Object3D, Vector3 } from 'three';

/** Toward the afternoon sun: high, from the window side. */
const SUN = new Vector3(-0.56, 0.78, 0.28).normalize();
const GOBO_HEIGHT = 7.5;
const FLOOR = { x0: -11, x1: 11, z0: -19, z1: 4 };

/**
 * An invisible roof with openings. It only casts shadows, which leaves the
 * window-shaped sun patches on the floor and furniture.
 */
function SunPatches() {
  const mask = useMemo(() => {
    const scale = 48;
    const canvas = document.createElement('canvas');
    canvas.width = (FLOOR.x1 - FLOOR.x0) * scale;
    canvas.height = (FLOOR.z1 - FLOOR.z0) * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is unavailable');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'destination-out';
    // Each opening is where light should land on the floor: centre x, z, length, width.
    const patches: [number, number, number, number][] = [
      [-2.0, -4.3, 3.0, 0.3], [-1.6, -4.9, 3.4, 0.34], [-1.2, -5.55, 3.2, 0.3],
      [0.9, -4.0, 2.6, 0.26], [1.3, -4.6, 2.4, 0.3],
      [-2.6, -7.2, 2.6, 0.34], [-2.5, -8.0, 2.4, 0.34], [-2.9, -10.6, 2.2, 0.4], [-2.4, -11.5, 2.2, 0.4],
      [2.9, -8.4, 2.4, 0.34], [3.0, -9.3, 2.2, 0.34], [1.6, -11.8, 2.8, 0.4], [2.2, -12.8, 2.6, 0.4],
    ];
    for (const [x, z, length, width] of patches) {
      ctx.save();
      ctx.translate((x - FLOOR.x0) * scale, (z - FLOOR.z0) * scale);
      ctx.rotate(0.55);
      ctx.fillRect((-length / 2) * scale, (-width / 2) * scale, length * scale, width * scale);
      ctx.restore();
    }
    return new CanvasTexture(canvas);
  }, []);

  const reach = GOBO_HEIGHT / SUN.y;
  return (
    <mesh
      castShadow
      position={[(FLOOR.x0 + FLOOR.x1) / 2 + SUN.x * reach, GOBO_HEIGHT, (FLOOR.z0 + FLOOR.z1) / 2 + SUN.z * reach]}
      rotation-x={-Math.PI / 2}
    >
      <planeGeometry args={[FLOOR.x1 - FLOOR.x0, FLOOR.z1 - FLOOR.z0]} />
      <meshBasicMaterial map={mask} alphaTest={0.5} side={DoubleSide} colorWrite={false} depthWrite={false} />
    </mesh>
  );
}

export function Lighting() {
  const target = useMemo(() => {
    const object = new Object3D();
    object.position.set(0, 0, -9);
    object.updateMatrixWorld();
    return object;
  }, []);

  return (
    <>
      <hemisphereLight args={['#fff6ea', '#a98266', 1.2]} />
      <directionalLight
        castShadow
        color="#ffd9a0"
        intensity={3.2}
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
        shadow-radius={3}
      />
      {/* Soft fill from the open side so faces and desks stay readable. */}
      <directionalLight color="#e8f0ff" intensity={1.15} position={[3, 4, 3]} />
      {/* Pendant and room lamps. */}
      <pointLight color="#ffc46b" intensity={5} distance={6} position={[-1.56, 2.8, -8.6]} />
      <pointLight color="#ffc46b" intensity={4} distance={6} position={[1.57, 2.9, -8]} />
      <pointLight color="#ffc46b" intensity={5} distance={6} position={[3.16, 2.7, -10]} />
      <pointLight color="#ffd9a0" intensity={7} distance={5} position={[1.3, 2.7, -15.8]} />
      <pointLight color="#ffbe6a" intensity={8} distance={5} position={[4.9, 2.6, -15.8]} />
      <pointLight color="#ffc46b" intensity={3} distance={3.5} position={[-0.6, 2.0, -13.8]} />
      <SunPatches />
      <Environment resolution={256} frames={1}>
        <color attach="background" args={['#6d5340']} />
        <Lightformer form="rect" intensity={3} color="#dbeaff" position={[-6, 3, -4]} rotation-y={Math.PI / 2} scale={[9, 4, 1]} />
        <Lightformer form="rect" intensity={1.6} color="#fff1da" position={[0, 6, -4]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
        <Lightformer form="rect" intensity={1.2} color="#ffe2bd" position={[0, 2, 6]} scale={[8, 3, 1]} />
        <Lightformer form="circle" intensity={4} color="#ffd48a" position={[4, 3, -2]} scale={0.8} />
      </Environment>
    </>
  );
}
