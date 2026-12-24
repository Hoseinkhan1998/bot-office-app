// What every robot is doing and where, advanced in small time steps. No three.js:
// the scene only draws what this says, and tests can run half an hour of it in seconds.
//
// Each robot runs one script, a generator that yields once per step and receives the
// step's length. Work never waits for the script: `activity` is taken over at once,
// and the script only decides how the robot gets back to its desk.
import { findPath, isFree, nearestFree, type Circle, type Point } from './floor';
import { between, pick, random, type Random } from './random';
import { BREW, DESKS, DRINK, EMPLOYEE_DESKS, ENTRANCE, PM_DOOR, SEATS, VISIT, WAVE, towards, type Desk, type Seat } from './spots';
import type { Activity, Look, OfficeSource, RobotRecord, Role } from './types';

export type Gesture =
  | 'rest' | 'work' | 'reach' | 'hold' | 'sip' | 'phone' | 'stretch' | 'doze' | 'wave'
  | 'lean' | 'chat' | 'nod' | 'laugh' | 'look' | 'pack' | 'carry' | 'spin';

export type Scene = 'desk' | 'coffee' | 'sofa' | 'phone' | 'together' | 'stretch' | 'spin' | 'doze' | 'arrive' | 'leave' | 'handover';

/** 'gone' once it has walked out; 'queued' until the door and a desk are free. */
export type Where = 'queued' | 'desk' | 'seat' | 'floor' | 'gone';

export const SIT_HIPS = 0.56;

export interface Actor {
  id: string;
  role: Role;
  look: Look;
  desk: Desk;
  activity: Activity;
  x: number;
  z: number;
  yaw: number;
  /** 0 standing, 1 sitting. */
  sit: number;
  /** Hip height when sitting, in model units. */
  hips: number;
  /** Metres per second right now. */
  speed: number;
  where: Where;
  seat: Seat | null;
  gesture: Gesture;
  /** World time at which the gesture began. */
  since: number;
  mug: 'desk' | 'hand' | 'spout';
  holding: 'phone' | 'box' | 'folder' | null;
  /** What `reach` reaches for. */
  reach: 'desk' | 'spout';
  lookAt: Point | null;
  scene: Scene;
  last: Scene | null;
  away: boolean;
  arriving: boolean;
  leaving: boolean;
  /** Opacity, used when motion is reduced. */
  fade: number;
  invite: { seat: Seat; host: string } | null;
  chat: string | null;
  /** A scene asked for by a test or a tool; played as soon as the robot is free. */
  asked: Scene | null;
  /** Someone needs the place it stands on to get up or sit down. */
  nudged: boolean;
}

export interface DeskState {
  owner: string | null;
  /** 0 cleared away, 1 all personal things out. */
  items: number;
  screen: boolean;
  chair: { back: number; turn: number };
}

type Script = Generator<void, void, number>;

const SPEED = { stroll: 1.05, brisk: 3.2, visit: 1.25, errand: 1.7 };
/** Closest two robots' centres come when one of them is walking. */
export const APART = 0.5;
const MAX_AWAY = 3;
/** More folders than this at once would be a crowd; the rest pass without a walk. */
const MAX_CARRIERS = 2;
/** Seconds after which a hand-over is old news and nobody gets up for it any more. */
const FRESH = 9;

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const ease = (p: number) => p * p * (3 - 2 * p);
const lerp = (a: Point, b: Point, p: number): Point => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p];
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export class World {
  time = 0;
  readonly actors = new Map<string, Actor>();
  readonly desks = new Map<string, DeskState>();
  readonly doors = { entrance: 0, pm: 0, ceo: 0 };
  /** Spot id to the robot that has claimed it. */
  readonly reserved = new Map<string, string>();
  /** True while coffee is pouring. */
  pouring = false;
  /** Times a robot had to brush past another because no way round was found. */
  squeezes = 0;
  reduced: boolean;
  /** Nobody starts something new for fun, because the user looks at something else. */
  calm = false;
  private readonly errands = new Map<string, { to: string; at: number }>();
  private rnd: Random;
  private scripts = new Map<string, Script>();
  private listeners = new Set<() => void>();

  constructor(private source: OfficeSource, { seed = 1, reduced = false } = {}) {
    this.rnd = random(seed);
    this.reduced = reduced;
    for (const desk of DESKS) this.desks.set(desk.id, { owner: null, items: 0, screen: false, chair: { back: 0, turn: 0 } });
    for (const record of source.list()) this.enter(record, true);
  }

  /** Called when a robot is added or removed, so the scene can follow. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get away(): number {
    let n = 0;
    for (const a of this.actors.values()) if (a.away && a.role !== 'pm') n++;
    return n;
  }

  /** Plays a scene now rather than when chance would. For tests and recordings. */
  request(id: string, scene: Scene): void {
    const actor = this.actors.get(id);
    if (actor) actor.asked = scene;
  }

  /**
   * Something went from one person to another. Whoever gave it brings a folder, once free to go;
   * the work it belongs to has long begun. False when the walk is skipped.
   */
  deliver(from: string, to: string): boolean {
    const [a, b] = [this.actors.get(from), this.actors.get(to)];
    if (this.reduced || !a || !b || a === b || a.role === 'ceo' || [a, b].some((one) => one.arriving || one.leaving)) return false;
    const walking = [...this.actors.values()].filter((one) => one.holding === 'folder').length;
    if (this.errands.has(from) || a.scene === 'handover' || walking + this.errands.size >= MAX_CARRIERS) return false;
    this.errands.set(from, { to, at: this.time });
    return true;
  }

  step(dt: number): void {
    this.time += dt;
    this.reconcile();
    for (const [id, { at }] of this.errands) if (this.time - at > FRESH) this.errands.delete(id);
    for (const [id, script] of this.scripts) {
      const actor = this.actors.get(id)!;
      if (script.next(dt).done) {
        if (actor.where === 'gone') this.remove(actor);
        else this.scripts.set(id, this.life(actor));
      }
    }
    this.moveDoors(dt);
  }

  // ------------------------------------------------------------ membership

  private reconcile(): void {
    const records = this.source.list();
    const wanted = new Set<string>();
    for (const record of records) {
      wanted.add(record.id);
      const actor = this.actors.get(record.id);
      if (!actor) this.enter(record, false);
      else {
        actor.activity = record.activity;
        // an edited employee gets the new look at once
        if (actor.look !== record.look || actor.role !== record.role) {
          actor.look = record.look;
          actor.role = record.role;
          for (const listener of this.listeners) listener();
        }
      }
    }
    for (const actor of this.actors.values()) {
      if (wanted.has(actor.id) || actor.leaving) continue;
      actor.leaving = true;
      actor.activity = 'idle';
      if (actor.where === 'queued') this.remove(actor);
    }
  }

  private enter(record: RobotRecord, seated: boolean): void {
    const boss = record.role === 'pm' || record.role === 'ceo';
    const free = (d: Desk) => this.desks.get(d.id)!.owner === null;
    const desk = boss
      ? DESKS.find((d) => d.id === record.role)!
      : (EMPLOYEE_DESKS.find((d) => d.id === record.desk && free(d)) ?? EMPLOYEE_DESKS.find(free));
    // Every desk is still taken, by someone on the way out: wait for it.
    if (!desk) return;
    const state = this.desks.get(desk.id)!;
    state.owner = record.id;
    state.chair = { back: 0, turn: 0 };
    const actor: Actor = {
      id: record.id,
      role: record.role,
      look: record.look,
      desk,
      activity: record.activity,
      x: desk.home[0],
      z: desk.home[1],
      yaw: desk.yaw,
      sit: 1,
      hips: SIT_HIPS,
      speed: 0,
      where: 'desk',
      seat: null,
      gesture: 'rest',
      since: this.time,
      mug: 'desk',
      holding: null,
      reach: 'desk',
      lookAt: null,
      scene: 'desk',
      last: null,
      away: false,
      arriving: false,
      leaving: false,
      fade: 1,
      invite: null,
      chat: null,
      asked: null,
      nudged: false,
    };
    if (seated) {
      state.items = 1;
      state.screen = true;
    } else {
      state.items = 0;
      state.screen = false;
      actor.arriving = true;
      if (!this.reduced) {
        actor.where = 'queued';
        actor.sit = 0;
        [actor.x, actor.z] = ENTRANCE.outside;
        actor.yaw = -Math.PI / 2;
      } else actor.fade = 0;
    }
    this.actors.set(actor.id, actor);
    this.scripts.set(actor.id, this.life(actor));
    for (const listener of this.listeners) listener();
  }

  private remove(actor: Actor): void {
    this.errands.delete(actor.id);
    this.releaseAll(actor);
    const state = this.desks.get(actor.desk.id)!;
    if (state.owner === actor.id) {
      state.owner = null;
      state.items = 0;
      state.screen = false;
    }
    this.actors.delete(actor.id);
    this.scripts.delete(actor.id);
    for (const listener of this.listeners) listener();
  }

  // ------------------------------------------------------------- the script

  private *life(a: Actor): Script {
    if (a.arriving) yield* this.arrive(a);
    let rest = between(this.rnd, 2, 22);
    for (;;) {
      if (a.leaving) {
        yield* this.leave(a);
        return;
      }
      if (this.maySetOff(a)) {
        yield* this.handOver(a);
        continue;
      }
      if (a.activity !== 'idle') {
        yield* this.goHome(a);
        this.pose(a, 'work');
        while (this.interrupted(a) && !a.leaving && !this.maySetOff(a)) yield;
        this.pose(a, 'rest');
        rest = between(this.rnd, 6, 18);
        continue;
      }
      if (a.invite) {
        yield* this.join(a);
        rest = between(this.rnd, 10, 30);
        continue;
      }
      a.scene = 'desk';
      if (a.where !== 'desk') yield* this.goHome(a);
      this.pose(a, 'rest');
      const dt: number = yield;
      rest -= dt;
      if ((rest > 0 && !a.asked) || this.reduced || (this.calm && !a.asked)) continue;
      yield* this.idleScene(a);
      rest = between(this.rnd, 8, 28);
    }
  }

  private interrupted(a: Actor): boolean {
    // finished work does not call anyone back from bringing it to a colleague
    return a.leaving || (a.activity !== 'idle' && !(a.scene === 'handover' && a.activity === 'done'));
  }

  private maySetOff(a: Actor): boolean {
    const errand = this.errands.get(a.id);
    return errand !== undefined && a.where === 'desk' && !a.invite && ['idle', 'done'].includes(a.activity);
  }

  private *handOver(a: Actor): Script {
    const { to } = this.errands.get(a.id)!;
    this.errands.delete(a.id);
    const b = this.actors.get(to);
    const spot = b && `visit-${b.desk.id}`;
    if (!b || !spot || !this.claim(a, spot)) return;
    a.scene = 'handover';
    a.away = true;
    a.holding = 'folder';
    this.pose(a, 'carry');
    yield* this.getUp(a);
    if (!this.interrupted(a)) yield* this.walk(a, VISIT.get(b.desk.id)!, true);
    if (!this.interrupted(a)) {
      yield* this.turn(a, towards([a.x, a.z], b.desk.home));
      yield* this.wait(a, 0.5, true);
      a.holding = null;
      yield* this.play(a, 'nod', 0.9);
    }
    a.holding = null;
    this.free(a, spot);
    yield* this.goHome(a);
    a.scene = 'desk';
  }

  private *idleScene(a: Actor): Script {
    if (a.role === 'ceo') {
      this.pose(a, 'look');
      yield* this.wait(a, between(this.rnd, 2, 4), true);
      return;
    }
    const roomAway = a.role === 'pm' || this.away < MAX_AWAY;
    const choices: Scene[] = [];
    if (roomAway && !this.reserved.has('brew')) choices.push('coffee', 'coffee');
    if (a.role === 'pm') choices.push('stretch');
    else {
      if (roomAway && SEATS.some((s) => !this.reserved.has(s.id))) choices.push('sofa', 'sofa');
      if (this.away <= MAX_AWAY - 2 && this.partnerFor(a) && !this.reserved.has('sofa-left') && !this.reserved.has('sofa-right')) {
        choices.push('together', 'together');
      }
      choices.push('phone', 'stretch', 'spin', 'doze');
    }
    const fresh = choices.filter((c) => c !== a.last);
    const asked = a.asked;
    a.asked = null;
    if (!fresh.length && !asked) return;
    const scene = asked ?? pick(this.rnd, fresh);
    a.scene = a.last = scene;
    if (scene === 'coffee') yield* this.coffee(a);
    else if (scene === 'sofa') yield* this.sofa(a);
    else if (scene === 'together') yield* this.together(a);
    else if (scene === 'phone') yield* this.phone(a, between(this.rnd, 8, 15));
    else if (scene === 'stretch') yield* this.play(a, 'stretch', 4);
    else if (scene === 'doze') yield* this.play(a, 'doze', between(this.rnd, 10, 18));
    else yield* this.spin(a);
  }

  // ------------------------------------------------------------ small parts

  private pose(a: Actor, gesture: Gesture): void {
    if (a.gesture === gesture) return;
    a.gesture = gesture;
    a.since = this.time;
  }

  private *wait(a: Actor, seconds: number, breakable = false): Script {
    for (let t = 0; t < seconds; ) {
      if (breakable && this.interrupted(a)) return;
      t += yield;
    }
  }

  private *play(a: Actor, gesture: Gesture, seconds: number): Script {
    this.pose(a, gesture);
    yield* this.wait(a, seconds, true);
    this.pose(a, 'rest');
  }

  private *tween(seconds: number, apply: (p: number) => void): Script {
    for (let t = 0; t < seconds; ) {
      t += yield;
      apply(ease(Math.min(1, t / seconds)));
    }
  }

  private *turn(a: Actor, yaw: number): Script {
    const start = a.yaw;
    const by = wrap(yaw - start);
    if (Math.abs(by) < 0.02) return;
    yield* this.tween(Math.min(0.35, Math.abs(by) / 7), (p) => (a.yaw = start + by * p));
  }

  private claim(a: Actor, spot: string): boolean {
    const by = this.reserved.get(spot);
    if (by && by !== a.id) return false;
    this.reserved.set(spot, a.id);
    return true;
  }

  private free(a: Actor, spot: string): void {
    if (this.reserved.get(spot) === a.id) this.reserved.delete(spot);
  }

  private releaseAll(a: Actor): void {
    for (const [spot, by] of this.reserved) if (by === a.id) this.reserved.delete(spot);
  }

  // --------------------------------------------------------------- walking

  /** Robots and empty chairs, as things to walk round. */
  private obstacles(a: Actor): Circle[] {
    const circles: Circle[] = [];
    for (const other of this.actors.values()) {
      if (other !== a && other.where !== 'queued' && other.where !== 'seat') circles.push({ x: other.x, z: other.z, r: APART + 0.04 });
    }
    for (const desk of DESKS) {
      const state = this.desks.get(desk.id)!;
      const owner = state.owner ? this.actors.get(state.owner) : null;
      if (desk === a.desk || owner?.where === 'desk') continue;
      const [x, z] = lerp(desk.home, desk.rolled, state.chair.back);
      circles.push({ x, z, r: 0.42 });
    }
    return circles;
  }

  private blocker(a: Actor, x: number, z: number): Actor | null {
    for (const other of this.actors.values()) {
      if (other === a || other.where === 'queued') continue;
      const next = Math.hypot(other.x - x, other.z - z);
      if (next < APART && next < Math.hypot(other.x - a.x, other.z - a.z)) return other;
    }
    return null;
  }

  /** A door must be open before anyone walks through it. */
  private shut(a: Actor, x: number, z: number): boolean {
    const entering = Math.abs(x - ENTRANCE.centre[0]) < 0.4 && Math.abs(z - ENTRANCE.centre[1]) < 0.8;
    const pm = Math.abs(z - PM_DOOR[1]) < 0.35 && Math.abs(x - PM_DOOR[0]) < 0.8;
    return (entering && this.doors.entrance < 0.85 && Math.abs(x - 6.45) < Math.abs(a.x - 6.45)) ||
      (pm && this.doors.pm < 0.85 && Math.abs(z - PM_DOOR[1]) < Math.abs(a.z - PM_DOOR[1]));
  }

  private pace(a: Actor): number {
    if (a.leaving || a.arriving) return SPEED.visit;
    if (a.scene === 'handover' && !this.interrupted(a)) return SPEED.errand;
    return a.activity !== 'idle' ? SPEED.brisk : SPEED.stroll;
  }

  /** One step toward `to`; false when someone or a door is in the way. */
  private advance(a: Actor, to: Point, dt: number, last: boolean, through = false): boolean {
    const dx = to[0] - a.x;
    const dz = to[1] - a.z;
    const left = Math.hypot(dx, dz);
    if (left < 1e-4) return true;
    const off = wrap(Math.atan2(dx, dz) - a.yaw);
    a.yaw += Math.max(-10 * dt, Math.min(10 * dt, off));
    let want = this.pace(a);
    if (last) want = Math.min(want, want > 2 ? 0.9 + left * 6 : 0.35 + left * 3.5);
    // turn on the spot before setting off
    if (Math.abs(off) > 1.3) want = 0;
    a.speed += Math.max(-9 * dt, Math.min(5 * dt, want - a.speed));
    const move = Math.min(left, Math.max(0, a.speed) * dt);
    let x = a.x + (dx / left) * move;
    let z = a.z + (dz / left) * move;
    if (this.shut(a, x, z)) {
      a.speed = 0;
      return false;
    }
    let clear = true;
    if (!through && this.blocker(a, x, z)) {
      clear = false;
      // slip past on whichever side is open; both keep to their own right first
      for (const turn of [-0.8, -1.45, 0.8, 1.45]) {
        const angle = Math.atan2(dx, dz) + turn;
        const sx = a.x + Math.sin(angle) * move;
        const sz = a.z + Math.cos(angle) * move;
        if (!isFree(sx, sz) || !isFree(a.x + Math.sin(angle) * 0.15, a.z + Math.cos(angle) * 0.15) || this.blocker(a, sx, sz)) continue;
        x = sx;
        z = sz;
        clear = true;
        break;
      }
    }
    if (!clear) {
      a.speed = 0;
      return false;
    }
    a.x = x;
    a.z = z;
    return true;
  }

  /**
   * Walks to `goal` round furniture and other robots. With `breakable`, stops
   * where it is as soon as there is something better to do.
   */
  private *walk(a: Actor, goal: Point, breakable = false): Script {
    a.where = 'floor';
    let path = findPath([a.x, a.z], goal, this.obstacles(a)) ?? findPath([a.x, a.z], goal) ?? [goal];
    let next = 1;
    let held = 0;
    let replanned = 0;
    // two robots can dance round each other for ever, always moving and never nearer
    let nearest = distance([a.x, a.z], goal);
    let since = 0;
    let waited = 0;
    // for a moment after a jam that nothing else solves, others can be brushed past
    let squeeze = 0;
    const brushPast = () => {
      this.squeezes++;
      squeeze = 1.5;
      path = findPath([a.x, a.z], goal) ?? [goal];
      next = 1;
    };
    for (;;) {
      if (breakable && this.interrupted(a)) break;
      const target = path[next] ?? goal;
      if (distance([a.x, a.z], target) < 0.03) {
        if (next >= path.length - 1) break;
        next++;
        continue;
      }
      const dt: number = yield;
      const left = distance([a.x, a.z], goal);
      if (left < nearest - 0.25) [nearest, since, waited] = [left, 0, 0];
      else {
        since += dt;
        waited += dt;
      }
      // no nearer for a while: step right out of the other's way and think again
      if (waited > 3 + this.rank(a) * 0.7) {
        waited = 0;
        const aside = this.aside(a);
        if (aside) {
          yield* this.glide(a, aside);
          yield* this.wait(a, 0.8);
          path = findPath([a.x, a.z], goal, this.obstacles(a)) ?? findPath([a.x, a.z], goal) ?? [goal];
          next = 1;
          continue;
        }
      }
      squeeze -= dt;
      if (a.nudged) {
        a.nudged = false;
        const aside = this.aside(a);
        if (aside) {
          yield* this.glide(a, aside);
          yield* this.wait(a, 0.6);
          path = findPath([a.x, a.z], goal, this.obstacles(a)) ?? findPath([a.x, a.z], goal) ?? path;
          next = Math.min(1, path.length - 1);
          continue;
        }
      }
      // Stepping round someone leaves the path, and from there the straight line to
      // its next corner may cut through furniture.
      {
        const to = path[next] ?? goal;
        const far = distance([a.x, a.z], to);
        // a brisk walker covers 16 cm in a slow frame, so look further than that
        const clear = [0.08, 0.16, 0.24, 0.32].every((d) => d >= far || isFree(...lerp([a.x, a.z], to, d / far)));
        if (isFree(a.x, a.z) && !clear) {
          const round = findPath([a.x, a.z], goal, this.obstacles(a)) ?? findPath([a.x, a.z], goal);
          if (round && round.length > 1) {
            path = round;
            next = 1;
          }
        }
      }
      if (since > 14) {
        since = 0;
        held = 0;
        brushPast();
        continue;
      }
      if (this.advance(a, path[next] ?? goal, dt, next >= path.length - 1, squeeze > 0)) {
        held = Math.max(0, held - dt);
        continue;
      }
      held += dt;
      replanned += dt;
      if (replanned > 0.4) {
        replanned = 0;
        const round = findPath([a.x, a.z], goal, this.obstacles(a));
        if (round) {
          path = round;
          next = 1;
        }
      }
      // Two robots face to face: the one later in the list gives way.
      if (held > 1.2 + this.rank(a) * 0.35) {
        const aside = this.aside(a);
        if (aside) {
          yield* this.glide(a, aside);
          path = findPath([a.x, a.z], goal, this.obstacles(a)) ?? findPath([a.x, a.z], goal) ?? [goal];
          next = 1;
          held = 0.6;
        }
      }
      if (held > 7) {
        held = 0;
        brushPast();
      }
    }
    a.speed = 0;
  }

  private rank(a: Actor): number {
    let n = 0;
    for (const other of this.actors.values()) {
      if (other === a) break;
      n++;
    }
    return n;
  }

  private aside(a: Actor): Point | null {
    const start = this.rnd() * Math.PI * 2;
    for (let i = 0; i < 12; i++) {
      const angle = start + (i / 12) * Math.PI * 2;
      const p: Point = [a.x + Math.cos(angle) * 0.6, a.z + Math.sin(angle) * 0.6];
      const half = lerp([a.x, a.z], p, 0.5);
      const clear = [0.25, 0.5, 0.75, 1].every((k) => isFree(...lerp([a.x, a.z], p, k)));
      if (clear && !this.blocker(a, ...half) && !this.blocker(a, ...p)) return p;
    }
    return null;
  }

  /** A short straight walk, for the last step to a seat or out of someone's way. */
  private *glide(a: Actor, to: Point, through = false): Script {
    a.where = 'floor';
    let held = 0;
    while (distance([a.x, a.z], to) > 0.03) {
      const dt: number = yield;
      if (through || held > 4) {
        if (!through) {
          this.squeezes++;
          through = true;
        }
        const left = distance([a.x, a.z], to);
        [a.x, a.z] = lerp([a.x, a.z], to, Math.min(1, (0.9 * dt) / left));
        a.speed = 0.9;
      } else if (!this.advance(a, to, dt, true)) held += dt;
    }
    a.speed = 0;
  }

  // ------------------------------------------------------- sitting and rising

  private placeInChair(a: Actor): void {
    const state = this.desks.get(a.desk.id)!;
    [a.x, a.z] = lerp(a.desk.home, a.desk.rolled, state.chair.back);
    a.yaw = a.desk.yaw + state.chair.turn;
  }

  /**
   * Like `tween`, for a move that carries a sitting robot: it holds while someone
   * is passing through the place it is about to take, but not for ever.
   */
  private *shift(a: Actor, seconds: number, at: (p: number) => Point, apply: (p: number) => void): Script {
    for (let t = 0, held = 0; t < seconds; ) {
      const dt: number = yield;
      const p = ease(Math.min(1, (t + dt) / seconds));
      const inTheWay = held < 6 ? this.blocker(a, ...at(p)) : null;
      if (inTheWay) {
        held += dt;
        if (held > 0.7) inTheWay.nudged = true;
        continue;
      }
      t += dt;
      apply(p);
    }
  }

  private *chairTo(a: Actor, back: number, turn: number, seconds: number, occupied: boolean): Script {
    const chair = this.desks.get(a.desk.id)!.chair;
    const from = { ...chair };
    const by = wrap(turn - from.turn);
    if (Math.abs(back - from.back) < 0.01 && Math.abs(by) < 0.01) return;
    const apply = (p: number) => {
      chair.back = from.back + (back - from.back) * p;
      chair.turn = from.turn + by * p;
      if (occupied) this.placeInChair(a);
    };
    if (occupied) yield* this.shift(a, seconds, (p) => lerp(a.desk.home, a.desk.rolled, from.back + (back - from.back) * p), apply);
    else yield* this.tween(seconds, apply);
  }

  private exitTurn(desk: Desk): number {
    return wrap(towards(desk.rolled, desk.approach) - desk.yaw);
  }

  private *getUp(a: Actor): Script {
    const turn = this.exitTurn(a.desk);
    yield* this.chairTo(a, 1, 0, 0.3, true);
    yield* this.chairTo(a, 1, turn, 0.25, true);
    yield* this.tween(0.35, (p) => (a.sit = 1 - p));
    yield* this.glide(a, a.desk.approach);
  }

  private *sitDown(a: Actor): Script {
    const turn = this.exitTurn(a.desk);
    const brisk = this.pace(a) > 2;
    yield* this.walk(a, a.desk.approach);
    yield* this.chairTo(a, 1, turn, brisk ? 0.1 : 0.35, false);
    yield* this.glide(a, a.desk.rolled);
    yield* this.turn(a, a.desk.yaw + turn);
    a.hips = SIT_HIPS;
    yield* this.tween(brisk ? 0.2 : 0.4, (p) => (a.sit = p));
    a.where = 'desk';
    this.placeInChair(a);
    yield* this.chairTo(a, 1, 0, brisk ? 0.12 : 0.3, true);
    yield* this.chairTo(a, 0, 0, brisk ? 0.18 : 0.35, true);
  }

  private *sitOn(a: Actor, seat: Seat, breakable = true): Script {
    yield* this.walk(a, seat.approach, breakable);
    if (breakable && this.interrupted(a)) return;
    yield* this.turn(a, seat.yaw);
    a.hips = seat.hips;
    a.seat = seat;
    a.where = 'seat';
    yield* this.shift(a, 0.55, (p) => lerp(seat.approach, seat.at, p), (p) => {
      a.sit = p;
      [a.x, a.z] = lerp(seat.approach, seat.at, p);
    });
  }

  private *rise(a: Actor): Script {
    const seat = a.seat;
    if (!seat) return;
    this.pose(a, a.mug === 'hand' ? 'hold' : 'rest');
    yield* this.shift(a, 0.4, (p) => lerp(seat.at, seat.approach, p), (p) => {
      a.sit = 1 - p;
      [a.x, a.z] = lerp(seat.at, seat.approach, p);
    });
    a.seat = null;
    a.where = 'floor';
    this.free(a, seat.id);
  }

  /** From wherever it is: put the phone away, get to the desk, sit, set the mug down. */
  private *goHome(a: Actor): Script {
    a.chat = null;
    a.lookAt = null;
    if (a.holding === 'phone') {
      yield* this.wait(a, 0.2);
      a.holding = null;
    }
    if (a.mug === 'spout') {
      // the machine stops and the mug comes with us
      yield* this.takeMug(a, 'spout');
    }
    if (a.where !== 'desk') {
      this.pose(a, a.mug === 'hand' ? 'hold' : 'rest');
      if (a.where === 'seat') yield* this.rise(a);
      yield* this.sitDown(a);
    } else {
      const chair = this.desks.get(a.desk.id)!.chair;
      if (chair.back > 0.01 || Math.abs(chair.turn) > 0.01) {
        yield* this.chairTo(a, chair.back, 0, 0.2, true);
        yield* this.chairTo(a, 0, 0, 0.2, true);
      }
    }
    for (const seat of SEATS) this.free(a, seat.id);
    for (const spot of ['brew', ...DRINK.map((d) => d.id)]) this.free(a, spot);
    if (a.mug === 'hand') yield* this.putMug(a, 'desk');
    a.away = false;
    this.pose(a, 'rest');
  }

  private *takeMug(a: Actor, from: 'desk' | 'spout'): Script {
    a.reach = from;
    this.pose(a, 'reach');
    yield* this.wait(a, 0.45);
    a.mug = 'hand';
    this.pouring = from === 'spout' ? false : this.pouring;
    this.pose(a, 'hold');
    yield* this.wait(a, 0.2);
  }

  private *putMug(a: Actor, to: 'desk' | 'spout'): Script {
    a.reach = to;
    this.pose(a, 'reach');
    const hurry = a.activity !== 'idle';
    yield* this.wait(a, hurry ? 0.3 : 0.5);
    a.mug = to;
    this.pose(a, 'rest');
    yield* this.wait(a, hurry ? 0.05 : 0.15);
  }

  private *sips(a: Actor, seconds: number, idle: Gesture): Script {
    for (let t = 0; t < seconds && !this.interrupted(a); ) {
      const calm = between(this.rnd, 1.8, 3.6);
      this.pose(a, idle);
      yield* this.wait(a, calm, true);
      if (this.interrupted(a)) return;
      this.pose(a, 'sip');
      yield* this.wait(a, 1.4);
      t += calm + 1.4;
    }
  }

  // ----------------------------------------------------------------- scenes

  private *coffee(a: Actor): Script {
    if (!this.claim(a, 'brew')) return;
    a.away = true;
    // the drink is decided now, so the seat or spot is ours before we set off
    const seats = SEATS.filter((s) => !this.reserved.has(s.id));
    const stands = DRINK.filter((d) => !this.reserved.has(d.id));
    const lounge = a.role !== 'pm' && seats.length > 0 && (stands.length === 0 || this.rnd() < 0.5);
    const seat = lounge ? pick(this.rnd, seats) : null;
    const stand = !lounge && stands.length ? pick(this.rnd, stands) : null;
    if (seat) this.claim(a, seat.id);
    if (stand) this.claim(a, stand.id);
    yield* this.takeMug(a, 'desk');
    if (!this.interrupted(a)) yield* this.getUp(a);
    if (!this.interrupted(a)) yield* this.walk(a, BREW.at, true);
    if (!this.interrupted(a)) {
      yield* this.turn(a, BREW.yaw);
      yield* this.putMug(a, 'spout');
      this.pouring = true;
      this.pose(a, 'rest');
      yield* this.wait(a, 4.5, true);
      this.pouring = false;
      yield* this.takeMug(a, 'spout');
    }
    this.pouring = false;
    this.free(a, 'brew');
    if (seat && !this.interrupted(a)) {
      yield* this.sitOn(a, seat);
      if (!this.interrupted(a)) yield* this.sips(a, between(this.rnd, 10, 18), 'hold');
    } else if (stand && !this.interrupted(a)) {
      yield* this.walk(a, stand.at, true);
      if (!this.interrupted(a)) {
        yield* this.turn(a, stand.yaw);
        yield* this.sips(a, between(this.rnd, 7, 13), 'hold');
      }
    }
    if (!this.interrupted(a)) yield* this.goHome(a);
  }

  private *sofa(a: Actor): Script {
    const seats = SEATS.filter((s) => !this.reserved.has(s.id));
    if (!seats.length) return;
    const seat = pick(this.rnd, seats);
    this.claim(a, seat.id);
    a.away = true;
    const withMug = this.rnd() < 0.4;
    if (withMug) yield* this.takeMug(a, 'desk');
    if (!this.interrupted(a)) yield* this.getUp(a);
    if (!this.interrupted(a)) yield* this.sitOn(a, seat);
    if (a.where === 'seat' && !this.interrupted(a)) {
      if (withMug) yield* this.sips(a, between(this.rnd, 10, 18), 'hold');
      else if (this.rnd() < 0.4) yield* this.phone(a, between(this.rnd, 9, 15));
      else {
        for (let i = 0; i < 3 && !this.interrupted(a); i++) {
          this.pose(a, 'lean');
          yield* this.wait(a, between(this.rnd, 3.5, 6), true);
          if (this.interrupted(a)) break;
          this.pose(a, 'look');
          yield* this.wait(a, between(this.rnd, 2, 3.5), true);
        }
      }
    }
    if (!this.interrupted(a)) yield* this.goHome(a);
  }

  private *phone(a: Actor, seconds: number): Script {
    this.pose(a, 'phone');
    a.holding = 'phone';
    yield* this.wait(a, seconds, true);
    a.holding = null;
    this.pose(a, 'rest');
    yield* this.wait(a, 0.25);
  }

  private *spin(a: Actor): Script {
    yield* this.chairTo(a, 1, 0, 0.4, true);
    if (!this.interrupted(a)) {
      this.pose(a, 'spin');
      const chair = this.desks.get(a.desk.id)!.chair;
      yield* this.tween(2.2, (p) => {
        chair.turn = p * Math.PI * 2;
        this.placeInChair(a);
      });
      chair.turn = 0;
      this.placeInChair(a);
    }
    yield* this.chairTo(a, 0, 0, 0.4, true);
    this.pose(a, 'rest');
  }

  private partnerFor(a: Actor): Actor | null {
    const free = [...this.actors.values()].filter(
      (b) => b !== a && b.role !== 'pm' && b.role !== 'ceo' && b.where === 'desk' && b.scene === 'desk' &&
        b.gesture === 'rest' && b.last !== 'together' && !b.invite && !this.interrupted(b) && !b.arriving,
    );
    return free.length ? pick(this.rnd, free) : null;
  }

  private *together(a: Actor): Script {
    const b = this.partnerFor(a);
    const left = SEATS[0]!;
    const right = SEATS[1]!;
    if (!b || this.reserved.has(left.id) || this.reserved.has(right.id)) return;
    this.claim(a, left.id);
    this.claim(b, right.id);
    b.invite = { seat: right, host: a.id };
    b.away = true;
    a.away = true;
    a.chat = b.id;
    yield* this.getUp(a);
    if (!this.interrupted(a)) yield* this.sitOn(a, left);
    // wait for the friend
    for (let t = 0; t < 20 && !this.interrupted(a) && b.where !== 'seat' && b.chat === null && !this.interrupted(b); ) {
      this.pose(a, 'look');
      t += yield;
    }
    for (let t = 0; t < 2 && b.where !== 'seat' && !this.interrupted(a) && !this.interrupted(b); ) t += yield;
    if (!this.interrupted(a) && this.actors.has(b.id) && b.where === 'seat') {
      yield* this.talk(a, b, between(this.rnd, 10, 15), 0);
    }
    a.chat = null;
    if (!this.interrupted(a)) yield* this.goHome(a);
  }

  private *join(a: Actor): Script {
    const invite = a.invite!;
    a.invite = null;
    a.scene = a.last = 'together';
    const host = () => this.actors.get(invite.host);
    if (host()?.chat !== a.id) {
      this.free(a, invite.seat.id);
      a.away = false;
      return;
    }
    yield* this.getUp(a);
    if (!this.interrupted(a)) yield* this.sitOn(a, invite.seat);
    const friend = host();
    if (friend && friend.chat === a.id && a.where === 'seat') yield* this.talk(a, friend, 30, 1);
    if (!this.interrupted(a)) yield* this.goHome(a);
  }

  /** Two friends on the sofa: they turn to each other, take turns, nod and laugh. */
  private *talk(a: Actor, b: Actor, seconds: number, turn: number): Script {
    const script: Gesture[][] = [['chat', 'nod'], ['nod', 'chat'], ['laugh', 'laugh'], ['chat', 'nod'], ['nod', 'chat'], ['laugh', 'laugh']];
    const start = this.time;
    for (let t = 0; t < seconds && !this.interrupted(a); ) {
      if (!this.actors.has(b.id) || this.interrupted(b) || b.where !== 'seat') break;
      // the guest stops when the host says goodbye
      if (turn === 1 && b.chat !== a.id) break;
      a.lookAt = [b.x, b.z];
      this.pose(a, script[Math.floor((this.time - start) / 2.3) % script.length]![turn]!);
      t += yield;
    }
    a.lookAt = null;
    this.pose(a, 'rest');
  }

  // --------------------------------------------------- arriving and leaving

  private *arrive(a: Actor): Script {
    a.scene = 'arrive';
    const desk = this.desks.get(a.desk.id)!;
    if (this.reduced) {
      yield* this.tween(1.2, (p) => (a.fade = p));
    } else {
      // one at a time through the door
      while (this.reserved.has('door') || this.reserved.has('wave')) {
        if (a.leaving) {
          a.where = 'gone';
          return;
        }
        yield;
      }
      this.claim(a, 'door');
      this.claim(a, 'wave');
      a.where = 'floor';
      yield* this.glide(a, ENTRANCE.inside);
      this.free(a, 'door');
      if (!a.leaving) yield* this.walk(a, WAVE.at);
      if (!a.leaving) {
        yield* this.turn(a, WAVE.yaw);
        yield* this.play(a, 'look', 1.4);
        this.pose(a, 'wave');
        yield* this.wait(a, 2);
        this.pose(a, 'rest');
      }
      this.free(a, 'wave');
      if (a.leaving) return;
      yield* this.sitDown(a);
    }
    a.arriving = false;
    a.scene = 'desk';
    desk.screen = true;
    yield* this.tween(1.2, (p) => (desk.items = p));
  }

  private *leave(a: Actor): Script {
    a.scene = 'leave';
    a.invite = null;
    const desk = this.desks.get(a.desk.id)!;
    if (this.reduced) {
      yield* this.goHome(a);
      yield* this.tween(1.2, (p) => (a.fade = 1 - p));
      a.where = 'gone';
      return;
    }
    if (!a.arriving) {
      yield* this.goHome(a);
      this.pose(a, 'pack');
      a.holding = 'box';
      yield* this.wait(a, 1);
      const items = desk.items;
      yield* this.tween(2.4, (p) => (desk.items = items * (1 - p)));
      desk.screen = false;
      this.pose(a, 'carry');
      yield* this.wait(a, 0.3);
      yield* this.getUp(a);
      while (!this.claim(a, 'wave')) yield;
      yield* this.walk(a, WAVE.at);
      yield* this.turn(a, WAVE.yaw);
      this.pose(a, 'wave');
      yield* this.wait(a, 2);
      this.pose(a, 'carry');
      this.free(a, 'wave');
    }
    while (!this.claim(a, 'door')) {
      this.pose(a, a.holding === 'box' ? 'carry' : 'rest');
      yield;
    }
    yield* this.walk(a, ENTRANCE.inside);
    yield* this.glide(a, ENTRANCE.outside);
    this.free(a, 'door');
    a.where = 'gone';
  }

  // ------------------------------------------------------------------ doors

  private moveDoors(dt: number): void {
    const near = (p: Point, reach: number) =>
      [...this.actors.values()].some((a) => a.where === 'floor' && distance([a.x, a.z], p) < reach);
    const swing = (value: number, open: boolean) => Math.max(0, Math.min(1, value + (open ? 2.6 : -1.8) * dt));
    this.doors.entrance = swing(this.doors.entrance, near(ENTRANCE.centre, 1.35));
    this.doors.pm = swing(this.doors.pm, near(PM_DOOR, 1.35));
  }
}

/** Free standing room next to a point, for tests and tools. */
export const beside = (p: Point) => nearestFree(p[0], p[1]);
