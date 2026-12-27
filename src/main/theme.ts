// Light or dark. The choice is one of the engine's settings; a copy lies in a small file of its own, because the first window
// is drawn before the engine has started.
import { app, nativeTheme } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Settings } from '../shared/engine-types';

type Theme = Settings['theme'];
const file = (): string => join(app.getPath('userData'), 'theme');
const known = (value: string | undefined): Theme | null => (value === 'light' || value === 'dark' || value === 'system' ? value : null);

/** Shows everything in this theme at once: our window, its frame and the pages in the browser. */
export function wear(theme: Theme): void {
  nativeTheme.themeSource = theme;
  try { writeFileSync(file(), theme); } catch { /* the engine has it too, and gives it back when it has started */ }
}

/** What a window shows before its page is drawn and at its edge while it is resized: `--unlit` of the page. */
export const ground = (): string => (nativeTheme.shouldUseDarkColors ? '#181818' : '#1b1410');

let given: Theme | null = null;
/** The theme of the last time. The sample wears that of the office that opened it, and a check script may name one. */
export function wearStored(named?: string): void {
  given = known(named);
  let stored: string | undefined;
  try { stored = readFileSync(file(), 'utf8'); } catch { /* a new office */ }
  nativeTheme.themeSource = given ?? known(stored) ?? 'system';
}

/** The theme that is worn; the engine's own setting is right when the small file is gone or older. */
export function wearing(stored?: Theme): Theme {
  if (stored && !given && stored !== nativeTheme.themeSource) wear(stored);
  return nativeTheme.themeSource;
}
