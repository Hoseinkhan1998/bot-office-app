// What the screens know: the engine's state, the open conversation and what is happening right now.
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { askedIn, families, type Family } from '../../shared/chats';
import { firstName } from '../../shared/naming';
import { readKept, writeKept } from './kept';
import { unpack, type Told } from '../../shared/problem';
import { NOWHERE, type Activity, type Attachment, type Conversation, type CourseHead, type CoursePatch, type EmployeeInput, type EngineEvent, type EngineState, type Hookup, type Memory, type ModelInfo, type NewTeam, type Part, type Probe, type Provider, type SkillList, type Task, type Team, type Work } from '../../shared/engine-types';

export type Window =
  /** With `proposal`, somebody the PM proposed there, who is not hired by it. */
  | { kind: 'person'; id?: string; desk?: string; proposal?: string }
  | { kind: 'reports'; task?: string; person?: string }
  | { kind: 'accounts' } | { kind: 'settings' } | { kind: 'chrome' } | { kind: 'update' } | { kind: 'full' } | { kind: 'welcome' }
  /** What the team knows about this project. */
  | { kind: 'notes'; project: string }
  | { kind: 'skills' }
  /** Asks before chats are deleted; `all` for every archived one. */
  | { kind: 'delete'; chats: string[]; all?: boolean }
  /** What could be taken back of a task. */
  | { kind: 'backward'; task: string };

/** What waits in the message box beside the words. */
export interface Cargo { files: Attachment[]; skills: { id: string; name: string }[]; plan: boolean; /** The page that is handed over. */ tab: { id: string; title: string; url: string } | null; /** Folders of a conversation that has not begun. */ folders: string[]; /** Names of project files in the text. */ paths: string[] }
export const NOTHING: Cargo = { files: [], skills: [], plan: false, tab: null, folders: [], paths: [] };

/** A task or report on its way from one person to another, as the engine told it. */
export interface Passing { key: number; from: string; to: string }

/** The last thing a person was seen doing. */
export interface Doing { kind: string; title: string }

/** What the engine says, seen from the project in front: its people, lines, cards and sites stand here without asking further. */
export interface View extends EngineState, Team { /** Whose office this is; `NOWHERE` before the first project. */ home: string }

export type LiveCourse = CourseHead & { parts?: Part[] };

export interface Office {
  state: View;
  projectId: string | null;
  conversationId: string | null;
  timeline: EngineEvent[];
  /** The timeline is still on its way, so an empty one says nothing. */
  reading: boolean;
  /** Answers of this conversation while they are being written, by who writes them. */
  streams: Record<string, string>;
  /** How the work of this conversation went and goes, by its own name; only what goes on now has its parts here. */
  courses: Record<string, LiveCourse>;
  /** Whom a conversation that has not begun goes to. */
  to: string;
  /** By `personKey` and by `workKey`. */
  doing: Record<string, Doing>;
  accounts: Partial<Record<Provider, Probe>>;
  chat: 'closed' | 'beside' | 'full';
  window: Window | null;
  /** The question who works there: in a folder that becomes a project, or in one that takes over another team. */
  who: { folder: string; name: string } | { take: string } | null;
  /** The drawing of how work moves is open. */
  flow: boolean;
  /** The browser stands on the right. */
  browser: boolean;
  /** The office has a place in the window now; the columns decide it. */
  seen: boolean;
  /** The browser lies over the talk, so nobody reads what comes in. */
  covered: boolean;
  /** Open windows over the office; a page of the browser must make room for each of them. */
  dialogs: number;
  passing: Passing[];
  /** Tasks whose work reached the project a moment ago. */
  joined: string[];
  /** The employee whose card is open. */
  card: string | null;
  /** Only the list of that person's works, opened from the sign that counts them. */
  cardWorks: boolean;
  draft: string;
  cargo: Cargo;
  /** By project; '' without one. */
  skills: Record<string, SkillList>;
  /** The last thing that could not be done. */
  failure: Told | null;
}

const NOBODY: Team = { employees: [], former: [], routes: [], cards: [], sites: [] };
const EMPTY: View = {
  ...NOBODY, home: NOWHERE, teams: {}, projects: [], conversations: [], works: [], queue: [], pages: [], tasks: [], approvals: [], questions: [], proposals: [], providers: [], notes: [], undoable: [], doings: {}, proxy: '', oldCopy: null, branches: {},
  settings: { retryLimit: 3, maxAgents: 6, silenceMinutes: 10, approvalMinutes: 30, tokenLimit: 0, language: 'fa', theme: 'system', notifyDone: true, notifyNeeds: true, lookForUpdates: true, welcomed: true },
};

export const useOffice = create<Office>()(() => ({
  state: EMPTY, projectId: null, conversationId: null, timeline: [], reading: false, streams: {}, courses: {}, to: 'pm', doing: {}, accounts: {}, chat: 'closed', window: null, who: null, flow: false, browser: false, seen: true, covered: false, dialogs: 0, passing: [], joined: [], card: null, cardWorks: false, draft: '', cargo: NOTHING, skills: {}, failure: null,
}));
const { setState: set, getState: get } = useOffice;
export const engine = window.engine;

/** How long a hand-over stays on its line. */
const PASSING = 2400;
/** How long a line says that work was joined. */
const JOINED = 9000;

/** What the chat shows; everything else belongs to the reports. */
const SHOWN = ['direct-ended', 'course', 'message', 'task', 'question', 'proposal', 'problem', 'needs-ceo', 'slept', 'unguarded', 'turn-ended', 'note', 'taken-back', 'compacted', 'forked'];
const inChat = (event: EngineEvent): boolean =>
  SHOWN.includes(event.type)
  && (event.type !== 'task' || event.data['title'] !== undefined)
  && (event.type !== 'message' || event.taskId === null)
  && (event.type !== 'turn-ended' || event.data['reason'] === 'stopped' && !event.data['onward'] && (event.data['direct'] === true || (event.taskId === null && event.employeeId === 'pm')));

/** One person's work in one conversation. */
export const workKey = (one: { conversationId: string | null; employeeId: string | null }): string => `${one.conversationId}:${one.employeeId}`;

export const personKey = (projectId: string, id: string): string => `${projectId} ${id}`;

/** The project in front, and of several works of one person there the one of the open conversation. */
function facing(state: EngineState, conversationId: string | null, projectId: string | null): View {
  const home = projectId ?? state.projects.at(-1)?.id ?? NOWHERE;
  const view = { ...state, ...(state.teams[home] ?? NOBODY), home };
  const here = new Map(state.works.filter((one) => one.conversationId === conversationId && !one.waits).map((one) => [one.employeeId, one]));
  return !here.size ? view : { ...view, employees: view.employees.map((one) => { const work = here.get(one.id); return work ? { ...one, activity: work.activity, taskId: work.taskId } : one; }) };
}

let asked = false;
let again = false;
/** Reads the state once more soon; many events in a row cost one reading. */
/** Takes what the engine says as it is now. */
const take = (state: EngineState): void => set((old) => ({ state: facing(state, old.conversationId, old.projectId) }));
/** Where an event happened. */
const homeOf = (event: EngineEvent): string | null => get().state.conversations.find((one) => one.id === event.conversationId)?.projectId ?? null;
export function refresh(): void {
  if (asked) { again = true; return; }
  asked = true;
  setTimeout(() => {
    void engine.state().then(take, fail).finally(() => {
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

let waiting: Record<string, string> = {};
let frame = 0;

/** Takes what is new into what is known. Parts that did not change stay the same objects, so nothing of them is drawn again. */
export function follow(old: Record<string, LiveCourse>, patches: CoursePatch[]): Record<string, LiveCourse> {
  const courses = { ...old };
  for (const { head, parts, from } of patches) {
    const known = courses[head.id];
    if (known && known.version >= head.version) continue;
    // what has ended is read again when somebody opens it
    if (head.ended) { courses[head.id] = head; continue; }
    const fresh = new Map(parts.map((part) => [part.n, part]));
    const kept = (known?.parts ?? []).filter((part) => part.n >= from).map((part) => { const now = fresh.get(part.n); fresh.delete(part.n); return now ?? part; });
    courses[head.id] = { ...head, parts: [...kept, ...fresh.values()].filter((part) => part.what === 'act' || part.text) };
  }
  return courses;
}
/** Came while the courses of a conversation were still being read. */
let early: CoursePatch[] | null = null;

function hear(event: EngineEvent): void {
  const { conversationId } = get();
  const here = event.conversationId === conversationId;
  const speaks = (event.employeeId === 'pm' && event.taskId === null) || event.data['direct'] === true || event.data['to'] === 'ceo' ? event.employeeId : null;
  if (event.type === 'delta') {
    if (!here || !speaks) return;
    waiting[speaks] = (waiting[speaks] ?? '') + String(event.data['text']);
    // at most one drawing per frame, however fast the words come
    frame ||= requestAnimationFrame(() => { frame = 0; const more = waiting; waiting = {}; set((old) => ({ streams: { ...old.streams, ...Object.fromEntries(Object.entries(more).map(([who, text]) => [who, (old.streams[who] ?? '') + text])) } })); });
    return;
  }
  if (event.type === 'course' && event.seq === null) {
    const patches = (event.data['patches'] as CoursePatch[]).filter((one) => one.head.conversationId === conversationId);
    if (early) early.push(...patches); else if (patches.length) set((old) => ({ courses: follow(old.courses, patches) }));
    return;
  }
  if (event.type === 'remark') {
    if (!here || !speaks) return;
    delete waiting[speaks];
    set((old) => { const { [speaks]: _said, ...streams } = old.streams; return { streams }; });
    return;
  }
  if (event.type === 'activity') {
    const { activity, person } = event.data as { activity: Activity; person: Activity };
    const home = homeOf(event), team = home && get().state.teams[home];
    if (!team) return refresh();
    set((old) => ({ state: facing({
      ...old.state, teams: { ...old.state.teams, [home]: { ...team, employees: team.employees.map((one) => (one.id === event.employeeId ? { ...one, activity: person } : one)) } },
      works: old.state.works.map((one) => (workKey(one) === workKey(event) ? { ...one, activity } : one)),
    }, old.conversationId, old.projectId) }));
    return;
  }
  if (event.type === 'quota') {
    const { provider, quota } = event.data as { provider: Provider; quota: Probe['quota'] };
    set((old) => ({ accounts: { ...old.accounts, ...(old.accounts[provider] && { [provider]: { ...old.accounts[provider], quota } }) } }));
    return;
  }
  if (event.type === 'doing') {
    const { provider, doing, probe } = event.data as { provider: Provider; doing: Hookup | null; probe: Probe | null };
    if (probe) forgetModels(provider);
    set((old) => ({
      state: { ...old.state, doings: { ...old.state.doings, [provider]: doing ?? undefined } },
      ...(probe && { accounts: { ...old.accounts, [provider]: probe } }),
    }));
    return;
  }
  if (event.type === 'memory') {
    const memory = event.data as unknown as Memory;
    set((old) => ({ state: { ...old.state, conversations: old.state.conversations.map((one) => (one.id === event.conversationId ? { ...one, memory: { ...one.memory, [event.employeeId!]: memory } } : one)) } }));
    return;
  }
  if (event.type === 'named') {
    const title = String(event.data['title']);
    set((old) => ({ state: { ...old.state, conversations: old.state.conversations.map((one) => (one.id === event.conversationId ? { ...one, title } : one)) } }));
    return;
  }
  if (event.employeeId && event.type === 'tool-started') {
    const now = { kind: String(event.data['kind']), title: String(event.data['title']) };
    set((old) => ({ doing: { ...old.doing, [personKey(homeOf(event) ?? '', event.employeeId!)]: now, [workKey(event)]: now } }));
    return;
  }
  if (event.type === 'deleted') return forget(event.data['chats'] as string[]);
  if (event.type === 'works' || event.type === 'queue' || event.type === 'sites') return refresh();
  if (event.seq === null) return;
  if (event.type === 'handover' && homeOf(event) === get().projectId) {
    const move: Passing = { key: event.seq, from: String(event.data['from']), to: String(event.data['to']) };
    set((old) => ({ passing: [...old.passing, move] }));
    setTimeout(() => set((old) => ({ passing: old.passing.filter((one) => one !== move) })), PASSING);
  }
  if (event.type === 'apart' && event.data['state'] === 'joined') {
    const id = event.taskId!;
    set((old) => ({ joined: [...old.joined, id] }));
    setTimeout(() => set((old) => ({ joined: old.joined.filter((one) => one !== id) })), JOINED);
  }
  if (event.employeeId && event.type === 'turn-started') set((old) => { const { [personKey(homeOf(event) ?? '', event.employeeId!)]: _gone, [workKey(event)]: _too, ...doing } = old.doing; return { doing }; });
  if (here && speaks && (event.type === 'message' || event.type === 'turn-ended')) { delete waiting[speaks]; set((old) => { const { [speaks]: _said, ...streams } = old.streams; return { streams }; }); }
  if (here && inChat(event)) set((old) => ({ timeline: [...old.timeline, event] }));
  if (!['message', 'tool', 'permission', 'settings', 'tools', 'course'].includes(event.type)) refresh();
}

/** What was being written in each conversation. */
const drafts = new Map<string, { draft: string; cargo: Cargo; to: string }>();
const draftKey = (id: string | null, project: string | null): string => id ?? `new:${project}`;
/** Others that keep something for the box, such as pictures of a page. */
export const onMove: ((from: string, to: string) => void)[] = [];

export async function openConversation(id: string | null, project = get().state.conversations.find((one) => one.id === id)?.projectId ?? get().projectId): Promise<void> {
  waiting = {};
  const from = draftKey(get().conversationId, get().projectId), to = draftKey(id, project);
  if (from !== to) {
    drafts.set(from, { draft: get().draft, cargo: get().cargo, to: get().to });
    set(drafts.get(to) ?? { draft: '', to: 'pm', cargo: { ...NOTHING, plan: get().state.conversations.find((one) => one.id === id)?.plan ?? false } });
    for (const move of onMove) move(from, to);
  }
  set((old) => ({ projectId: project, conversationId: id, timeline: [], reading: id !== null, streams: {}, courses: {}, state: facing(old.state, id, project), ...(old.projectId !== project && { passing: [], card: null }) }));
  // asked for first, so that the words do not wait for anything else
  const reading = id ? engine.events({ conversationId: id, types: SHOWN, limit: 2000 }) : null;
  void watch().then(() => { refresh(); if (id) void readCourses(id); });
  if (!reading) return;
  const events = await reading.catch((error: unknown) => { fail(error); return []; });
  if (get().conversationId !== id) return;
  // events that came while reading are already there
  set((old) => ({ reading: false, timeline: [...events.filter(inChat), ...old.timeline.filter((event) => event.seq! > (events.at(-1)?.seq ?? 0))] }));
}

/** Others that keep something of a chat, which goes with it. */
export const onGone: ((chats: string[]) => void)[] = [];

/** Nothing of these chats stays in the window. When the open one was among them, the next of the same project comes. */
function forget(gone: string[]): void {
  const { state, conversationId, projectId } = get();
  const list = grouped(state).find(({ project }) => project.id === projectId)?.list.map((one) => one.id) ?? [];
  const at = conversationId === null ? -1 : list.indexOf(conversationId);
  const stay = (one: string): boolean => !gone.includes(one);
  set((old) => ({ state: { ...old.state, conversations: old.state.conversations.filter((one) => stay(one.id)) } }));
  if (conversationId !== null && !stay(conversationId)) {
    set({ draft: '', cargo: NOTHING, timeline: [], streams: {}, courses: {} });
    void openConversation((at < 0 ? list.find(stay) : list.slice(at).find(stay) ?? list.slice(0, at).findLast(stay)) ?? null, projectId);
  }
  for (const one of gone) drafts.delete(one);
  for (const each of onGone) each(gone);
  refresh();
}

/** `all`: those that go, so that the files waiting in their boxes go too. */
export async function deleteChats(chats: string[], forks: boolean, all: string[]): Promise<boolean> {
  const { conversationId, cargo } = get();
  const files = all.flatMap((id) => (id === conversationId ? cargo : drafts.get(id)?.cargo)?.files ?? []).flatMap((one) => one.kept ?? []);
  return (await act(async () => { await engine.deleteConversations(chats, forks, files); return true; })) ?? false;
}

/** A new conversation that knows this one up to an answer, or up to the last one, opened at once. */
export async function forkConversation(id: string, seq?: number): Promise<boolean> {
  const made = await engine.fork(id, ...(seq === undefined ? [] : [seq])).catch((error: unknown) => { fail(error); return null; });
  if (!made) return false;
  set((old) => ({ chat: old.chat === 'closed' ? 'beside' : old.chat, state: { ...old.state, conversations: [...old.state.conversations.filter((one) => one.id !== made.id), made] } }));
  await openConversation(made.id, made.projectId);
  return true;
}

/** Asked for once the engine knows what is open, so that nothing falls between this answer and the first news. */
async function readCourses(id: string): Promise<void> {
  if (get().conversationId !== id) return;
  const mine: CoursePatch[] = early = [];
  const found = await engine.courses(id).catch((error: unknown) => { fail(error); return []; });
  if (early === mine) early = null;
  if (get().conversationId !== id) return;
  set({ courses: follow(Object.fromEntries(found.map((one) => [one.id, one])), mine) });
}

/** Tells the engine what is open here, so that it knows what was seen and which finished tasks this window needs. */
async function watch(): Promise<void> {
  const { conversationId, chat, covered } = get();
  await engine.watching(conversationId, chat !== 'closed' && !covered).catch(() => {});
}

/** By the latest word of anybody. */
export const newest = (list: Conversation[]): Conversation[] => list.toSorted((a, b) => (b.lastAt ?? b.createdAt) - (a.lastAt ?? a.createdAt));

/** Conversations as the list shows them: by project, the one the CEO wrote in last first. `fits` says what a search leaves. */
export function grouped({ conversations, projects }: EngineState, fits?: (one: Conversation) => boolean): { project: EngineState['projects'][number]; list: Conversation[]; pinned: Family[]; rest: Family[] }[] {
  const at = (list: Conversation[]): number => Math.max(0, ...list.map(askedIn));
  return projects.map((project) => {
    const here = conversations.filter((one) => one.projectId === project.id);
    const { pinned, rest } = families(here.filter((one) => !one.archived && (!fits || fits(one))), here, fits !== undefined);
    return { project, pinned, rest, list: [...pinned, ...rest].flat().map(({ chat }) => chat) };
  }).toSorted((a, b) => at(b.list) - at(a.list));
}

/** The next conversation of the list, or the one before. */
export function step(by: 1 | -1): void {
  const all = grouped(get().state).flatMap((one) => one.list);
  if (!all.length) return;
  const at = all.findIndex((one) => one.id === get().conversationId);
  void openConversation(all[at < 0 ? 0 : (at + by + all.length) % all.length]!.id);
  if (get().chat === 'closed') set({ chat: 'beside' });
}

/** A new conversation in this project; it exists once something is said in it. */
export function startConversation(project = get().projectId): void {
  set((old) => ({ chat: old.chat === 'closed' ? 'beside' : old.chat }));
  void openConversation(null, project);
}

/** Who gets the next message. */
export function addressee(office: Office): string {
  const { state, conversationId, to } = office;
  const wanted = (conversationId ? state.conversations.find((one) => one.id === conversationId)?.to : to) ?? 'pm';
  return state.employees.some((one) => one.id === wanted) ? wanted : 'pm';
}

export function writeTo(id: string): void {
  const { conversationId } = get();
  if (!conversationId) return set({ to: id });
  set((old) => ({ state: { ...old.state, conversations: old.state.conversations.map((one) => (one.id === conversationId ? { ...one, to: id } : one)) } }));
  void act(() => engine.changeConversation(conversationId, { to: id }));
}

export function openProject(id: string): void {
  const last = newest(get().state.conversations.filter((one) => one.projectId === id && !one.archived))[0];
  void openConversation(last?.id ?? null, id);
}

/** Shows a project that the engine knows and this window perhaps not yet. */
async function enter(id: string): Promise<string> {
  take(await engine.state());
  openProject(id);
  return id;
}

/** A folder from the system dialog. A new one beside others leaves a question open: who works there. */
export async function addProject(): Promise<string | null> {
  const added = await act(() => engine.addProject());
  if (!added) return null;
  if ('project' in added) return enter(added.project.id);
  const { state } = get();
  // with nobody but project managers there is nothing to choose
  if (Object.values(state.teams).every((one) => one.employees.length < 2)) return settleProject(added.asks.folder, { from: state.home || null, alone: true, free: false });
  set({ who: added.asks });
  return null;
}

export async function settleProject(folder: string, team: NewTeam): Promise<string | null> {
  const project = await act(() => engine.settleProject(folder, team));
  return project ? enter(project.id) : null;
}

/** Takes a project off the list. When it was in front, another one comes there. */
export async function forgetProject(id: string): Promise<void> {
  await act(async () => {
    await engine.removeProject(id);
    const state = await engine.state();
    if (get().projectId === id) {
      const next = grouped(state)[0];
      await openConversation(next?.list[0]?.id ?? null, next?.project.id ?? null);
    }
    take(state);
  });
}

/** Opens the notes of a project, which comes to the front for it. */
export function openNotes(project: string): void {
  if (get().projectId !== project) openProject(project);
  set({ window: { kind: 'notes', project } });
}

/** What the form sends for somebody who is there. */
export function inputOf({ activity: _a, taskId: _t, removed: _r, projectId: _p, ...person }: Team['employees'][number]): EmployeeInput {
  return person;
}

/** What one person of the project in front does, in all its conversations. */
export const worksOf = (state: View, id: string): Work[] => state.works.filter((one) => one.employeeId === id && one.projectId === state.home);

/** The open conversation, or a new one named after its first message. */
export async function conversationFor(text: string): Promise<Conversation['id'] | null> {
  const { conversationId, projectId } = get();
  if (conversationId) return conversationId;
  if (!projectId) return null;
  const { id } = await engine.newConversation(projectId, firstName(text));
  set({ conversationId: id, timeline: [], courses: {} });
  take(await engine.state());
  await watch();
  return id;
}

/** Looks for skills again. What was found before stays until the answer is there. */
export async function loadSkills(project: string | null): Promise<void> {
  const found = await engine.skills(project).catch(fail);
  if (found) set((old) => ({ skills: { ...old.skills, [project ?? '']: found } }));
}

/** `anew` also looks for the programs again. */
export function checkAccounts(anew = false, only?: Provider): void {
  for (const provider of only ? [only] : get().state.providers) {
    void engine.probe(provider, anew).then((probe) => set((old) => ({ accounts: { ...old.accounts, [provider]: probe } })), fail);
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
export async function boot(): Promise<void> {
  const { conversationId = null, ...before } = readKept();
  engine.subscribe(hear);
  const state = await engine.state();
  set({ state: facing(state, null, null), window: state.settings.welcomed ? null : { kind: 'welcome' }, ...before });
  useOffice.subscribe(writeKept);
  useOffice.subscribe((now, old) => { if (now.chat !== old.chat || now.covered !== old.covered) void watch().then(refresh); });
  const last = state.conversations.find((one) => one.id === conversationId)
    ?? newest(state.conversations.filter((one) => !one.archived && state.projects.some((project) => project.id === one.projectId)))[0];
  if (last) {
    await openConversation(last.id);
    // opening a conversation brings its own draft, and this page has none yet
    if (before.draft) set({ draft: before.draft });
  } else await openConversation(null, state.projects.at(-1)?.id ?? null);
  checkAccounts();
}

/** Every task there is. Read when a window needs them, and again when one of them changed. */
export function useTasks(): Task[] {
  const open = useOffice((office) => office.state.tasks);
  const stamp = open.map((one) => `${one.id}${one.updatedAt}`).join();
  const [all, setAll] = useState(open);
  useEffect(() => {
    let here = true;
    void engine.tasks().then((found) => { if (here) setAll(found); }, fail);
    return () => { here = false; };
  }, [stamp]);
  return all;
}
