// The bones of a robot: legs that step without sliding, arms that reach, and damped
// changes between everything. It only turns nodes, so the check of bodies in `tests/bodies`
// runs this very code without a window.
import { Euler, Group, Object3D, Quaternion, Vector3 } from 'three';
import rig from '../../../../assets/rig.json';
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
const STAND = 0.75;
const WALK = 0.705;

const damp = (dt: number, time: number) => 1 - Math.exp(-dt / time);
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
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


export class Skeleton {
  /** Height of the hips and how far it sits, as last posed. */
  hips = STAND;
  sit = 0;
  private hands: { at: Vector3; turn: Quaternion }[] = [];
  private torso = new Euler();
  private head = new Euler();
  private feet: { world: Vector3; from: Vector3; to: Vector3; t: number; height: number }[] = [];
  private stride = 0;
  private last: [number, number] | null = null;

  constructor(private node: (name: string) => Object3D, private index: number) {}

  /** Model units from a world point, for the robot as it now stands. */
  private local(point: Vector3, actor: Actor): Vector3 {
    const p = point.clone();
    p.x -= actor.x;
    p.z -= actor.z;
    p.applyAxisAngle(new Vector3(0, 1, 0), -actor.yaw);
    return p.divideScalar(actor.desk.scale);
  }

  private world(x: number, z: number, actor: Actor): Vector3 {
    const s = actor.desk.scale;
    const c = Math.cos(actor.yaw);
    const n = Math.sin(actor.yaw);
    return new Vector3(actor.x + (x * c + z * n) * s, 0, actor.z + (-x * n + z * c) * s);
  }

  /** Where the feet are on the floor while standing or walking. */
  private step(actor: Actor, dt: number): [Vector3, Vector3] {
    const s = actor.desk.scale;
    const dx = this.last ? actor.x - this.last[0] : 0;
    const dz = this.last ? actor.z - this.last[1] : 0;
    this.last = [actor.x, actor.z];
    const moved = Math.hypot(dx, dz);
    const speed = dt > 0 ? moved / dt : 0;
    const walking = actor.sit < 0.02 && speed > 0.12;
    if (!this.feet.length || actor.sit > 0.5 || moved > 0.6) {
      this.feet = [1, -1].map((side) => {
        const at = this.world(side * 0.1, 0.02, actor);
        return { world: at, from: at.clone(), to: at.clone(), t: 1, height: 0 };
      });
    }
    // one step's length grows with the pace; the foot lands that far ahead
    const length = Math.min(0.42, 0.2 + speed * 0.075) * s;
    if (walking) this.stride += moved / (2 * length);
    else this.stride = Math.ceil(this.stride * 2) / 2;
    this.feet.forEach((foot, i) => {
      const side = i ? -1 : 1;
      const rest = this.world(side * 0.1, 0.02, actor);
      if (walking) {
        const phase = (this.stride + i * 0.5) % 1;
        const swinging = phase < 0.5;
        if (swinging) {
          const done = phase * 2;
          if (foot.t >= 1 || done < foot.t) foot.from.copy(foot.world);
          const ahead = (1 - done) * length + length * 0.5;
          foot.to.set(rest.x + (dx / moved) * ahead, 0, rest.z + (dz / moved) * ahead);
          foot.t = done;
          foot.world.lerpVectors(foot.from, foot.to, ease(done));
          foot.height = Math.sin(Math.PI * done) * (0.05 + Math.min(0.05, speed * 0.02));
        } else {
          // planted: it does not move at all
          if (foot.t < 1) foot.world.copy(foot.to);
          foot.t = 1;
          foot.height = 0;
        }
        return;
      }
      const other = this.feet[1 - i]!;
      if (foot.t >= 1 && other.t >= 1 && foot.world.distanceTo(rest) > 0.07) {
        foot.from.copy(foot.world);
        foot.to.copy(rest);
        foot.t = 0;
      }
      if (foot.t < 1) {
        foot.t = Math.min(1, foot.t + dt / 0.18);
        foot.world.lerpVectors(foot.from, foot.to, ease(foot.t));
        foot.height = Math.sin(Math.PI * foot.t) * 0.045;
      }
    });
    return [this.feet[0]!.world.clone().setY(this.feet[0]!.height), this.feet[1]!.world.clone().setY(this.feet[1]!.height)];
  }

  /** Puts the bones where they belong now and says what the face and hands show. */
  move(actor: Actor, time: number, dt: number, camera: Vector3, around: Pick<Around, 'other' | 'reach'>): Pose {
    const s = actor.desk.scale;
    const t = time - actor.since;
    const clock = time + this.index * 1.7;
    const viewer = Math.max(-1.35, Math.min(1.35, wrap(Math.atan2(camera.x - actor.x, camera.z - actor.z) - actor.yaw)));
    const target = pose(actor, { t, clock, viewer, ...around });

    const feet = this.step(actor, dt);
    const sit = actor.sit;
    const moving = sit < 0.02 && actor.speed > 0.15;

    // ---- pelvis
    const bob = moving ? Math.abs(Math.sin(this.stride * Math.PI * 2)) * 0.022 : 0;
    const standing = moving ? WALK + bob : STAND;
    const hips = standing + (actor.hips - standing) * ease(sit) + (actor.where === 'desk' && sit >= 1 ? 0 : 0);
    const pelvis = new Vector3(0, hips, 0);
    this.node('Hips').position.copy(pelvis);

    // ---- torso and head, damped
    const k = damp(dt, 0.13);
    // something landed on the desk: a glance up and a small nod
    const got = time - actor.got;
    if (got < 1.2 && actor.where === 'desk' && sit > 0.9) target.head = [target.head[0] + (got < 0.5 ? -0.34 * Math.sin((Math.PI * got) / 0.5) : 0.26 * Math.sin((Math.PI * (got - 0.5)) / 0.7)), target.head[1], target.head[2]];
    const lean = moving ? 0.05 + actor.speed * 0.03 : 0;
    const sway = moving ? Math.sin(this.stride * Math.PI * 2) * 0.09 : 0;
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
        at.z += side * -Math.sin(this.stride * Math.PI * 2) * 0.13;
      }
      if (!held) held = this.hands[i] = { at: at.clone(), turn: turn.clone() };
      const fast = damp(dt, actor.gesture === 'work' || actor.gesture === 'wave' ? 0.055 : 0.11);
      held.at.lerp(at, fast);
      held.turn.slerp(turn, fast);

      const wrist = held.at.clone().add(lift);
      const inTorso = wrist.sub(pelvis).applyQuaternion(inverse);
      const shoulder = new Vector3(side * rig.shoulder[0]!, rig.shoulder[1]! - HIPS.y, rig.shoulder[2]!);
      const { mid, end } = bend(shoulder, inTorso, UPPER, FORE, new Vector3(side * 0.63, -0.77, -0.1));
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
      // seated: feet forward of the seat, flat on the floor where they reach it
      const seated = new Vector3(side * rig.ankle[0]!, ANKLE, rig.ankle[2]!);
      if (actor.where === 'desk' && actor.gesture === 'spin') seated.y += 0.1;
      const ankle = floor.lerp(seated, ease(clamp01(sit)));
      const root = new Vector3(side * rig.hip[0]!, hips + rig.hip[1]! - HIPS.y, rig.hip[2]!);
      const { mid, end } = bend(root, ankle, THIGH, SHIN, new Vector3(side * 0.12, 0.35, 1));
      const thigh = new Quaternion().setFromUnitVectors(DOWN, mid.clone().sub(root).normalize());
      const shin = new Quaternion().setFromUnitVectors(DOWN, end.sub(mid).normalize());
      const suffix = side > 0 ? 'L' : 'R';
      this.node(`Hip${suffix}`).quaternion.copy(thigh);
      this.node(`Knee${suffix}`).quaternion.copy(thigh.clone().invert().multiply(shin));
      this.node(`Ankle${suffix}`).quaternion.copy(shin.clone().invert());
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

const UP = new Vector3(0, 1, 0);

/** Where the wrist goes to put the hand on a mug standing at `mug`, in seated model units. */
export function reachFor(actor: Actor, mug: Vector3 | undefined): Vec {
  if (!mug) return [-0.3, 0.78, 0.3];
  const local = mug.clone();
  local.x -= actor.x;
  local.z -= actor.z;
  local.applyAxisAngle(UP, -actor.yaw).divideScalar(actor.desk.scale);
  const side = local.x < 0 ? -1 : 1;
  const hips = actor.sit > 0.5 ? actor.hips : 0.75;
  return [local.x + (local.x < -0.1 || side > 0 ? -side * 0.03 : 0), local.y + 0.07 - (hips - SIT_HIPS), local.z - 0.09];
}

/** Yaw toward whoever is being talked to, relative to the body. */
export const toOther = (actor: Actor): number | null =>
  actor.lookAt ? wrap(Math.atan2(actor.lookAt[0] - actor.x, actor.lookAt[1] - actor.z) - actor.yaw) : null;

/** Where the box with someone's things is, from the palms, all in the robot's own units. */
export function boxAt(actor: Actor, left: Vector3, right: Vector3): Vector3 {
  if (actor.gesture === 'pack') return new Vector3(0, 0.86, 0.45);
  const between = actor.gesture === 'wave' ? left.clone() : left.clone().add(right).multiplyScalar(0.5);
  return between.add(new Vector3(0, 0.04, 0.05));
}
