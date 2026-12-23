// The dollhouse cut: each group of the set is clipped below a height that changes
// smoothly when it would stand between the camera and the room.
import { Plane, Vector3 } from 'three';
import layout from '../../../../assets/layout.json';

export interface Wall {
  id: string;
  from: number[];
  to: number[];
  inward: number[];
  height: number;
  gap?: number[];
}

export const WALLS: Wall[] = layout.walls;

export const CUT_GROUPS = [...WALLS.map((wall) => wall.id), 'upper', 'overhead', 'vestibule', 'glass'];

/** One clipping plane per group; everything above `constant` is cut away. */
export const PLANES: Record<string, Plane> = Object.fromEntries(
  CUT_GROUPS.map((id) => [id, new Plane(new Vector3(0, -1, 0), 20)]),
);
