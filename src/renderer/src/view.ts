import { create } from 'zustand';
import { clampView, DEFAULT_VIEW, type View } from '../../shared/camera';

interface ViewState {
  view: View;
  viewport: [number, number];
  setViewport: (width: number, height: number) => void;
  change: (next: (view: View) => View) => void;
  reset: () => void;
}

export const useView = create<ViewState>()((set) => ({
  view: DEFAULT_VIEW,
  viewport: [1536, 1024],
  setViewport: (width, height) =>
    set((state) => ({ viewport: [width, height], view: clampView(state.view, width, height) })),
  change: (next) => set((state) => ({ view: clampView(next(state.view), ...state.viewport) })),
  reset: () => set({ view: DEFAULT_VIEW }),
}));

export const isDefaultView = (view: View) =>
  (Object.keys(DEFAULT_VIEW) as (keyof View)[]).every((key) => Math.abs(view[key] - DEFAULT_VIEW[key]) < 1e-3);
