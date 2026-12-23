// Moves time on and carries what the world says over to the furniture.
import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { Color, MeshBasicMaterial, Vector3, type PerspectiveCamera } from 'three';
import { DESKS } from '../../../shared/office/spots';
import { runtime, world } from '../office';
import { LiveScreen } from './screens';
import { stage } from './stage';

const smooth = (p: number) => p * p * (3 - 2 * p);
const clamp = (v: number) => Math.max(0, Math.min(1, v));

export function Life() {
  const get = useThree((state) => state.get);
  const screens = useRef(new Map<string, LiveScreen>());
  const frame = useRef(0);
  const at = useRef({ position: new Vector3(), normal: new Vector3(), view: new Vector3() });

  // before the robots are posed, which is priority 0
  useFrame((_, delta) => {
    if (!runtime.paused) runtime.advance(Math.min(delta, 0.1));
    const set = stage();
    if (!set) return;
    const camera = get().camera as PerspectiveCamera;

    for (const desk of DESKS) {
      const state = world.desks.get(desk.id)!;
      const owner = state.owner ? world.actors.get(state.owner) : undefined;

      const chair = set.chairs.get(desk.id);
      if (chair) {
        chair.node.position.set(
          chair.home.x + (desk.rolled[0] - desk.home[0]) * state.chair.back,
          chair.home.y,
          chair.home.z + (desk.rolled[1] - desk.home[1]) * state.chair.back,
        );
        chair.node.rotation.y = state.chair.turn;
      }

      // personal things appear one after another, and go into the box the same way
      const items = set.items.get(desk.id) ?? [];
      items.forEach((item, i) => {
        const shown = smooth(clamp(state.items * items.length - i));
        const isMug = set.mugs.get(desk.id)?.node === item.node;
        if (isMug && owner && owner.mug !== 'desk') return;
        item.node.visible = shown > 0.01;
        item.node.scale.setScalar(0.3 + 0.7 * shown);
        item.node.position.copy(item.home);
        if (shown < 1 && owner?.leaving) {
          const box = [desk.home[0] + Math.sin(desk.yaw) * 0.45 * desk.scale, 0.86, desk.home[1] + Math.cos(desk.yaw) * 0.45 * desk.scale];
          item.node.position.lerp(at.current.view.set(box[0]!, box[1]!, box[2]!), 1 - shown);
          item.node.position.y += Math.sin(Math.PI * shown) * 0.12;
        }
      });
      set.mugs.get(desk.id)?.paint(owner?.look.mug);

      const mesh = set.screens.get(desk.id);
      if (!mesh) continue;
      let screen = screens.current.get(desk.id);
      if (!screen) {
        screen = new LiveScreen(screens.current.size);
        screens.current.set(desk.id, screen);
        const material = new MeshBasicMaterial({ map: screen.texture });
        material.color = new Color().setScalar(1.08);
        mesh.material = material;
      }
      // redraw as often as it can be seen: not at all from behind or out of view
      const { position, normal, view } = at.current;
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      position.copy(mesh.geometry.boundingSphere!.center).applyMatrix4(mesh.matrixWorld);
      const attribute = mesh.geometry.getAttribute('normal');
      normal.fromBufferAttribute(attribute, 0).transformDirection(mesh.matrixWorld);
      const facing = normal.dot(view.copy(camera.position).sub(position).normalize());
      const distance = position.distanceTo(camera.position);
      view.copy(position).project(camera);
      const visible = Math.abs(view.x) < 1.2 && Math.abs(view.y) < 1.25 && Math.abs(facing) > 0.05;
      // the share of the window's width the screen covers
      const size = (mesh.geometry.boundingSphere!.radius / distance) * camera.projectionMatrix.elements[0]!;
      const rate = !visible ? 0 : world.reduced ? 0.4 : size > 0.12 ? 14 : size > 0.045 ? 8 : 3;
      screen.update(state.screen && owner ? (owner.where === 'desk' || owner.activity !== 'idle' ? owner.activity : 'idle') : null, world.time, rate);
    }

    for (const [id, door] of set.doors) {
      door.rotation.y = (door.userData['swing'] as number) * smooth(world.doors[id]);
    }

    // shadows follow the movers at half the frame rate
    frame.current++;
    if (frame.current % 2 === 0) get().gl.shadowMap.needsUpdate = true;
  }, -1);

  return null;
}
