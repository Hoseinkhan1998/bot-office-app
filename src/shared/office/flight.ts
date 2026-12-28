// What passes from one person to another flies through the room as a small card of light. No three.js here: this decides
// what flies, when it starts and along which arc; the scene draws it. Nothing in the engine ever waits for it.
import type { EngineEvent } from '../engine-types';
import { DEFAULT_VIEW, project } from '../camera';
import { DESKS, forward, type Desk } from './spots';
import type { World } from './world';

export const KINDS = ['task', 'report', 'return', 'failed', 'stopped', 'message', 'answer'] as const;
export type Kind = (typeof KINDS)[number];
export interface Passed { kind: Kind; from: string; to: string }
export type Spot = [number, number, number];
/** Four points of a cubic curve. */
export type Arc = [Spot, Spot, Spot, Spot];
export interface Flight extends Passed {
  key: number;
  arc: Arc;
  /** Seconds since it set off. */
  age: number;
  landed: boolean;
  /** Only the glow at both ends. */
  still: boolean;
}

/** One whole flight in seconds, and the time in it at which the card leaves and lands. */
export const LASTS = 1.75;
export const LEAVES = 0.2;
export const LANDS = 1.25;
/** Seconds between the starts of two flights. */
export const APART = 0.55;
/** So many can be on their way at the same time. */
export const MOST = Math.ceil(LASTS / APART);
/** Nobody watched for this many ms: what waited or was on its way is old news. */
const AWAY = 2500;

/** What an event of the engine sends through the room, if anything. */
export function passedBy(event: EngineEvent): Passed | null {
  if (event.seq === null) return null;
  const { from, to, what, status } = event.data as { from?: string; to?: string; what?: string; status?: string };
  if (event.type === 'handover' && from && to) {
    // a report about work that did not get done must not look like a finished one
    const kind = what === 'return' ? 'return' : what !== 'report' ? 'task' : status === 'reported' ? 'report' : status === 'stopped' ? 'stopped' : 'failed';
    return { kind, from, to };
  }
  if (event.type !== 'message' || event.taskId !== null) return null;
  return from === 'ceo' ? { kind: 'message', from, to: to ?? 'pm' } : from && (from === 'pm' || to === 'ceo') ? { kind: 'answer', from, to: 'ceo' } : null;
}

/**
 * The upper part of a desk's screen. The two bosses face the camera over a laptop, so for them it is the side of the
 * desk that the other one sits on; anything else would cross their face.
 */
export function endOf(desk: Desk, other: Desk): Spot {
  const [x, z] = forward(desk.yaw);
  if (desk.id !== 'pm' && desk.id !== 'ceo') return [desk.home[0] + x * 0.62, 1.27, desk.home[1] + z * 0.62];
  const side = other.home[0] < desk.home[0] ? -0.6 : 0.6;
  return [desk.home[0] + x * 0.75 + side, 0.98, desk.home[1] + z * 0.75];
}

export function along([a, b, c, d]: Arc, t: number): Spot {
  const s = 1 - t;
  return [0, 1, 2].map((i) => s * s * s * a[i]! + 3 * s * s * t * b[i]! + 3 * s * t * t * c[i]! + t * t * t * d[i]!) as Spot;
}

/** The glass rooms: their front, their side walls and the beam over the glass. */
const FRONT = -14.4;
const SIDES = [-0.5, 3.08];
export function hitsWall([x, y, z]: Spot): boolean {
  if (z > FRONT + 0.2) return false;
  return y > 3.1 || SIDES.some((side) => Math.abs(x - side) < 0.26);
}

const faces = DESKS.map((desk) => {
  const { u, v } = project(DEFAULT_VIEW, [desk.home[0], 1.17 * desk.scale, desk.home[1]]);
  return { u, v, r: (0.3 * desk.scale * 1450) / -desk.home[1] };
});
const STEPS = 28;

/** How badly an arc covers faces or leaves the picture, seen from where the office is usually looked at. */
export function flaws(arc: Arc): { wall: number; face: number; outside: number; aside: number } {
  const found = { wall: 0, face: 0, outside: 0, aside: 0 };
  for (let i = 0; i <= STEPS; i++) {
    const at = along(arc, i / STEPS);
    if (hitsWall(at)) found.wall++;
    const { u, v } = project(DEFAULT_VIEW, at);
    if (v < -400 || Math.abs(u) > 740) found.outside++;
    // beside the open chat the office is narrower
    if (Math.abs(u) > 610) found.aside++;
    for (const face of faces) found.face += Math.max(0, 1 - Math.hypot(u - face.u, v - face.v) / (face.r + 22));
  }
  return found;
}

const RISES = [0.5, 1, 1.5, 2, 2.6];
const arcs = new Map<string, Arc>();
/** A calm arc between two desks: over the heads, through glass but round walls, and clear of faces where it can. */
export function arcBetween(from: Desk, to: Desk): Arc {
  const key = `${from.id}>${to.id}`;
  let best = arcs.get(key);
  if (best) return best;
  const [a, d] = [endOf(from, to), endOf(to, from)];
  let least = Infinity;
  for (const up of RISES) {
    for (const down of RISES) {
      for (const bow of [0, -1.6, 1.6, 3.2]) {
        for (const lean of [0.12, 0.34]) {
          const point = (t: number, rise: number): Spot => [a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t + rise, a[2] + (d[2] - a[2]) * t + bow];
          const arc: Arc = [a, point(lean, up), point(1 - lean, down), d];
          const { wall, face, outside, aside } = flaws(arc);
          const cost = wall * 100 + outside * 4 + aside * 0.35 + face * 5 + Math.abs(bow) * 0.25 + (Math.abs(up - 1.3) + Math.abs(down - 1.3)) * 0.3;
          if (cost < least) [least, best] = [cost, arc];
        }
      }
    }
  }
  arcs.set(key, best!);
  return best!;
}

export class Flights {
  /** On their way now, the oldest first. */
  readonly active: Flight[] = [];
  /** False while something lies over the office. What passes then is not shown later. */
  private seen = true;
  private readonly waiting: { passed: Passed; at: number }[] = [];
  private count = 0;
  private since = Infinity;
  private last: number | null = null;

  constructor(private readonly world: World, private readonly now: () => number = Date.now) {}

  watch(seen: boolean): void {
    this.seen = seen;
    if (!seen) this.clear();
  }

  /** What is on its way belongs to people who are not here any more. */
  clear(): void {
    this.active.length = this.waiting.length = 0;
    this.since = Infinity;
  }

  send(passed: Passed): void {
    if (this.seen && passed.from !== passed.to) this.waiting.push({ passed, at: this.now() });
  }

  step(dt: number): void {
    const now = this.now();
    if (this.last !== null && now - this.last > AWAY) {
      // the window was hidden: only what passed a moment ago is still news
      this.active.length = 0;
      this.since = Infinity;
      while (this.waiting.length && now - this.waiting[0]!.at > AWAY) this.waiting.shift();
    }
    this.last = now;
    this.since += dt;
    for (const flight of this.active) {
      flight.age += dt;
      if (flight.landed || flight.age < LANDS) continue;
      flight.landed = true;
      if (!flight.still) this.world.receive(flight.to);
    }
    while (this.active.length && this.active[0]!.age >= LASTS) this.active.shift();
    while (this.waiting.length && this.since >= APART && this.active.length < MOST) {
      const { passed } = this.waiting.shift()!;
      const [from, to] = [this.world.actors.get(passed.from), this.world.actors.get(passed.to)];
      if (!from || !to) continue;
      this.active.push({ ...passed, key: ++this.count, arc: arcBetween(from.desk, to.desk), age: 0, landed: false, still: this.world.reduced });
      this.since = 0;
    }
  }
}
