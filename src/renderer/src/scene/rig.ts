// Puts a jointed robot model into a pose: legs that step without sliding, arms that
// reach, and damped changes between everything.
import {
  CanvasTexture,
  DoubleSide,
  Euler,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  BoxGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import rig from '../../../../assets/rig.json';
import { SIT_HIPS, type Actor } from '../../../shared/office/world';
import type { Look } from '../../../shared/office/types';
import { faceTexture, type Face } from '../textures';
import { pose, type Around, type Hand, type Vec } from './poser';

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

function canvasTexture(size: number, draw: (c: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('2D canvas is unavailable');
  draw(c);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

type MarkKind = 'question' | 'warning' | 'sleep' | 'spark';

let marks: Record<MarkKind, CanvasTexture> | null = null;
function markTextures(): Record<MarkKind, CanvasTexture> {
  const bubble = (color: string, text: string, ink: string, size = 84) =>
    canvasTexture(128, (c) => {
      c.fillStyle = color;
      c.strokeStyle = '#ffffff';
      c.lineWidth = 8;
      c.beginPath();
      c.arc(64, 60, 52, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = ink;
      c.font = `800 ${size}px "Segoe UI", sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, 64, 64);
    });
  marks ??= {
    question: bubble('#2f7fe0', '?', '#ffffff'),
    warning: canvasTexture(128, (c) => {
      c.fillStyle = '#ffb62e';
      c.strokeStyle = '#ffffff';
      c.lineWidth = 8;
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(64, 8);
      c.lineTo(122, 112);
      c.lineTo(6, 112);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = '#3a1a05';
      c.fillRect(57, 42, 14, 38);
      c.beginPath();
      c.arc(64, 95, 8, 0, Math.PI * 2);
      c.fill();
    }),
    sleep: bubble('#6b5fb5', 'z', '#ffffff'),
    spark: bubble('#3fa33a', '✓', '#ffffff', 72),
  };
  return marks;
}

let blob: CanvasTexture | null = null;
function blobTexture(): CanvasTexture {
  blob ??= canvasTexture(128, (c) => {
    const gradient = c.createRadialGradient(64, 64, 6, 64, 64, 62);
    gradient.addColorStop(0, 'rgba(30,14,4,0.55)');
    gradient.addColorStop(0.6, 'rgba(30,14,4,0.28)');
    gradient.addColorStop(1, 'rgba(30,14,4,0)');
    c.fillStyle = gradient;
    c.fillRect(0, 0, 128, 128);
  });
  return blob;
}

function slab(color: string, w: number, h: number, d: number, at: Vec = [0, 0, 0], glow = false): Mesh {
  const material = glow ? new MeshBasicMaterial({ color }) : new MeshStandardMaterial({ color, roughness: 0.6 });
  const mesh = new Mesh(new BoxGeometry(w, h, d), material);
  mesh.position.set(...at);
  mesh.castShadow = !glow;
  return mesh;
}

function group(...children: Object3D[]): Group {
  const g = new Group();
  g.add(...children);
  return g;
}

/** Things that exist only while in use. */
function props() {
  return {
    phone: group(slab('#22262f', 0.075, 0.125, 0.014), slab('#8fe6ff', 0.062, 0.105, 0.003, [0, 0, -0.0085], true)),
    box: group(
      slab('#c29058', 0.3, 0.15, 0.2),
      slab('#a97843', 0.31, 0.025, 0.21, [0, 0.07, 0]),
      slab('#e8d5ac', 0.055, 0.152, 0.202),
    ),
    folder: group(
      slab('#e2a01c', 0.34, 0.012, 0.23, [0, -0.006, 0]),
      slab('#f7f3e8', 0.15, 0.006, 0.2, [-0.078, 0.004, 0]),
      slab('#f7f3e8', 0.15, 0.006, 0.2, [0.078, 0.004, 0]),
    ),
    pad: group(slab('#f7f3e8', 0.14, 0.012, 0.18), slab('#2f7fe0', 0.14, 0.014, 0.025, [0, 0, -0.078])),
  };
}

export class Rig {
  readonly group = new Group();
  /** World position between the right hand's fingers, where a mug is held. */
  readonly grip = new Vector3();
  private nodes: Record<string, Object3D> = {};
  private face: Face;
  private materials: Material[] = [];
  private marks: Sprite;
  private shadow: Mesh;
  private props = props();
  private hands: { at: Vector3; turn: Quaternion }[] = [];
  private torso = new Euler();
  private head = new Euler();
  private feet: { world: Vector3; from: Vector3; to: Vector3; t: number; height: number }[] = [];
  private stride = 0;
  private last: [number, number] | null = null;
  private faded = 1;
  private blinkAt: number;

  constructor(model: Object3D, look: Look, private index: number) {
    const root = model.clone(true);
    this.face = faceTexture(look.face);
    const faceMaterial = new MeshBasicMaterial({ map: this.face.texture, side: DoubleSide });
    faceMaterial.color.setScalar(1.35);
    const accent = new MeshStandardMaterial({ color: look.color, roughness: 0.24, metalness: 0.05, side: DoubleSide });
    const own = new Map<string, Material>();
    root.traverse((object) => {
      this.nodes[object.name] = object;
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      const source = mesh.material as MeshStandardMaterial;
      let material = own.get(source.name);
      if (!material) {
        if (source.name === 'face') material = faceMaterial;
        else if (source.name === 'accent') material = accent;
        else {
          const copy = source.clone();
          copy.side = DoubleSide;
          copy.envMapIntensity = 1.1;
          material = copy;
        }
        own.set(source.name, material);
      }
      mesh.material = material;
      mesh.castShadow = source.name !== 'face' && source.name !== 'visor';
      mesh.receiveShadow = source.name !== 'face';
    });
    this.materials = [...own.values()];
    const show: Record<string, boolean> = {
      Cups: true,
      Band: look.headphones === 'band',
      AntennaBall: look.antenna === 'ball',
      AntennaSprout: look.antenna === 'sprout',
      Glasses: look.glasses,
      Star: look.star,
      BowTie: look.bowtie,
    };
    for (const [name, visible] of Object.entries(show)) this.node(name).visible = visible;

    this.marks = new Sprite(new SpriteMaterial({ map: markTextures().question, transparent: true, depthWrite: false }));
    this.marks.scale.setScalar(0.24);
    this.marks.visible = false;
    this.shadow = new Mesh(
      new PlaneGeometry(0.75, 0.75),
      new MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.raycast = () => {};
    for (const prop of Object.values(this.props)) prop.visible = false;
    this.group.add(root, this.marks, this.shadow, ...Object.values(this.props));
    this.blinkAt = 3.6 + (index % 4) * 0.7;
  }

  dispose(): void {
    for (const material of this.materials) material.dispose();
    this.face.texture.dispose();
    this.marks.material.dispose();
    this.shadow.geometry.dispose();
    (this.shadow.material as Material).dispose();
    for (const prop of Object.values(this.props)) {
      for (const child of prop.children as Mesh[]) {
        child.geometry.dispose();
        (child.material as Material).dispose();
      }
    }
  }

  private node(name: string): Object3D {
    const found = this.nodes[name];
    if (!found) throw new Error(`robot.glb has no node "${name}"`);
    return found;
  }

  private fade(opacity: number): void {
    if (opacity === this.faded) return;
    this.faded = opacity;
    for (const material of this.materials) {
      material.transparent = opacity < 1;
      material.opacity = opacity;
      material.needsUpdate = true;
    }
  }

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

  update(actor: Actor, time: number, dt: number, camera: Vector3, around: Pick<Around, 'other' | 'reach'>): void {
    const s = actor.desk.scale;
    this.group.position.set(actor.x, 0, actor.z);
    this.group.rotation.y = actor.yaw;
    this.group.scale.setScalar(s);
    this.fade(actor.fade);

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

    // ---- face
    const blink = clock % this.blinkAt < 0.13;
    const eyes = target.face.eyes;
    this.face.draw(blink && eyes !== 'arc' && eyes !== 'sleepy' ? { ...target.face, eyes: 'closed' } : target.face);

    // ---- things in the hands
    this.group.updateMatrixWorld(true);
    const palm = (suffix: 'L' | 'R') => this.group.worldToLocal(this.node(`Wrist${suffix}`).localToWorld(new Vector3(0, -0.004, rig.palm)));
    const right = palm('R');
    const left = palm('L');
    this.node('WristR').localToWorld(this.grip.set(0.035, -0.045, rig.palm + 0.03));
    const between = left.clone().add(right).multiplyScalar(0.5);
    const { phone, box, folder, pad } = this.props;
    phone.visible = actor.holding === 'phone' && t > 0.2;
    phone.position.copy(between).add(new Vector3(0, 0.035, 0.02));
    phone.rotation.set(-0.55, 0, 0);
    box.visible = actor.holding === 'box';
    if (box.visible) {
      if (actor.gesture === 'pack') box.position.set(0, 0.86, 0.45);
      else box.position.copy(actor.gesture === 'wave' ? left : between).add(new Vector3(0, 0.04, 0.05));
    }
    folder.visible = target.prop === 'folder';
    folder.position.copy(between).add(new Vector3(0, 0.035, 0.015));
    folder.rotation.set(-0.95, 0, 0);
    pad.visible = target.prop === 'pad' && actor.where === 'desk';
    const writer = actor.role === 'pm' ? -1 : -actor.desk.mouse;
    pad.position.set(writer * 0.27, (0.7 * s + 0.008) / s, 0.4);

    // ---- the mark over the head, and the floor shadow
    const kind =
      actor.activity === 'waiting' ? 'question'
      : actor.activity === 'error' ? 'warning'
      : actor.activity === 'done' ? 'spark'
      : actor.gesture === 'doze' && t > 2 ? 'sleep'
      : null;
    this.marks.visible = kind !== null;
    if (kind) {
      this.marks.material.map = markTextures()[kind];
      this.marks.position.set(0, hips + 1.04 + Math.sin(clock * 2.4) * 0.025, 0);
      this.marks.material.opacity = actor.fade;
    }
    this.shadow.position.set(0, 0.012 / s, actor.where === 'desk' ? 0.1 : 0);
    (this.shadow.material as MeshBasicMaterial).opacity = (1 - sit * 0.75) * actor.fade;
  }
}
