import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type { Group } from 'three';
import { live } from '../view';
import { PLANES, WALLS, type Wall } from './walls';

/** Height of the neat low edge left of a wall that is in the way. */
const STUB = 0.42;
/** Looking down steeply, walls drop to this so they hide no floor. */
const FROM_ABOVE = 1.3;
/** Depth of the base under the floor, which a lowered wall runs down to. */
const BASE = 0.42;
const OPEN = 20;

/** Signed distance of the camera from the wall's plane: below zero means outside. */
const side = (wall: Wall, x: number, z: number): number =>
  (x - wall.from[0]!) * wall.inward[0]! + (z - wall.from[1]!) * wall.inward[1]!;

/** The pieces of a wall's footprint, moved to the middle of its thickness. */
function segments(wall: Wall) {
  const [x0, z0] = wall.from as [number, number];
  const [x1, z1] = wall.to as [number, number];
  const thick = wall.id === 'pmSide' || wall.id === 'divider' || wall.id === 'left' ? 0 : 0.08;
  const piece = (ax: number, az: number, bx: number, bz: number) => ({
    x: (ax + bx) / 2 - wall.inward[0]! * thick,
    z: (az + bz) / 2 - wall.inward[1]! * thick,
    width: wall.id === 'pmSide' || wall.id === 'divider' ? 0.14 : 0.27,
    length: Math.hypot(bx - ax, bz - az),
    yaw: Math.atan2(-(bz - az), bx - ax),
  });
  if (!wall.gap) return [piece(x0, z0, x1, z1)];
  return [piece(x0, z0, x0, wall.gap[1]!), piece(x0, wall.gap[0]!, x1, z1)];
}

/** Lowers whatever is in the way, and finishes every wall top with a clean edge. */
export function Cutaway() {
  const caps = useRef<Record<string, Group | null>>({});
  const down = useRef<Record<string, boolean>>({});
  const started = useRef(false);
  const edges = useMemo(() => WALLS.map((wall) => ({ wall, pieces: segments(wall) })), []);

  useFrame(({ camera }, delta) => {
    const { x, z } = camera.position;
    const elevation = live.view.elevation;
    const ease = started.current ? 1 - Math.exp(-Math.min(delta, 0.05) * 10) : 1;
    started.current = true;

    const set = (id: string, height: number) => {
      const plane = PLANES[id]!;
      plane.constant += (height - plane.constant) * ease;
    };
    /** Two thresholds, so that a camera resting at the switching angle cannot flicker. */
    const behind = (id: string, value: number, on: number, off: number) => {
      down.current[id] = down.current[id] ? value < off : value < on;
      return down.current[id];
    };

    const lowered: Record<string, boolean> = {};
    // From behind the two rooms their glass fronts and partitions are in the way too.
    const behindRooms = behind('glass', elevation < 1.2 ? z : 0, -12.6, -12.2);
    set('glass', behindRooms ? STUB : OPEN);
    for (const wall of WALLS) {
      // The divider between the rooms is in the way from either side; the wall
      // inside the building only once the camera is well beyond it.
      if (wall.id === 'divider') {
        const mz = (wall.from[1]! + wall.to[1]!) / 2;
        const sideways = Math.abs(x - wall.from[0]!) / (Math.hypot(x - wall.from[0]!, z - mz) || 1);
        lowered[wall.id] = behind(wall.id, -sideways, -0.75, -0.7);
      } else if (wall.id === 'pmSide') {
        lowered[wall.id] = behind(wall.id, side(wall, x, z), -2.2, -1.8);
      } else {
        lowered[wall.id] = behind(wall.id, side(wall, x, z), 1.0, 1.3);
      }
      const full = wall.id === 'left' || wall.id === 'right' || wall.id === 'front' ? wall.height : wall.height + 0.02;
      const open = behind(`${wall.id}:above`, -elevation, -1.08, -1.02) ? FROM_ABOVE : full;
      if (wall.id === 'pmSide' || wall.id === 'divider') lowered[wall.id] ||= behindRooms;
      set(wall.id, lowered[wall.id] ? STUB : open);
      const cap = caps.current[wall.id];
      if (!cap) continue;
      // A thin edge on top of a standing wall; once low, a solid curb that hides
      // the hollow and unlit insides of what was cut.
      const height = Math.min(PLANES[wall.id]!.constant, wall.height) + 0.025;
      const bottom = height < 0.75 ? -BASE : height - 0.05;
      cap.position.y = (height + bottom) / 2;
      cap.scale.y = height - bottom;
    }
    set('vestibule', lowered['right'] ? STUB : OPEN);
    // everything up there belongs to the two rooms
    set('upper', behindRooms ? STUB : behind('upper', -elevation, -0.49, -0.45) || lowered['backRooms'] ? 3.3 : OPEN);
    set('overhead', behind('overhead', -elevation, -0.36, -0.33) || lowered['left'] || lowered['right'] ? 1.9 : OPEN);
  });

  return edges.map(({ wall, pieces }) => (
    <group key={wall.id} ref={(group) => void (caps.current[wall.id] = group)}>
      {pieces.map((piece, i) => (
        <mesh key={i} position={[piece.x, 0, piece.z]} rotation-y={piece.yaw} userData={{ surface: 'plinth' }}>
          <boxGeometry args={[piece.length + 0.02, 1, piece.width]} />
          {/* box faces: +x, -x, top, bottom, +z, -z */}
          {['#4a3022', '#4a3022', '#8a6041', '#4a3022', '#4a3022', '#4a3022'].map((color, face) => (
            <meshBasicMaterial key={face} attach={`material-${face}`} color={color} />
          ))}
        </mesh>
      ))}
    </group>
  ));
}
