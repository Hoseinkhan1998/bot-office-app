// What every robot is doing and where, advanced in small time steps. No three.js:
// the scene only draws what this says, and tests can run half an hour of it in seconds.
//
// Each robot runs one script, a generator that yields once per step and receives the
// step's length. Work never waits for the script: `activity` is taken over at once,
// and the script only decides how the robot gets back to its desk.
import { BIG, BODY, nearestFree, type Point, type Taken } from './floor';
import { between, pick, random, type Random } from './random';
import { forwardOf } from './sitting';
import { axisOf, BREW, chairOn, comingOut, DESKS, deskFloor, DRINK, EMPLOYEE_DESKS, ENTRANCE, PM_DOOR, seatFloor, seatOf, SEATS, WAVE, type ChairState, type Desk, type Seat, type Stand } from './spots';
import { hold, plan, resting, standing, type Claim, type Goal } from './traffic';
import type { Activity, Look, OfficeSource, RobotRecord, Role } from './types';
import { endOfWalk, momentAt, type Moment } from './walks';

export type Gesture =
  | 'rest' | 'work' | 'reach' | 'hold' | 'sip' | 'phone' | 'stretch' | 'doze' | 'wave'
  | 'lean' | 'chat' | 'nod' | 'laugh' | 'look' | 'pack' | 'carry' | 'spin' | 'push';

export type Scene = 'desk' | 'coffee' | 'sofa' | 'phone' | 'together' | 'stretch' | 'spin' | 'doze' | 'arrive' | 'leave';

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
  holding: 'phone' | 'box' | null;
  /** What `reach` reaches for. */
  reach: 'desk' | 'spout' | 'chair';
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
  /** The floor it has, now and for as long as its walk is planned. */
  claim: Claim;
  /** The pace of that walk. */
  pace: number;
  /** World time at which something last landed on its desk. */
  got: number;
}

export interface DeskState {
  owner: string | null;
  /** 0 cleared away, 1 all personal things out. */
  items: number;
  screen: boolean;
  chair: ChairState;
  /** The chair stands out on the floor, or is about to. */
  out: boolean;
}

type Script<T = void> = Generator<void, T, number>;

const SPEED = { stroll: 1.05, brisk: 3.2, visit: 1.25 };
const MAX_AWAY = 3;
const ease = (p: number) => p * p * (3 - 2 * p);
const lerp = (a: Point, b: Point, p: number): Point => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p];
/** Ground the way is tried on again after this many seconds. */
const AGAIN = 0.3;
/** Something done for fun is given up when there is no way for this long. */
const PATIENCE = 12;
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
  reduced: boolean;
  /** Nobody starts something new for fun, because the user looks at something else. */
  calm = false;
  private rnd: Random;
  private scripts = new Map<string, Script>();
  private listeners = new Set<() => void>();

  constructor(private source: OfficeSource, { seed = 1, reduced = false } = {}) {
    this.rnd = random(seed);
    this.reduced = reduced;
    for (const desk of DESKS) this.desks.set(desk.id, { owner: null, items: 0, screen: false, chair: { back: 0, turn: 0 }, out: false });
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

  /** Something landed on this desk. Whoever sits there looks up; whatever they do goes on. */
  receive(id: string): void {
    const actor = this.actors.get(id);
    if (actor) actor.got = this.time;
  }

  step(dt: number): void {
    this.time += dt;
    this.reconcile();
    for (const [id, script] of this.scripts) {
      const actor = this.actors.get(id)!;
      if (script.next(dt).done) {
        if (actor.where === 'gone') this.remove(actor);
        else this.scripts.set(id, this.life(actor));
      }
    }
    this.moveDoors(dt);
  }

  /** Another team works here now: its people sit at their desks at once, and the others are gone without walking out. */
  swap(): void {
    const records = this.source.list();
    for (const actor of [...this.actors.values()]) {
      const record = records.find((one) => one.id === actor.id);
      const stays = record && (!record.desk || record.role === 'pm' || record.desk === actor.desk.id) && actor.where === 'desk' && !actor.leaving && !actor.arriving && !actor.chat && !actor.invite;
      if (!stays) this.remove(actor);
    }
    for (const record of records) if (!this.actors.has(record.id)) this.enter(record, true);
    this.reconcile();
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
    // whoever left last left the chair standing out; it is used as it is
    if (seated || this.reduced) {
      state.chair = { back: 0, turn: 0 };
      state.out = false;
    }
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
      claim: resting([]),
      pace: 0,
      got: -Infinity,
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
      if (a.activity !== 'idle') {
        yield* this.goHome(a);
        this.pose(a, 'work');
        while (this.interrupted(a) && !a.leaving) yield;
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
    return a.leaving || a.activity !== 'idle';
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

  private *tween(seconds: number, apply: (p: number) => void, even = false): Script {
    for (let t = 0; t < seconds; ) {
      t += yield;
      const p = Math.min(1, t / seconds);
      apply(even ? p : ease(p));
    }
  }

  private book(a: Actor, spot: string): boolean {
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

  private pace(a: Actor): number {
    if (a.leaving || a.arriving) return SPEED.visit;
    return a.activity !== 'idle' ? SPEED.brisk : SPEED.stroll;
  }

  private others(a: Actor): Claim[] {
    const claims: Claim[] = [];
    for (const other of this.actors.values()) if (other !== a && other.where !== 'queued') claims.push(other.claim);
    return claims;
  }

  /** Every chair, under its desk or out on the floor. */
  private chairs(): Taken[] {
    const taken: Taken[] = [];
    for (const desk of DESKS) {
      taken.push(chairOn(desk, { back: 0, turn: 0 }));
      if (this.desks.get(desk.id)!.out) taken.push(chairOn(desk, { back: 1, turn: desk.turn }));
    }
    return taken;
  }

  private toStand(stand: Stand): Goal {
    return { at: stand.at, face: stand.yaw, rest: standing(stand.at) };
  }

  private toDesk(desk: Desk): Goal {
    return { at: desk.approach, face: desk.yaw + desk.turn, back: desk.stand, rest: deskFloor(desk) };
  }

  private toSeat(seat: Seat): Goal {
    return { at: seat.approach, face: seat.yaw, back: seat.stand, rest: seatFloor(seat) };
  }

  /** Puts the robot where its walk says it is by now; true once it has arrived. */
  private place(a: Actor): boolean {
    const { walk } = a.claim;
    if (!walk) return true;
    if (this.time >= walk.start) {
      const m = momentAt(walk, this.time);
      a.x = m.x;
      a.z = m.z;
      a.yaw = m.yaw;
      a.speed = m.speed;
    }
    if (this.time < endOfWalk(walk)) return false;
    a.speed = 0;
    a.claim = resting(a.claim.rest);
    return true;
  }

  private here(a: Actor): Moment {
    return { x: a.x, z: a.z, yaw: a.yaw, speed: a.speed };
  }

  /** The claim for a walk from where it stands or walks now, or null. */
  private wayTo(a: Actor, goal: Goal): Claim | null {
    const { walk } = a.claim;
    const from = this.here(a);
    // right in front of a seat the first step is out into the open
    const seat = [a.desk, ...SEATS].find((p) => distance([a.x, a.z], p.stand) < distance(p.stand, p.approach) - 0.03 && distance([a.x, a.z], p.approach) < distance(p.stand, p.approach) + 0.05);
    const claim = plan({ time: this.time, from, walk, first: seat?.approach, hold: standing([a.x, a.z]), leaves: [], body: a.role === 'pm' ? BIG : BODY, load: a.holding === 'box' ? 0.1 : 0 }, goal, this.pace(a), this.time, this.others(a), this.chairs());
    if (claim) a.pace = this.pace(a);
    return claim;
  }

  /**
   * Walks to `goal`. The whole way is settled with everyone else's before the first step;
   * until then the robot stays where it is, or on the walk it already has. With
   * `breakable` it gives up as soon as there is something better to do.
   */
  private *go(a: Actor, goal: Goal, breakable = false): Script<boolean> {
    a.where = 'floor';
    // it no longer needs the floor for sitting down where it was going
    if (!a.claim.walk) a.claim = resting(standing([a.x, a.z]));
    let waited = 0;
    for (let next = 0; ; ) {
      if (breakable && this.interrupted(a)) return false;
      if (next <= 0) {
        const claim = this.wayTo(a, goal);
        if (claim) {
          a.claim = claim;
          break;
        }
        next = AGAIN;
      }
      const dt: number = yield;
      next -= dt;
      waited += dt;
      if (a.claim.walk && this.place(a)) a.claim = resting(standing([a.x, a.z]));
      if (breakable && waited > PATIENCE) return false;
    }
    return yield* this.follow(a, goal, breakable);
  }

  private *follow(a: Actor, goal: Goal, breakable: boolean): Script<boolean> {
    for (let next = 0; ; ) {
      const dt: number = yield;
      if (this.place(a)) return true;
      if (breakable && this.interrupted(a)) return false;
      next -= dt;
      // called to work on the way home: the same way, but faster
      if (this.pace(a) > a.pace + 0.5 && next <= 0) {
        next = AGAIN;
        a.claim = this.wayTo(a, goal) ?? a.claim;
      }
    }
  }

  // ------------------------------------------------------- sitting and rising

  private placeInChair(a: Actor): void {
    const { chair } = this.desks.get(a.desk.id)!;
    [a.x, a.z] = seatOf(a.desk, chair);
    a.yaw = a.desk.yaw + chair.turn;
  }

  private standPose(a: Actor): void {
    this.pose(a, a.holding === 'box' ? 'carry' : a.mug === 'hand' ? 'hold' : 'rest');
  }

  /**
   * Gets up and walks to `goal`. It stays seated until both are possible. The chair rolls
   * out and turns to the free side, the feet go down, the weight comes over them, and only
   * then does the robot stand, in front of its seat.
   */
  private *leaveSeat(a: Actor, goal: Goal, breakable = false, already = 0): Script<boolean> {
    const state = this.desks.get(a.desk.id)!;
    const place = a.seat ?? a.desk;
    const brisk = this.pace(a) > 2;
    const roll = a.seat ? 0 : brisk ? 0.6 : 1.1;
    const up = brisk ? 0.5 : 0.85;
    const yaw = a.seat ? a.seat.yaw : a.desk.yaw + a.desk.turn;
    const from: Moment = { x: place.stand[0], z: place.stand[1], yaw, speed: 0 };
    let waited = 0;
    for (let next = 0; ; ) {
      if (breakable && this.interrupted(a)) return false;
      if (next <= 0) {
        const chair = a.seat ? [] : [chairOn(a.desk, { back: 1, turn: a.desk.turn })];
        const [x, z] = axisOf(a.desk, { back: 1, turn: a.desk.turn });
        const claim = plan({
          time: this.time + roll + up + 0.2,
          from,
          walk: null,
          first: place.approach,
          hold: a.seat ? seatFloor(a.seat) : deskFloor(a.desk),
          leaves: a.seat ? [] : [{ x, z, r: 0.36 * a.desk.scale }],
          body: a.role === 'pm' ? BIG : BODY, load: a.holding === 'box' ? 0.1 : 0,
        }, goal, this.pace(a), this.time, this.others(a), [...this.chairs(), ...chair]);
        if (claim) {
          a.claim = claim;
          a.pace = this.pace(a);
          break;
        }
        next = AGAIN;
      }
      const dt: number = yield;
      next -= dt;
      waited += dt;
      if (breakable && waited > PATIENCE) return false;
    }
    const held = a.gesture;
    if (a.mug !== 'hand' && a.holding !== 'box') this.pose(a, 'push');
    else if (held !== 'carry') this.standPose(a);
    const base: Point = a.seat ? a.seat.at : a.desk.rolled;
    if (!a.seat) {
      state.out = true;
      yield* this.tween(roll, (p) => {
        Object.assign(state.chair, comingOut(a.desk, already + (1 - already) * p));
        this.placeInChair(a);
      }, true);
    }
    yield* this.tween(up, (p) => {
      a.sit = 1 - p;
      [a.x, a.z] = lerp(base, place.stand, forwardOf(a.sit));
    }, true);
    if (a.seat) this.free(a, a.seat.id);
    a.seat = null;
    a.where = 'floor';
    this.standPose(a);
    return yield* this.follow(a, goal, breakable);
  }

  /** The first time at a desk: draws the chair out from under it, standing in front. */
  private *pullOut(a: Actor): Script {
    const state = this.desks.get(a.desk.id)!;
    if (state.out) return;
    const { approach, stand } = a.desk;
    const face = Math.atan2(stand[0] - approach[0], stand[1] - approach[1]);
    if (!(yield* this.go(a, { at: approach, face, rest: deskFloor(a.desk) }, true))) return;
    state.out = true;
    a.reach = 'chair';
    this.pose(a, 'reach');
    yield* this.wait(a, 0.3);
    yield* this.tween(1.1, (p) => Object.assign(state.chair, comingOut(a.desk, p)), true);
    this.pose(a, 'rest');
    a.reach = 'desk';
  }

  /** From standing with its back to the seat: feels for it, sits, and rolls in at a desk. */
  private *sitDown(a: Actor, seat: Seat | null): Script {
    const brisk = this.pace(a) > 2;
    const place = seat ?? a.desk;
    const base: Point = seat ? seat.at : a.desk.rolled;
    a.hips = seat ? seat.hips : SIT_HIPS;
    a.seat = seat;
    if (a.mug !== 'hand' && a.holding !== 'box') this.pose(a, 'push');
    yield* this.tween(brisk ? 0.5 : 0.85, (p) => {
      a.sit = p;
      [a.x, a.z] = lerp(base, place.stand, forwardOf(a.sit));
    }, true);
    a.where = seat ? 'seat' : 'desk';
    if (!seat) {
      const state = this.desks.get(a.desk.id)!;
      yield* this.tween(brisk ? 0.6 : 1.1, (p) => {
        Object.assign(state.chair, comingOut(a.desk, 1 - p));
        this.placeInChair(a);
      }, true);
      state.chair = { back: 0, turn: 0 };
      state.out = false;
      this.placeInChair(a);
    }
    a.claim = resting(seat ? [seatFloor(seat)[0]!] : []);
    this.pose(a, a.mug === 'hand' ? 'hold' : 'rest');
  }

  private *sitOn(a: Actor, seat: Seat): Script {
    const goal = this.toSeat(seat);
    const there = a.where === 'desk' ? yield* this.leaveSeat(a, goal, true) : yield* this.go(a, goal, true);
    if (there) yield* this.sitDown(a, seat);
  }

  /** The way to a place to stand, from the desk or from anywhere else. */
  private *stepTo(a: Actor, stand: Stand): Script<boolean> {
    const goal = this.toStand(stand);
    return a.where === 'floor' ? yield* this.go(a, goal, true) : yield* this.leaveSeat(a, goal, true);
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
      this.standPose(a);
      const goal = this.toDesk(a.desk);
      if (a.where === 'seat') yield* this.leaveSeat(a, goal);
      else yield* this.go(a, goal);
      yield* this.sitDown(a, null);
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
    if (!this.book(a, 'brew')) return;
    a.away = true;
    // the drink is decided now, so the seat or spot is ours before we set off
    const seats = SEATS.filter((s) => !this.reserved.has(s.id));
    const stands = DRINK.filter((d) => !this.reserved.has(d.id));
    const lounge = a.role !== 'pm' && seats.length > 0 && (stands.length === 0 || this.rnd() < 0.5);
    const seat = lounge ? pick(this.rnd, seats) : null;
    const stand = !lounge && stands.length ? pick(this.rnd, stands) : null;
    if (seat) this.book(a, seat.id);
    if (stand) this.book(a, stand.id);
    yield* this.takeMug(a, 'desk');
    const there = !this.interrupted(a) && (yield* this.stepTo(a, BREW));
    if (there && !this.interrupted(a)) {
      yield* this.putMug(a, 'spout');
      this.pouring = true;
      this.pose(a, 'rest');
      yield* this.wait(a, 4.5, true);
      this.pouring = false;
      yield* this.takeMug(a, 'spout');
    }
    this.pouring = false;
    this.free(a, 'brew');
    if (there && seat && !this.interrupted(a)) {
      yield* this.sitOn(a, seat);
      if (a.where === 'seat' && !this.interrupted(a)) yield* this.sips(a, between(this.rnd, 10, 18), 'hold');
    } else if (there && stand && !this.interrupted(a)) {
      if (yield* this.stepTo(a, stand)) yield* this.sips(a, between(this.rnd, 7, 13), 'hold');
    }
    if (!this.interrupted(a)) yield* this.goHome(a);
  }

  private *sofa(a: Actor): Script {
    const seats = SEATS.filter((s) => !this.reserved.has(s.id));
    if (!seats.length) return;
    const seat = pick(this.rnd, seats);
    this.book(a, seat.id);
    a.away = true;
    const withMug = this.rnd() < 0.4;
    if (withMug) yield* this.takeMug(a, 'desk');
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
    // a little nearer to the desk than for getting up: there every chair has room all round
    const out = 0.9;
    const claim = hold(deskFloor(a.desk), this.time + 4.6, this.time, this.others(a));
    if (!claim) return;
    a.claim = claim;
    const { chair } = this.desks.get(a.desk.id)!;
    const roll = (from: number, to: number) => this.tween(0.6, (p) => {
      chair.back = from + (to - from) * p;
      this.placeInChair(a);
    });
    this.pose(a, 'spin');
    yield* roll(0, out);
    if (!this.interrupted(a)) {
      yield* this.tween(2.4, (p) => {
        chair.turn = p * Math.PI * 2;
        this.placeInChair(a);
      });
      chair.turn = 0;
    }
    yield* roll(out, 0);
    this.placeInChair(a);
    a.claim = resting([]);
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
    this.book(a, left.id);
    this.book(b, right.id);
    b.invite = { seat: right, host: a.id };
    b.away = true;
    a.away = true;
    a.chat = b.id;
    yield* this.sitOn(a, left);
    // wait for the friend
    for (let t = 0; t < 25 && a.where === 'seat' && !this.interrupted(a) && b.where !== 'seat' && b.chat === null && !this.interrupted(b); ) {
      this.pose(a, 'look');
      t += yield;
    }
    for (let t = 0; t < 2 && b.where !== 'seat' && !this.interrupted(a) && !this.interrupted(b); ) t += yield;
    if (a.where === 'seat' && !this.interrupted(a) && this.actors.has(b.id) && b.where === 'seat') {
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
    yield* this.sitOn(a, invite.seat);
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
      while (this.reserved.has('door')) {
        if (a.leaving) {
          a.where = 'gone';
          return;
        }
        yield;
      }
      this.book(a, 'door');
      a.where = 'floor';
      a.claim = resting(standing(ENTRANCE.outside));
      while (this.doors.entrance < 0.99) yield;
      if (yield* this.go(a, this.toStand(WAVE), true)) {
        yield* this.play(a, 'look', 1.4);
        this.pose(a, 'wave');
        yield* this.wait(a, 2);
        this.pose(a, 'rest');
      }
      this.free(a, 'door');
      if (a.leaving) return;
      yield* this.pullOut(a);
      if (a.leaving && a.where === 'floor') return;
      yield* this.goHome(a);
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
      // a little back from the desk: the box needs room on its lap
      const room = 0.3;
      while (!hold(deskFloor(a.desk), Infinity, this.time, this.others(a))) yield;
      a.claim = resting(deskFloor(a.desk));
      yield* this.tween(0.5, (p) => {
        Object.assign(desk.chair, comingOut(a.desk, room * p));
        this.placeInChair(a);
      }, true);
      this.pose(a, 'pack');
      a.holding = 'box';
      yield* this.wait(a, 1);
      const items = desk.items;
      yield* this.tween(2.4, (p) => (desk.items = items * (1 - p)));
      desk.screen = false;
      this.pose(a, 'carry');
      yield* this.wait(a, 0.3);
      while (!this.book(a, 'door')) yield;
      yield* this.leaveSeat(a, this.toStand(WAVE), false, room);
      this.pose(a, 'wave');
      yield* this.wait(a, 2);
      this.pose(a, 'carry');
    }
    while (!this.book(a, 'door')) {
      yield;
      this.place(a);
    }
    yield* this.go(a, { at: ENTRANCE.outside, face: Math.PI / 2, rest: standing(ENTRANCE.outside) });
    this.free(a, 'door');
    a.where = 'gone';
  }

  // ------------------------------------------------------------------ doors

  private moveDoors(dt: number): void {
    // a door is open before anyone gets to it
    const near = (p: Point, reach: number) => [...this.actors.values()].some((a) => {
      if (a.where !== 'floor') return false;
      if (distance([a.x, a.z], p) < reach) return true;
      const { walk } = a.claim;
      if (!walk) return false;
      const soon = momentAt(walk, this.time + 0.7);
      return distance([soon.x, soon.z], p) < 1.2;
    });
    const swing = (value: number, open: boolean) => Math.max(0, Math.min(1, value + (open ? 2.6 : -1.8) * dt));
    this.doors.entrance = swing(this.doors.entrance, near(ENTRANCE.centre, 1.35));
    this.doors.pm = swing(this.doors.pm, near(PM_DOOR, 1.35));
  }
}

/** Free standing room next to a point, for tests and tools. */
export const beside = (p: Point) => nearestFree(p[0], p[1]);
