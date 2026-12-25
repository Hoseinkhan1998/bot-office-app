// What the window knows of a newer version of the app.
import { create } from 'zustand';
import type { UpdateState } from '../../shared/update-types';

export const updates = window.updates;
export const useUpdates = create<UpdateState>()(() => ({ able: false, version: '', phase: 'idle', offer: null, loaded: null, fault: null, plan: null, hold: null, from: null, resume: null }));

/** Runs before the office starts: the page finds the same chat as before the restart, as if it had only been loaded again. */
export async function startUpdates(): Promise<void> {
  updates.subscribe((state) => useUpdates.setState(state));
  const state = await updates.state();
  useUpdates.setState(state);
  if (state.resume && !sessionStorage.getItem('kept')) sessionStorage.setItem('kept', state.resume);
}
