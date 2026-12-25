// A little steam over the mug while the machine pours, and the coffee running into it.
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { CanvasTexture, type Group, type Mesh, type Sprite } from 'three';
import { SPOUT } from '../../../shared/office/spots';
import { world } from '../office';

function puff(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('2D canvas is unavailable');
  const g = c.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,0.8)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

const PUFFS = 7;

export function Steam() {
  const map = useMemo(puff, []);
  const group = useRef<Group>(null);
  const stream = useRef<Mesh>(null);
  const level = useRef(0);

  const time = useRef(0);

  useFrame(() => {
    const delta = Math.min(world.time - time.current, 0.1);
    time.current = world.time;
    level.current = Math.max(0, Math.min(1, level.current + (world.pouring ? delta * 2 : -delta)));
    if (stream.current) stream.current.visible = world.pouring;
    group.current?.children.forEach((child, i) => {
      const sprite = child as Sprite;
      const age = (world.time * 0.55 + i / PUFFS) % 1;
      sprite.position.set(Math.sin((age + i) * 5) * 0.03, 0.14 + age * 0.34, 0);
      sprite.scale.setScalar(0.07 + age * 0.13);
      sprite.material.opacity = level.current * Math.sin(Math.PI * age) * 0.6;
    });
  });

  return (
    <group position={SPOUT}>
      <mesh ref={stream} position={[0, 0.15, 0]} visible={false} raycast={() => {}}>
        <cylinderGeometry args={[0.008, 0.008, 0.11, 6]} />
        <meshBasicMaterial color="#4a2a14" />
      </mesh>
      <group ref={group}>
        {Array.from({ length: PUFFS }, (_, i) => (
          <sprite key={i} raycast={() => {}}>
            <spriteMaterial map={map} transparent depthWrite={false} opacity={0} />
          </sprite>
        ))}
      </group>
    </group>
  );
}
