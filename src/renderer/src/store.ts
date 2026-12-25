// What the screens know: the engine's state, the open conversation and what is happening right now.
import { create } from 'zustand';
import { unpack, type Told } from '../../shared/problem';
import type { Conversation, EngineEvent, EngineState, ModelInfo, Probe, Provider } from '../../shared/engine-types';

export type Window =
  | { kind: 'person'; id?: string; desk?: string }
  | { kind: 'reports'; task?: string; person?: string }
  | { kind: 'accounts' } | { kind: 'settings' } | { kind: 'welcome' }
  /** What the team knows about this project. */
  | { kind: 'notes'; project: string };

/** A task or report on its way from one person to another, as the engine told it. */
export interface Passing { key: number; from: string; to: string }

/** The last thing a person was seen doing. */
export interface Doing { kind: string; title: string }

export interface Office {
  state: EngineState;
  projectId: string | null;
  conversationId: string | null;
  timeline: EngineEvent[];
  /** The PM's answer while it is being written. */
  stream: string;
  doing: Record<string, Doing>;
  /** When each person's current turn began. */
  since: Record<string, number>;
  accounts: Partial<Record<Provider, Probe>>;
  chat: 'closed' | 'beside' | 'full';
  window: Window | null;
  /** The drawing of how work moves is open. */
  flow: boolean;
  /** The browser lies over the office. */
  browser: boolean;
  /** Open windows over the office; a page of the browser must make room for each of them. */
  dialogs: number;
  passing: Passing[];
  /** Tasks whose work reached the project a moment ago. */
  joined: string[];
  /** The employee whose card is open. */
  card: string | null;
  draft: string;
  /** The last thing that could not be done. */
  failure: Told | null;
}

const EMPTY: EngineState = {
  employees: [], routes: [], projects: [], conversations: [], works: [], queue: [], tasks: [], approvals: [], questions: [], former: [], providers: [], notes: [], undoable: [],
  settings: { retryLimit: 3, maxAgents: 6, silenceMinutes: 10, approvalMinutes: 30, tokenLimit: 0, language: 'fa', notifyDone: true, notifyNeeds: true, welcomed: true, places: [] },
};

export const useOffice = create<Office>()(() => ({
  state: EMPTY, projectId: null, conversationId: null, timeline: [], stream: '', doing: {}, since: {}, accounts: {}, chat: 'closed', window: null, flow: false, browser: false, dialogs: 0, passing: [], joined: [], card: null, draft: '', failure: null,
}));
const { setState: set, getState: get } = useOffice;
export const engine = window.engine;

/** How long a hand-over stays on its line. */
const PASSING = 2400;
/** How long a line says that work was joined. */
const JOINED = 9000;

/** What the chat shows; everything else belongs to the reports. */
const SHOWN = ['message', 'task', 'question', 'problem', 'needs-ceo', 'slept', 'unguarded', 'turn-ended', 'note'];
const inChat = (event: EngineEvent): boolean =>
  SHOWN.includes(event.type)
  && (event.type !== 'task' || event.data['title'] !== undefined)
  && (event.type !== 'message' || event.taskId === null)
  && (event.type !== 'turn-ended' || (event.taskId === null && event.employeeId === 'pm' && event.data['reason'] === 'stopped'));

let asked = false;
let again = false;
/** Reads the state once more soon; many events in a row cost one reading. */
export function refresh(): void {
  if (asked) { again = true; return; }
  asked = true;
  setTimeout(() => {
    void engine.state().then((state) => set({ state }), fail).finally(() => {
      asked = false;
      if (again) { again = false; refresh(); }
    });
  }, 40);
}

export function fail(error: unknown): void {
  set({ failure: unpack(error) });
}

/** Runs something the user asked for and shows what went wrong, if anything. */
export async function act<T>(work: () => Promise<T>): Promise<T | undefined> {
  try {
    const result = await work();
    refresh();
    return result;
  } catch (error) {
    fail(error);
    return undefined;
  }
}

let waiting = '';
let frame = 0;
function hear(event: EngineEvent): void {
  const { conversationId } = get();
  const here = event.conversationId === conversationId;
  const pmSpeaks = event.employeeId === 'pm' && event.taskId === null;
  if (event.type === 'delta') {
    if (!here || !pmSpeaks) return;
    waiting += String(event.data['text']);
    // at most one drawing per frame, however fast the words come
    frame ||= requestAnimationFrame(() => { frame = 0; const more = waiting; waiting = ''; set((old) => ({ stream: old.stream + more })); });
    return;
  }
  if (event.type === 'activity') {
    const { activity } = event.data as { activity: EngineState['employees'][number]['activity'] };
    set((old) => ({ state: { ...old.state, employees: old.state.employees.map((one) => (one.id === event.employeeId ? { ...one, activity } : one)) } }));
    return;
  }
  if (event.type === 'quota') {
    const { provider, quota } = event.data as { provider: Provider; quota: Probe['quota'] };
    set((old) => ({ accounts: { ...old.accounts, ...(old.accounts[provider] && { [provider]: { ...old.accounts[provider], quota } }) } }));
    return;
  }
  if (event.employeeId && event.type === 'tool-started') {
    set((old) => ({ doing: { ...old.doing, [event.employeeId!]: { kind: String(event.data['kind']), title: String(event.data['title']) } } }));
    return;
  }
  if (event.seq === null) return;
  if (event.type === 'handover') {
    const move: Passing = { key: event.seq, from: String(event.data['from']), to: String(event.data['to']) };
    set((old) => ({ passing: [...old.passing, move] }));
    setTimeout(() => set((old) => ({ passing: old.passing.filter((one) => one !== move) })), PASSING);
  }
  if (event.type === 'apart' && event.data['state'] === 'joined') {
    const id = event.taskId!;
    set((old) => ({ joined: [...old.joined, id] }));
    setTimeout(() => set((old) => ({ joined: old.joined.filter((one) => one !== id) })), JOINED);
  }
  if (event.employeeId && event.type === 'turn-started') set((old) => { const { [event.employeeId!]: _gone, ...doing } = old.doing; return { doing, since: { ...old.since, [event.employeeId!]: event.at } }; });
  if (here && pmSpeaks && (event.type === 'message' || event.type === 'turn-ended')) { waiting = ''; set({ stream: '' }); }
  if (here && inChat(event)) set((old) => ({ timeline: [...old.timeline, event] }));
  if (!['message', 'tool', 'permission', 'settings', 'tools'].includes(event.type)) refresh();
}

export async function openConversation(id: string | null): Promise<void> {
  waiting = '';
  set({ conversationId: id, timeline: [], stream: '' });
  if (!id) return;
  const project = get().state.conversations.find((one) => one.id === id)?.projectId;
  if (project) set({ projectId: project });
  const events = await engine.events({ conversationId: id, types: SHOWN, limit: 2000 });
  if (get().conversationId !== id) return;
  // events that came while reading are already there
  set((old) => ({ timeline: [...events.filter(inChat), ...old.timeline.filter((event) => event.seq! > (events.at(-1)?.seq ?? 0))] }));
}

export function openProject(id: string): void {
  const last = get().state.conversations.filter((one) => one.projectId === id).at(-1);
  set({ projectId: id });
  void openConversation(last?.id ?? null);
}

export async function addProject(): Promise<string | null> {
  const project = await act(() => engine.addProject());
  if (!project) return null;
  set({ state: await engine.state() });
  openProject(project.id);
  return project.id;
}

/** The open conversation, or a new one named after its first message. */
export async function conversationFor(text: string): Promise<Conversation['id'] | null> {
  const { conversationId, projectId } = get();
  if (conversationId) return conversationId;
  if (!projectId) return null;
  const { id } = await engine.newConversation(projectId, text.replace(/\s+/g, ' ').slice(0, 60));
  set({ state: await engine.state(), conversationId: id, timeline: [] });
  return id;
}

export function checkAccounts(): void {
  for (const provider of get().state.providers) {
    void engine.probe(provider).then((probe) => set((old) => ({ accounts: { ...old.accounts, [provider]: probe } })), fail);
  }
}

const models = new Map<Provider, Promise<ModelInfo[]>>();
/** The models an account offers. A failure is not kept, so asking again tries again. */
export function modelsOf(provider: Provider): Promise<ModelInfo[]> {
  let found = models.get(provider);
  if (!found) {
    found = engine.models(provider);
    models.set(provider, found);
    found.catch(() => models.delete(provider));
  }
  return found;
}
export const forgetModels = (provider: Provider): void => void models.delete(provider);

/** Must be finished before the office is built, so that everyone already sits at their desk. */
/** What must survive a page that starts again in the middle, after a graphics crash. Closing the app forgets it. */
const KEPT = 'kept';

export async function boot(): Promise<void> {
  const { conversationId = null, ...before } = JSON.parse(sessionStorage.getItem(KEPT) ?? '{}') as Partial<Pick<Office, 'chat' | 'draft' | 'conversationId' | 'browser'>>;
  engine.subscribe(hear);
  const state = await engine.state();
  set({ state, window: state.settings.welcomed ? null : { kind: 'welcome' }, ...before });
  useOffice.subscribe(({ chat, draft, conversationId, browser }) => sessionStorage.setItem(KEPT, JSON.stringify({ chat, draft, conversationId, browser })));
  const last = state.conversations.find((one) => one.id === conversationId)
    ?? state.conversations.filter((one) => state.projects.some((project) => project.id === one.projectId)).at(-1);
  if (last) await openConversation(last.id);
  else set({ projectId: state.projects.at(-1)?.id ?? null });
  checkAccounts();
}
