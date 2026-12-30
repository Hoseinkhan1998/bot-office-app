import { app, Notification, powerMonitor, type BrowserWindow } from 'electron';
import type { Engine } from '../../engine/engine';
import { UPDATE_EVENTS, UPDATE_METHODS, updateChannel, type UpdateMethod } from '../../shared/ipc';
import { answer } from '../answers';
import type { Browser } from '../browser/browser';
import { SIMULATED } from '../engine';
import { toFront } from '../window';
import { CHECK } from '../check-build';
import { INSTALLED } from '../installed';
import { SAMPLE, sampleOpen } from '../sample';
import { holdOf } from './rules';
import { Updates } from './updater';

export function updateProblem(method: UpdateMethod, args: unknown[]): string | null {
  if (method !== 'install') return args.length ? `${method} needs no values` : null;
  return args.length === 1 && (args[0] === null || args[0] === 'free' || args[0] === 'close') ? null : 'install needs free, close or null';
}

/** Those Windows may still show; one that is forgotten cannot be clicked any more. */
let note: Notification | null = null;
/** Windows says it once for each version, and only to somebody who does not have the window before them and wants to be told of things. */
export function shoutOf(settings: () => { language: string; notifyDone: boolean; notifyNeeds: boolean } | undefined, office: () => BrowserWindow | null, back: () => void): (version: string) => void {
  return (version) => {
    const now = settings();
    // even the question whether Windows can show them writes a shortcut into the Start menu, so it comes last
    if (!now || !(now.notifyDone || now.notifyNeeds) || office()?.isFocused() || !Notification.isSupported()) return;
    const fa = now.language === 'fa';
    note = new Notification({ title: fa ? `نسخهٔ ${version} بات آفیس آمد` : `Bot Office ${version} is here`, body: fa ? 'برای به‌روزرسانی اینجا را بزنید.' : 'Click here to update.' });
    note.on('click', () => { back(); toFront(office()); });
    note.show();
  };
}

export function startUpdates(engine: Promise<Engine>, browser: Browser, office: () => BrowserWindow | null, trusted: (url: string) => boolean): Updates {
  let ready: Engine | null = null;
  void engine.then((it) => { ready = it; }, () => {});
  const updates: Updates = new Updates(
    INSTALLED && !SAMPLE && (!SIMULATED || CHECK !== null),
    () => ready?.settings().lookForUpdates === true,
    // an office that has not started yet is not free
    () => (ready ? holdOf(ready.state(), browser.state().runs, sampleOpen()) : 'work'),
    office,
    (state) => { office()?.webContents.send(UPDATE_EVENTS, state); },
    shoutOf(() => ready?.settings(), office, () => updates.back()),
  );
  powerMonitor.on('resume', () => updates.woke());
  app.on('browser-window-focus', () => updates.front());
  answer(UPDATE_METHODS, updateChannel, updateProblem, trusted, Promise.resolve({
    state: () => updates.state(),
    // both go on by themselves; the window hears of every step
    look: () => { void updates.look(); },
    load: () => { void updates.load(); },
    wait: () => updates.wait(),
    install: (when: 'free' | 'close' | null) => updates.install(when),
    seen: () => updates.seen(),
    page: () => updates.page(),
  }));
  return updates;
}
