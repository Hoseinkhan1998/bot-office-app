// How a walk goes, worked out from end to end before the first step: where the robot is
// and which way it faces at every moment. Because every walk is known in advance, two
// can be compared before one of them is allowed to begin.
import { CELL, clear, type Ground, type Point } from './floor';

export interface Moment {
  x: number;
  z: number;
  yaw: number;
  speed: number;
}

/** Seconds between two moments of a walk. */
export const TICK = 0.05;

export interface Walk {
  /** World time of the first moment. */
  start: number;
  moments: Moment[];
}

export const endOfWalk = (w: Walk) => w.start + (w.moments.length - 1) * TICK;

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const ease = (p: number) => p * p * (3 - 2 * p);
const between = (a: Point, b: Point, p: number): Point => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p];
const far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Where the robot is at this time; before and after, the first and last moment. */
export function momentAt(w: Walk, time: number): Moment {
  const p = Math.max(0, Math.min(w.moments.length - 1, (time - w.start) / TICK));
  const i = Math.min(w.moments.length - 2, Math.floor(p));
  if (i < 0) return w.moments[0]!;
  const a = w.moments[i]!;
  const b = w.moments[i + 1]!;
  const k = p - i;
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + wrap(b.yaw - a.yaw) * k, speed: a.speed + (b.speed - a.speed) * k };
}

/** Corners rounded off where the ground allows it. */
function rounded(path: Point[], on: Ground): Point[] {
  let points = path;
  for (let round = 0; round < 3; round++) {
    const next: Point[] = [points[0]!];
    for (let i = 1; i < points.length - 1; i++) {
      const p = points[i]!;
      const before = points[i - 1]!;
      const after = points[i + 1]!;
      const cut = (q: Point) => between(p, q, Math.min(0.3, (0.45 / 2 ** round) / Math.max(far(p, q), 1e-6)));
      const a = cut(before);
      const b = cut(after);
      if (clear(a, b, on)) next.push(a, b);
      else next.push(p);
    }
    next.push(points[points.length - 1]!);
    points = next;
  }
  return points;
}

export interface Route {
  path: Point[];
  on: Ground;
  /** Top speed, metres per second. */
  pace: number;
  /** Which way to face at the end. */
  face: number;
  /** Then a step backwards onto this spot, to sit down. */
  back?: Point;
}

/** The moments of a walk that begins at `from`. */
export function walkAlong(from: Moment, route: Route): Moment[] {
  const { path } = route;
  // where the way doubles back it stops and turns, rather than run round a pin
  for (let i = 1; i < path.length - 1; i++) {
    const [a, b, c] = [path[i - 1]!, path[i]!, path[i + 1]!];
    const bend = Math.abs(wrap(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1])));
    if (bend < (i === 1 && far(a, b) < 0.6 ? 0.9 : 1.9)) continue;
    const first = leg(from, { ...route, path: path.slice(0, i + 1), face: Math.atan2(c[0] - b[0], c[1] - b[1]), back: undefined });
    return [...first.slice(0, -1), ...walkAlong(first[first.length - 1]!, { ...route, path: path.slice(i) })];
  }
  return leg(from, route);
}

function leg(from: Moment, route: Route): Moment[] {
  const { pace, face, back, on } = route;
  const brisk = pace > 2;
  const line = rounded(route.path, on);
  // evenly spaced points on it
  const STEP = CELL / 2;
  const dots: Point[] = [line[0]!];
  let rest = STEP;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const length = far(a, b);
    let at = rest;
    for (; at <= length; at += STEP) dots.push(between(a, b, at / length));
    rest = at - length;
  }
  const end = line[line.length - 1]!;
  if (far(dots[dots.length - 1]!, end) > 1e-3) dots.push(end);

  const moments: Moment[] = [{ ...from }];
  let yaw = from.yaw;
  const turnTo = (to: number, rate: number, x: number, z: number) => {
    const begin = yaw;
    const by = wrap(to - begin);
    if (Math.abs(by) < 0.02) return;
    const n = Math.max(2, Math.ceil((Math.abs(by) * 1.4) / rate / TICK) + 1);
    for (let k = 1; k <= n; k++) moments.push({ x, z, yaw: begin + by * ease(k / n), speed: 0 });
    yaw = to;
  };

  const count = dots.length;
  if (count > 1) {
    const heading = (i: number) => {
      const a = dots[Math.max(0, i - 2)]!;
      const b = dots[Math.min(count - 1, i + 3)]!;
      return Math.atan2(b[0] - a[0], b[1] - a[1]);
    };
    const way = heading(0);
    const swing = Math.abs(wrap(way - yaw));
    if (swing > 0.6) turnTo(way, brisk ? 3.3 : 2.5, from.x, from.z);
    // slower in bends, and never faster than it can speed up or brake
    const limit = dots.map((_, i) => {
      const bend = Math.abs(wrap(heading(Math.min(count - 1, i + 3)) - heading(Math.max(0, i - 3)))) / (6 * STEP);
      return Math.min(pace, Math.max(brisk ? 0.4 : 0.2, (brisk ? 2.8 : 2.2) / Math.max(bend, 0.01)));
    });
    const gain = brisk ? 6 : 2.4;
    const brake = brisk ? 5 : 2;
    limit[0] = Math.min(limit[0]!, swing > 0.6 ? 0.12 : Math.max(0.12, from.speed));
    limit[count - 1] = 0.12;
    for (let i = 1; i < count; i++) limit[i] = Math.min(limit[i]!, Math.sqrt(limit[i - 1]! ** 2 + 2 * gain * STEP));
    for (let i = count - 2; i >= 0; i--) limit[i] = Math.min(limit[i]!, Math.sqrt(limit[i + 1]! ** 2 + 2 * brake * STEP));
    let at = 0;
    const most = (count - 1) * STEP;
    while (at < most - 1e-3) {
      const i = Math.min(count - 1, Math.floor(at / STEP));
      const speed = Math.max(0.12, limit[i]!);
      at = Math.min(most, at + speed * TICK);
      const k = Math.min(count - 2, Math.floor(at / STEP));
      const p = between(dots[k]!, dots[k + 1]!, Math.min(1, at / STEP - k));
      const by = wrap(heading(k) - yaw);
      yaw += Math.max(-9 * TICK, Math.min(9 * TICK, by * 0.6));
      moments.push({ x: p[0], z: p[1], yaw, speed });
    }
    moments.push({ x: end[0], z: end[1], yaw, speed: 0 });
  }
  turnTo(face, brisk ? 3.3 : 2.5, end[0], end[1]);
  if (back) {
    const n = Math.max(3, Math.round((far(end, back) * (brisk ? 1 : 1.7)) / TICK));
    for (let k = 1; k <= n; k++) {
      const p = between(end, back, ease(k / n));
      moments.push({ x: p[0], z: p[1], yaw, speed: far(end, back) / (n * TICK) });
    }
  }
  const last = moments[moments.length - 1]!;
  moments[moments.length - 1] = { ...last, speed: 0 };
  return moments;
}

/** Coming to a stand on the way it was going: the rest of a walk, run ever slower. */
export function braking(walk: Walk, time: number, seconds: number): Moment[] {
  const n = Math.max(1, Math.round(seconds / TICK));
  const moments: Moment[] = [];
  let at = time;
  for (let k = 0; k <= n; k++) {
    const rate = 1 - k / n;
    const m = momentAt(walk, at);
    moments.push({ ...m, speed: m.speed * rate });
    at += rate * TICK;
  }
  return moments;
}
