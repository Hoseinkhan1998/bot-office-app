import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import type { BrowserApi } from '../shared/browser-types';
import type { ChromeApi } from '../shared/chrome-types';
import type { EngineApi } from '../shared/engine-types';
import { BROWSER_EVENTS, BROWSER_METHODS, browserChannel, channelOf, CHROME_EVENTS, CHROME_METHODS, chromeChannel, EVENTS_CHANNEL, METHODS, UPDATE_EVENTS, UPDATE_METHODS, updateChannel } from '../shared/ipc';
import type { UpdatesApi } from '../shared/update-types';

/** Offers the named calls and one stream of events, and nothing else. */
const offer = (methods: readonly string[], channel: (method: string) => string, events: string): unknown => ({
  ...Object.fromEntries(methods.map((method) => [method, (...args: unknown[]) => ipcRenderer.invoke(channel(method), ...args)])),
  subscribe(listener: (event: unknown) => void) {
    const hear = (_: IpcRendererEvent, event: unknown): void => listener(event);
    ipcRenderer.on(events, hear);
    return () => { ipcRenderer.removeListener(events, hear); };
  },
});

// the names come from the lists, which are checked against the two types
contextBridge.exposeInMainWorld('engine', {
  ...(offer(METHODS, channelOf, EVENTS_CHANNEL) as EngineApi),
  // the window hands over a file the user picked or dropped and never the name of one
  keepFile: async (file: Blob) => { const path = webUtils.getPathForFile(file as Parameters<typeof webUtils.getPathForFile>[0]); return path ? ipcRenderer.invoke(channelOf('keepFile'), path) : null; },
});
contextBridge.exposeInMainWorld('browser', offer(BROWSER_METHODS, browserChannel, BROWSER_EVENTS) as BrowserApi);
// "chrome" is a name Chromium keeps for itself
contextBridge.exposeInMainWorld('ownChrome', offer(CHROME_METHODS, chromeChannel, CHROME_EVENTS) as ChromeApi);
contextBridge.exposeInMainWorld('updates', offer(UPDATE_METHODS, updateChannel, UPDATE_EVENTS) as UpdatesApi);
