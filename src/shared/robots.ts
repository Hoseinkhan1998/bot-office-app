// Robot parameters and seating, read from the shared layout.
import layout from '../../assets/layout.json';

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
  at: number[];
  yaw: number;
  size: string;
  color: string;
  antenna: string;
  headphones: string;
  face: string;
  glasses?: boolean;
  star?: boolean;
  bowtie?: boolean;
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

function toSpec(station: Station): RobotSpec {
  const [x, z] = station.at as [number, number];
  const bodyYaw = (station.yaw * Math.PI) / 180;
  // Heads turn from the desk toward the viewer, as far as a neck reasonably goes.
  const toCamera = Math.atan2(-x, -z);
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
    // Everyone stands on the floor.
    position: [x, 0, z],
    scale: layout.robotScale[station.size as keyof typeof layout.robotScale],
    bodyYaw,
    headYaw,
  };
}

export const ROBOTS: RobotSpec[] = layout.stations.map(toSpec);
