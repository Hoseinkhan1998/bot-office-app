import type { BrowserApi } from './browser-types';
import type { EngineApi } from './engine-types';

export const EVENTS_CHANNEL = 'engine:event';
export const channelOf = (method: string): string => `engine:${method}`;

/** Every call the window may make. The preload offers these and nothing else; the main process answers these and nothing else. */
export const METHODS = [
  'state', 'events', 'newConversation', 'sendToPm', 'send', 'sendNow', 'takeBack', 'watching', 'changeConversation', 'tasks', 'answerApproval', 'answerQuestion', 'stopEmployee', 'stopAll', 'continueTask',
  'saveEmployee', 'removeEmployee', 'setRoutes', 'addProject', 'removeProject', 'setSettings', 'probe', 'models', 'connect', 'identity', 'newest', 'update',
  'dropWork', 'apart', 'saveNote', 'removeNote', 'undoNote', 'attachment', 'search', 'diff', 'tryEmployee', 'openLink', 'about', 'openNotices', 'sample', 'leaveSample',
  'keepFile', 'pickFolder', 'findFiles', 'backward', 'undoWork', 'compact', 'skills', 'skillText', 'switchSkill',
] as const satisfies readonly Exclude<keyof EngineApi, 'subscribe'>[];
export type Method = (typeof METHODS)[number];

export const BROWSER_EVENTS = 'browser:event';
export const browserChannel = (method: string): string => `browser:${method}`;
/** The same for the browser and the running project. */
export const BROWSER_METHODS = [
  'state', 'place', 'still', 'go', 'newTab', 'selectTab', 'closeTab', 'back', 'forward', 'reload', 'outside', 'trustPage', 'pick', 'picture', 'freeze', 'under', 'errors',
  'answerDownload', 'clear', 'runnable', 'run', 'stopRun', 'output',
] as const satisfies readonly Exclude<keyof BrowserApi, 'subscribe'>[];
export type BrowserMethod = (typeof BROWSER_METHODS)[number];
