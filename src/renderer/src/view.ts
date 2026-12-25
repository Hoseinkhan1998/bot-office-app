import { create } from 'zustand';
import { DEFAULT_VIEW, type View } from '../../shared/camera';

/** Seconds for the camera to cover most of the way to where it is heading. */
export const FOLLOW = { drag: 0.035, wheel: 0.07, glide: 0.16, rise: 0.32 } as const;

interface ViewState {
  /** Where the camera is heading; the rig eases toward it. */
  goal: View;
  follow: number;
  change: (next: (view: View) => View, follow: number) => void;
  reset: () => void;
}

export const useView = create<ViewState>()((set) => ({
  goal: DEFAULT_VIEW,
  follow: FOLLOW.glide,
  change: (next, follow) => set((state) => ({ goal: next(state.goal), follow })),
  reset: () => set({ goal: DEFAULT_VIEW, follow: FOLLOW.glide }),
}));

/** What a press that was not a drag does. The interface sets it; the camera only reports it. */
export const onPress: { current: (x: number, y: number) => void } = { current: () => {} };

/** The view being drawn this frame. Written by the camera rig only. */
export const live: {
  view: View;
  snap: boolean;
  /** A place to look from instead, for close pictures by the scripts. */
  eye: { from: [number, number, number]; to: [number, number, number]; degrees: number } | null;
} = { view: { ...DEFAULT_VIEW }, snap: false, eye: null };

export const isDefaultView = (view: View) =>
  (Object.keys(DEFAULT_VIEW) as (keyof View)[]).every((key) => Math.abs(view[key] - DEFAULT_VIEW[key]) < 1e-3);
