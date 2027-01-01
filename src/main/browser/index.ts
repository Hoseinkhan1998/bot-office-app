import { app, type BrowserWindow } from 'electron';
import { problemWith, type Schema } from '../../engine/check';
import type { Engine } from '../../engine/engine';
import type { Area, Bounds, BrowserEvent } from '../../shared/browser-types';
import { BROWSER_EVENTS, BROWSER_METHODS, browserChannel, type BrowserMethod } from '../../shared/ipc';
import { Problem } from '../../shared/problem';
import { answer } from '../answers';
import { SAMPLE } from '../sample';
import { Browser } from './browser';
import type { Look } from './pointer';

const id: Schema = { type: 'string', minLength: 1, maxLength: 100 };
const flag: Schema = { type: 'boolean' };
const edge: Schema = { type: 'number', minimum: 0, maximum: 20_000 };

const far: Schema = { type: 'number', minimum: -1e7, maximum: 1e7 };

export const BROWSER_INPUTS: Record<BrowserMethod, Schema[]> = {
  state: [], front: [id], still: [], freeze: [], newTab: [], back: [], forward: [], reload: [], outside: [], trustPage: [], errors: [], clear: [], stopRun: [id], output: [],
  place: [{ type: 'object', required: ['x', 'y', 'width', 'height'], properties: { x: edge, y: edge, width: edge, height: edge } }],
  go: [{ type: 'string', maxLength: 4000 }],
  selectTab: [id],
  closeTab: [id],
  holdTab: [id, { type: 'string', enum: ['pause', 'take', 'give'] }],
  pick: [flag],
  used: [flag],
  picture: [flag],
  under: [{ type: 'object', required: ['x', 'y', 'width', 'height', 'scrollX', 'scrollY'], properties: { x: edge, y: edge, width: edge, height: edge, scrollX: far, scrollY: far } }],
  answerDownload: [id, { type: 'string', enum: ['save', 'choose', 'refuse'] }],
  runnable: [id],
  run: [id, { type: 'string', minLength: 1, maxLength: 500 }, { type: 'string', maxLength: 100_000 }],
};

export function browserProblem(method: BrowserMethod, args: unknown[]): string | null {
  const schemas = BROWSER_INPUTS[method];
  if (args.length !== schemas.length) return `${method} needs ${schemas.length} values`;
  for (const [i, schema] of schemas.entries()) {
    // no place for the page, and no script but the pages of the folder
    if (args[i] === null && (((method === 'place' || method === 'front') && i === 0) || (method === 'run' && i === 1))) continue;
    const problem = problemWith(schema, args[i], `value ${i + 1}`);
    if (problem) return problem;
  }
  return null;
}

/** The name and the colour of an employee, for the mouse in the pages. */
export function looksOf(engine: Promise<Engine>): (who: { projectId: string; employeeId: string }) => Look {
  let ready: Engine | null = null;
  void engine.then((it) => { ready = it; }, () => {});
  return ({ projectId, employeeId }) => { const found = ready?.state().teams[projectId]?.employees.find((one) => one.id === employeeId); return { name: found?.name ?? '', colour: found?.look.color ?? '' }; };
}

export function startBrowser(window: BrowserWindow, engine: Promise<Engine>, trusted: (url: string) => boolean): Browser {
  let ready: Engine | null = null;
  void engine.then((it) => { ready = it; }, () => {});
  const folderOf = (project: string): string => {
    const found = ready?.state().projects.find((one) => one.id === project);
    if (!found) throw new Problem('no-project', 'This project is not on the list any more.');
    return found.folder;
  };
  const browser = new Browser(window, app.getPath('userData'), folderOf, (event: BrowserEvent) => { if (!window.isDestroyed()) window.webContents.send(BROWSER_EVENTS, event); });
  answer(BROWSER_METHODS, browserChannel, browserProblem, trusted, Promise.resolve({
    state: () => browser.state(),
    front: (project: string | null) => browser.front(project),
    place: (bounds: Bounds | null) => browser.place(bounds),
    still: () => browser.still(),
    go: (text: string) => browser.go(text),
    newTab: () => browser.newTab(),
    selectTab: (tab: string) => browser.selectTab(tab),
    closeTab: (tab: string) => browser.closeTab(tab),
    holdTab: (tab: string, how: 'pause' | 'take' | 'give') => browser.holdTab(tab, how),
    back: () => browser.back(),
    forward: () => browser.forward(),
    reload: () => browser.reload(),
    outside: () => browser.outside(),
    trustPage: () => browser.trustPage(),
    used: (half: boolean) => browser.used(half),
    pick: (on: boolean) => browser.pick(on),
    picture: (whole: boolean) => browser.picture(whole),
    freeze: () => browser.freeze(),
    under: (area: Area) => browser.under(area),
    errors: () => browser.errors(),
    answerDownload: (download: string, said: 'save' | 'choose' | 'refuse') => browser.answerDownload(download, said),
    clear: () => browser.clear(),
    runnable: (project: string) => { const found = browser.runnable(project); return SAMPLE ? { ...found, scripts: [] } : found; },
    run: (project: string, script: string | null, command: string) => {
      // the sample shows its page, and starts no command
      if (SAMPLE && script !== null) throw new Problem('script-gone', 'There are no scripts in the sample.');
      return browser.run(project, script, command);
    },
    stopRun: (project: string) => browser.stopRun(project),
    output: () => browser.output(),
  }));
  return browser;
}
