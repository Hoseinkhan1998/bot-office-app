// The line from a hold to the page it has: orders of the DevTools protocol, and the little a browser knows by itself.
// The office's browser and the user's Chrome each bring one, and nothing above this knows which it is.
import type { WebContents } from 'electron';

export interface Line {
  /** The page is still there. */
  alive(): boolean;
  /** Its process is gone, so it cannot be guarded before something is loaded. */
  crashed(): boolean;
  loading(): boolean;
  /** The guard and the ears are in place. */
  open(): boolean;
  begin(heard: (method: string, params: unknown) => void): Promise<void>;
  release(): void;
  send(method: string, params?: object): Promise<Record<string, unknown>>;
  /** Ends the process of the page, and comes back when it is really gone. */
  kill(): Promise<void>;
  mute(on: boolean): void;
  /** False when there is nothing to go back to. */
  back(): Promise<boolean>;
  /** The page before this one is no place to go back to. */
  forget(): void;
}

const lines = new WeakMap<WebContents, Line>();
/** A tab of the office's own browser. */
export function lineOf(contents: WebContents): Line {
  const known = lines.get(contents);
  if (known) return known;
  const alive = (): boolean => !contents.isDestroyed();
  const drop = (): void => { if (alive() && contents.debugger.isAttached()) { contents.debugger.removeAllListeners('message'); try { contents.debugger.detach(); } catch { /* already gone */ } } };
  const line: Line = {
    alive, crashed: () => contents.isCrashed(), loading: () => contents.isLoadingMainFrame(), open: () => alive() && contents.debugger.isAttached(),
    async begin(heard) {
      contents.setBackgroundThrottling(false);
      if (!contents.debugger.isAttached()) contents.debugger.attach('1.3');
      contents.debugger.removeAllListeners('message');
      contents.debugger.on('message', (_event, method, params) => heard(method, params));
    },
    release() {
      drop();
      if (!alive()) return;
      contents.setBackgroundThrottling(true);
      contents.setAudioMuted(false);
    },
    send: (method, params = {}) => contents.debugger.sendCommand(method, params) as Promise<Record<string, unknown>>,
    async kill() {
      const gone = new Promise<void>((done) => contents.once('render-process-gone', () => done()));
      contents.forcefullyCrashRenderer();
      await Promise.race([gone, new Promise((done) => setTimeout(done, 3000))]);
      drop();
    },
    mute: (on) => contents.setAudioMuted(on),
    async back() { const { navigationHistory } = contents; if (!navigationHistory.canGoBack()) return false; navigationHistory.goBack(); return true; },
    forget: () => contents.navigationHistory.clear(),
  };
  lines.set(contents, line);
  return line;
}
