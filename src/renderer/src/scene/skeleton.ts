// The bones of a robot: legs that step without sliding, arms that reach, and damped
// changes between everything. It only turns nodes, so the check of bodies in `tests/bodies`
// runs this very code without a window.
import { Euler, Group, Object3D, Quaternion, Vector3 } from 'three';
import rig from '../../../../assets/rig.json';
import { downOf, forwardOf, leanOf, RISE } from '../../../shared/office/sitting';
import { momentAt } from '../../../shared/office/walks';
import { SIT_HIPS, type Actor } from '../../../shared/office/world';
import { pose, type Around, type Hand, type Pose, type Vec } from './poser';

const v = (a: number[]) => new Vector3(a[0], a[1], a[2]);
const HIPS = v(rig.hips);
const THIGH = v(rig.hip).distanceTo(v(rig.knee));
const SHIN = v(rig.knee).distanceTo(v(rig.ankle));
const UPPER = v(rig.shoulder).distanceTo(v(rig.elbow));
const FORE = v(rig.elbow).distanceTo(v(rig.wrist));
const ANKLE = rig.ankle[1]!;
const DOWN = new Vector3(0, -1, 0);
const UP = new Vector3(0, 1, 0);
const STAND = 0.75;
const WALK = 0.705;
/** Feet stand this far in front of the hips. */
const REST = 0.02;

const damp = (dt: number, time: number) => 1 - Math.exp(-dt / time);
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const ease = (x: number) => x * x * (3 - 2 * x);

/** The joint between two bones of the given lengths, bent toward `pole`. */
function bend(root: Vector3, target: Vector3, a: number, b: number, pole: Vector3): { mid: Vector3; end: Vector3 } {
  const direction = target.clone().sub(root);
  const reach = Math.max(Math.abs(a - b) + 0.01, Math.min(a + b - 0.001, direction.length()));
  direction.normalize();
  const along = (a * a - b * b + reach * reach) / (2 * reach);
  const across = Math.sqrt(Math.max(0, a * a - along * along));
  const side = pole.clone().addScaledVector(direction, -pole.dot(direction)).normalize();
  const mid = root.clone().addScaledVector(direction, along).addScaledVector(side, across);
  return { mid, end: root.clone().addScaledVector(direction, reach) };
}


/** How far to the side of the body a foot may swing past it. */
const WIDE = 0.2;

export class Skeleton {
  /** Height of the hips and how far it sits, as last posed. */
  hips = STAND;
  sit = 0;
  private hands: { at: Vector3; turn: Quaternion }[] = [];
  private torso = new Euler();
  private head = new Euler();
  private feet: { world: Vector3; from: Vector3; to: Vector3; off: Vector3; yaw: number; yawFrom: number; yawTo: number; wide: number; t: number; height: number }[] = [];
  private stride = 0;
  private tall = STAND;
  private planted = 1;
  /** The foot that went last, unless both have stood for a while. */
  private stepped = -1;
  private lift = 0;
  private last: { x: number; z: number; yaw: number; sit: number } | null = null;

  constructor(private node: (name: string) => Object3D, private index: number) {}

  /** Model units from a world point, for the robot as it now stands. */
  private local(point: Vector3, actor: Actor): Vector3 {
    const p = point.clone();
    p.x -= actor.x;
    p.z -= actor.z;
    p.applyAxisAngle(new Vector3(0, 1, 0), -actor.yaw);
    return p.divideScalar(actor.desk.scale);
  }

  /** Where the feet are, as world points; y is how high they are lifted. */
  private step(actor: Actor, time: number, dt: number): [Vector3, Vector3] {
    const s = actor.desk.scale;
    const was = this.last ?? { x: actor.x, z: actor.z, yaw: actor.yaw, sit: actor.sit };
    const dx = actor.x - was.x;
    const dz = actor.z - was.z;
    const turned = wrap(actor.yaw - was.yaw);
    this.last = { x: actor.x, z: actor.z, yaw: actor.yaw, sit: actor.sit };
    const moved = Math.hypot(dx, dz);
    const speed = dt > 0 ? moved / dt : 0;
    const seated = actor.sit > 0.995;
    // rising moves the hips over the feet; the feet themselves stay where they are
    const ahead = REST + RISE * (1 - forwardOf(actor.sit));
    const apart = 0.106 + 0.004 * (1 - forwardOf(actor.sit));
    // where this foot belongs a moment from now
    const { walk } = actor.claim;
    const then = (later: number) => (walk && actor.sit === 0 && time >= walk.start ? momentAt(walk, time + later) : actor);
    const place = (side: number, later: number) => {
      const { x: px, z: pz, yaw } = then(later);
      const c = Math.cos(yaw), n = Math.sin(yaw);
      const x = side * apart * s, z = ahead * s;
      return new Vector3(px + x * c + z * n, 0, pz - x * n + z * c);
    };
    if (!this.feet.length || moved > 0.6) {
      this.feet = [1, -1].map((side) => {
        const at = place(side, 0);
        return { world: at, from: at.clone(), to: at.clone(), off: new Vector3(), yaw: actor.yaw, yawFrom: actor.yaw, yawTo: actor.yaw, wide: 0, t: 1, height: 0 };
      });
    }
    if (seated) {
      // a chair that rolls or turns carries the feet along, a little off the floor
      const pushed = was.sit < 1 ? 0 : Math.max(speed, Math.abs(turned / Math.max(dt, 1e-3)) * 0.3);
      const high = actor.gesture === 'spin' ? 0.05 : 0.03;
      this.lift += (Math.min(1, pushed / 0.05) * high - this.lift) * damp(dt, 0.05);
      if (pushed === 0 && this.lift < 0.002) this.lift = 0;
      this.feet.forEach((foot, i) => {
        // once set down they stay until the chair moves again
        const ideal = place(i ? -1 : 1, 0);
        if (this.lift > 0 || pushed > 0) {
          foot.off.multiplyScalar(Math.exp(-dt / 0.15));
          foot.world.copy(ideal).add(foot.off);
          foot.yaw = actor.yaw;
        } else foot.off.copy(foot.world).sub(ideal);
        foot.t = 1;
        foot.height = this.lift;
      });
    } else {
      this.lift = 0;
      const turning = Math.abs(turned) / Math.max(dt, 1e-3);
      const going = speed > 0.12 && actor.sit < 0.02;
      // a walk that sets off slowly must not take its second step with the same foot, or the other stays far behind and swings wide
      if (!going && this.planted > 0.25 && this.feet.every((foot) => foot.t >= 1)) this.stepped = -1;
      // a step takes less time the faster the pace; on the spot it is a quick shuffle
      const backwards = dx * Math.sin(actor.yaw) + dz * Math.cos(actor.yaw) < 0;
      const lasts = going ? Math.max(0.15, 0.34 - speed * 0.06) : turning > 0.5 ? 0.14 : 0.2;
      const lead = going && !backwards ? lasts * 0.55 : turning > 0.5 ? 0.07 : 0;
      const hold = going ? lasts * 0.12 : 0;
      this.feet.forEach((foot, i) => {
        const side = i ? -1 : 1;
        const other = this.feet[1 - i]!;
        if (foot.t < 1) {
          foot.t = Math.min(1, foot.t + dt / lasts);
          // lands half a step ahead of where the body will be; near the floor that is settled
          if (foot.t < 0.65) {
            const later = (1 - foot.t) * lasts + lead;
            foot.to.copy(place(side, later));
            foot.yawTo = then(later).yaw;
            this.round(foot.to, other.world, foot.yawTo, side * s, foot.yawTo - other.yaw);
          }
          foot.yaw = foot.yawFrom + wrap(foot.yawTo - foot.yawFrom) * ease(foot.t);
          // there a moment before it touches the floor, so that it does not slide on it
          foot.world.lerpVectors(foot.from, foot.to, ease(Math.min(1, foot.t / 0.95)));
          // left far out to the side by a turn, it first comes in under the body, as nothing is in the way there, and not round outside
          if (going && foot.wide > WIDE) {
            const c = Math.cos(actor.yaw), n = Math.sin(actor.yaw);
            const out = (side * ((foot.world.x - actor.x) * c - (foot.world.z - actor.z) * n)) / s;
            const most = foot.wide + (WIDE - foot.wide) * ease(Math.min(1, foot.t / 0.35));
            const over = Math.max(0, out - most) * (1 - ease(Math.max(0, (foot.t - 0.6) / 0.4))) * side * s;
            foot.world.x -= over * c;
            foot.world.z += over * n;
          }
          if (foot.t < 0.8) this.round(foot.world, other.world, actor.yaw, side * s, foot.yaw - other.yaw);
          foot.height = Math.sin(Math.PI * foot.t) * (going ? 0.05 + Math.min(0.04, speed * 0.02) : 0.035);
          if (foot.t >= 1) this.planted = 0;
          return;
        }
        foot.height = 0;
        if (other.t < 1 || this.planted < hold) return;
        const behind = (f: typeof foot, s: number) => f.world.distanceTo(place(s, 0)) + Math.abs(wrap(f.yaw - actor.yaw)) * 0.15;
        const off = behind(foot, side);
        const more = off - behind(other, -side);
        // one after the other on the way; on the spot whichever is further out of place
        const next = going && this.stepped >= 0 ? this.stepped !== i : more > 0 || (more === 0 && i === 0);
        if (off > (going ? 0.04 : 0.05) && next) {
          this.stepped = i;
          foot.from.copy(foot.world);
          foot.yawFrom = foot.yaw;
          foot.wide = side * this.local(foot.world, actor).x;
          foot.t = 1e-6;
        }
      });
      this.planted += dt;
    }
    // for the arms and the hips: how far the left foot is ahead of the right, along the way
    const c = Math.cos(actor.yaw), n = Math.sin(actor.yaw);
    const l = this.feet[0]!.world, r = this.feet[1]!.world;
    this.stride = ((l.x - r.x) * n + (l.z - r.z) * c) / s;
    return [l.clone().setY(this.feet[0]!.height), r.clone().setY(this.feet[1]!.height)];
  }

  /** Keeps a foot beside the standing one: it goes round that foot, never through it. */
  private round(foot: Vector3, other: Vector3, yaw: number, side: number, askew: number): void {
    const c = Math.cos(yaw), n = Math.sin(yaw);
    const wide = ((foot.x - other.x) * c - (foot.z - other.z) * n) / side;
    // with one well ahead of the other there is nothing to go round
    const along = Math.abs((foot.x - other.x) * n + (foot.z - other.z) * c) / Math.abs(side);
    const near = Math.max(0, Math.min(1, (0.4 - along) / 0.14));
    const more = near * Math.max(0, 0.155 + 0.08 * Math.min(0.6, Math.abs(wrap(askew))) - wide) * side;
    foot.x += more * c;
    foot.z -= more * n;
  }

  /** Puts the bones where they belong now and says what the face and hands show. */
  move(actor: Actor, time: number, dt: number, camera: Vector3, around: Pick<Around, 'other' | 'reach'>): Pose {
    const s = actor.desk.scale;
    const t = time - actor.since;
    const clock = time + this.index * 1.7;
    const viewer = Math.max(-1.35, Math.min(1.35, wrap(Math.atan2(camera.x - actor.x, camera.z - actor.z) - actor.yaw)));
    const target = pose(actor, { t, clock, viewer, ...around });

    const feet = this.step(actor, time, dt);
    const sit = actor.sit;
    const moving = sit < 0.02 && actor.speed > 0.15;

    // ---- pelvis
    // the body is highest when the feet pass each other
    const tall = moving ? WALK + 0.022 * (1 - Math.min(1, Math.abs(this.stride) / 0.3)) : STAND;
    this.tall += (tall - this.tall) * damp(dt, 0.05);
    const standing = this.tall;
    const hips = standing + (actor.hips - standing) * downOf(sit);
    const pelvis = new Vector3(0, hips, 0);
    this.node('Hips').position.copy(pelvis);

    // ---- torso and head, damped
    const k = damp(dt, 0.13);
    // something landed on the desk: a glance up and a small nod
    const got = time - actor.got;
    if (got < 1.2 && actor.where === 'desk' && sit > 0.9) target.head = [target.head[0] + (got < 0.5 ? -0.34 * Math.sin((Math.PI * got) / 0.5) : 0.26 * Math.sin((Math.PI * (got - 0.5)) / 0.7)), target.head[1], target.head[2]];
    const lean = (moving ? 0.05 + actor.speed * 0.03 : 0) + (sit > 0 && sit < 1 ? (actor.holding === 'box' ? 0.25 : 0.5) * leanOf(sit) : 0);
    const sway = moving ? this.stride * 0.25 : 0;
    this.torso.x += (target.torso[0] + lean - this.torso.x) * k;
    this.torso.y += (target.torso[1] + sway - this.torso.y) * k;
    this.torso.z += (target.torso[2] - this.torso.z) * k;
    this.head.x += (target.head[0] - this.head.x) * k;
    this.head.y += (target.head[1] - this.head.y) * k;
    this.head.z += (target.head[2] - this.head.z) * k;
    const torso = this.node('Torso');
    torso.rotation.copy(this.torso);
    torso.scale.y = 1 + Math.sin(clock * 1.9) * 0.008;
    this.node('Head').rotation.copy(this.head);

    // ---- arms
    const chest = new Quaternion().setFromEuler(this.torso);
    const inverse = chest.clone().invert();
    const lift = pelvis.clone().sub(new Vector3(0, SIT_HIPS, 0));
    [target.left, target.right].forEach((wanted: Hand, i) => {
      const side = i ? -1 : 1;
      let held = this.hands[i];
      const at = v(wanted.at);
      const turn = new Quaternion().setFromEuler(new Euler(wanted.turn[0], wanted.turn[1], wanted.turn[2], 'YXZ'));
      // arms swing against the legs
      if (moving && actor.gesture !== 'carry' && !(i === 1 && actor.mug === 'hand') && actor.gesture !== 'hold') {
        at.z += Math.max(-0.12, Math.min(0.12, side * -this.stride * 0.35));
      }
      // a leg that swings wide in a bend pushes the hand out
      if (moving) at.x += side * Math.min(0.09, Math.max(0, side * this.local(feet[i]!, actor).x - 0.13)) * (Math.abs(at.x) > 0.2 ? 1 : 0);
      if (!held) held = this.hands[i] = { at: at.clone(), turn: turn.clone() };
      const fast = damp(dt, actor.gesture === 'work' || actor.gesture === 'wave' ? 0.055 : 0.11);
      const before = held.at.y, deep = held.at.z;
      // down in front of the chest, not through the screen
      if (actor.where === 'desk' && sit > 0.9 && actor.gesture !== 'reach' && held.at.y > 0.82 && at.y < held.at.y - 0.03) at.z = Math.min(at.z, 0.2);
      // beside the face on the way up to the coffee machine and back, not in front of it
      if (sit === 0 && actor.gesture !== 'wave' && ((at.y > 1 && held.at.y < at.y - 0.05) || (held.at.y > 1.02 && at.y < held.at.y - 0.04))) at.x = side * Math.max(0.24, Math.abs(at.x));
      held.at.lerp(at, fast);
      // at the coffee machine: up first and then in, out first and then down
      if (sit === 0 && held.at.z > 0.25) {
        if (at.y > 0.82 && held.at.y < at.y - 0.05) held.at.z = 0.25;
        else if (before > 0.82 && at.y < before) held.at.y = Math.max(held.at.y, before - (held.at.z < 0.27 ? 1 : 0));
      }
      held.turn.slerp(turn, fast);

      // down past the head, not through it
      if (held.at.y > Math.max(0.93, at.y + 0.02) && held.at.y < 1.35 && at.y < 1.03 && actor.gesture !== 'sip' && held.at.z < 0.2) held.at.x = side * Math.max(0.31, Math.abs(held.at.x));
      // and up beside it: out to the side first
      if (Math.abs(at.x) > 0.3 && at.y > 1 && held.at.y > before && Math.abs(held.at.x) < 0.27) {
        held.at.y = Math.max(before, Math.min(held.at.y, 0.9));
        // from the middle it stays in front of the chin until it is past it
        held.at.z = Math.max(held.at.z, Math.min(deep, 0.22));
      }
      // over the armrests of its chair, not through them
      if (sit > 0.02 && sit < 1 && !actor.seat && Math.abs(held.at.x) > 0.18 && held.at.z + RISE * forwardOf(sit) < 0.17) held.at.y = Math.max(held.at.y, 0.705 - (hips - SIT_HIPS));
      // and over the edge of the desk
      if (actor.where === 'desk' && held.at.z > 0.1 && held.at.z < 0.31) held.at.y = Math.max(held.at.y, 0.782);
      const wrist = held.at.clone().add(lift);
      const inTorso = wrist.sub(pelvis).applyQuaternion(inverse);
      // which way the elbow points: back when the hands are on the armrests, up when they reach
      const elbow =
        actor.gesture === 'push' || (sit > 0 && sit < 1 && !actor.seat)
          ? (actor.mug === 'hand' && i === 1 ? new Vector3(side * 0.6, -0.4, -0.6) : new Vector3(side * 0.6, -0.1, -1))
        : actor.gesture === 'reach' && target.reaching === side && sit > 0.5 ? new Vector3(side, 0.35, -0.2)
        // on a desk chair the elbows stay above the armrests
        : actor.where === 'desk' ? new Vector3(side, -0.12, -0.15)
        : sit > 0 ? new Vector3(side * 0.4, -0.85, -0.15)
        : new Vector3(side * 0.35, -0.9, -0.2);
      const shoulder = new Vector3(side * rig.shoulder[0]!, rig.shoulder[1]! - HIPS.y, rig.shoulder[2]!);
      const { mid, end } = bend(shoulder, inTorso, UPPER, FORE, elbow);
      const upper = new Quaternion().setFromUnitVectors(DOWN, mid.clone().sub(shoulder).normalize());
      const fore = new Quaternion().setFromUnitVectors(DOWN, end.sub(mid).normalize());
      const hand = inverse.clone().multiply(held.turn);
      const suffix = side > 0 ? 'L' : 'R';
      this.node(`Shoulder${suffix}`).quaternion.copy(upper);
      this.node(`Elbow${suffix}`).quaternion.copy(upper.clone().invert().multiply(fore));
      this.node(`Wrist${suffix}`).quaternion.copy(fore.clone().invert().multiply(hand));
    });

    // ---- legs
    feet.forEach((planted, i) => {
      const side = i ? -1 : 1;
      const floor = this.local(planted, actor);
      floor.y = ANKLE + planted.y / s;
      const ankle = floor;
      const root = new Vector3(side * rig.hip[0]!, hips + rig.hip[1]! - HIPS.y, rig.hip[2]!);
      const { mid, end } = bend(root, ankle, THIGH, SHIN, new Vector3(side * 0.12, 0.35, 1));
      const thigh = new Quaternion().setFromUnitVectors(DOWN, mid.clone().sub(root).normalize());
      const shin = new Quaternion().setFromUnitVectors(DOWN, end.sub(mid).normalize());
      const suffix = side > 0 ? 'L' : 'R';
      this.node(`Hip${suffix}`).quaternion.copy(thigh);
      this.node(`Knee${suffix}`).quaternion.copy(thigh.clone().invert().multiply(shin));
      // the foot keeps pointing where it was put down while the body turns above it
      const askew = Math.max(-0.7, Math.min(0.7, wrap(this.feet[i]!.yaw - actor.yaw)));
      this.node(`Ankle${suffix}`).quaternion.copy(shin.clone().invert().multiply(new Quaternion().setFromAxisAngle(UP, askew)));
    });

    this.hips = hips;
    this.sit = sit;
    return target;
  }
}

/** The robot's bones without its looks, with the same names and places as in robot.glb. */
export function bare(): { group: Group; node: (name: string) => Object3D } {
  const group = new Group();
  const nodes: Record<string, Object3D> = {};
  const add = (name: string, parent: Object3D, x: number, y: number, z: number) => {
    const node = new Object3D();
    node.name = name;
    node.position.set(x, y, z);
    parent.add(node);
    return (nodes[name] = node);
  };
  const hips = add('Hips', group, HIPS.x, HIPS.y, HIPS.z);
  const torso = add('Torso', hips, 0, 0, 0);
  add('Head', torso, 0, rig.neck[1]! - HIPS.y, 0);
  for (const [suffix, side] of [['L', 1], ['R', -1]] as const) {
    const shoulder = add(`Shoulder${suffix}`, torso, side * rig.shoulder[0]!, rig.shoulder[1]! - HIPS.y, rig.shoulder[2]!);
    add(`Wrist${suffix}`, add(`Elbow${suffix}`, shoulder, 0, -UPPER, 0), 0, -FORE, 0);
    const hip = add(`Hip${suffix}`, hips, side * rig.hip[0]!, rig.hip[1]! - HIPS.y, rig.hip[2]!);
    add(`Ankle${suffix}`, add(`Knee${suffix}`, hip, 0, -THIGH, 0), 0, -SHIN, 0);
  }
  return { group, node: (name) => nodes[name]! };
}

/** Where the wrist goes to put the hand on a mug standing at `mug`, in seated model units. */
export function reachFor(actor: Actor, mug: Vector3 | undefined): Vec {
  if (actor.reach === 'chair') return [-0.12, 0.66, 0.3];
  if (!mug) return [-0.3, 0.78, 0.3];
  const local = mug.clone();
  local.x -= actor.x;
  local.z -= actor.z;
  local.applyAxisAngle(UP, -actor.yaw).divideScalar(actor.desk.scale);
  // the coffee machine is straight ahead: its mug is taken from the right
  const side = actor.reach === 'spout' || local.x < 0 ? -1 : 1;
  if (actor.reach === 'spout') local.x -= 0.09;
  const hips = actor.sit > 0.5 ? actor.hips : 0.75;
  return [local.x + (local.x < -0.1 || side > 0 ? -side * 0.03 : 0), local.y + 0.07 - (hips - SIT_HIPS), local.z - 0.09];
}

/** Yaw toward whoever is being talked to, relative to the body. */
export const toOther = (actor: Actor): number | null =>
  actor.lookAt ? wrap(Math.atan2(actor.lookAt[0] - actor.x, actor.lookAt[1] - actor.z) - actor.yaw) : null;

/** Where the box with someone's things is, from the palms, all in the robot's own units. */
export function boxAt(actor: Actor, left: Vector3, right: Vector3): Vector3 {
  if (actor.gesture === 'pack') return new Vector3(0, 0.85, 0.25);
  const between = actor.gesture === 'wave' ? left.clone() : left.clone().add(right).multiplyScalar(0.5);
  return between.add(new Vector3(0, 0.04, 0.05));
}
