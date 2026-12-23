import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { DoubleSide, MeshBasicMaterial, MeshStandardMaterial, type Mesh, type Object3D } from 'three';
import { ROBOTS, type RobotSpec } from '../../../shared/robots';
import { faceTexture } from '../textures';

const ROBOT = './models/robot.glb';

function node(root: Object3D, name: string): Object3D {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`robot.glb has no node "${name}"`);
  return found;
}

function assemble(model: Object3D, spec: RobotSpec) {
  const root = model.clone(true);
  const face = faceTexture(spec.face);
  const faceMaterial = new MeshBasicMaterial({ map: face.texture, side: DoubleSide });
  faceMaterial.color.setScalar(1.35);
  const accent = new MeshStandardMaterial({ color: spec.color, roughness: 0.24, metalness: 0.05, side: DoubleSide });

  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const source = mesh.material as MeshStandardMaterial;
    if (source.name === 'face') mesh.material = faceMaterial;
    else if (source.name === 'accent') mesh.material = accent;
    else {
      source.side = DoubleSide;
      source.envMapIntensity = 1.1;
    }
    mesh.castShadow = source.name !== 'face' && source.name !== 'visor';
    mesh.receiveShadow = source.name !== 'face';
  });

  const show: Record<string, boolean> = {
    Cups: true,
    Band: spec.headphones === 'band',
    AntennaBall: spec.antenna === 'ball',
    AntennaSprout: spec.antenna === 'sprout',
    Glasses: spec.glasses,
    Star: spec.star,
    BowTie: spec.bowtie,
  };
  for (const [name, visible] of Object.entries(show)) node(root, name).visible = visible;

  return { root, face, torso: node(root, 'Torso'), head: node(root, 'Head') };
}

/** Idle life only: breathing, small head movement and blinking. */
function Robot({ spec, index }: { spec: RobotSpec; index: number }) {
  const { scene } = useGLTF(ROBOT, false, false);
  const robot = useMemo(() => assemble(scene, spec), [scene, spec]);
  const blinking = useRef(false);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + index * 1.7;
    const breath = Math.sin(t * 1.9);
    robot.torso.scale.y = 1 + breath * 0.008;
    robot.head.rotation.set(Math.sin(t * 0.55) * 0.035, spec.headYaw + Math.sin(t * 0.37) * 0.09, Math.sin(t * 0.43) * 0.025);

    const blink = t % (3.6 + (index % 4) * 0.7) < 0.13;
    if (blink !== blinking.current) {
      blinking.current = blink;
      robot.face.draw(blink);
      robot.face.texture.needsUpdate = true;
    }
  });

  return (
    <group position={spec.position} rotation-y={spec.bodyYaw} scale={spec.scale}>
      <primitive object={robot.root} />
    </group>
  );
}

export function Robots() {
  return ROBOTS.map((spec, index) => <Robot key={spec.id} spec={spec} index={index} />);
}

useGLTF.preload(ROBOT, false, false);
