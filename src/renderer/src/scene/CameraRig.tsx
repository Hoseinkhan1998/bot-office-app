import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import type { PerspectiveCamera } from 'three';
import { frustum, REF, visibleSize } from '../../../shared/camera';
import { useView } from '../view';

/** Drag to look around, right-drag to pan, wheel to zoom, double-click to reset. */
export function CameraRig() {
  const element = useThree((state) => state.gl.domElement);
  const size = useThree((state) => state.size);
  const setViewport = useView((state) => state.setViewport);

  useEffect(() => setViewport(size.width, size.height), [size.width, size.height, setViewport]);

  useEffect(() => {
    let drag: { id: number; x: number; y: number; pan: boolean } | null = null;

    const refPerPixel = () => {
      const { view, viewport } = useView.getState();
      return visibleSize(viewport[0], viewport[1], view.zoom).width / viewport[0];
    };
    const down = (event: PointerEvent) => {
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, pan: event.button !== 0 || event.shiftKey };
      element.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      drag = { ...drag, x: event.clientX, y: event.clientY };
      const scale = refPerPixel();
      const pan = drag.pan;
      useView.getState().change((view) =>
        pan
          ? { ...view, centerU: view.centerU - dx * scale, centerV: view.centerV - dy * scale }
          : { ...view, azimuth: view.azimuth - dx * 0.0008, lift: view.lift + dy * 0.003 },
      );
    };
    const up = () => {
      drag = null;
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const offsetX = event.clientX - box.left - box.width / 2;
      const offsetY = event.clientY - box.top - box.height / 2;
      const before = refPerPixel();
      useView.getState().change((view) => ({ ...view, zoom: view.zoom * Math.exp(-event.deltaY * 0.0012) }));
      const shift = before - refPerPixel();
      // Keep the point under the cursor where it is.
      useView.getState().change((view) => ({
        ...view,
        centerU: view.centerU + offsetX * shift,
        centerV: view.centerV + offsetY * shift,
      }));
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

  useFrame(({ camera, size: viewport }) => {
    const lens = camera as PerspectiveCamera;
    const view = useView.getState().view;
    const f = frustum(view, viewport.width, viewport.height, lens.near);
    lens.position.set(...f.position);
    lens.rotation.set(0, f.yaw, 0);
    lens.projectionMatrix.makePerspective(f.left, f.right, f.top, f.bottom, lens.near, lens.far);
    lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
    // Effects that read the field of view get the vertical one of the visible window.
    lens.fov = (2 * Math.atan(visibleSize(viewport.width, viewport.height, view.zoom).height / 2 / REF.focal) * 180) / Math.PI;
  });

  return null;
}
