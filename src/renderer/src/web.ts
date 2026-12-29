// What the window knows of the browser in the office. The pages themselves live outside this window.
import { create } from 'zustand';
import type { Drawn } from './ui/Marks';
import type { BrowserState, Frozen, Mark, Notice, PageItem } from '../../shared/browser-types';
import { fillWindow } from './columns';
import { fail, onGone, onMove, useOffice } from './store';

interface Web {
  state: BrowserState;
  notice: Notice | null;
  /** What the started scripts wrote, by project. */
  output: Record<string, string>;
  /** Things of a page that wait in the message box. */
  items: PageItem[];
  width: 'phone' | 'tablet' | 'full';
  /** The page stands still and somebody draws on it. */
  marking: { frozen: Frozen; tool: Exclude<Mark['shape'], 'element'>; marks: Drawn[]; /** The mark whose word is being written. */ writing: number | null } | null;
  /** The list of scripts and the output are open. */
  runOpen: boolean;
}

export const browser = window.browser;
export const useWeb = create<Web>()(() => ({
  state: { projectId: '', tabs: [], active: '', picking: false, download: null, runs: [] }, notice: null, output: {}, items: [], width: 'full', marking: null, runOpen: false,
}));
const { setState: set } = useWeb;
/** Each conversation keeps its own. */
const waiting = new Map<string, PageItem[]>();
onGone.push((chats) => { for (const one of chats) waiting.delete(one); });
onMove.push((from, to) => { waiting.set(from, useWeb.getState().items); set({ items: waiting.get(to) ?? [] }); });

/** Runs a call of the browser and shows what went wrong, if anything. */
export async function web<T>(work: Promise<T>): Promise<T | undefined> {
  try { return await work; } catch (error) { fail(error); return undefined; }
}

/** Puts something of the page into the message box and opens the chat, so that the user sees what would be sent. */
export function attach(item: PageItem): void {
  set((old) => ({ items: [...old.items, item] }));
  fillWindow(false);
  if (useOffice.getState().chat === 'closed') useOffice.setState({ chat: 'beside' });
  // the keyboard was in the page
  setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 50);
}

export async function startMarking(): Promise<void> {
  const frozen = await web(browser.freeze());
  if (frozen) set({ marking: { frozen, tool: 'frame', marks: [], writing: null } });
}
export const stopMarking = (): void => set({ marking: null });

/** The browser shows the tabs of the project in front, and what it says next is about that one. */
export async function toFront(): Promise<void> {
  // both at once: they are answered in the order they are asked
  const [, state] = await Promise.all([browser.front(useOffice.getState().projectId), browser.state()]);
  set({ state });
}

export async function startWeb(): Promise<void> {
  browser.subscribe((event) => {
    // another page came in front, so the picture is of nothing here
    if (event.type === 'state') set((old) => { const url = (now: BrowserState): string => { const tab = now.tabs.find((one) => one.id === now.active); return `${tab?.id} ${tab?.url}`; }; return { state: event.state, ...(old.marking && url(old.state) !== url(event.state) && { marking: null }) }; });
    if (event.type === 'notice') set({ notice: event.notice });
    if (event.type === 'output') set((old) => ({ output: { ...old.output, [event.projectId]: ((old.output[event.projectId] ?? '') + event.text).slice(-200_000) } }));
    if (event.type === 'picked') attach({ kind: 'element', ...event.picked });
  });
  useOffice.subscribe((now, old) => { if (now.projectId !== old.projectId) { stopMarking(); void web(toFront()); } });
  const [output] = await Promise.all([browser.output(), toFront()]);
  set({ output });
}

export function openBrowser(open: boolean): void {
  if (!open) { void browser.pick(false); stopMarking(); }
  useOffice.setState({ browser: open });
}
