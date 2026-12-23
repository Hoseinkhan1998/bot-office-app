import { create } from 'zustand';
import { clampView, DEFAULT_VIEW, TOP_VIEW, wrapAngle, type View } from '../../shared/camera';

interface ViewState {
  /** Where the camera is heading; the rig eases toward it. */
  goal: View;
  change: (next: (view: View) => View) => void;
  reset: () => void;
  top: () => void;
}

/** The nearest turn of `azimuth` to where the camera is, so that it never spins round. */
const nearest = (azimuth: number, from: number) => from + wrapAngle(azimuth - from);

export const useView = create<ViewState>()((set) => ({
  goal: DEFAULT_VIEW,
  change: (next) => set((state) => ({ goal: clampView(next(state.goal)) })),
  reset: () => set((state) => ({ goal: { ...DEFAULT_VIEW, azimuth: nearest(0, state.goal.azimuth) } })),
  top: () => set((state) => ({ goal: { ...TOP_VIEW, azimuth: nearest(0, state.goal.azimuth) } })),
}));

/** The view being drawn this frame. Written by the camera rig only. */
export const live: { view: View; snap: boolean } = { view: { ...DEFAULT_VIEW }, snap: false };

export const isDefaultView = (view: View) =>
  (Object.keys(DEFAULT_VIEW) as (keyof View)[]).every(
    (key) => Math.abs(key === 'azimuth' ? wrapAngle(view[key]) : view[key] - DEFAULT_VIEW[key]) < 1e-3,
  );
