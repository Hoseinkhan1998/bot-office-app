import type { BrowserWindow } from 'electron';
import type { Engine } from '../../engine/engine';
import { UPDATE_EVENTS, UPDATE_METHODS, updateChannel, type UpdateMethod } from '../../shared/ipc';
import { answer } from '../answers';
import type { Browser } from '../browser/browser';
import { SIMULATED } from '../engine';
import { CHECK } from '../check-build';
import { INSTALLED } from '../installed';
import { SAMPLE, sampleOpen } from '../sample';
import { holdOf } from './rules';
import { Updates } from './updater';

export function updateProblem(method: UpdateMethod, args: unknown[]): string | null {
  if (method !== 'install') return args.length ? `${method} needs no values` : null;
  return args.length === 1 && (args[0] === null || args[0] === 'free' || args[0] === 'close') ? null : 'install needs free, close or null';
}

export function startUpdates(engine: Promise<Engine>, browser: Browser, office: () => BrowserWindow | null, trusted: (url: string) => boolean): Updates {
  let ready: Engine | null = null;
  void engine.then((it) => { ready = it; }, () => {});
  const updates = new Updates(
    INSTALLED && !SAMPLE && (!SIMULATED || CHECK !== null),
    () => ready?.settings().lookForUpdates === true,
    // an office that has not started yet is not free
    () => (ready ? holdOf(ready.state(), browser.state().runs, sampleOpen()) : 'work'),
    office,
    (state) => { office()?.webContents.send(UPDATE_EVENTS, state); },
  );
  answer(UPDATE_METHODS, updateChannel, updateProblem, trusted, Promise.resolve({
    state: () => updates.state(),
    // both go on by themselves; the window hears of every step
    look: () => { void updates.look(); },
    load: () => { void updates.load(); },
    install: (when: 'free' | 'close' | null) => updates.install(when),
    seen: () => updates.seen(),
    page: () => updates.page(),
  }));
  return updates;
}
