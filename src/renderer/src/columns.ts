// Which columns the window shows now and how wide they are. What the user chose here outlives the app.
import { create } from 'zustand';
import { columns, type Columns, type Sizes, type Which } from '../../shared/columns';
import { onGone, useOffice } from './store';

const KEPT = 'columns';
interface Kept { sizes: Sizes; /** The list beside the large chat is folded away. */ folded: boolean; /** Projects of which only the heading is shown, and chats whose forks are hidden. */ folds: string[]; browser: boolean; /** The browser fills the window, and how the chat stood behind it. */ whole: Chat | null }
type Chat = 'closed' | 'beside' | 'full';
interface Now extends Omit<Kept, 'browser' | 'whole'> {
  /** The list lies over the talk: always beside the office, and in the large chat when it has no column of its own. */
  over: boolean;
  /** Things of ours that lie over the page now; it must make room for each of them. */
  above: number;
  /** The browser fills the window. The columns behind it stay as they are and come back, also after a restart. */
  whole: boolean;
  layout: Columns;
}

const NONE: Sizes = { list: null, talk: null, browser: null };
function read(): Kept {
  try {
    const { sizes = {}, folded, folds, browser, whole } = JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Partial<Kept>;
    const width = (which: Which): number | null => { const one = (sizes as Partial<Sizes>)[which]; return typeof one === 'number' && one > 0 ? one : null; };
    return { sizes: { list: width('list'), talk: width('talk'), browser: width('browser') }, folded: folded === true, folds: Array.isArray(folds) ? folds.filter((one) => typeof one === 'string') : [], browser: browser === true, whole: browser === true && (whole === 'closed' || whole === 'beside' || whole === 'full') ? whole : null };
  } catch { return { sizes: NONE, folded: false, folds: [], browser: false, whole: null }; }
}

const { browser: wasOpen, whole: behind, ...kept } = read();
const measure = (now: Pick<Now, 'sizes' | 'folded' | 'whole'>): Columns => { const { chat, browser } = useOffice.getState(); return columns(window.innerWidth, { chat, browser, ...now }); };
export const useColumns = create<Now>()(() => ({ ...kept, over: false, above: 0, whole: false, layout: measure({ ...kept, whole: false }) }));
const { setState: set, getState: get } = useColumns;

const keep = (): void => { const { sizes, folded, folds, whole } = get(), { browser, chat } = useOffice.getState(); localStorage.setItem(KEPT, JSON.stringify({ sizes, folded, folds, browser, whole: whole ? chat : null } satisfies Kept)); };
const again = (): void => {
  const layout = measure(get());
  set({ layout });
  // nobody sees the office behind the browser or beside the large chat
  const seen = layout.office > 0;
  const covered = layout.covers === 'talk';
  const now = useOffice.getState();
  if (seen !== now.seen || covered !== now.covered) useOffice.setState({ seen, covered });
};

window.addEventListener('resize', again);
/** Before the first picture. */
export function startColumns(): void {
  useOffice.setState({ browser: wasOpen, ...(behind && { chat: behind }) });
  set({ whole: behind !== null });
  useOffice.subscribe((now, old) => {
    if (now.chat !== old.chat) set({ over: false });
    // whoever goes to a chat or puts something into its box wants to see it
    if (!now.browser || now.chat !== old.chat || now.conversationId !== old.conversationId || now.cargo !== old.cargo) fillWindow(false);
    if (now.chat !== old.chat || now.browser !== old.browser) { again(); keep(); }
  });
  again();
}

/** Lets the browser fill the window, or brings back the columns from before. */
export function fillWindow(whole: boolean): void {
  if (whole === get().whole) return;
  set({ whole, over: false });
  again();
  keep();
}

export function resize(which: Which, width: number | null): void {
  set((old) => ({ sizes: { ...old.sizes, [which]: width === null ? null : Math.round(width) } }));
  again();
  keep();
}

/** Shows or hides the list, in the way there is room for. */
export function toggleList(): void {
  const { layout, folded, over } = get();
  if (over) return set({ over: false });
  if (useOffice.getState().chat !== 'full' || !layout.roomy) return set({ over: true });
  set({ folded: !folded });
  again();
  keep();
}
export const closeList = (): void => set({ over: false });

/** The same from anywhere. Where no chat can be seen, it comes with its list. */
export function showList(): void {
  const { layout, whole } = get(), { chat, browser } = useOffice.getState();
  if (chat !== 'closed' && !whole && layout.covers !== 'talk') return toggleList();
  fillWindow(false);
  if (chat === 'closed') useOffice.setState({ chat: 'beside' });
  if (get().layout.covers === 'talk' && browser) useOffice.setState({ browser: false });
  if (!get().layout.list) set({ over: true });
}

onGone.push((chats) => { if (get().folds.some((one) => chats.includes(one))) { set((old) => ({ folds: old.folds.filter((one) => !chats.includes(one)) })); keep(); } });

/** A project, or the forks of a chat. */
export function fold(id: string): void {
  set((old) => ({ folds: old.folds.includes(id) ? old.folds.filter((one) => one !== id) : [...old.folds, id] }));
  keep();
}
