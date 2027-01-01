import type { BrowserApi } from './browser-types';
import type { ChromeApi } from './chrome-types';
import type { EngineApi } from './engine-types';
import type { UpdatesApi } from './update-types';

export const EVENTS_CHANNEL = 'engine:event';
export const channelOf = (method: string): string => `engine:${method}`;

/** Every call the window may make. The preload offers these and nothing else; the main process answers these and nothing else. */
export const METHODS = [
  'state', 'events', 'newConversation', 'fork', 'branchList', 'switchBranch', 'sendToPm', 'send', 'sendNow', 'pageDone', 'takeBack', 'watching', 'changeConversation', 'readAll', 'beforeDelete', 'deleteConversations', 'saveConversation', 'showFolder', 'tasks', 'answerApproval', 'forgetSite', 'answerQuestion', 'hireProposed', 'changeProposed', 'leaveOut', 'declineProposed', 'stopEmployee', 'stopAll', 'continueTask',
  'saveEmployee', 'removeEmployee', 'setRoutes', 'setCards', 'takeTeam', 'addProject', 'settleProject', 'removeProject', 'setSettings', 'probe', 'models', 'connect', 'cancelConnect', 'install', 'chooseProgram', 'forgetProgram', 'searchComputer', 'trustFound', 'copyOffer', 'useCopy', 'dropCopy', 'setProxy', 'toolReport', 'identity', 'newest', 'update',
  'dropWork', 'apart', 'saveNote', 'removeNote', 'undoNote', 'attachment', 'search', 'diff', 'tryEmployee', 'openLink', 'about', 'openNotices', 'sample', 'leaveSample',
  'courses', 'course', 'coursesOf',
  'keepFile', 'pickFolder', 'findFiles', 'backward', 'undoWork', 'compact', 'skills', 'skillText', 'switchSkill',
] as const satisfies readonly Exclude<keyof EngineApi, 'subscribe'>[];
export type Method = (typeof METHODS)[number];

export const BROWSER_EVENTS = 'browser:event';
export const browserChannel = (method: string): string => `browser:${method}`;
/** The same for the browser and the running project. */
export const BROWSER_METHODS = [
  'state', 'front', 'place', 'still', 'go', 'newTab', 'selectTab', 'closeTab', 'holdTab', 'back', 'forward', 'reload', 'outside', 'trustPage', 'pick', 'picture', 'freeze', 'under', 'errors', 'used',
  'answerDownload', 'clear', 'runnable', 'run', 'stopRun', 'output',
] as const satisfies readonly Exclude<keyof BrowserApi, 'subscribe'>[];
export type BrowserMethod = (typeof BROWSER_METHODS)[number];

export const CHROME_EVENTS = 'chrome:event';
export const chromeChannel = (method: string): string => `chrome:${method}`;
/** And for the user's own Chrome. */
export const CHROME_METHODS = ['state', 'setUp', 'openFolder', 'copy', 'answer', 'forget', 'show', 'holdTab'] as const satisfies readonly Exclude<keyof ChromeApi, 'subscribe'>[];
export type ChromeMethod = (typeof CHROME_METHODS)[number];

export const UPDATE_EVENTS = 'updates:event';
export const updateChannel = (method: string): string => `updates:${method}`;
/** And for a newer version of the app. */
export const UPDATE_METHODS = ['state', 'look', 'load', 'wait', 'install', 'seen', 'page'] as const satisfies readonly Exclude<keyof UpdatesApi, 'subscribe'>[];
export type UpdateMethod = (typeof UPDATE_METHODS)[number];
