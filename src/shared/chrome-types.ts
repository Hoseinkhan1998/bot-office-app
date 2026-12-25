// The user's own Chrome as the window of the office sees it.
import type { Grip } from './web-types';

export interface ChromeTab { id: string; url: string; title: string; held: Grip }
export interface ChromeState {
  /** `off`: never set up. `waits`: somebody new may come now. `asks`: two numbers are compared. `away`: paired, and Chrome is not there. */
  state: 'off' | 'waits' | 'asks' | 'away' | 'on';
  number: string | null;
  /** Where the extension lies for Chrome. */
  folder: string;
  /** The extension in Chrome is another one than that in the folder. */
  old: boolean;
  tabs: ChromeTab[];
}
export type ChromeEvent = { type: 'state'; state: ChromeState } | { type: 'offered'; tab: { id: string; url: string; title: string } };
export interface ChromeApi {
  state(): Promise<ChromeState>;
  /** Puts the extension into its folder and lets it come for some minutes. */
  setUp(): Promise<void>;
  openFolder(): Promise<void>;
  /** The address Chrome does not let another program open, and the folder, for the clipboard. */
  copy(what: 'address' | 'folder'): Promise<void>;
  answer(same: boolean): Promise<void>;
  forget(): Promise<void>;
  show(tab: string): Promise<void>;
  holdTab(tab: string, how: 'pause' | 'take' | 'give'): Promise<void>;
  subscribe(listener: (event: ChromeEvent) => void): () => void;
}
/** Tabs of Chrome are named like this, so that nobody takes them for one of the office's browser. */
export const CHROME_TAB = 'chrome:';
