// Handles on the parts of the built office that move or redraw.
import {
  Box3,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector3,
  type Object3D,
  type Texture,
} from 'three';
import { DESKS } from '../../../shared/office/spots';

export interface Item {
  node: Object3D;
  home: Vector3;
}

export interface Stage {
  chairs: Map<string, { node: Object3D; home: Vector3 }>;
  doors: Map<'entrance' | 'pm' | 'ceo', Object3D>;
  /** The loose things of each desk, the mug first. */
  items: Map<string, Item[]>;
  mugs: Map<string, Item & { paint: (color: string | undefined) => void }>;
  screens: Map<string, Mesh>;
}

let current: Stage | null = null;
export const stage = () => current;
export const setStage = (next: Stage) => {
  current = next;
};

/** A soft dark patch under anything loose, since its shadow is not baked. */
function patch(map: Texture, width: number, depth: number, strength: number): Mesh {
  const mesh = new Mesh(
    new PlaneGeometry(width, depth),
    new MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: strength }),
  );
  mesh.name = 'contact';
  mesh.rotation.x = -Math.PI / 2;
  mesh.raycast = () => {};
  return mesh;
}

/** A mug whose colour can be changed to its owner's. */
function painter(node: Object3D): (color: string | undefined) => void {
  const own: { mesh: Mesh; original: MeshStandardMaterial }[] = [];
  node.traverse((object) => {
    const mesh = object as Mesh;
    const material = mesh.material as MeshStandardMaterial | undefined;
    if (mesh.isMesh && material && (material.name.startsWith('mug') || material.name === 'white')) own.push({ mesh, original: material });
  });
  let shown: string | undefined;
  return (color) => {
    if (color === shown) return;
    shown = color;
    for (const { mesh, original } of own) {
      if (mesh.material !== original) (mesh.material as MeshStandardMaterial).dispose();
      if (!color) mesh.material = original;
      else {
        const tinted = original.clone();
        tinted.color.set(color);
        mesh.material = tinted;
      }
    }
  };
}

export function collect(room: Object3D, shade: Texture): Stage {
  const result: Stage = { chairs: new Map(), doors: new Map(), items: new Map(), mugs: new Map(), screens: new Map() };
  const bounds = new Box3();
  const size = new Vector3();
  const find = (name: string) => room.getObjectByName(name);

  for (const desk of DESKS) {
    const chair = find(`chair_${desk.id}`);
    if (chair) {
      if (!chair.getObjectByName('contact')) {
        const shadow = patch(shade, 1, 1, 1);
        shadow.position.y = 0.004;
        chair.add(shadow);
      }
      result.chairs.set(desk.id, { node: chair, home: chair.position.clone() });
    }
    const screen = find(`screen_${desk.id}`);
    screen?.traverse((object) => {
      if ((object as Mesh).isMesh) result.screens.set(desk.id, object as Mesh);
    });
  }

  const loose = room.children.filter((child) => child.name.startsWith('item_'));
  for (const node of loose) {
    const [, desk, kind] = node.name.split('_') as [string, string, string];
    bounds.setFromObject(node).getSize(size);
    if (!node.getObjectByName('contact')) {
      const shadow = patch(shade, size.x * 1.7, size.z * 1.7, 0.9);
      shadow.position.y = 0.002;
      node.add(shadow);
    }
    const item = { node, home: node.position.clone() };
    const list = result.items.get(desk) ?? [];
    if (kind === 'mug') {
      list.unshift(item);
      result.mugs.set(desk, { ...item, paint: painter(node) });
    } else list.push(item);
    result.items.set(desk, list);
  }

  for (const id of ['entrance', 'pm', 'ceo'] as const) {
    const door = find(`door_${id}`);
    if (door) result.doors.set(id, door);
  }
  return result;
}
