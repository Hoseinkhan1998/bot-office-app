// Before its first command in a folder, Codex gives its sandbox the right to write there, and Windows writes that right to every
// file below. That is slow with many files, happens once, and is lost when the program is ended in the middle.
import { mkdirSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { AgentError } from './types';

/**
 * 261,000 files took 36 s on a fast disk. A slow one with a virus scanner that looks at every change may need ten times as long;
 * after fifteen minutes it is more likely that nothing comes any more. The CEO can stop it at any time.
 */
export const PREPARE_MOST = 15 * 60_000;
/** Shorter than this nobody needs to hear of it. */
export const PREPARE_QUIET = 2000;

/** What is being prepared now, so that two people in one folder do not do it twice. */
const busy = new Map<string, Promise<void>>();

export interface Preparing {
  folder: string;
  /** The first command. Fails with the words of the tool. */
  first: () => Promise<void>;
  /** True when it takes long, false when it is over. */
  tell: (on: boolean) => void;
  signal?: AbortSignal | undefined;
  quiet?: number;
}
/** One after another in the same folder: whoever comes second finds it done, or takes over when the first was stopped. */
export async function prepare({ folder, first, tell, signal, quiet = PREPARE_QUIET }: Preparing): Promise<void> {
  const key = resolve(folder).toLowerCase();
  let told = false, leave = (): void => {};
  const stopped = new Promise<never>((_, fail) => {
    leave = () => fail(new AgentError('stopped', ''));
    if (signal?.aborted) leave(); else signal?.addEventListener('abort', leave, { once: true });
  });
  stopped.catch(() => {});
  const timer = setTimeout(() => { told = true; tell(true); }, quiet);
  let free = (): void => {};
  try {
    for (let other = busy.get(key); other; other = busy.get(key)) await Promise.race([other, stopped]);
    if (signal?.aborted) throw new AgentError('stopped', '');
    busy.set(key, new Promise<void>((done) => { free = () => { busy.delete(key); done(); }; }));
    await Promise.race([first(), stopped]);
  } finally {
    free();
    clearTimeout(timer);
    signal?.removeEventListener('abort', leave);
    if (told) tell(false);
  }
}

const OLD = 3 * 86_400_000;
let place: string | null = null;
/**
 * The folder for temporary files is written to by the sandbox too, so all of the user's would be walked through and changed.
 * Codex gets a small one inside it. What is older than three days goes when the office first starts a Codex.
 */
export function ownTemp(): Record<string, string> {
  if (!place) {
    try {
      const at = join(realpathSync.native(tmpdir()), 'bot-office-codex');
      mkdirSync(at, { recursive: true });
      for (const one of readdirSync(at)) {
        // a link is taken away and not followed
        try { if (Date.now() - statSync(join(at, one)).mtimeMs > OLD) rmSync(join(at, one), { recursive: true, force: true }); } catch { /* somebody still has it open */ }
      }
      place = at;
    } catch { return {}; }
  }
  return { TEMP: place, TMP: place };
}
