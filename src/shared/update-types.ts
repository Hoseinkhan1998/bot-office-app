// The app updates itself: what the window sees of it, and the few things it may ask for.

/** Why a restart must wait. */
export type Hold = 'work' | 'question' | 'project' | 'sample';
/** offline: nobody could be reached. server: an answer nobody can use. refused: not signed by us, or not the file that was signed. */
export type UpdateFault = 'offline' | 'server' | 'refused' | 'space' | 'stopped' | 'installer';

export interface UpdateState {
  /** Only the installed app can; a sample, a simulated office or an unpacked folder never looks. */
  able: boolean;
  version: string;
  phase: 'idle' | 'looking' | 'newest' | 'found' | 'loading' | 'ready' | 'leaving';
  /** Plain lines for the user. */
  offer: { version: string; date: string; size: number; news: { en: string[]; fa?: string[] } } | null;
  /** The user has said "later": a small sign instead of the bar. */
  later: boolean;
  /** Bytes, while it loads. */
  loaded: { done: number; total: number } | null;
  fault: UpdateFault | null;
  /** Install as soon as nothing holds it, or when the user closes the app. */
  plan: 'free' | 'close' | null;
  hold: Hold | null;
  /** The version before, until the user has read that the app was updated. */
  from: string | null;
  /** What the window looked like before the restart, for the window itself. */
  resume: string | null;
}

export interface UpdatesApi {
  state(): Promise<UpdateState>;
  subscribe(listener: (state: UpdateState) => void): () => void;
  look(): Promise<void>;
  load(): Promise<void>;
  /** Not now: the bar comes back the next day, at the next start or with a newer version. */
  wait(): Promise<void>;
  /** `free` restarts as soon as nobody works; `close` waits for the user; null takes the wish back. */
  install(when: 'free' | 'close' | null): Promise<void>;
  /** The user has read that the app was updated, or why not. */
  seen(): Promise<void>;
  /** Opens the page of all versions in the user's own browser. */
  page(): Promise<void>;
}
