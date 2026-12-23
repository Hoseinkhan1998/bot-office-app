// Robot parameters and seating, read from the shared layout.
import layout from '../../assets/layout.json';
import { unproject } from './camera';

export type FaceStyle = 'happy' | 'smile' | 'wink' | 'laugh';

export interface RobotSpec {
  id: string;
  color: string;
  antenna: 'ball' | 'sprout';
  headphones: 'cups' | 'band';
  face: FaceStyle;
  glasses: boolean;
  star: boolean;
  bowtie: boolean;
  /** World position of the robot's origin (the floor under the seat). */
  position: [number, number, number];
  scale: number;
  bodyYaw: number;
  headYaw: number;
}

/** Head centre height in the robot model. */
export const HEAD_HEIGHT = 1.12;

interface Station {
  id: string;
  head: number[];
  depth: number;
  scale: number;
  color: string;
  antenna: string;
  headphones: string;
  face: string;
  glasses?: boolean;
  star?: boolean;
  bowtie?: boolean;
  monitor?: { at: number[]; depth: number };
}

const ROOM_YAW: Record<string, number> = { pm: (12 * Math.PI) / 180, ceo: (-12 * Math.PI) / 180 };

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

function toSpec(station: Station): RobotSpec {
  const head = unproject(station.head[0]!, station.head[1]!, station.depth);
  let bodyYaw = ROOM_YAW[station.id] ?? 0;
  if (station.monitor) {
    const monitor = unproject(station.monitor.at[0]!, station.monitor.at[1]!, station.monitor.depth);
    bodyYaw = Math.atan2(monitor[0] - head[0], monitor[2] - head[2]);
  }
  // Heads turn from the desk toward the viewer, as far as a neck reasonably goes.
  const toCamera = Math.atan2(-head[0], -head[2]);
  const headYaw = Math.max(-1.35, Math.min(1.35, wrap(toCamera - bodyYaw)));
  return {
    id: station.id,
    color: station.color,
    antenna: station.antenna === 'sprout' ? 'sprout' : 'ball',
    headphones: station.headphones === 'band' ? 'band' : 'cups',
    face: station.face as FaceStyle,
    glasses: station.glasses ?? false,
    star: station.star ?? false,
    bowtie: station.bowtie ?? false,
    position: [head[0], head[1] - HEAD_HEIGHT * station.scale, head[2]],
    scale: station.scale,
    bodyYaw,
    headYaw,
  };
}

export const ROBOTS: RobotSpec[] = (layout.stations as Station[]).map(toSpec);
