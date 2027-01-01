/** Why something the user asked for could not be done. The window has the words; the English text stays for the log and "full text". */
export type ProblemCode =
  | 'setting-range' | 'folder-remote' | 'folder-missing' | 'folder-drive' | 'folder-home' | 'folder-temp' | 'folder-system' | 'folder-tool' | 'project-busy'
  | 'no-employee' | 'needs-name' | 'no-tool' | 'desks-full' | 'approver-self' | 'approver-level' | 'pm-stays' | 'route-self' | 'route-pm'
  | 'no-project' | 'empty-message' | 'question-closed' | 'proposal-closed' | 'proposal-changed' | 'proposal-empty' | 'proposal-long' | 'name-taken' | 'request-closed' | 'too-wide' | 'not-stopped' | 'do-first' | 'still-working' | 'project-unjoined'
  | 'note-empty' | 'note-long' | 'note-secret' | 'note-same' | 'notes-full' | 'note-gone' | 'no-conversation' | 'chat-unjoined'
  | 'no-copy' | 'team-same' | 'team-busy' | 'message-gone' | 'file-large' | 'file-gone' | 'plan-waits' | 'card-first' | 'begins-soon' | 'page-back' | 'no-compact' | 'no-answer' | 'skill-gone'
  | 'tool-busy' | 'update-failed' | 'no-winget' | 'wrong-program' | 'old-program' | 'stuck-program' | 'no-node' | 'bad-proxy' | 'no-offer'
  | 'branch-busy' | 'branch-changes' | 'branch-untracked' | 'branch-merging' | 'branch-elsewhere' | 'branch-owner' | 'branch-lock' | 'branch-disk' | 'branch-held' | 'branch-missing'
  | 'branch-program' | 'branch-outside' | 'branch-gone' | 'branch-name' | 'branch-half' | 'branch-time' | 'branch-unread' | 'branch-failed'
  | 'bad-address' | 'tabs-full' | 'no-picture' | 'script-gone' | 'script-changed' | 'run-busy' | 'run-failed' | 'no-powershell' | 'chrome-port' | 'no-chrome' | 'tab-gone' | 'tab-held';
export type Values = Record<string, string | number>;

export class Problem extends Error {
  constructor(readonly code: ProblemCode, message: string, readonly values: Values = {}) {
    super(message);
  }
}

/** What the window gets. `code` is a problem, why a tool ended, or null for anything without words of its own. */
export interface Told { code: string | null; values: Values; text: string }

const MARK = 'bot-office-problem:';
/** Only the message of an error survives the way to the window, so everything travels in it. */
export function pack(error: unknown): string {
  const { code, reason, values, message } = error as Partial<Problem> & { reason?: string };
  const known = error instanceof Problem ? code : typeof reason === 'string' ? reason : null;
  return MARK + JSON.stringify({ code: known ?? null, values: (error instanceof Problem && values) || {}, text: message ?? String(error) } satisfies Told);
}

export function unpack(error: unknown): Told {
  if (error instanceof Problem) return { code: error.code, values: error.values, text: error.message };
  const text = error instanceof Error ? error.message : String(error);
  const at = text.indexOf(MARK);
  if (at >= 0) {
    try { return JSON.parse(text.slice(at + MARK.length)) as Told; } catch { /* then it is only a text */ }
  }
  // Electron puts its own words before ours
  return { code: null, values: {}, text: text.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '') };
}
