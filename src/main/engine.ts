import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { join } from 'node:path';
import { AntigravityAdapter } from '../engine/adapters/antigravity';
import { ClaudeAdapter } from '../engine/adapters/claude';
import { CodexAdapter } from '../engine/adapters/codex';
import { problemWith, type Schema } from '../engine/check';
import { Engine } from '../engine/engine';
import { LEVELS, type ApprovalAnswer, type EmployeeInput, type Provider, type Route, type Settings } from '../shared/engine-types';
import { channelOf, EVENTS_CHANNEL, METHODS, type Method } from '../shared/ipc';

const id: Schema = { type: 'string', minLength: 1, maxLength: 100 };
const short: Schema = { type: 'string', maxLength: 200 };
const long: Schema = { type: 'string', maxLength: 20_000 };
const number: Schema = { type: 'number', minimum: 0 };
/** Only real tools; the scripted one is for tests. */
const provider: Schema = { type: 'string', enum: ['codex', 'antigravity', 'claude'] };

/** What each call must look like. The window is treated as untrusted. */
export const INPUTS: Record<Method, Schema[]> = {
  state: [],
  events: [{ type: 'object', properties: { conversationId: id, taskId: id, after: number, limit: number } }],
  newConversation: [id, short],
  sendToPm: [id, { type: 'string', minLength: 1, maxLength: 100_000 }],
  answerApproval: [id, { type: 'string', enum: ['once', 'task', 'project', 'refuse'] }],
  answerQuestion: [id, { ...long, minLength: 1 }],
  stopEmployee: [id],
  stopAll: [],
  continueTask: [id],
  saveEmployee: [{
    type: 'object',
    required: ['name', 'title', 'job', 'provider', 'model', 'effort', 'level', 'approver', 'extra'],
    properties: { id, name: { ...short, minLength: 1 }, title: { ...short, minLength: 1 }, job: long, provider, model: short, effort: short, level: { type: 'string', enum: LEVELS }, approver: id, extra: long },
  }],
  removeEmployee: [id],
  setRoutes: [{ type: 'array', maxItems: 1000, items: { type: 'object', required: ['from', 'to'], properties: { from: id, to: id } } }],
  addProject: [],
  removeProject: [id],
  setSettings: [{ type: 'object', properties: { retryLimit: number, maxAgents: number, silenceMinutes: number, approvalMinutes: number } }],
  probe: [provider],
  models: [provider],
  connect: [provider],
};

export function inputProblem(method: Method, args: unknown[]): string | null {
  const schemas = INPUTS[method];
  if (args.length !== schemas.length) return `${method} needs ${schemas.length} values`;
  for (const [i, schema] of schemas.entries()) {
    let value = args[i];
    // the only value that may be null: a model without efforts
    if (method === 'saveEmployee' && value && typeof value === 'object' && 'effort' in value && value.effort === null) value = { ...value, effort: '' };
    const problem = problemWith(schema, value, `${method}[${i}]`);
    if (problem) return problem;
  }
  return null;
}

/** Starts the engine and answers the window. `trusted` says whether a page is really ours. Calls that come early wait for the start. */
export function startEngine(trusted: (url: string) => boolean): Promise<Engine> {
  const data = app.getPath('userData');
  const starting = Engine.start({
    file: join(data, 'office.sqlite'),
    adapters: { codex: new CodexAdapter(), antigravity: new AntigravityAdapter(join(data, 'antigravity')), claude: new ClaudeAdapter() },
  });
  const answersOf = (engine: Engine): Record<Method, (...args: never[]) => unknown> => ({
    state: () => engine.state(),
    events: (filter: { conversationId?: string }) => engine.events(filter),
    newConversation: (project: string, title: string) => engine.newConversation(project, title),
    sendToPm: (conversation: string, text: string) => engine.sendToPm(conversation, text),
    answerApproval: (approval: string, answer: ApprovalAnswer) => engine.answerApproval(approval, answer),
    answerQuestion: (question: string, answer: string) => engine.answerQuestion(question, answer),
    stopEmployee: (employee: string) => engine.stopEmployee(employee),
    stopAll: () => engine.stopAll(),
    continueTask: (task: string) => engine.continueTask(task),
    saveEmployee: (employee: EmployeeInput) => engine.saveEmployee(employee),
    removeEmployee: (employee: string) => engine.removeEmployee(employee),
    setRoutes: (routes: Route[]) => engine.setRoutes(routes),
    // the window never names a folder itself; the person picks it in the system dialog
    addProject: async () => {
      const window = BrowserWindow.getAllWindows()[0];
      const picked = window ? await dialog.showOpenDialog(window, { properties: ['openDirectory', 'createDirectory'] }) : null;
      return picked?.filePaths[0] ? engine.addProject(picked.filePaths[0]) : null;
    },
    removeProject: (project: string) => engine.removeProject(project),
    setSettings: (settings: Partial<Settings>) => engine.setSettings(settings),
    probe: (name: Provider) => engine.probe(name),
    models: (name: Provider) => engine.models(name),
    connect: (name: Provider) => engine.connect(name),
  });
  for (const method of METHODS) {
    ipcMain.handle(channelOf(method), async (event, ...args: unknown[]) => {
      if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || !trusted(event.senderFrame.url)) throw new Error('This page may not use the engine.');
      const problem = inputProblem(method, args);
      if (problem) throw new Error(problem);
      return answersOf(await starting)[method](...(args as never[]));
    });
  }
  return starting.then((engine) => {
    engine.subscribe((event) => {
      for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.send(EVENTS_CHANNEL, event);
    });
    return engine;
  });
}
