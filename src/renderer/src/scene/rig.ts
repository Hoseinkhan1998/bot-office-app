// Draws a robot: its bones are moved by `skeleton.ts`, this adds colours, a face and
// what it holds.
import {
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  BoxGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import rig from '../../../../assets/rig.json';
import type { Actor } from '../../../shared/office/world';
import type { Look } from '../../../shared/office/types';
import { faceTexture, type Face } from '../textures';
import { dims } from './light';
import type { Around, Vec } from './poser';
import { boxAt, Skeleton } from './skeleton';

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
  private bones: Skeleton;
  private faded = 1;
  private blinkAt: number;

  constructor(model: Object3D, look: Look, private index: number) {
    this.bones = new Skeleton((name) => this.node(name), index);
    const root = model.clone(true);
    this.face = faceTexture(look.face);
    const faceMaterial = new MeshBasicMaterial({ map: this.face.texture, side: DoubleSide });
    faceMaterial.color.setScalar(1.35);
    dims(faceMaterial, 0.82);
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

  update(actor: Actor, time: number, dt: number, camera: Vector3, around: Pick<Around, 'other' | 'reach'>): void {
    const s = actor.desk.scale;
    this.group.position.set(actor.x, 0, actor.z);
    this.group.rotation.y = actor.yaw;
    this.group.scale.setScalar(s);
    this.fade(actor.fade);

    const t = time - actor.since;
    const clock = time + this.index * 1.7;
    const target = this.bones.move(actor, time, dt, camera, around);
    const { hips, sit } = this.bones;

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
      box.position.copy(boxAt(actor, left, right));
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
