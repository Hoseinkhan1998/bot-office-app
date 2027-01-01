import { app, BrowserWindow, clipboard, dialog, net, Notification, session, shell } from 'electron';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { AntigravityAdapter } from '../engine/adapters/antigravity';
import { ClaudeAdapter } from '../engine/adapters/claude';
import { CodexAdapter } from '../engine/adapters/codex';
import { problemWith, type Schema } from '../engine/check';
import { withoutRegistry } from '../engine/adapters/program';
import { recordsFrom } from '../engine/adapters/winget';
import type { Own } from '../engine/accounts';
import { Engine } from '../engine/engine';
import { waitOnly } from '../engine/login';
import { askWindows } from '../engine/network';
import type { Eyes } from '../engine/pages';
import type { Desktop } from '../engine/desktop';
import type { WebTabs } from '../engine/web';
import type { Where } from '../shared/web-types';
import { Problem } from '../shared/problem';
import { FACES, ROLES } from '../shared/office/types';
import { LEVELS, MOST_ATTACHED, type ApprovalAnswer, type Attachment, type Card, type ChatChange, type EngineEvent, type EmployeeInput, type Extras, type NewTeam, type NoteInput, type Provider, type Settings, type Who } from '../shared/engine-types';
import type { RouteInput } from '../shared/flow';
import { openSample, SAMPLE } from './sample';
import { furnish, openShop, sampleTeam } from './sample-story';
import { simulatedTeam } from './simulated';
import { channelOf, EVENTS_CHANNEL, METHODS, type Method } from '../shared/ipc';
import { answer } from './answers';
import { CHECK } from './check-build';
import { INSTALLED } from './installed';
import { wear, wearing } from './theme';
import { toFront } from './window';

/** Written by `npm run dist`; an app that was not built that way has none. */
const noticesFile = (): string => join(app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'out'), 'NOTICES.txt');

const id: Schema = { type: 'string', minLength: 1, maxLength: 100 };
const short: Schema = { type: 'string', maxLength: 200 };
const long: Schema = { type: 'string', maxLength: 20_000 };
const path: Schema = { type: 'string', minLength: 1, maxLength: 32_000 };
const number: Schema = { type: 'number', minimum: 0 };
const flag: Schema = { type: 'boolean' };
const ids: Schema = { type: 'array', items: id, maxItems: 5000 };
/** The scripted team exists only behind a developer switch of an unpackaged app, and in the build for checks. */
export const SIMULATED = !SAMPLE && (CHECK?.simulated === true || (!app.isPackaged && process.env['BOT_OFFICE_DEBUG'] === '1' && process.env['BOT_OFFICE_SIMULATED'] === '1'));
const provider: Schema = { type: 'string', enum: SIMULATED || SAMPLE ? ['fake'] : ['codex', 'antigravity', 'claude'] };
const attachment: Schema = {
  type: 'object', required: ['name', 'mime', 'data'],
  properties: { name: { ...short, minLength: 1 }, mime: { type: 'string', enum: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'text/plain', 'application/octet-stream'] }, data: { type: 'string', maxLength: MOST_ATTACHED }, page: flag, kept: id, size: number },
};
const look: Schema = {
  type: 'object', required: ['color', 'antenna', 'headphones', 'face', 'glasses', 'star', 'bowtie'],
  properties: {
    color: { type: 'string', maxLength: 7, minLength: 7 }, antenna: { type: 'string', enum: ['ball', 'sprout'] }, headphones: { type: 'string', enum: ['cups', 'band'] },
    face: { type: 'string', enum: FACES }, glasses: flag, star: flag, bowtie: flag, mug: { type: 'string', maxLength: 7 },
  },
};
const employee: Schema = {
  type: 'object',
  required: ['name', 'title', 'job', 'provider', 'model', 'effort', 'level', 'approver', 'extra'],
  properties: {
    id, name: { ...short, minLength: 1 }, title: { ...short, minLength: 1 }, job: long, provider, model: short, effort: short, level: { type: 'string', enum: LEVELS }, agreed: flag, windows: flag, approver: id, extra: long,
    role: { type: 'string', enum: ROLES }, skills: { type: 'array', items: id, maxItems: 5000 }, look, desk: short,
  },
};

/** A person is always named together with the project. */
const who: Schema = { type: 'object', required: ['projectId', 'id'], properties: { projectId: id, id } };

/** What each call must look like. The window is treated as untrusted. */
export const INPUTS: Record<Method, Schema[]> = {
  state: [],
  events: [{ type: 'object', properties: { conversationId: id, taskId: id, types: { type: 'array', items: id, maxItems: 30 }, after: number, before: number, limit: number } }],
  newConversation: [id, short],
  fork: [id, number],
  branchList: [id],
  switchBranch: [id, { type: 'string', minLength: 1, maxLength: 1000 }],
  sendToPm: [id, { type: 'string', maxLength: 100_000 }, { type: 'array', items: attachment, maxItems: 10 }],
  send: [id, id, { type: 'string', maxLength: 100_000 }, { type: 'array', items: attachment, maxItems: 10 }, { type: 'object', properties: { skills: { type: 'array', items: id, maxItems: 10 }, plan: flag, tab: id } }],
  keepFile: [path],
  pickFolder: [],
  findFiles: [id, short],
  backward: [id],
  undoWork: [id],
  compact: [id, id],
  skills: [id],
  skillText: [id, id],
  switchSkill: [id, flag],
  sendNow: [id],
  pageDone: [who, id],
  takeBack: [id],
  watching: [id, flag],
  changeConversation: [id, { type: 'object', properties: { title: { ...short, minLength: 1 }, to: id, archived: flag, pinned: flag, unread: flag, out: flag, folders: { type: 'array', items: path, maxItems: 5 } } }],
  readAll: [id],
  beforeDelete: [ids],
  saveConversation: [id],
  showFolder: [id],
  deleteConversations: [ids, flag, { type: 'array', items: id, maxItems: 1000 }],
  tasks: [],
  answerApproval: [id, { type: 'string', enum: ['once', 'task', 'project', 'refuse', 'look', 'use', 'look-always', 'use-always', 'refuse-always'] }, { type: 'string', enum: ['office', 'chrome'] }],
  forgetSite: [id, { type: 'string', minLength: 1, maxLength: 300 }],
  answerQuestion: [id, { ...long, minLength: 1 }],
  hireProposed: [id, number],
  changeProposed: [id, id, employee],
  leaveOut: [id, id, flag],
  declineProposed: [id, { ...long, minLength: 1 }],
  stopEmployee: [who, id],
  stopAll: [id],
  continueTask: [id],
  dropWork: [id],
  apart: [id],
  saveEmployee: [id, employee],
  removeEmployee: [who],
  setRoutes: [id, { type: 'array', maxItems: 1000, items: { type: 'object', required: ['from', 'to'], properties: { from: id, to: id, kind: { type: 'string', enum: ['assign', 'pass'] }, when: { type: 'string', enum: ['always', 'success', 'failure'] }, approval: flag, retry: number, together: flag } } }],
  setCards: [id, { type: 'array', maxItems: 100, items: { type: 'object', required: ['id', 'x', 'y'], properties: { id, x: { type: 'number' }, y: { type: 'number' } } } }],
  takeTeam: [id, id, flag],
  addProject: [],
  settleProject: [path, { type: 'object', required: ['from', 'alone', 'free'], properties: { from: id, alone: flag, free: flag } }],
  removeProject: [id],
  setSettings: [{ type: 'object', properties: { retryLimit: number, maxAgents: number, silenceMinutes: number, approvalMinutes: number, tokenLimit: number, language: { type: 'string', enum: ['fa', 'en'] }, theme: { type: 'string', enum: ['light', 'dark', 'system'] }, notifyDone: flag, notifyNeeds: flag, lookForUpdates: flag, welcomed: flag } }],
  probe: [provider, flag],
  models: [provider],
  connect: [provider, flag],
  cancelConnect: [provider],
  install: [provider],
  chooseProgram: [provider],
  forgetProgram: [provider],
  searchComputer: [provider],
  trustFound: [provider],
  copyOffer: [provider],
  useCopy: [provider],
  dropCopy: [provider],
  setProxy: [{ type: 'string', maxLength: 200 }],
  toolReport: [],
  identity: [provider],
  newest: [provider],
  update: [provider],
  attachment: [id],
  search: [short],
  saveNote: [{ type: 'object', required: ['text'], properties: { id, projectId: id, about: { type: 'string', enum: ['ceo'] }, everywhere: flag, text: { type: 'string', maxLength: 2000 } } }],
  removeNote: [id],
  undoNote: [id],
  diff: [id],
  courses: [id],
  course: [id],
  coursesOf: [id],
  tryEmployee: [employee],
  openLink: [{ type: 'string', maxLength: 2000 }],
  about: [],
  openNotices: [],
  sample: [{ type: 'string', enum: ['fa', 'en'] }],
  leaveSample: [],
};

export function inputProblem(method: Method, args: unknown[]): string | null {
  const schemas = INPUTS[method];
  // messages without attachments are common
  if (method === 'sendToPm' && args.length === 2) args = [...args, []];
  if (method === 'send' && args.length === 3) args = [...args, []];
  if (method === 'send' && args.length === 4) args = [...args, {}];
  // a plain no
  if (method === 'declineProposed' && args[1] === null) args = [args[0], 'no'];
  // no files waited in a box
  if (method === 'deleteConversations' && args.length === 2) args = [...args, []];
  // up to the last finished answer
  if (method === 'fork' && args.length === 1) args = [...args, 0];
  // skills of the user alone, without a project
  if ((method === 'skills' && args[0] === null) || (method === 'skillText' && args[1] === null)) args = [...args.slice(0, -1), 'none'];
  // everywhere, when no conversation is named
  if ((method === 'stopAll' && !args.length) || (method === 'watching' && args[0] === null && args.length < 3)) return null;
  if (method === 'watching' && args.length === 1) args = [...args, true];
  if (method === 'stopEmployee' && args.length === 1) args = [...args, 'all'];
  if ((method === 'probe' || method === 'connect') && args.length === 1) args = [...args, false];
  if (method === 'answerApproval' && args.length === 2) args = [...args, 'office'];
  if (args.length !== schemas.length) return `${method} needs ${schemas.length} values`;
  for (const [i, schema] of schemas.entries()) {
    let value = args[i];
    // values that may be null: a model without efforts, any desk, no team to take over
    if ((method === 'saveEmployee' || method === 'tryEmployee') && value && typeof value === 'object') {
      value = Object.fromEntries(Object.entries(value).filter(([key, one]) => !(one === null && ['effort', 'desk'].includes(key))));
      if (!('effort' in (value as object))) value = { ...(value as object), effort: '' };
      if ((value as { skills?: unknown }).skills === 'all') value = { ...(value as object), skills: [] };
    }
    if (method === 'settleProject' && i === 1 && value && typeof value === 'object' && (value as { from?: unknown }).from === null) value = { ...value, from: 'none' };
    // a line without a limit of its own
    if (method === 'setRoutes' && Array.isArray(value)) value = value.map((line: unknown) => (line && typeof line === 'object' ? Object.fromEntries(Object.entries(line).filter(([key, one]) => !(key === 'retry' && one === null))) : line));
    const problem = problemWith(schema, value, `${method}[${i}]`);
    if (problem) return problem;
  }
  return null;
}

/** Those Windows may still show, by their chat. */
let notices: { chat: string | null; note: Notification }[] = [];

/** A Windows notification when something ends or needs the user, and only while the window is not in front. */
function notify(engine: Engine, event: EngineEvent, office: () => BrowserWindow | null): void {
  // even the question whether Windows can show them writes a shortcut into the Start menu
  if (!INSTALLED || !Notification.isSupported()) return;
  if (event.type === 'deleted') {
    const gone = event.data['chats'] as string[];
    for (const one of notices) if (one.chat && gone.includes(one.chat)) one.note.close();
    notices = notices.filter((one) => !one.chat || !gone.includes(one.chat));
    return;
  }
  // with the window in front only the end of work in another conversation is worth it; what waits stands in the office
  const front = BrowserWindow.getFocusedWindow() !== null;
  if (front && engine.isSeen(event.conversationId)) return;
  const { language, notifyDone, notifyNeeds } = engine.settings();
  const fa = language === 'fa';
  const direct = event.type === 'direct-ended';
  if (!direct && !['approval', 'question', 'proposal', 'needs-ceo', 'problem', 'message'].includes(event.type)) return;
  const { teams, conversations, projects } = engine.state();
  const projectId = conversations.find((chat) => chat.id === event.conversationId)?.projectId ?? '';
  const project = projects.find((one) => one.id === projectId)?.name;
  const employees = teams[projectId]?.employees ?? [];
  const who = employees.find((one) => one.id === event.employeeId)?.name ?? '';
  const needs = (event.type === 'approval' && event.data['approver'] === 'ceo') || event.type === 'question' || event.type === 'proposal' || event.type === 'needs-ceo' || event.type === 'problem';
  const ended = direct ? event.data['status'] === 'accepted' : event.type === 'message' && event.data['from'] === 'pm' && !employees.some((one) => one.id !== 'pm' && engine.busy(one, event.conversationId ?? undefined));
  if (!(needs && notifyNeeds && !front) && !(ended && notifyDone)) return;
  const title = needs ? (fa ? `${who} منتظر شماست` : `${who} needs you`) : direct ? (fa ? `${who} جواب داد` : `${who} answered`) : fa ? 'مدیر پروژه جواب داد' : 'Your PM answered';
  const note = new Notification({ title: project ? `${title} · ${project}` : title, body: String(event.data['what'] ?? event.data['said'] ?? event.data['text'] ?? event.data['message'] ?? '').slice(0, 140) });
  note.on('click', () => toFront(office()));
  notices = [...notices.slice(-49), { chat: event.conversationId, note }];
  note.show();
}

/** Starts the engine and answers the window. `trusted` says whether a page is really ours. Calls that come early wait for the start. */
/** Copies of the tools. A check in a made-up home has drives, a shop and makers of its own. */
function tools(folder: string): Own {
  const get: Own['get'] = (url, options) => net.fetch(url, options as Parameters<typeof net.fetch>[1]) as unknown as Promise<Response>;
  if (app.isPackaged || process.env['BOT_OFFICE_DEBUG'] !== '1' || process.env['BOT_OFFICE_MADE_UP'] !== '1') return { folder, get };
  const drives = [process.env['USERPROFILE'] ?? folder];
  // without a shop of its own it asks the real makers
  if (!process.env['BOT_OFFICE_SHOP']) return { folder, get, drives };
  const ask = fetch, shop = (url: string, options?: RequestInit): Promise<Response> => ask(`${process.env['BOT_OFFICE_SHOP']}/${encodeURIComponent(url)}`, options);
  // a check asks nobody else what the newest version is either
  globalThis.fetch = (url, options) => shop(String(url), options);
  return { folder, drives, get: shop, isMakers: async (_tool, path) => !/strange/i.test(path) };
}

export function startEngine(trusted: (url: string) => boolean, eyes: Eyes, web: WebTabs, desktop: Desktop, office: () => BrowserWindow | null): Promise<Engine> {
  const data = app.getPath('userData');
  if (!SAMPLE && !SIMULATED) askWindows((url) => session.defaultSession.resolveProxy(url));
  // a check in a made-up home must not find the programs of this computer
  if (!app.isPackaged && process.env['BOT_OFFICE_DEBUG'] === '1') {
    if (process.env['BOT_OFFICE_MADE_UP'] === '1') {
      withoutRegistry();
      recordsFrom(async () => (process.env['BOT_OFFICE_WINGET'] ? readFileSync(process.env['BOT_OFFICE_WINGET'], 'utf8') : ''));
    }
    if (process.env['BOT_OFFICE_LOGIN_MS']) waitOnly(Number(process.env['BOT_OFFICE_LOGIN_MS']));
  }
  const shop = join(data, 'tea-shop');
  if (SAMPLE) openShop(shop, SAMPLE.language);
  const starting = Engine.start(SAMPLE ? { file: join(data, 'sample.sqlite'), places: join(data, 'places'), stage: shop, adapters: { fake: sampleTeam(SAMPLE.language) } } : {
    // only for measuring what the eyes are worth
    ...(!(!app.isPackaged && process.env['BOT_OFFICE_DEBUG'] === '1' && process.env['BOT_OFFICE_BLIND'] === '1') && { eyes }), web, desktop,
    // nobody changes the office itself: its data, its program and what the next update is installed from
    own: [data, ...(app.isPackaged ? [dirname(process.execPath), join(process.env['LOCALAPPDATA'] ?? data, 'bot-office-updater')] : [])],
    file: join(data, SIMULATED ? 'simulated.sqlite' : 'office.sqlite'),
    // tests bring skills of their own and never see those of the user
    home: SIMULATED ? join(data, 'home') : app.getPath('home'),
    places: join(data, SIMULATED ? 'simulated-places' : 'places'),
    // through the network of Chromium, which knows the proxy of Windows
    ...(!SIMULATED && { tools: tools(join(data, 'tools')) }),
    adapters: SIMULATED ? { fake: simulatedTeam() } : { codex: new CodexAdapter(), antigravity: new AntigravityAdapter(join(data, 'antigravity')), claude: new ClaudeAdapter() },
  }).then((engine) => { if (SAMPLE) furnish(engine, shop, SAMPLE.language); return engine; });
  const answersOf = (engine: Engine): Record<Method, (...args: never[]) => unknown> => ({
    state: () => engine.state(),
    events: (filter: { conversationId?: string }) => engine.events(filter),
    newConversation: (project: string, title: string) => engine.newConversation(project, title),
    branchList: (project: string) => engine.branchList(project),
    switchBranch: (project: string, ref: string) => engine.switchBranch(project, ref),
    fork: (conversation: string, seq?: number) => engine.fork(conversation, seq),
    sendToPm: (conversation: string, text: string, files?: Attachment[]) => engine.sendToPm(conversation, text, files),
    send: (conversation: string, to: string, text: string, files?: Attachment[], extras?: Extras) => engine.send(conversation, to, text, files, extras),
    keepFile: (source: string) => engine.keepFile(source),
    pickFolder: async () => {
      const window = office();
      const picked = window && !SAMPLE ? await dialog.showOpenDialog(window, { properties: ['openDirectory'] }) : null;
      return picked?.filePaths[0] ? engine.offerFolder(picked.filePaths[0]) : null;
    },
    findFiles: (project: string, words: string) => engine.findFiles(project, words),
    backward: (task: string) => engine.backward(task),
    undoWork: (task: string) => engine.undoWork(task),
    compact: (conversation: string, to: string) => engine.compact(conversation, to),
    skills: (project: string | null) => engine.skills(project),
    skillText: (skill: string, project: string | null) => engine.skillText(skill, project),
    switchSkill: (skill: string, on: boolean) => engine.switchSkill(skill, on),
    sendNow: (message: string) => engine.sendNow(message),
    pageDone: (person: Who, conversation: string) => engine.pageDone(person, conversation),
    takeBack: (message: string) => engine.takeBack(message),
    watching: (conversation: string | null, seen?: boolean) => engine.watching(conversation, seen),
    changeConversation: (conversation: string, change: ChatChange) => engine.changeConversation(conversation, change),
    // the window never names a place itself; the person picks it in the system dialog
    saveConversation: async (conversation: string) => {
      const { name, text } = engine.talk(conversation);
      const window = office();
      const picked = window ? await dialog.showSaveDialog(window, { defaultPath: name, filters: [{ name: 'Markdown', extensions: ['md'] }] }) : null;
      if (!picked?.filePath || picked.canceled) return false;
      await writeFile(picked.filePath, text, 'utf8');
      return true;
    },
    showFolder: async (project: string) => {
      const folder = engine.state().projects.find((one) => one.id === project)?.folder;
      // only a folder is opened, never a file that took its name
      if (!folder || !statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new Problem('folder-missing', 'This folder is not there.');
      const fault = await shell.openPath(folder);
      if (fault) throw new Error(fault);
    },
    readAll: (project: string) => engine.readAll(project),
    beforeDelete: (chats: string[]) => engine.beforeDelete(chats),
    deleteConversations: (chats: string[], forks: boolean, drafts?: string[]) => engine.deleteConversations(chats, forks, drafts),
    tasks: () => engine.tasks(),
    answerApproval: (approval: string, answer: ApprovalAnswer, where?: Where) => engine.answerApproval(approval, answer, where),
    forgetSite: (project: string, site: string) => engine.forgetSite(project, site),
    answerQuestion: (question: string, answer: string) => engine.answerQuestion(question, answer),
    hireProposed: (proposal: string, version: number) => engine.hireProposed(proposal, version),
    changeProposed: (proposal: string, person: string, input: EmployeeInput) => engine.changeProposed(proposal, person, input),
    leaveOut: (proposal: string, person: string, out: boolean) => engine.leaveOut(proposal, person, out),
    declineProposed: (proposal: string, wish?: string | null) => engine.declineProposed(proposal, wish ?? null),
    stopEmployee: (person: Who, conversation?: string) => engine.stopEmployee(person, conversation),
    stopAll: (conversation?: string) => engine.stopAll(conversation),
    continueTask: (task: string) => engine.continueTask(task),
    dropWork: (task: string) => engine.dropWork(task),
    apart: (project: string) => engine.apart(project),
    saveEmployee: (project: string, employee: EmployeeInput) => engine.saveEmployee(project, employee),
    removeEmployee: (person: Who) => engine.removeEmployee(person),
    setRoutes: (project: string, routes: RouteInput[]) => engine.setRoutes(project, routes),
    setCards: (project: string, cards: Card[]) => engine.setCards(project, cards),
    takeTeam: (project: string, from: string, free: boolean) => engine.takeTeam(project, from, free),
    // the window never names a folder itself; the person picks it in the system dialog
    addProject: async () => {
      if (SAMPLE) return null;
      const window = office();
      const picked = window ? await dialog.showOpenDialog(window, { properties: ['openDirectory', 'createDirectory'] }) : null;
      return picked?.filePaths[0] ? engine.offerProject(picked.filePaths[0]) : null;
    },
    settleProject: (folder: string, team: NewTeam) => engine.settleProject(folder, team),
    removeProject: (project: string) => engine.removeProject(project),
    setSettings: (change: Partial<Settings>) => {
      const settings = engine.setSettings(change);
      if (change.theme) wear(settings.theme);
      return settings;
    },
    probe: (name: Provider, anew?: boolean) => engine.probe(name, anew),
    models: (name: Provider) => engine.models(name),
    connect: (name: Provider, own?: boolean) => engine.connect(name, own),
    cancelConnect: (name: Provider) => engine.cancelConnect(name),
    install: (name: Provider) => engine.install(name),
    // as with folders, the window never names a program itself
    chooseProgram: async (name: Provider) => {
      const window = office();
      const picked = window && !SAMPLE ? await dialog.showOpenDialog(window, { properties: ['openFile'], filters: [{ name: 'EXE, CMD, JS', extensions: ['exe', 'cmd', 'js'] }] }) : null;
      return picked?.filePaths[0] ? engine.chooseProgram(name, picked.filePaths[0]) : null;
    },
    forgetProgram: (name: Provider) => engine.forgetProgram(name),
    searchComputer: (name: Provider) => engine.searchComputer(name),
    trustFound: (name: Provider) => engine.trustFound(name),
    copyOffer: (name: Provider) => engine.copyOffer(name),
    useCopy: (name: Provider) => engine.useCopy(name),
    dropCopy: (name: Provider) => engine.dropCopy(name),
    setProxy: (address: string) => engine.setProxy(address),
    toolReport: async () => { const report = await engine.toolReport(app.getVersion()); clipboard.writeText(report); return report; },
    identity: (name: Provider) => engine.identity(name),
    newest: (name: Provider) => engine.newest(name),
    update: (name: Provider) => engine.update(name),
    attachment: (file: string) => engine.attachment(file),
    search: (text: string) => engine.search(text),
    saveNote: (note: NoteInput) => engine.saveNote(note),
    removeNote: (note: string) => engine.removeNote(note),
    undoNote: (undo: string) => engine.undoNote(undo),
    diff: (task: string) => engine.diff(task),
    courses: (conversation: string) => engine.courses(conversation),
    course: (one: string) => engine.course(one),
    coursesOf: (task: string) => engine.coursesOf(task),
    tryEmployee: (input: EmployeeInput) => {
      const folder = join(data, 'try');
      mkdirSync(folder, { recursive: true });
      return engine.tryEmployee(input, folder);
    },
    openLink: (url: string) => {
      if (!/^https?:$/.test(new URL(url).protocol)) throw new Error('Only web pages can be opened.');
      return shell.openExternal(url);
    },
    sample: (language: Settings['language']) => {
      const window = office();
      // a check script needs a way into the window of the sample
      const port = !app.isPackaged && process.env['BOT_OFFICE_DEBUG'] === '1' ? process.env['BOT_OFFICE_SAMPLE_PORT'] : undefined;
      return window ? openSample(language, window, port ? [`--remote-debugging-port=${port}`] : []) : undefined;
    },
    leaveSample: () => { if (SAMPLE) setImmediate(() => app.quit()); },
    about: () => ({ version: app.getVersion(), notices: existsSync(noticesFile()) }),
    openNotices: async () => { const fault = await shell.openPath(noticesFile()); if (fault) throw new Error(fault); },
  });
  answer(METHODS, channelOf, inputProblem, trusted, starting.then(answersOf));
  return starting.then((engine) => {
    if (SAMPLE) engine.setSettings({ theme: wearing() });
    else wearing(engine.settings().theme);
    engine.subscribe((event) => {
      notify(engine, event, office);
      // only to the office itself: windows with pages of employees are windows too
      office()?.webContents.send(EVENTS_CHANNEL, event);
    });
    return engine;
  });
}
