// Looks at the bodies: every robot as solid balls taken from its posed bones, against
// the furniture, chairs and doors where they really are, against the other robots and
// against itself. Contact that is wanted is on a short list with a depth.
import { Vector3, type Group, type Object3D } from 'three';
import rig from '../../assets/rig.json';
import { bare, boxAt, reachFor, Skeleton, toOther } from '../../src/renderer/src/scene/skeleton';
import { axisOf, DESKS, SPOUT, type Desk } from '../../src/shared/office/spots';
import type { Actor, World } from '../../src/shared/office/world';
import { room, Solid, type P3 } from './solid';

type Ball = [x: number, y: number, z: number, r: number];

/** Depth in metres that is only the coarseness of balls and grid. */
export const SLACK = 0.015;

const line = (length: number, r: number, from = 0, step = 0.04): Ball[] => {
  const n = Math.max(1, Math.round((length - from) / step));
  return Array.from({ length: n + 1 }, (_, i): Ball => [0, -(from + ((length - from) * i) / n), 0, r]);
};
const far = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const both = (of: (side: number) => Ball[]) => ({ L: of(1), R: of(-1) });

const upper = line(far(rig.shoulder, rig.elbow), 0.041);
const fore = line(far(rig.elbow, rig.wrist), 0.039, 0.02);
const thigh = line(far(rig.hip, rig.knee), 0.05);
const shin = line(far(rig.knee, rig.ankle) - 0.02, 0.045);
const hand = both((s) => [
  ...[-0.018, 0.018].flatMap((x): Ball[] => [[-s * 0.012 + x, -0.004, 0.03, 0.022], [-s * 0.012 + x, -0.004, 0.07, 0.022]]),
  ...[-1, 0, 1].map((i): Ball => [-s * 0.012 + i * 0.024, -0.016, 0.1, 0.01]),
]);
const foot: Ball[] = [
  ...[-0.02, 0.03, 0.08].flatMap((z): Ball[] => [[-0.017, -0.062, z, 0.044], [0.017, -0.062, z, 0.044]]),
  ...[-0.045, 0.03, 0.105].flatMap((z): Ball[] => [[-0.036, -0.093, z, 0.022], [0.036, -0.093, z, 0.022]]),
];

/** The robot of assets/blender/robot.py, bone by bone. */
const BODY: [part: string, node: string, balls: Ball[]][] = [
  ['hips', 'Hips', [[-0.045, 0, -0.01, 0.068], [0.045, 0, -0.01, 0.068], [0, 0, -0.03, 0.068]]],
  ['torso', 'Torso', [[-0.03, 0.13, -0.01, 0.112], [0.03, 0.13, -0.01, 0.112], [-0.03, 0.185, -0.01, 0.12], [0.03, 0.185, -0.01, 0.12], [-0.025, 0.24, -0.01, 0.115], [0.025, 0.24, -0.01, 0.115]]],
  ['head', 'Head', [[-0.045, 0.2, 0, 0.187], [0, 0.2, 0, 0.197], [0.045, 0.2, 0, 0.187], ...[-1, 1].flatMap((s) => [-0.045, 0.045].flatMap((y): Ball[] => [[s * 0.222, 0.2 + y, 0.03, 0.036], [s * 0.222, 0.2 + y, -0.03, 0.036]]))]],
  ...(['L', 'R'] as const).flatMap((s): [string, string, Ball[]][] => [
    [`upper arm ${s}`, `Shoulder${s}`, upper],
    [`forearm ${s}`, `Elbow${s}`, fore],
    [`hand ${s}`, `Wrist${s}`, hand[s]],
    [`thigh ${s}`, `Hip${s}`, thigh],
    [`shin ${s}`, `Knee${s}`, shin],
    [`foot ${s}`, `Ankle${s}`, foot],
  ]),
];
const BOX: Ball[] = [-0.08, 0, 0.08].flatMap((x): Ball[] => [[x, 0, -0.03, 0.072], [x, 0, 0.03, 0.072]]);

interface Placed {
  part: string;
  /** World x, y, z, r one after another. */
  balls: Float64Array;
}

interface Body {
  skeleton: Skeleton;
  group: Group;
  node: (name: string) => Object3D;
  placed: Placed[];
  soles: [Vector3, Vector3] | null;
  key: string;
}

export interface Fault {
  who: string;
  part: string;
  other: string;
  depth: number;
  from: number;
  to: number;
  at: P3;
  scene: string;
}

const CAMERA = new Vector3(0, 2.4, 0);

/** Parts of the room that nobody can walk into or that move by themselves. */
const SKIP = /^(city|clock|floor|rugset|doormat|landing|roof|hand_|door_|chair_|glazing)|_mug$/;

const setup = (() => {
  let made: ReturnType<typeof make> | null = null;
  const make = () => {
    const r = room();
    const all = [...r.parts].filter(([name]) => !SKIP.test(name)).flatMap(([, parts]) => parts);
    const still = Solid.cached('room', all, [-5, -0.05, -17.9], [8.3, 1.9, -1], 0.025, [0.5, 1.5, -4.5]);
    const own = (name: string, cell: number, reach: number, height: number) => {
      const o = r.origin.get(name)!;
      const parts = r.parts.get(name)!.map((p) => ({ label: name, corners: p.corners.map((v, i) => v - o[i % 3]!) }));
      return { origin: o, parts, solid: Solid.cached(name, parts, [-reach, -0.03, -reach], [reach, height, reach], cell, [-reach + 0.03, 0.8, -reach + 0.03]) };
    };
    const chairs = new Map(DESKS.map((d) => {
      const c = own(`chair_${d.id}`, 0.0125, 0.55, 1.3);
      // its surface as points a few centimetres apart
      const seen = new Map<string, P3>();
      for (const p of c.parts) for (let i = 0; i < p.corners.length; i += 3) {
        const q: P3 = [p.corners[i]!, p.corners[i + 1]!, p.corners[i + 2]!];
        seen.set(q.map((v) => Math.round(v / 0.035)).join(), q);
      }
      return [d.id, { ...c, points: [...seen.values()] }] as const;
    }));
    const doors = new Map((['entrance', 'pm', 'ceo'] as const).map((id) => {
      const d = own(`door_${id}`, 0.02, 1.35, 1.9);
      return [id, { ...d, swing: r.swing.get(`door_${id}`)! }] as const;
    }));
    const mugs = new Map(DESKS.map((d) => [d.id, new Vector3(...r.origin.get(`item_${d.id}_mug`)!)] as const));
    return { still, chairs, doors, mugs };
  };
  return () => (made ??= make());
})();

/** How the app places a desk's chair. */
function chairAt(world: World, desk: Desk): { x: number; z: number; turn: number } {
  const state = world.desks.get(desk.id)!.chair;
  const [x, z] = axisOf(desk, state);
  return { x, z, turn: state.turn };
}

const SOFT = /sofaTeal|mustard|Fabric/;
const smooth = (p: number) => p * p * (3 - 2 * p);

/** Metres two things may sink into each other because they are meant to touch. */
function wanted(part: string, other: 'seat' | 'desk' | 'other'): number {
  if (other === 'seat') {
    if (part === 'hips' || part.startsWith('thigh')) return 0.045;
    if (part === 'torso') return 0.04;
    if (part.startsWith('hand') || part.startsWith('forearm')) return 0.02;
  }
  if (other === 'desk' && part.startsWith('hand')) return 0.02;
  return 0;
}

export class Bodies {
  readonly faults: Fault[] = [];
  /** Metres a planted foot slid, worst seen in one second. */
  private open = new Map<string, Fault>();
  private bodies = new Map<string, Body>();
  private index = 0;
  private last = -Infinity;
  private tick = 0;
  private chairKeys = new Map<string, string>();

  /** `margin` asks for that much room more than touching, used to choose ways and places. */
  constructor(private world: World, private margin = 0) {}

  /** The posed skeleton of one robot, for tests that look at it. */
  body(id: string): Body | undefined {
    return this.bodies.get(id);
  }

  private found(who: string, part: string, other: string, depth: number, at: P3, scene: string): void {
    const key = `${who}|${part}|${other}`;
    const open = this.open.get(key);
    const { time } = this.world;
    if (open && time - open.to < 0.6) {
      open.to = time;
      if (depth > open.depth) {
        open.depth = depth;
        open.at = at;
      }
      return;
    }
    const fault = { who, part, other, depth, from: time, to: time, at, scene };
    this.open.set(key, fault);
    this.faults.push(fault);
  }

  /** Call after every step of the world. */
  look(): void {
    const { world } = this;
    const { still, chairs, doors, mugs } = setup();
    const dt = Math.min(world.time - this.last, 0.1);
    this.last = world.time;
    this.tick++;
    const spout = new Vector3(...SPOUT);
    const v = new Vector3();
    const active: { a: Actor; body: Body; moved: boolean }[] = [];
    for (const a of world.actors.values()) {
      if (a.where === 'queued' || a.where === 'gone') continue;
      let body = this.bodies.get(a.id);
      if (!body) {
        const made = bare();
        body = { ...made, skeleton: new Skeleton(made.node, this.index++), placed: BODY.map(([part, , balls]) => ({ part, balls: new Float64Array(balls.length * 4) })), soles: null, key: '' };
        this.bodies.set(a.id, body);
      }
      const { group, skeleton, node, placed } = body;
      group.position.set(a.x, 0, a.z);
      group.rotation.y = a.yaw;
      group.scale.setScalar(a.desk.scale);
      const mug = a.reach === 'spout' || a.mug === 'spout' ? spout : mugs.get(a.desk.id);
      skeleton.move(a, world.time, dt, CAMERA, { other: toOther(a), reach: reachFor(a, mug) });
      const chair = world.desks.get(a.desk.id)!.chair;
      const key = `${a.x},${a.z},${a.yaw},${a.sit},${chair.back},${chair.turn}`;
      const moved = key !== body.key;
      body.key = key;
      // someone who only works at a desk is looked at a few times a second
      if (!moved && a.gesture !== 'reach' && this.tick % 5) {
        active.push({ a, body, moved: false });
        continue;
      }
      group.updateMatrixWorld(true);
      const put = (into: Placed, from: Object3D, balls: Ball[]) => {
        balls.forEach((ball, i) => {
          v.set(ball[0], ball[1], ball[2]).applyMatrix4(from.matrixWorld).toArray(into.balls, i * 4);
          into.balls[i * 4 + 3] = ball[3] * a.desk.scale;
        });
      };
      BODY.forEach(([, name, balls], i) => put(placed[i]!, node(name), balls));
      placed.length = BODY.length;
      if (a.holding === 'box') {
        const palm = (s: string) => group.worldToLocal(node(`Wrist${s}`).localToWorld(new Vector3(0, -0.004, rig.palm)));
        const at = boxAt(a, palm('L'), palm('R'));
        const box = { part: 'box', balls: new Float64Array(BOX.length * 4) };
        put(box, group, BOX.map(([x, y, z, r]): Ball => [x + at.x, y + at.y, z + at.z, r]));
        placed.push(box);
      }
      active.push({ a, body, moved: true });
    }

    for (const { a, body, moved } of active) {
      const scene = `${a.scene}/${a.gesture}/${a.where}`;
      if (!moved) continue;
      this.feet(a, body, scene);
      for (const { part, balls } of body.placed) {
        for (let i = 0; i < balls.length; i += 4) {
          const x = balls[i]!, y = balls[i + 1]!, z = balls[i + 2]!, r = balls[i + 3]!;
          if (y - r < -SLACK) this.found(a.id, part, 'floor', r - y, [x, y, z], scene);
          const depth = r - still.distance(x, y, z);
          if (depth > SLACK - this.margin) {
            const label = still.nearest(x, y, z);
            const kind = label.startsWith(`desk_${a.desk.id}`) || label.startsWith(`item_${a.desk.id}`) ? 'desk' : a.seat && SOFT.test(label) ? 'seat' : 'other';
            const may = wanted(part, kind);
            if (depth > SLACK + may - (may ? 0 : this.margin)) this.found(a.id, part, label, depth, [x, y, z], scene);
          }
          for (const d of DESKS) {
            if (Math.abs(d.home[0] - x) > 1.7 || Math.abs(d.home[1] - z) > 1.7) continue;
            const at = chairAt(world, d);
            const dx = x - at.x, dz = z - at.z;
            if (Math.hypot(dx, dz) > 0.8) continue;
            const c = Math.cos(at.turn), s = Math.sin(at.turn);
            const deep = r - chairs.get(d.id)!.solid.distance(dx * c - dz * s, y, dx * s + dz * c);
            if (deep > SLACK + (d === a.desk ? wanted(part, 'seat') : 0)) this.found(a.id, part, d === a.desk ? 'own chair' : `chair ${d.id}`, deep, [x, y, z], scene);
          }
          for (const [id, door] of doors) {
            const dx = x - door.origin[0], dz = z - door.origin[2];
            if (Math.hypot(dx, dz) > 1.6) continue;
            const turn = door.swing * smooth(world.doors[id]);
            const c = Math.cos(turn), s = Math.sin(turn);
            const deep = r - door.solid.distance(dx * c - dz * s, y, dx * s + dz * c);
            if (deep > SLACK) this.found(a.id, part, `door ${id}`, deep, [x, y, z], scene);
          }
        }
      }
      this.itself(a, body, scene);
    }

    // one another
    for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
      const p = active[i]!, q = active[j]!;
      if (!p.moved && !q.moved) continue;
      if (Math.hypot(p.a.x - q.a.x, p.a.z - q.a.z) > 1.7) continue;
      for (const m of p.body.placed) for (const n of q.body.placed) {
        const hit = deepest(m.balls, n.balls);
        if (hit && hit.depth > SLACK) this.found(p.a.id, m.part, `${q.a.id}'s ${n.part}`, hit.depth, hit.at, `${p.a.scene}/${p.a.where} ${q.a.scene}/${q.a.where}`);
      }
    }

    // chairs that moved, against the room and the other chairs
    for (const d of DESKS) {
      const at = chairAt(world, d);
      const key = `${at.x},${at.z},${at.turn}`;
      if (this.chairKeys.get(d.id) === key) continue;
      const first = !this.chairKeys.has(d.id);
      this.chairKeys.set(d.id, key);
      if (first) continue;
      const c = Math.cos(at.turn), s = Math.sin(at.turn);
      const scene = world.actors.get(world.desks.get(d.id)!.owner ?? '')?.scene ?? '';
      const others = DESKS.filter((o) => o !== d && Math.hypot(o.home[0] - d.home[0], o.home[1] - d.home[1]) < 3.2).map((o) => ({ o, at: chairAt(world, o) }));
      for (const [px, y, pz] of chairs.get(d.id)!.points) {
        const x = at.x + px * c + pz * s, z = at.z - px * s + pz * c;
        const deep = 0.01 - still.distance(x, y, z);
        if (deep > SLACK - this.margin) this.found(`chair ${d.id}`, 'chair', still.nearest(x, y, z), deep, [x, y, z], scene);
        for (const { o, at: b } of others) {
          const dx = x - b.x, dz = z - b.z;
          if (Math.hypot(dx, dz) > 0.6) continue;
          const c2 = Math.cos(b.turn), s2 = Math.sin(b.turn);
          const hit = 0.01 - chairs.get(o.id)!.solid.distance(dx * c2 - dz * s2, y, dx * s2 + dz * c2);
          if (hit > SLACK - this.margin) this.found(`chair ${d.id}`, 'chair', `chair ${o.id}`, hit, [x, y, z], scene);
        }
      }
    }
  }

  /** Hands inside the thighs, arms through the chest and the like. */
  private itself(a: Actor, body: Body, scene: string): void {
    const of = (part: string) => body.placed.find((p) => p.part === part)!.balls;
    const test = (one: string, two: string, may: number) => {
      const hit = deepest(of(one), of(two));
      if (hit && hit.depth > SLACK + may) this.found(a.id, one, `own ${two}`, hit.depth, hit.at, scene);
    };
    for (const s of ['L', 'R'] as const) {
      const o = s === 'L' ? 'R' : 'L';
      for (const leg of ['thigh L', 'thigh R', 'shin L', 'shin R', 'hips']) {
        test(`hand ${s}`, leg, 0.005);
        test(`forearm ${s}`, leg, 0.005);
      }
      test(`hand ${s}`, 'torso', 0.005);
      test(`forearm ${s}`, 'torso', 0.02);
      test(`hand ${s}`, 'head', 0.01);
      test(`forearm ${s}`, 'head', 0.01);
      test(`hand ${s}`, `forearm ${o}`, 0.005);
    }
    test('hand L', 'hand R', 0.012);
    test('shin L', 'shin R', 0);
    test('foot L', 'foot R', 0);
    test('foot L', 'shin R', 0);
    test('foot R', 'shin L', 0);
    if (a.holding === 'box') for (const part of ['torso', 'head', 'thigh L', 'thigh R']) test('box', part, 0.01);
  }

  /** A foot that is on the floor stays where it is. */
  private feet(a: Actor, body: Body, scene: string): void {
    const now = (['L', 'R'] as const).map((s) => body.node(`Ankle${s}`).getWorldPosition(new Vector3())) as [Vector3, Vector3];
    const flat = rig.ankle[1]! * a.desk.scale + 0.006;
    if (body.soles && a.fade === 1) {
      now.forEach((p, i) => {
        const was = body.soles![i]!;
        const slid = Math.hypot(p.x - was.x, p.z - was.z);
        if (p.y < flat && was.y < flat && slid > 0.006) this.found(a.id, `foot ${i ? 'R' : 'L'}`, 'slides', slid, [p.x, p.y, p.z], scene);
      });
    }
    body.soles = now;
  }
}

function deepest(m: Float64Array, n: Float64Array): { depth: number; at: P3 } | null {
  let depth = 0;
  let at: P3 | null = null;
  for (let i = 0; i < m.length; i += 4) for (let j = 0; j < n.length; j += 4) {
    const dx = m[i]! - n[j]!, dy = m[i + 1]! - n[j + 1]!, dz = m[i + 2]! - n[j + 2]!;
    const r = m[i + 3]! + n[j + 3]!;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= r * r) continue;
    const deep = r - Math.sqrt(d2);
    if (deep > depth) {
      depth = deep;
      at = [n[j]! + dx / 2, n[j + 1]! + dy / 2, n[j + 2]! + dz / 2];
    }
  }
  return at && { depth, at };
}

/** The faults as lines, the same kind counted together, the deepest first. */
export function summary(faults: Fault[], seedOf?: Map<Fault, number>): string[] {
  const kinds = new Map<string, { n: number; worst: Fault }>();
  for (const f of faults) {
    const key = `${f.part.replace(/ [LR]$/, '')} × ${f.other.replace(/^.*'s /, 'another ').replace(/ [LR]$/, '')} [${f.scene}]`;
    const kind = kinds.get(key);
    if (!kind) kinds.set(key, { n: 1, worst: f });
    else {
      kind.n++;
      if (f.depth > kind.worst.depth) kind.worst = f;
    }
  }
  return [...kinds].sort((a, b) => b[1].worst.depth - a[1].worst.depth).map(([key, { n, worst }]) =>
    `${n}× ${(worst.depth * 100).toFixed(1)} cm  ${key}  ${worst.who} at ${worst.at.map((v) => v.toFixed(2)).join(',')} t=${worst.from.toFixed(2)}${seedOf ? ` seed ${seedOf.get(worst)}` : ''}`);
}
