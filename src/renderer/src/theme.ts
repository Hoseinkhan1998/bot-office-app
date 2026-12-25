// The theme of the window: the main process sets it from the user's choice or from Windows, and the page only follows.
import { useSyncExternalStore } from 'react';

const query = matchMedia('(prefers-color-scheme: dark)');
export const isDark = (): boolean => query.matches;
export const useDark = (): boolean => useSyncExternalStore((changed) => { query.addEventListener('change', changed); return () => query.removeEventListener('change', changed); }, isDark);
