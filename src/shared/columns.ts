// How the window is shared out: chats on the left, the office in the middle, the browser on the right.
// Pure numbers, so that every width of the window can be tested. The sides are physical and the same in every language.

export type Which = 'list' | 'talk' | 'browser';
/** What the user dragged; null is the usual width. */
export type Sizes = Record<Which, number | null>;

/** Below these a column cannot be read or used any more. */
export const LEAST = { list: 200, talk: 380, office: 380, browser: 400 } as const;
const MOST_LIST = 420;

export interface Edge { value: number; min: number; max: number }

export interface Columns {
  /** Widths; 0 is not there. The list stands here only as a column of its own, beside the talk that fills the window. */
  list: number;
  talk: number;
  office: number;
  browser: number;
  /** The browser took the place of the office or of the talk, because there is no room for both or the user let it fill the window. */
  covers: 'office' | 'talk' | null;
  /** There is room for the list as a column of its own. */
  roomy: boolean;
  /** The borders that can be dragged, with how far. */
  edges: Partial<Record<Which, Edge>>;
}

const clamp = (value: number, min: number, max: number): number => Math.round(Math.max(min, Math.min(max, value)));

export function columns(width: number, now: { chat: 'closed' | 'beside' | 'full'; browser: boolean; folded: boolean; sizes: Sizes; /** The browser fills the window because the user wants it so. */ whole?: boolean }): Columns {
  const { chat, browser: open, folded, sizes, whole = false } = now;
  const usual = { list: 264, talk: Math.max(LEAST.talk, Math.min(540, width * 0.31)), browser: Math.max(LEAST.browser, Math.min(900, width * 0.36)) };
  const want = (which: Which): number => sizes[which] ?? usual[which];
  const found: Columns = { list: 0, talk: 0, office: 0, browser: 0, covers: null, roomy: false, edges: {} };
  /** Gives a column its width between its least one and what the others leave. */
  const give = (which: Which, max: number): number => {
    const value = clamp(want(which), LEAST[which], max);
    found.edges[which] = { value, min: LEAST[which], max: Math.max(LEAST[which], Math.round(max)) };
    found[which] = value;
    return value;
  };

  // last of all the browser covers the talk
  if (open && (whole || width < (chat === 'closed' ? LEAST.office : LEAST.talk) + LEAST.browser)) return { ...found, browser: width, covers: chat === 'closed' ? 'office' : 'talk' };

  if (chat === 'full') {
    found.roomy = width >= LEAST.list + LEAST.talk + (open ? LEAST.browser : 0);
    const least = found.roomy && !folded ? LEAST.list : 0;
    if (open) give('browser', width - LEAST.talk - least);
    if (least) give('list', Math.min(MOST_LIST, width - LEAST.talk - found.browser));
    found.talk = width - found.list - found.browser;
    // both borders move against what the other one leaves
    if (open && least) found.edges.browser!.max = Math.max(LEAST.browser, width - LEAST.talk - found.list);
    return found;
  }
  if (chat === 'closed') {
    if (open) give('browser', width - LEAST.office);
    found.office = width - found.browser;
    return found;
  }
  if (open && width < LEAST.talk + LEAST.office + LEAST.browser) {
    give('talk', width - LEAST.browser);
    found.browser = width - found.talk;
    found.covers = 'office';
    return found;
  }
  if (open) give('browser', width - LEAST.talk - LEAST.office);
  give('talk', width - LEAST.office - found.browser);
  if (open) found.edges.browser!.max = Math.max(LEAST.browser, width - LEAST.office - found.talk);
  found.office = width - found.talk - found.browser;
  return found;
}
