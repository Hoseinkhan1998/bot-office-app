// A page is in the hands of the user, and the employee waits. Whether the page can go back by itself is decided here, from
// what the browser knows about it. What the user types is never among that: only whether there is something.
import type { HandReason } from '../shared/web-types';

/** Why the user has the page. `kept`: a button was pressed for it, so only the user ends it. `touch`: a click or a key in passing. */
export type Having = 'kept' | 'touch' | HandReason;
export interface Known {
  why: Having;
  /** So often the office gave it back by itself for the same reason already. */
  returns: number;
  /** The last click or key of the user, or the last move of the page, is so many ms ago. */
  quiet: number;
  /** The user clicked or typed there since. */
  did: boolean;
  loading: boolean;
  /** The page is at another address now. */
  moved: boolean;
  /** At the same address there is clearly something else. */
  changed: boolean;
  /** What the office stopped at is not there any more. */
  gone: boolean;
  /** A file was chosen. */
  chosen: boolean;
  /** An empty field for a password or a code waits there. */
  open: boolean;
  /** Something stands in a field for a password or a code, or nobody can see whether it does. */
  half: boolean;
}

/** Quiet for so long after the thing is done. */
export const DONE = 5_000;
/** After a click in passing. */
export const PASSED = 10_000;
/** Nothing shows that it is done: then the employee looks for itself. */
export const LOOK = 30_000;
/** After that only the button or a message gives it back, so that the page does not go back and forth. */
export const MOST_RETURNS = 2;

export function goesBack({ why, returns, quiet, did, loading, moved, changed, gone, chosen, open, half }: Known): boolean {
  if (why === 'kept' || half || loading) return false;
  if (why === 'touch') return quiet >= PASSED;
  if (returns >= MOST_RETURNS) return false;
  switch (why) {
    case 'upload': return chosen && quiet >= DONE;
    case 'captcha': return (gone || moved) && quiet >= DONE;
    // after the password often comes a code, and that is the user's too
    case 'secret': return (gone || moved) && quiet >= (open ? LOOK : DONE);
    case 'asked': return did && quiet >= ((moved || changed) && !open ? DONE : LOOK);
  }
}

/** Whether two looks at a page, each as numbers that stand for its headings, buttons and links, are clearly two different things. */
export function differs(before: readonly number[], now: readonly number[]): boolean {
  const [a, b] = [new Set(before), new Set(now)];
  const both = [...a].filter((one) => b.has(one)).length;
  const all = a.size + b.size - both;
  return all > 0 && both / all < 0.5;
}
/** The same place, whatever follows after the "#". */
export const placeOf = (url: string): string => url.split('#')[0]!;
