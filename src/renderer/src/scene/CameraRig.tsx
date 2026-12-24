import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Raycaster, Vector2, type PerspectiveCamera } from 'three';
import { clampView, ease, frustum, orbit, pan, REF, visibleSize, wheelSteps, zoomAt } from '../../../shared/camera';
import { FOLLOW, live, onPress, useView } from '../view';

/** A press that moves less than this many pixels is a click, not a drag. */
const CLICK = 4;

interface Drag {
  id: number;
  /** The `buttons` bit of the button that started it. */
  button: number;
  pan: boolean;
  x: number;
  y: number;
  moved: boolean;
  /** The point that stays in the middle of the screen while turning, when zoomed in. */
  pivot?: [number, number, number];
}

/**
 * Left-drag turns and tilts; right-drag, middle-drag or Shift-drag moves the picture;
 * the wheel zooms toward the pointer; double-click returns to the default view.
 */
export function CameraRig() {
  const element = useThree((state) => state.gl.domElement);
  const get = useThree((state) => state.get);

  useEffect(() => {
    let drag: Drag | null = null;
    let dragged = false;

    const size = () => element.getBoundingClientRect();

    const middle = (): [number, number, number] | undefined => {
      const { scene, camera } = get();
      const ray = new Raycaster();
      ray.setFromCamera(new Vector2(0, 0), camera);
      const hit = ray.intersectObjects(scene.children, true)[0];
      return hit ? [hit.point.x, hit.point.y, hit.point.z] : undefined;
    };

    const end = () => {
      if (!drag) return;
      const { id } = drag;
      drag = null;
      element.classList.remove('dragging');
      if (element.hasPointerCapture(id)) element.releasePointerCapture(id);
    };

    const down = (event: PointerEvent) => {
      // A second button during a drag changes nothing.
      if (drag || event.button > 2) return;
      event.preventDefault();
      const moving = event.button !== 0 || event.shiftKey;
      drag = {
        id: event.pointerId,
        button: event.button === 0 ? 1 : event.button === 1 ? 4 : 2,
        pan: moving,
        x: event.clientX,
        y: event.clientY,
        moved: false,
      };
      element.setPointerCapture(event.pointerId);
    };

    const move = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      // The button was released where no event reached us.
      if (!(event.buttons & drag.button)) return end();
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < CLICK) return;
        drag.moved = true;
        element.classList.add('dragging');
        if (!drag.pan && useView.getState().goal.zoom > 1.1) drag.pivot = middle();
      }
      drag.x = event.clientX;
      drag.y = event.clientY;
      const box = size();
      const { change } = useView.getState();
      const { pan: moving, pivot } = drag;
      change(
        (view) =>
          moving ? pan(view, box.width, box.height, dx, dy) : orbit(view, box.width, box.height, dx, dy, pivot),
        FOLLOW.drag,
      );
    };

    const up = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      // Releasing some other button does not end the drag.
      if (event.type === 'pointerup' && event.buttons & drag.button) return;
      dragged = drag.moved;
      if (event.type === 'pointerup' && drag.button === 1 && !drag.pan && !drag.moved) onPress.current(event.clientX, event.clientY);
      end();
    };

    // Releasing a second button takes the capture away while the first is still held.
    const lost = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      if (event.buttons & drag.button) element.setPointerCapture(event.pointerId);
      else up(event);
    };

    const wheel = (event: WheelEvent) => {
      // Never scroll or zoom the page itself.
      event.preventDefault();
      const box = size();
      const sx = (event.clientX - box.left) / box.width;
      const sy = (event.clientY - box.top) / box.height;
      // Shift turns a mouse wheel into a sideways one.
      const delta = event.deltaY || (event.shiftKey ? event.deltaX : 0);
      const steps = wheelSteps(delta, event.deltaMode, event.ctrlKey, box.height);
      if (!steps) return;
      useView.getState().change((view) => zoomAt(view, box.width, box.height, sx, sy, steps), FOLLOW.wheel);
    };

    const silence = (event: Event) => event.preventDefault();
    const doubleClick = (event: MouseEvent) => {
      if (event.button === 0 && !dragged) useView.getState().reset();
    };

    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    element.addEventListener('lostpointercapture', lost);
    element.addEventListener('wheel', wheel, { passive: false });
    element.addEventListener('contextmenu', silence);
    // stops the middle button from starting the browser's scrolling mode
    element.addEventListener('mousedown', silence);
    element.addEventListener('dblclick', doubleClick);
    window.addEventListener('blur', end);
    return () => {
      end();
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', up);
      element.removeEventListener('lostpointercapture', lost);
      element.removeEventListener('wheel', wheel);
      element.removeEventListener('contextmenu', silence);
      element.removeEventListener('mousedown', silence);
      element.removeEventListener('dblclick', doubleClick);
      window.removeEventListener('blur', end);
    };
  }, [element, get]);

  useFrame(({ camera, size: viewport }, delta) => {
    const lens = camera as PerspectiveCamera;
    if (live.eye) {
      lens.position.set(...live.eye.from);
      lens.lookAt(...live.eye.to);
      lens.fov = live.eye.degrees;
      lens.aspect = viewport.width / viewport.height;
      lens.updateProjectionMatrix();
      return;
    }
    const { goal, follow } = useView.getState();
    // Frame-rate independent; a resized window can tighten the limits.
    const amount = live.snap ? 1 : 1 - Math.exp(-Math.min(delta, 0.05) / follow);
    live.snap = false;
    live.view = ease(live.view, clampView(goal, viewport.width, viewport.height), amount);

    const f = frustum(live.view, viewport.width, viewport.height, lens.near);
    lens.position.set(...f.position);
    lens.rotation.set(f.pitch, f.yaw, 0, 'YXZ');
    lens.projectionMatrix.makePerspective(f.left, f.right, f.top, f.bottom, lens.near, lens.far);
    lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
    // Effects that read the field of view get the vertical one of the visible window.
    const height = visibleSize(viewport.width, viewport.height, live.view.zoom).height;
    lens.fov = (2 * Math.atan(height / 2 / REF.focal) * 180) / Math.PI;
  });

  return null;
}
