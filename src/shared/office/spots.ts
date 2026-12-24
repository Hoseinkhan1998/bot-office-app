// Every place a robot sits or stands, worked out from the shared layout.
import layout from '../../../assets/layout.json';
import { isFree, type Circle, type Point, type Taken } from './floor';
import { CLEAR, RISE } from './sitting';

/** Somewhere to sit, and the ground in front of it that getting up and sitting down needs. */
interface Sittable {
  /** Standing right after getting up: the feet have not moved. */
  stand: Point;
  /** One step on, where there is room to turn round. */
  approach: Point;
}

export interface Desk extends Sittable {
  id: string;
  /** Where the robot sits. */
  home: Point;
  yaw: number;
  scale: number;
  /** Where chair and robot are when rolled out to get up. */
  rolled: Point;
  /** How far the chair turns meanwhile, so that its front is free. */
  turn: number;
  /** +1 when the mouse lies on the robot's left (+x), else -1. */
  mouse: number;
}

export interface Seat extends Sittable {
  id: string;
  kind: 'sofa' | 'armchair';
  at: Point;
  yaw: number;
  /** Height of the hips when sitting, in model units. */
  hips: number;
}

export interface Stand {
  id: string;
  at: Point;
  yaw: number;
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;
export const forward = (yaw: number): Point => [Math.sin(yaw), Math.cos(yaw)];
export const towards = (from: Point, to: Point) => Math.atan2(to[0] - from[0], to[1] - from[1]);
const offset = (p: Point, yaw: number, distance: number): Point => [p[0] + Math.sin(yaw) * distance, p[1] + Math.cos(yaw) * distance];

/**
 * How each chair comes out from under its desk: metres to the side (the robot's left)
 * and back, and degrees it turns. Every desk has its own, measured against everything
 * that stands round it (tests/bodies); the chair never takes any other way.
 */
export const WAY_OUT: Record<string, { side: number; back: number; turn: number }> = {
  green: { side: 0, back: 0.3, turn: -70 },
  blue: { side: 0, back: 0.3, turn: -70 },
  pink: { side: 0, back: 0.3, turn: -70 },
  purple: { side: 0, back: 0.3, turn: 70 },
  orange: { side: 0, back: 0.3, turn: 70 },
  red: { side: 0, back: 0.3, turn: 70 },
  pm: { side: 0, back: 0.3, turn: -70 },
  ceo: { side: 0, back: 0.3, turn: -70 },
};

const DOOR_OUT: Point = [7.3, -12.65];
/** How far behind the seat's middle a chair's own axis is, in the robot's units. */
const AXIS = 0.02;

function inFront(at: Point, yaw: number, scale: number, step = CLEAR): Sittable {
  while (step < 0.6 && !isFree(...offset(at, yaw, (RISE + step) * scale))) step += 0.03;
  return { stand: offset(at, yaw, RISE * scale), approach: offset(at, yaw, (RISE + step) * scale) };
}

export function deskFrom(station: (typeof layout.stations)[number], way = WAY_OUT[station.id]!): Desk {
  const home = station.at as Point;
  const yaw = radians(station.yaw);
  const scale = layout.robotScale[station.size as keyof typeof layout.robotScale];
  const rolled = offset(offset(home, yaw, -way.back), yaw + Math.PI / 2, way.side);
  const turn = radians(way.turn);
  return { id: station.id, home, yaw, scale, rolled, turn, ...inFront(rolled, yaw + turn, scale), mouse: home[0] < 0 ? -1 : 1 };
}

export const DESKS: Desk[] = layout.stations.map((station) => deskFrom(station));

/** Where a desk's chair has got to: how far out (0 to 1) and how far turned. */
export interface ChairState {
  back: number;
  turn: number;
}

/** The middle of the seat, where the robot's hips are. */
export const seatOf = (desk: Desk, chair: ChairState): Point =>
  [desk.home[0] + (desk.rolled[0] - desk.home[0]) * chair.back, desk.home[1] + (desk.rolled[1] - desk.home[1]) * chair.back];

/** The chair's axis, round which it turns under whoever sits on it. */
export const axisOf = (desk: Desk, chair: ChairState): Point => offset(seatOf(desk, chair), desk.yaw + chair.turn, -AXIS * desk.scale);

/** The floor a chair stands on, as something to walk round. */
export function chairOn(desk: Desk, chair: ChairState): Taken {
  const [x, z] = axisOf(desk, chair);
  return { x, z, yaw: desk.yaw + chair.turn, side: 0.315 * desk.scale, front: 0.225 * desk.scale, back: -0.345 * desk.scale };
}

/** The floor needed to roll out, get up and step away; the same for coming back. */
export function deskFloor(desk: Desk): Circle[] {
  const [x, z] = axisOf(desk, { back: 1, turn: desk.turn });
  return [{ x, z, r: 0.43 * desk.scale }, { x: desk.stand[0], z: desk.stand[1], r: 0.3 }, { x: desk.approach[0], z: desk.approach[1], r: 0.33 }];
}

/** The same in front of a sofa or armchair; the first is where the feet of a sitter are. */
export const seatFloor = (seat: Seat): Circle[] => [
  { x: seat.stand[0], z: seat.stand[1], r: 0.22 },
  { x: seat.approach[0], z: seat.approach[1], r: 0.33 },
];

/** Both at once, for `p` from under the desk (0) to ready to get up (1). */
const smooth = (p: number) => p * p * (3 - 2 * p);
const step = (p: number, from: number, to: number) => smooth(Math.max(0, Math.min(1, (p - from) / (to - from))));
export const comingOut = (desk: Desk, p: number): ChairState => ({ back: step(p, 0, 0.75), turn: desk.turn * step(p, 0.3, 1) });

export const EMPLOYEE_DESKS = DESKS.filter((d) => d.id !== 'pm' && d.id !== 'ceo');

/** Everyone who sits here is an employee. */
const SCALE = layout.robotScale.employee;

const seat = (id: string, kind: Seat['kind'], at: Point, yaw: number): Seat => ({ id, kind, at, yaw, hips: 0.56, ...inFront(at, yaw, SCALE, 0.42) });

/**
 * A point on the sofa's curve. The cushion's front edge is 0.63 m in front of the spine
 * (see office.py), and the knees of a robot reach 0.21 m: it sits just so far forward
 * that its shins hang free, with the cushions behind its back.
 */
export function sofa(id: string, t: number): Seat {
  const x = 0.46 + 1.3 * t;
  const z = -9.66 + 0.55 * t * t;
  const yaw = Math.atan2(-1.1 * t, 1.3);
  return seat(id, 'sofa', offset([x, z], yaw, 0.445), yaw);
}

/** The same in an armchair, whose edge is 0.41 m in front of its middle. */
const armchair = (id: string, x: number, z: number, degrees: number): Seat => {
  const yaw = radians(degrees);
  return seat(id, 'armchair', offset([x, z], yaw, 0.225), yaw);
};

export const SEATS: Seat[] = [
  sofa('sofa-left', -0.7),
  sofa('sofa-right', -0.08),
  armchair('armchair-left', -1.34, -8.35, 48),
  armchair('armchair-right', 1.47, -6.55, -58),
];

/** At the espresso machine, the free spout a little to the right. */
export const BREW: Stand = { id: 'brew', at: [-2.06, -13.2], yaw: Math.PI };
/** Where the mug stands under the spout. */
export const SPOUT: [number, number, number] = [-2.11, 1.196, -13.66];
export const DRINK: Stand[] = [
  { id: 'drink-near', at: [-1.35, -13.0], yaw: 0.2 },
  { id: 'drink-far', at: [-0.55, -12.35], yaw: -0.5 },
];
/** A few steps inside the door, in plain view. */
export const WAVE: Stand = { id: 'wave', at: [3.5, -11.5], yaw: -0.3 };

export const ENTRANCE = { outside: DOOR_OUT, inside: [5.7, -12.65] as Point, centre: [6.45, -12.65] as Point };
export const PM_DOOR: Point = [0.1, -14.4];
