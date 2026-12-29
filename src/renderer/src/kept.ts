// What must survive a page that starts again in the middle, after a graphics crash. Closing the app forgets it.
// The browser writes `sessionStorage` to the disk, where the words of a chat that was deleted later would stay. The name of
// the window lives only in memory, so the words that are being written are kept there.
import type { Office } from './store';

const KEPT = 'kept';
type Kept = Partial<Pick<Office, 'chat' | 'draft' | 'conversationId'>>;

export function readKept(): Kept {
  const { draft: _d, ...rest } = JSON.parse(sessionStorage.getItem(KEPT) ?? '{}') as Kept;
  let draft: string | undefined;
  try { draft = (JSON.parse(window.name) as Kept).draft; } catch { /* nothing was being written */ }
  return { ...rest, ...(draft && { draft }) };
}

export function writeKept({ chat, draft, conversationId }: Pick<Office, 'chat' | 'draft' | 'conversationId'>): void {
  sessionStorage.setItem(KEPT, JSON.stringify({ chat, conversationId }));
  window.name = JSON.stringify({ draft });
}

/** What the version before an update has written. */
export function resume(before: string): void {
  if (sessionStorage.getItem(KEPT)) return;
  const { draft = '', ...rest } = JSON.parse(before) as Kept;
  sessionStorage.setItem(KEPT, JSON.stringify(rest));
  window.name = JSON.stringify({ draft });
}
