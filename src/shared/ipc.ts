import type { EngineApi } from './engine-types';

export const EVENTS_CHANNEL = 'engine:event';
export const channelOf = (method: string): string => `engine:${method}`;

/** Every call the window may make. The preload offers these and nothing else; the main process answers these and nothing else. */
export const METHODS = [
  'state', 'events', 'newConversation', 'sendToPm', 'answerApproval', 'answerQuestion', 'stopEmployee', 'stopAll', 'continueTask',
  'saveEmployee', 'removeEmployee', 'setRoutes', 'addProject', 'removeProject', 'setSettings', 'probe', 'models', 'connect',
  'dropWork', 'apart', 'saveNote', 'removeNote', 'undoNote', 'attachment', 'search', 'diff', 'tryEmployee', 'openLink',
] as const satisfies readonly Exclude<keyof EngineApi, 'subscribe'>[];
export type Method = (typeof METHODS)[number];
