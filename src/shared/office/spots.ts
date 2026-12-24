// Every place a robot sits or stands, worked out from the shared layout.
import layout from '../../../assets/layout.json';
import { findPath, isSolid, nearestFree, type Point } from './floor';

export interface Desk {
  id: string;
  /** Where the robot sits. */
  home: Point;
  yaw: number;
  scale: number;
  /** Where chair and robot are when rolled out to get up. */
  rolled: Point;
  /** The floor spot it steps to and from. */
  approach: Point;
  /** +1 when the mouse lies on the robot's left (+x), else -1. */
  mouse: number;
}

export interface Seat {
  id: string;
  kind: 'sofa' | 'armchair';
  at: Point;
  yaw: number;
  /** Height of the hips when sitting, in model units. */
  hips: number;
  approach: Point;
}

export interface Stand {
  id: string;
  at: Point;
  yaw: number;
}

export const forward = (yaw: number): Point => [Math.sin(yaw), Math.cos(yaw)];
export const towards = (from: Point, to: Point) => Math.atan2(to[0] - from[0], to[1] - from[1]);
const offset = (p: Point, yaw: number, distance: number): Point => [p[0] + Math.sin(yaw) * distance, p[1] + Math.cos(yaw) * distance];

/** The straight step between a seat and the floor must not cross furniture. */
function open(a: Point, b: Point): boolean {
  for (let i = 0; i <= 20; i++) if (isSolid(a[0] + ((b[0] - a[0]) * i) / 20, a[1] + ((b[1] - a[1]) * i) / 20)) return false;
  return true;
}

const DOOR_OUT: Point = [7.3, -12.65];

function desk(station: (typeof layout.stations)[number]): Desk {
  const home = station.at as Point;
  const yaw = (station.yaw * Math.PI) / 180;
  const scale = layout.robotScale[station.size as keyof typeof layout.robotScale];
  const rolled = offset(home, yaw, -0.5 * scale);
  let approach: Point | null = null;
  // beside the chair first, then behind it
  for (const turn of [100, -100, 135, -135, 180, 80, -80]) {
    for (const distance of [0.42, 0.55, 0.7]) {
      const p = offset(rolled, yaw + (turn * Math.PI) / 180, distance);
      const free = nearestFree(p[0], p[1], [], 0.12);
      if (free && open(rolled, free) && findPath(free, DOOR_OUT)) {
        approach = free;
        break;
      }
    }
    if (approach) break;
  }
  return {
    id: station.id,
    home,
    yaw,
    scale,
    rolled,
    approach: approach ?? nearestFree(rolled[0], rolled[1])!,
    mouse: home[0] < 0 ? -1 : 1,
  };
}

export const DESKS: Desk[] = layout.stations.map(desk);

/** Where a colleague stands to hand something over: near the chair, but not on the way in or out of it. */
export const VISIT = new Map<string, Point>(DESKS.map((d) => {
  let best: Point = d.approach;
  let near = Infinity;
  for (let i = 0; i < 24; i++) {
    for (const distance of [0.75, 0.9, 1.05, 1.25, 1.5]) {
      const free = nearestFree(...offset(d.rolled, (i / 12) * Math.PI, distance), [], 0.1);
      // clear of every chair, also one that somebody rolls back, and of where people step out of it
      if (!free || Math.hypot(free[0] - d.approach[0], free[1] - d.approach[1]) < 0.62) continue;
      if (DESKS.some(({ home, rolled }) => [home, rolled].some((at) => Math.hypot(free[0] - at[0], free[1] - at[1]) < 0.66))) continue;
      const far = Math.hypot(free[0] - d.home[0], free[1] - d.home[1]);
      const way = far < near - 0.01 && open(d.approach, free) ? findPath(free, DOOR_OUT) : null;
      if (way) { best = free; near = far; }
    }
  }
  return [d.id, best];
}));
export const EMPLOYEE_DESKS = DESKS.filter((d) => d.id !== 'pm' && d.id !== 'ceo');

function seat(id: string, kind: Seat['kind'], at: Point, yaw: number, hips: number, front = offset(at, yaw, 0.55)): Seat {
  return { id, kind, at, yaw, hips, approach: nearestFree(front[0], front[1])! };
}

/** A point on the sofa's curve, `forward` metres in front of its spine (see office.py). */
function sofa(id: string, t: number, stand: Point): Seat {
  const x = 0.46 + 1.3 * t;
  const z = -9.66 + 0.55 * t * t;
  const nx = -1.1 * t;
  const length = Math.hypot(nx, 1.3);
  const yaw = Math.atan2(nx / length, 1.3 / length);
  return seat(id, 'sofa', [x + (nx / length) * 0.3, z + (1.3 / length) * 0.3], yaw, 0.6, stand);
}

const armchair = (id: string, x: number, z: number, degrees: number, size: number): Seat => {
  const yaw = (degrees * Math.PI) / 180;
  return seat(id, 'armchair', offset([x, z], yaw, 0.1 * size), yaw, 0.6 * size);
};

export const SEATS: Seat[] = [
  // Each is reached from its own end of the coffee table, so two never block each other.
  sofa('sofa-left', -0.65, [-0.35, -8.5]),
  sofa('sofa-right', 0.12, [0.85, -8.65]),
  armchair('armchair-left', -1.34, -8.35, 48, 1),
  armchair('armchair-right', 1.47, -6.55, -58, 0.92),
];

/** In front of the free spout of the espresso machine. */
export const BREW: Stand = { id: 'brew', at: [-2.11, -13.28], yaw: Math.PI };
/** Where the mug stands under the spout. */
export const SPOUT: [number, number, number] = [-2.11, 1.196, -13.66];
export const DRINK: Stand[] = [
  { id: 'drink-near', at: [-1.35, -13.0], yaw: 0.2 },
  { id: 'drink-far', at: [-0.75, -12.55], yaw: -0.5 },
];
/** A few steps inside the door, in plain view. */
export const WAVE: Stand = { id: 'wave', at: [3.5, -11.5], yaw: -0.3 };

export const ENTRANCE = { outside: DOOR_OUT, inside: [5.7, -12.65] as Point, centre: [6.45, -12.65] as Point };
export const PM_DOOR: Point = [0.1, -14.4];
