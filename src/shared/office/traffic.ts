// Who has which piece of floor, and when. A robot asks before it moves: the whole way,
// with its times, is compared with what the others already have. What it gets is its own,
// so nobody ever has to pass through anybody; what does not fit waits or goes round.
import { BODY, findPath, ground, type Circle, type Ground, type Point, type Taken } from './floor';
import { braking, endOfWalk, momentAt, TICK, walkAlong, type Moment, type Route, type Walk } from './walks';

/** Half the room of someone standing or walking: shoulders, a stride and a little air. */
export const ROOM = 0.33;

export interface Claim {
  /** Half the room its body takes on the way. */
  room: number;
  /** Floor held until `until`, for getting up, sitting down, or just standing there. */
  hold: Circle[];
  until: number;
  walk: Walk | null;
  /** Held from the end of the walk on (or from `until`, without one). */
  rest: Circle[];
  /** What it leaves behind from now on: its chair, out on the floor. */
  leaves: Circle[];
}

/** Where a walk ends. */
export interface Goal {
  at: Point;
  face: number;
  /** A last step backwards, onto the spot from where it sits down. */
  back?: Point;
  /** The floor it needs once there. */
  rest: Circle[];
}

export interface Start {
  /** Not before this time. */
  time: number;
  from: Moment;
  /** The walk it is on now, if it is to be changed on the way. */
  walk: Walk | null;
  /** The first step, out of a place where nobody else can stand. */
  first?: Point;
  hold: Circle[];
  leaves: Circle[];
  /** Half the width it needs between things. */
  body: number;
  /** Something it carries that others must keep off, too. */
  load?: number;
}

export const standing = (p: Point): Circle[] => [{ x: p[0], z: p[1], r: 0.29 }];
export const resting = (rest: Circle[]): Claim => ({ room: ROOM, hold: rest, until: Infinity, walk: null, rest, leaves: [] });

const endOf = (c: Claim) => Math.max(c.until === Infinity ? 0 : c.until, c.walk ? endOfWalk(c.walk) : 0);

function held(c: Claim, time: number, into: Circle[]): void {
  into.length = 0;
  if (time < c.until) into.push(...c.hold);
  if (c.walk && time >= c.walk.start && time <= endOfWalk(c.walk)) {
    const m = momentAt(c.walk, time);
    into.push({ x: m.x, z: m.z, r: c.room });
    // at a run the back foot stays further behind than the body has room
    if (m.speed > 1.2) into.push({ x: m.x - Math.sin(m.yaw) * 0.2, z: m.z - Math.cos(m.yaw) * 0.2, r: c.room - 0.04 });
  } else if (time >= c.until || (c.walk && time > endOfWalk(c.walk))) into.push(...c.rest);
  into.push(...c.leaves);
}

const one: Circle[] = [];
const two: Circle[] = [];

/** Where two claims first want the same floor, from `now` on. */
export function clash(a: Claim, b: Claim, now: number): Circle | null {
  // two who already stand closer than that may part, but not come any nearer
  let near = 0;
  const end = Math.max(endOf(a), endOf(b), now) + TICK * 2;
  for (let t = now; t <= end; t += TICK) {
    held(a, t, one);
    held(b, t, two);
    for (const p of one) for (const q of two) {
      const r = p.r + q.r;
      if (Math.abs(p.x - q.x) >= r || Math.abs(p.z - q.z) >= r) continue;
      const gap = Math.hypot(p.x - q.x, p.z - q.z) - r;
      if (gap >= 0) continue;
      if (t === now && gap > -0.12) near = Math.min(near, gap - 0.005);
      if (gap < near) return q;
    }
  }
  return null;
}

const DELAYS = [0, 0.4, 0.9, 1.5, 2.5, 4];

/**
 * A claim for the way from `start` to `goal` that no other claim is in the way of, or
 * null when there is none just now. `fixed` is floor taken by things: chairs.
 */
export function plan(start: Start, goal: Goal, pace: number, now: number, others: readonly Claim[], fixed: readonly Taken[]): Claim | null {
  const still: Taken[] = [...fixed];
  for (const o of others) still.push(...o.rest, ...(o.until === Infinity ? o.hold : []));

  const tries: Moment[][] = [];
  const shape = (on: Ground): Moment[] | null => {
    const { walk } = start;
    const route = (from: Moment): Route | null => {
      const here: Point = [from.x, from.z];
      const way = findPath(start.first ?? here, goal.at, on);
      if (!way) return null;
      const path = start.first ? [here, ...way] : Math.hypot(way[0]![0] - here[0], way[0]![1] - here[1]) > 1e-3 ? [here, ...way] : way;
      return { path, on, pace, face: goal.face, back: goal.back };
    };
    if (walk) {
      const ahead = route(start.from);
      if (!ahead) return null;
      const [p, q] = [ahead.path[0]!, ahead.path[1] ?? goal.at];
      const off = Math.atan2(q[0] - p[0], q[1] - p[1]) - start.from.yaw;
      if (start.from.speed > 0.3 && Math.cos(off) > 0.85) return walkAlong(start.from, ahead);
      const stop = braking(walk, now, 0.3);
      const last = stop[stop.length - 1]!;
      const on2 = route(last);
      return on2 && [...stop.slice(0, -1), ...walkAlong(last, on2)];
    }
    const r = route(start.from);
    return r && walkAlong(start.from, r);
  };

  const attempt = (moments: Moment[], delay: number): Claim | Circle => {
    const begin = start.time + delay;
    const claim: Claim = { room: ROOM + start.body - BODY + (start.load ?? 0), hold: start.hold, until: begin + (start.leaves.length ? 0.3 : 0), walk: { start: begin, moments }, rest: goal.rest, leaves: start.leaves };
    for (const o of others) {
      const hit = clash(claim, o, now);
      if (hit) return hit;
    }
    return claim;
  };

  // straight there; a moment later; round whoever is in the way; or later still
  for (let round = 0; round < 3; round++) {
    const moments = shape(ground(still, start.body));
    if (!moments) break;
    tries.push(moments);
    let hit: Circle | null = null;
    // someone already under way cannot wait in the middle of a step
    for (const delay of start.walk ? [0] : DELAYS.slice(0, 3)) {
      const got = attempt(moments, delay);
      if (!('r' in got)) return got;
      hit ??= got;
    }
    if (hit) still.push({ ...hit, r: hit.r + 0.1 });
  }
  if (!start.walk) {
    for (const moments of tries) for (const delay of DELAYS.slice(3)) {
      const got = attempt(moments, delay);
      if (!('r' in got)) return got;
    }
  }
  return null;
}

/** The same place held only for a while, when nobody is on the way there. */
export function hold(circles: Circle[], until: number, now: number, others: readonly Claim[]): Claim | null {
  const claim: Claim = { room: ROOM, hold: circles, until, walk: null, rest: [], leaves: [] };
  return others.some((o) => clash(claim, o, now)) ? null : claim;
}
