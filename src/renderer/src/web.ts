// What the window knows of the browser in the office. The pages themselves live outside this window.
import { create } from 'zustand';
import type { BrowserState, Notice, PageItem } from '../../shared/browser-types';
import { fail, onMove, useOffice } from './store';

interface Web {
  state: BrowserState;
  notice: Notice | null;
  /** What the started scripts wrote, by project. */
  output: Record<string, string>;
  /** Things of a page that wait in the message box. */
  items: PageItem[];
  width: 'phone' | 'tablet' | 'full';
  /** The list of scripts and the output are open. */
  runOpen: boolean;
}

export const browser = window.browser;
export const useWeb = create<Web>()(() => ({
  state: { tabs: [], active: '', picking: false, download: null, runs: [] }, notice: null, output: {}, items: [], width: 'full', runOpen: false,
}));
const { setState: set } = useWeb;
/** Each conversation keeps its own. */
const waiting = new Map<string, PageItem[]>();
onMove.push((from, to) => { waiting.set(from, useWeb.getState().items); set({ items: waiting.get(to) ?? [] }); });

/** Runs a call of the browser and shows what went wrong, if anything. */
export async function web<T>(work: Promise<T>): Promise<T | undefined> {
  try { return await work; } catch (error) { fail(error); return undefined; }
}

/** Puts something of the page into the message box and opens the chat, so that the user sees what would be sent. */
export function attach(item: PageItem): void {
  set((old) => ({ items: [...old.items, item] }));
  if (useOffice.getState().chat === 'closed') useOffice.setState({ chat: 'beside' });
  // the keyboard was in the page
  setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 50);
}

export async function startWeb(): Promise<void> {
  browser.subscribe((event) => {
    if (event.type === 'state') set({ state: event.state });
    if (event.type === 'notice') set({ notice: event.notice });
    if (event.type === 'output') set((old) => ({ output: { ...old.output, [event.projectId]: ((old.output[event.projectId] ?? '') + event.text).slice(-200_000) } }));
    if (event.type === 'picked') attach({ kind: 'element', ...event.picked });
  });
  set({ state: await browser.state(), output: await browser.output() });
}

export function openBrowser(open: boolean): void {
  if (!open) void browser.pick(false);
  useOffice.setState({ browser: open, ...(open && { card: null }) });
}
