import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import type { PerspectiveCamera } from 'three';
import { axes, frustum, pointUnder, REF, visibleSize, type View } from '../../../shared/camera';
import { live, useView } from '../view';

const KEYS: (keyof View)[] = ['azimuth', 'elevation', 'zoom', 'x', 'z'];

/** Drag to turn and tilt, right-drag to move, wheel to zoom, double-click for the default view. */
export function CameraRig() {
  const element = useThree((state) => state.gl.domElement);

  useEffect(() => {
    let drag: { id: number; x: number; y: number; pan: boolean } | null = null;

    const down = (event: PointerEvent) => {
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, pan: event.button !== 0 || event.shiftKey };
      element.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      drag = { ...drag, x: event.clientX, y: event.clientY };
      const { goal, change } = useView.getState();
      if (!drag.pan) {
        change((view) => ({ ...view, azimuth: view.azimuth - dx * 0.006, elevation: view.elevation + dy * 0.004 }));
        return;
      }
      // Metres on the floor per screen pixel, so the floor follows the pointer.
      const box = element.getBoundingClientRect();
      const f = frustum(goal, box.width, box.height, 1);
      const distance = Math.hypot(f.position[0] - goal.x, f.position[2] - goal.z) / Math.max(0.2, Math.cos(goal.elevation));
      const per = (distance * (f.right - f.left)) / box.width;
      const forward = per / Math.max(0.35, Math.sin(goal.elevation));
      const { right } = axes(f.yaw, f.pitch);
      change((view) => ({
        ...view,
        x: view.x - dx * per * right[0] + dy * forward * Math.sin(view.azimuth),
        z: view.z - dx * per * right[2] + dy * forward * Math.cos(view.azimuth),
      }));
    };
    const up = () => {
      drag = null;
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const sx = (event.clientX - box.left) / box.width;
      const sy = (event.clientY - box.top) / box.height;
      const { goal, change } = useView.getState();
      const before = pointUnder(goal, box.width, box.height, sx, sy);
      change((view) => ({ ...view, zoom: view.zoom * Math.exp(-event.deltaY * 0.0012) }));
      // Keep what is under the cursor where it is.
      const after = pointUnder(useView.getState().goal, box.width, box.height, sx, sy);
      change((view) => ({ ...view, x: view.x + before[0] - after[0], z: view.z + before[2] - after[2] }));
    };
    const menu = (event: Event) => event.preventDefault();
    const reset = () => useView.getState().reset();

    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    element.addEventListener('wheel', wheel, { passive: false });
    element.addEventListener('contextmenu', menu);
    element.addEventListener('dblclick', reset);
    return () => {
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', up);
      element.removeEventListener('wheel', wheel);
      element.removeEventListener('contextmenu', menu);
      element.removeEventListener('dblclick', reset);
    };
  }, [element]);

  useFrame(({ camera, size: viewport }, delta) => {
    const lens = camera as PerspectiveCamera;
    const { goal } = useView.getState();
    // Damped follow; frame-rate independent.
    const ease = live.snap ? 1 : 1 - Math.exp(-Math.min(delta, 0.05) * 11);
    live.snap = false;
    const next = { ...live.view };
    for (const key of KEYS) {
      next[key] += (goal[key] - next[key]) * ease;
      if (Math.abs(goal[key] - next[key]) < 1e-4) next[key] = goal[key];
    }
    live.view = next;

    const f = frustum(next, viewport.width, viewport.height, lens.near);
    lens.position.set(...f.position);
    lens.rotation.set(f.pitch, f.yaw, 0, 'YXZ');
    lens.projectionMatrix.makePerspective(f.left, f.right, f.top, f.bottom, lens.near, lens.far);
    lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
    // Effects that read the field of view get the vertical one of the visible window.
    const height = visibleSize(viewport.width, viewport.height, Math.max(1, next.zoom)).height;
    lens.fov = (2 * Math.atan(height / 2 / REF.focal) * 180) / Math.PI;
  });

  return null;
}
