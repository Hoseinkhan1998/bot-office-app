// Test hooks for the screenshot and performance scripts. Only installed with ?debug.
import type { RootState } from '@react-three/fiber';
import { Color } from 'three';
import type { View } from '../../shared/camera';
import { useView } from './view';

export interface OfficeDebug {
  setView: (view: Partial<View>) => View;
  setBackground: (color: string) => void;
  hideSet: (hidden: boolean) => void;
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
    setView: (view) => {
      useView.getState().reset();
      useView.getState().change((current) => ({ ...current, ...view }));
      return useView.getState().view;
    },
    setBackground: (color) => {
      get().scene.background = new Color(color);
    },
    hideSet: (hidden) => {
      for (const child of get().scene.children) if ('isGroup' in child) child.visible = !hidden;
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
