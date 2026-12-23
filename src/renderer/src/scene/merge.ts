import { Mesh, type BufferGeometry, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Nodes that move on their own and must stay separate. */
const MOVING = /^(chair_|door_|hand_|item_|screen_)/;
// The material names of the monitors start with screen_ too; their nodes are what move or redraw.

const moving = (object: Object3D | null): boolean => object !== null && (MOVING.test(object.name) || moving(object.parent));

/**
 * Joins the still meshes that share a material into one each. The model keeps a
 * node per desk for the build checks, which would otherwise cost a draw call per
 * material per desk, twice over because of the floor's mirror pass.
 */
export function mergeStill(root: Object3D): void {
  root.updateMatrixWorld(true);
  const groups = new Map<string, Mesh[]>();
  root.traverse((object) => {
    const mesh = object as Mesh;
    // A window pane has its own picture plane.
    if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.userData['plane'] || moving(mesh)) return;
    const layout = Object.entries(mesh.geometry.attributes)
      .map(([name, a]) => `${name}${a.itemSize}${a.normalized ? 'n' : ''}`)
      .sort()
      .join();
    const key = `${mesh.material.uuid}|${layout}|${mesh.castShadow}|${mesh.geometry.index ? 'i' : ''}`;
    groups.set(key, [...(groups.get(key) ?? []), mesh]);
  });

  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue;
    const parts: BufferGeometry[] = meshes.map((mesh) => mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
    const joined = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    // Differing number types cannot be joined; those meshes simply stay as they are.
    if (!joined) continue;
    const first = meshes[0]!;
    const mesh = new Mesh(joined, first.material);
    mesh.name = `merged_${first.name}`;
    mesh.userData = { ...first.userData };
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    for (const old of meshes) old.removeFromParent();
    root.add(mesh);
  }
}
