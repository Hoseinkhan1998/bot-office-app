import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { EngineApi, EngineEvent } from '../shared/engine-types';
import { channelOf, EVENTS_CHANNEL, METHODS } from '../shared/ipc';

const calls = Object.fromEntries(METHODS.map((method) => [method, (...args: unknown[]) => ipcRenderer.invoke(channelOf(method), ...args)]));
const engine = {
  ...calls,
  subscribe(listener: (event: EngineEvent) => void) {
    const hear = (_: IpcRendererEvent, event: EngineEvent): void => listener(event);
    ipcRenderer.on(EVENTS_CHANNEL, hear);
    return () => { ipcRenderer.removeListener(EVENTS_CHANNEL, hear); };
  },
} as unknown as EngineApi; // the names come from METHODS, which is checked against EngineApi

contextBridge.exposeInMainWorld('engine', engine);
