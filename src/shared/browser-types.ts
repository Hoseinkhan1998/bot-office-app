// The browser in the office and the running project, as the window sees them.

import type { Grip } from './web-types';

/** Why a page could not be shown. The window draws these pages itself. */
export type FaultKind = 'connect' | 'certificate' | 'crashed';
export interface Fault {
  kind: FaultKind;
  /** Chromium's own name of the error. */
  detail: string;
  /** Only an address on this computer may be opened with a bad certificate. */
  mayContinue: boolean;
}

export interface Tab {
  id: string;
  /** Empty for a new tab. */
  url: string;
  title: string;
  loading: boolean;
  canBack: boolean;
  canForward: boolean;
  fault: Fault | null;
  /** Errors of the page since it was loaded. */
  errors: number;
  /** Came back after a restart and has not been loaded yet. */
  asleep: boolean;
  /** An employee has it. */
  held?: Grip;
}

export interface Download {
  id: string;
  name: string;
  /** Bytes; 0 when the site does not say. */
  size: number;
  /** Where it goes unless another place is chosen. */
  place: string;
  /** The page or address it comes from. */
  from: string;
}

export type NoticeKind = 'permission' | 'protocol' | 'popup' | 'saved' | 'not-saved' | 'cleared' | 'no-tab';
export interface Notice { key: number; kind: NoticeKind; what: string; from: string }

export type RunStatus = 'starting' | 'running' | 'stopping' | 'stopped' | 'ended';
export interface Run {
  projectId: string;
  /** The script's name; null when only the pages of the folder are served. */
  script: string | null;
  command: string;
  status: RunStatus;
  /** Its page on this computer, once it answers. */
  address: string | null;
  code: number | null;
}

/** The browser as one project has it. */
export interface BrowserState {
  /** Empty before the first project. */
  projectId: string;
  tabs: Tab[];
  active: string;
  picking: boolean;
  download: Download | null;
  /** What was started, at most one of each project. */
  runs: Run[];
}

/** An element the CEO pointed at. */
export interface Picked {
  page: string;
  selector: string;
  /** What can be read in it; hidden words are left out. */
  text: string;
  width: number;
  height: number;
  /** JPEG as base64; null when no picture could be made. */
  picture: string | null;
}
export interface PageError { text: string; from: string }
export interface PagePicture { page: string; picture: string }

export interface Spot { x: number; y: number }
/** A page that stands still while somebody draws on it. The sizes are those of the page and not of the picture, which has every pixel of the screen. */
export interface Frozen { page: string; picture: string; width: number; height: number; scroll: { scrollX: number; scrollY: number } }
/** A place of the page as it stood then. Without a size it is a point. */
export interface Area extends Spot { width: number; height: number; scrollX: number; scrollY: number }
export interface Under { rect: Spot & { width: number; height: number }; selector: string; text: string }
/** One numbered mark: where it is, and what lies there. `element`: it was clicked and not drawn. */
export interface Mark extends Spot { n: number; shape: 'frame' | 'oval' | 'line' | 'arrow' | 'element'; width: number; height: number; selector: string; text: string; /** What the CEO wrote beside it. */ word: string }

/** Something of a page that waits in the message box. */
export type PageItem =
  | ({ kind: 'element' } & Picked)
  | ({ kind: 'picture' } & PagePicture)
  | ({ kind: 'marked'; width: number; height: number; marks: Mark[] } & PagePicture)
  | { kind: 'errors'; page: string; errors: PageError[] };

export interface Script { name: string; command: string }
export interface Runnable { scripts: Script[]; /** The folder has an index.html that can be opened without a script. */ page: boolean }

/** Where the page is drawn, in pixels of the window. */
export interface Bounds { x: number; y: number; width: number; height: number }

export type BrowserEvent =
  | { type: 'state'; state: BrowserState }
  | { type: 'notice'; notice: Notice }
  | { type: 'picked'; picked: Picked }
  | { type: 'output'; projectId: string; text: string };

export interface BrowserApi {
  state(): Promise<BrowserState>;
  subscribe(listener: (event: BrowserEvent) => void): () => void;
  /** The project in front, whose tabs are seen; null without one. */
  front(projectId: string | null): Promise<void>;
  /** Puts the page there; null takes it away. A page lies above everything the window draws itself. */
  place(bounds: Bounds | null): Promise<void>;
  /** Takes the page away and leaves a picture of it, so that a window of the office can be seen. */
  still(): Promise<string | null>;
  /** Opens what was typed in the address bar. */
  go(text: string): Promise<void>;
  newTab(): Promise<void>;
  selectTab(id: string): Promise<void>;
  closeTab(id: string): Promise<void>;
  back(): Promise<void>;
  forward(): Promise<void>;
  reload(): Promise<void>;
  /** Opens the page in the user's own browser. */
  outside(): Promise<void>;
  /** The user does something in the browser around the page; `half`: an address is half typed. */
  used(half: boolean): Promise<void>;
  /** Goes on with a bad certificate; only for an address on this computer. */
  trustPage(): Promise<void>;
  pick(on: boolean): Promise<void>;
  picture(whole: boolean): Promise<PagePicture>;
  /** The visible part as a sharp picture to draw on. */
  freeze(): Promise<Frozen>;
  /** What lies in a place of the page, as it stood when it was frozen. */
  under(area: Area): Promise<Under | null>;
  errors(): Promise<{ page: string; errors: PageError[] }>;
  /** The employee in this tab waits, the user works in it, or the employee goes on. */
  holdTab(id: string, how: 'pause' | 'take' | 'give'): Promise<void>;
  answerDownload(id: string, answer: 'save' | 'choose' | 'refuse'): Promise<void>;
  /** Forgets all sites, tabs and stored data. */
  clear(): Promise<void>;
  runnable(projectId: string): Promise<Runnable>;
  /** `command` is what the user saw. When the file says something else by now, nothing starts. `script` null serves the pages of the folder. */
  run(projectId: string, script: string | null, command: string): Promise<void>;
  stopRun(projectId: string): Promise<void>;
  /** What each started script wrote, by project. */
  output(): Promise<Record<string, string>>;
}
