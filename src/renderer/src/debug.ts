// Test hooks for the screenshot, input and performance scripts. Only installed with ?debug.
import type { RootState } from '@react-three/fiber';
import { Box3, Color, Mesh, Raycaster, Triangle, Vector2, Vector3 } from 'three';
import { DEFAULT_VIEW, type View } from '../../shared/camera';
import { flights, runtime, source, world } from './office';
import { blindSpaces } from './scene/Blinds';
import { pace } from './scene/Pace';
import { pretend } from './now';
import type { UpdateState } from '../../shared/update-types';
import { useUpdates } from './updates';
import { live, useView } from './view';

type Point = [number, number, number];

export interface OfficeDebug {
  setView: (view: Partial<View>) => View;
  view: () => View;
  /** Looks from anywhere, for close pictures; null goes back to the user's camera. */
  lookFrom: (from: Point | null, to?: Point, degrees?: number) => void;
  /** The world point drawn at a client position. */
  pick: (x: number, y: number) => Point | null;
  /** The client position at which the live camera draws a world point. */
  screenOf: (point: Point) => [number, number];
  /** Distance from the camera to the nearest surface, in metres, up to 2. */
  clearance: () => number;
  /** What reaches into the room a blind needs, rolled up or down: the names of the things and how many of their triangles. */
  inBlinds: () => Record<string, number>;
  setBackground: (color: string) => void;
  /** Another time of day, in local time or ISO; null is the real one. */
  setTime: (time: string | null) => void;
  /** Gives the canvas another size behind the office's back, as the effects can do while they load. */
  misplace: (width: number, height: number) => void;
  renderer: () => string;
  /** Draws at every turn of the screen, for measuring. */
  everyFrame: (yes: boolean) => void;
  /** How often the office was drawn. */
  frames: () => number;
  stats: () => { calls: number; triangles: number; geometries: number; textures: number };
  /** Shows any state of an update, for pictures. Nothing is loaded. */
  update: (state: Partial<UpdateState>) => void;
  /** The source of the robots and the world, so that scripts can stage a scene. */
  office: { source: typeof source; world: typeof world; runtime: typeof runtime; flights: typeof flights };
}

declare global {
  interface Window {
    officeDebug?: OfficeDebug;
  }
}

export function installDebug(get: () => RootState): void {
  window.officeDebug = {
    office: { source, world, runtime, flights },
    update: (state) => useUpdates.setState(state),
    // Jumps there at once; unspecified values are those of the default view.
    setView: (view) => {
      useView.getState().change(() => ({ ...DEFAULT_VIEW, ...view }), 0.01);
      live.snap = true;
      return useView.getState().goal;
    },
    view: () => live.view,
    lookFrom: (from, to = [0, 0, 0], degrees = 30) => { live.eye = from && { from, to, degrees }; },
    pick: (x, y) => {
      const { gl, scene, camera } = get();
      const box = gl.domElement.getBoundingClientRect();
      const ray = new Raycaster();
      ray.setFromCamera(new Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2), camera);
      const hit = ray.intersectObjects(scene.children, true)[0];
      return hit ? [hit.point.x, hit.point.y, hit.point.z] : null;
    },
    screenOf: (point) => {
      const { gl, camera } = get();
      const box = gl.domElement.getBoundingClientRect();
      camera.updateMatrixWorld();
      const at = new Vector3(...point).project(camera);
      return [box.left + ((at.x + 1) / 2) * box.width, box.top + ((1 - at.y) / 2) * box.height];
    },
    clearance: () => {
      const { scene, camera } = get();
      const eye = camera.position;
      const bounds = new Box3();
      const triangle = new Triangle();
      const nearest = new Vector3();
      let best = 2;
      scene.traverse((object) => {
        const mesh = object as Mesh;
        if (!mesh.isMesh) return;
        if (bounds.setFromObject(mesh).distanceToPoint(eye) >= best) return;
        const position = mesh.geometry.getAttribute('position');
        const index = mesh.geometry.getIndex();
        const count = index ? index.count : position.count;
        for (let i = 0; i < count; i += 3) {
          const corners = [triangle.a, triangle.b, triangle.c];
          corners.forEach((corner, k) => {
            corner.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld);
          });
          best = Math.min(best, triangle.closestPointToPoint(eye, nearest).distanceTo(eye));
        }
      });
      return best;
    },
    inBlinds: () => {
      const { scene } = get();
      const found: Record<string, number> = {};
      const boxes = blindSpaces();
      const triangle = new Triangle();
      const corners = [triangle.a, triangle.b, triangle.c];
      scene.traverse((object) => {
        const mesh = object as Mesh;
        if (!mesh.isMesh || mesh.name.startsWith('blinds_')) return;
        const position = mesh.geometry.getAttribute('position');
        const index = mesh.geometry.getIndex();
        const what = `${mesh.name || mesh.parent?.name || '?'} ${[mesh.material].flat()[0]?.name ?? ''}`.trim();
        for (const { box, into } of boxes) {
          const local = into.clone().multiply(mesh.matrixWorld);
          for (let i = 0; i < (index ? index.count : position.count); i += 3) {
            corners.forEach((corner, k) => corner.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(local));
            if (box.intersectsTriangle(triangle)) found[what] = (found[what] ?? 0) + 1;
          }
        }
      });
      return found;
    },
    setBackground: (color) => {
      get().scene.background = new Color(color);
    },
    setTime: pretend,
    misplace: (width, height) => get().gl.setSize(width, height),
    everyFrame: (yes) => { pace.everyFrame = yes; },
    frames: () => get().gl.info.render.frame,
    renderer: () => {
      const context = get().gl.getContext();
      const info = context.getExtension('WEBGL_debug_renderer_info');
      return info ? String(context.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown';
    },
    stats: () => {
      // One plain render of the scene, without the effect passes.
      const { gl, scene, camera } = get();
      gl.info.reset();
      gl.render(scene, camera);
      const { geometries, textures } = gl.info.memory;
      return { calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries, textures };
    },
  };
}
