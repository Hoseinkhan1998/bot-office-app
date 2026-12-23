// Test hooks for the screenshot and performance scripts. Only installed with ?debug.
import type { RootState } from '@react-three/fiber';
import { DEFAULT_VIEW, type View } from '../../shared/camera';
import { live, useView } from './view';

export interface OfficeDebug {
  setView: (view: Partial<View>) => View;
  renderer: () => string;
  stats: () => { calls: number; triangles: number };
}

declare global {
  interface Window {
    officeDebug?: OfficeDebug;
  }
}

export function installDebug(get: () => RootState): void {
  window.officeDebug = {
    // Jumps there at once; unspecified values are those of the default view.
    setView: (view) => {
      useView.getState().change(() => ({ ...DEFAULT_VIEW, ...view }));
      live.snap = true;
      return useView.getState().goal;
    },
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
      return { calls: gl.info.render.calls, triangles: gl.info.render.triangles };
    },
  };
}
