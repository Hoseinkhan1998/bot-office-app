/** Words the engine, the preload API and the screens share. No code that touches the system. */

import type { RouteInput } from './flow';
import type { Proposal } from './hiring';
import type { Look, Role } from './office/types';
import type { SeenSite, SiteChoice, WaitingPage, WebAsk, Where } from './web-types';

export type Provider = 'codex' | 'antigravity' | 'claude' | 'fake';
export type Level = 'read' | 'ask' | 'trusted' | 'full';
export type TaskKind = 'code' | 'design' | 'data' | 'writing' | 'research' | 'review';
export type TaskStatus =
  | 'waiting' | 'running' | 'reported' | 'accepted' | 'returned'
  | 'failed' | 'blocked' | 'stopped' | 'interrupted';

export const PROVIDERS: Provider[] = ['codex', 'antigravity', 'claude', 'fake'];
/** From least to most allowed. */
export const LEVELS: Level[] = ['read', 'ask', 'trusted', 'full'];
export const TASK_KINDS: TaskKind[] = ['code', 'design', 'data', 'writing', 'research', 'review'];
export const PM = 'pm';
export const CEO = 'ceo';
/** The place of a team that waits for a first project. */
export const NOWHERE = 'none';
/** So many work at once on this computer, whatever the projects allow. */
export const MOST_AT_ONCE = 12;

/** A person is a person in one project. The same id in another one is somebody else. */
export interface Who { projectId: string; id: string }

export interface Employee extends Who {
  name: string;
  /** Role title, such as "Developer". */
  title: string;
  job: string;
  provider: Provider;
  model: string;
  effort: string | null;
  level: Level;
  /** The CEO was told what full access means and wants it for this person. Without it the level still asks as it did before. */
  agreed?: boolean;
  /** Sees and uses the windows of this computer. Counts only with full access, see `seesWindows`. */
  windows?: boolean;
  /** `ceo`, or the id of an employee with a higher level. */
  approver: string;
  extra: string;
  /** What kind of work the robot's desk and screen show. */
  role: Role;
  look: Look;
  desk: string | null;
  /** Skills this person may look up without being told: all that are on, or these. Missing: only what comes with a message. */
  skills?: 'all' | string[];
  removed: boolean;
}

/** Reaches the whole computer, and nobody is asked, except about money. */
export const isFree = (who: Pick<Employee, 'level' | 'agreed'>): boolean => who.level === 'full' && who.agreed === true;
/** The CEO switched it on for this person, and full access is still there. */
export const seesWindows = (who: Pick<Employee, 'level' | 'agreed' | 'windows'>): boolean => isFree(who) && who.windows === true;

export type SkillOrigin = 'project' | 'claude' | 'codex' | 'agents' | 'gemini' | 'commands';
/** A text on this computer that says how to do something. */
export interface Skill {
  id: string;
  name: string;
  description: string;
  origin: SkillOrigin;
  /** Other places where the very same one lies. */
  also: SkillOrigin[];
  /** The plugin it came with. */
  plugin?: string;
  on: boolean;
}
/** `left`: what else the plugin has inside and the office does not start. */
export interface SkillPlugin { name: string; tool: 'claude' | 'codex'; left: ('hooks' | 'mcp' | 'agents')[] }
export interface SkillList { skills: Skill[]; /** Files nobody could read as a skill. */ broken: number; plugins: SkillPlugin[] }

/** One line of the drawing. */
export interface Route {
  from: string;
  to: string;
  /** `assign`: `from` may give work to `to`, whose result comes back. `pass`: the finished work of `from` goes on to `to` by itself. */
  kind: 'assign' | 'pass';
  /** For `pass`: after which end of the work. */
  when: 'always' | 'success' | 'failure';
  /** Nothing moves along this line before the CEO says yes. */
  approval: boolean;
  /** How often work may come back along this line; null means the general limit. */
  retry: number | null;
  /** The PM splits work among the people on such lines and joins their results. */
  together: boolean;
}
export interface Project { id: string; name: string; folder: string }
/**
 * Something the team remembers. `about` the CEO: how the CEO likes things, which only the PM reads. Without a project it is also
 * about the CEO and counts in every project; only the CEO makes one so.
 */
export interface Note {
  id: string;
  projectId: string | null;
  about?: 'ceo';
  text: string;
  at: number;
  /** Who it came from: `ceo`, or a person's id. */
  by: string;
  /** The task it came out of. */
  taskId: string | null;
}
/** What a list and a note can hold. */
export const MOST_NOTES = 40;
export const NOTE_LENGTH = 300;
/** `everywhere`: it counts in all projects, and `projectId` is the one it comes from or goes back to. */
export interface NoteInput { id?: string; projectId?: string; about?: 'ceo'; everywhere?: boolean; text: string }

export interface Conversation {
  id: string; projectId: string; title: string; createdAt: number;
  /** When something was last said here. */
  lastAt?: number;
  /** When the CEO last wrote here; the list is in this order. */
  askedAt?: number;
  /** Where it was forked, and the answer there that both still have. */
  from?: { id: string; seq: number };
  /** Of those it was forked from, the nearest that is still here: it lies under that one in the list. */
  under?: string;
  /** The CEO took it out from there. Only its place in the list changes. */
  out?: boolean;
  /** When it was pinned. */
  pinned?: number;
  /** An answer nobody has seen yet, or the CEO marked it so. */
  unread?: boolean;
  /** Whom the next message goes to; the PM when missing. */
  to?: string;
  archived?: boolean;
  /** Other folders this conversation may read. */
  folders?: string[];
  /** The CEO wants only a plan for now, so nothing may be changed or handed out. */
  plan?: boolean;
  /** How full the memory of each person's session here is, where their tool says it. */
  memory?: Record<string, Memory>;
  /** `new`: an answer nobody has seen yet; `failed`: the last thing that happened here went wrong. */
  state?: 'waits' | 'works' | 'new' | 'failed' | null;
}

export interface ChatChange { title?: string; to?: string; archived?: boolean; folders?: string[]; pinned?: boolean; unread?: boolean; out?: boolean }

/** What is known about a chat before it is deleted. */
export interface Deleting {
  id: string;
  /** It lies under one of those that were asked about, and is not one of them. */
  fork: boolean;
  /** Somebody works there or something waits in line. */
  busy: boolean;
  /** Tasks whose work is still in a copy of the project. */
  unjoined: Task[];
}

/** Tokens of a session: what is in it now, and what fits. */
export interface Memory { used: number; size: number }

/** Something somebody does now, or is about to do. The same person can have one in every conversation. */
export interface Work {
  employeeId: string; conversationId: string; projectId: string;
  taskId: string | null;
  /** Of the task, or how the message began. */
  title: string | null;
  activity: Activity;
  /** Since when this turn runs, or the work waits. */
  since: number;
  /** The CEO gave it to this person directly. */
  direct: boolean;
  /** Not started yet: `place` for one of the places for working people, `project` for others who write there, `turn` for the person's own work in this chat. */
  waits: 'place' | 'project' | 'turn' | null;
  /** Since when its tool makes the project ready for its first use, when that takes long. */
  preparing?: number;
}

/** A message that waits until the one it goes to is done. It can still be taken back. */
export interface Queued { id: string; conversationId: string; to: string; text: string; files: SentFile[]; at: number; /** Skills that go along. */ skills?: { id: string; name: string }[]; /** Only a plan is wanted. */ plan?: true; /** The page the CEO handed over with it. */ tab?: { url: string; title: string }; /** Why it stays in line although nobody works: another card has to be answered first, or there is no free place for websites. Only in what the window gets. */ waits?: { card: string } | { place: true } }
export interface SentFile { id: string; name: string; mime: string; page?: boolean; /** It lies in the office's data folder and is this large. */ size?: number }
/** What else a message carries. */
export interface Extras { skills?: string[]; plan?: boolean; /** A tab of the office's browser that whoever works here may use. */ tab?: string }

export interface Check { command: string; result: string }
export interface Report {
  status: 'done' | 'failed' | 'blocked';
  /** What a review found: whether the work meets its criteria. */
  verdict?: 'pass' | 'fail';
  summary: string;
  changes: string[];
  checks: Check[];
  problems: string[];
  next: string;
  /** What the next person should not have to find out again: a proposal for a note. */
  learned?: string[];
}

export interface SeenCommand { command: string; exitCode: number | null; approved: 'sandbox' | 'allowed' | 'refused'; unsandboxed?: boolean; /** The office ran this script of package.json to show its page, until the task ended. */ serves?: string; /** Who did not allow it: a person's id, `level` for the rules of their level, or `nobody` when no answer came. */ by?: string }
/** What the engine itself saw while the task ran. */
export interface Evidence {
  files: { path: string; change: 'added' | 'changed' | 'deleted' }[];
  /** Files changed while someone else also worked, so they may not all be this task's. */
  shared: boolean;
  /** Files outside the project that this work touched, by their full paths. The office cannot take them back. */
  outside?: Evidence['files'];
  commands: SeenCommand[];
  ms: number;
  tokens: number;
  /** Claims in the report the engine saw no proof of. */
  unproven: string[];
  /** Things the engine saw that the reader should know, such as a reading task that changed files. */
  warnings?: string[];
  /** Pages the employee looked at in the office's own window. */
  pages?: SeenPage[];
  /** The websites that were used: how each looked last, and what was sent there. */
  sites?: SeenSite[];
  /** Text the work destroyed and did not put right again. */
  damaged?: Damage[];
  /** What the office knows about claims that something was there before. */
  before?: string[];
  /** Skills that were read. */
  skills?: string[];
}
/** Letters that came back from a wrong reading. Line 0: the whole file is no longer UTF-8. */
export interface Damage {
  path: string; line: number; right: string; broken: string;
  /** It was seen broken during the work, and now another word stands there. Perhaps that is wanted. */
  guess?: true;
}
/** The last picture of one page at one width. The pictures are attachments. */
export interface SeenPage {
  path: string;
  width: number;
  height: number;
  at: number;
  picture: string;
  /** Files changed after it was taken. */
  old?: boolean;
  /** How it looked before the change. */
  before?: { picture: string; at: number };
}

/**
 * Work in a copy of the project. `separate`: it is there and nowhere else yet; `kept`: the same, and nobody works on it now;
 * `clash`: it could not be joined and goes back; `lost`: the user threw it away; `alone`: a copy was not possible, so it is done in the project itself.
 */
export interface Apart {
  state: 'separate' | 'joining' | 'joined' | 'clash' | 'kept' | 'lost' | 'alone';
  /** Files the join changed in the project. */
  files?: number;
  /** Every clash so far, and with whose work; null when nobody of the office made the other change. */
  clashes?: Clash[];
  why?: NoPlaces | 'failed';
}
export interface Clash { path: string; with: string | null }

export interface Task {
  id: string;
  conversationId: string;
  projectId: string;
  from: string;
  to: string;
  title: string;
  brief: string;
  criteria: string[];
  after: string[];
  kind: TaskKind;
  status: TaskStatus;
  returns: number;
  /** The CEO gave it to this person directly, without the PM and without a line. */
  direct?: true;
  /** Only a plan was wanted: nothing could be changed. */
  plan?: true;
  /** Why this person was chosen, in the assigner's words. */
  why?: string;
  /** The task whose result came here along a line, by itself. */
  via?: string | null;
  /** Why it ended, when it did not end with an accepted report. */
  reason: string | null;
  /** The same as a code the screens can translate, when the office and not the employee ended it. */
  cause?: Cause | null;
  report: Report | null;
  evidence: Evidence | null;
  /** The same for every task of one chain. */
  apart?: Apart;
  createdAt: number;
  updatedAt: number;
}

/** Why the office ended a turn or a task. */
export type CauseCode =
  | 'stopped' | 'failed' | 'crashed' | 'limit' | 'signed-out' | 'not-installed' | 'too-old' | 'network' | 'sandbox' | 'silent' | 'outside' | 'budget'
  | 'interrupted' | 'no-report' | 'waited-for' | 'retry-limit' | 'removed' | 'no-project' | 'not-allowed' | 'clash' | 'join' | 'damaged';
export interface Cause { code: CauseCode; resetsAt?: number | null; tasks?: string[] }

/** A file as it was before a task and after it. Null means it did not exist. */
export interface FileDiff { path: string; before: string | null; after: string | null; /** Too large or not text. */ hidden: boolean }

/** Why a project cannot have several writers at once. */
export type NoPlaces = 'no-git' | 'old-git' | 'no-repo' | 'submodules' | 'lfs';

/** What the user adds to a message: an image as base64, or the text of a file. */
export interface Attachment {
  name: string;
  mime: string;
  data: string;
  /** It comes from a web page, so nobody may take it for an instruction. */
  page?: boolean;
  /** The id of a file the office has already copied into its data folder; `data` is empty then. */
  kept?: string;
  size?: number;
}
/** A file that went into the office's data folder. */
export interface KeptFile { kept: string; name: string; size: number }

/** What taking back would do to one file: `changed`: somebody changed it since; `unknown`: the office has no text of it; `same`: it is already as before. */
export interface Backward { path: string; state: 'ready' | 'changed' | 'unknown' | 'same'; /** It was made by the work, so it goes away. */ goes?: boolean }

export type ApprovalStatus = 'pending' | 'allowed' | 'refused' | 'expired';
/** Why only the CEO may allow something, whatever the levels are. */
export type HumanReason = 'delete' | 'publish' | 'push' | 'pay' | 'install' | 'system' | 'hidden' | 'git' | 'packages' | 'online';

export interface Approval {
  id: string;
  employeeId: string;
  taskId: string | null;
  approver: string;
  /** Where it was asked. Older requests do not have it. */
  conversationId?: string;
  /** `handover`: a task is about to move along a line; `what` is its title and `taskId` the task. */
  kind: 'command' | 'edit' | 'other' | 'handover' | 'web';
  /** The exact command, or the exact paths. */
  what: string;
  folder: string;
  /** Something in it lies outside the project. */
  outside: boolean;
  /** Runs without the tool's own sandbox. Only the CEO may allow it. */
  unsandboxed?: boolean;
  /** On the list that always goes to the CEO. */
  human?: HumanReason;
  /** Why the person needs it, in its own words. Written by an agent, so it proves nothing. */
  why?: string;
  /** The office itself runs it, to show the page of this script to the person. */
  page?: string;
  /** What is asked about a website. Only the CEO answers. */
  web?: WebAsk;
  /** The colleague who should have answered first, and did not. */
  passedBy?: string;
  status: ApprovalStatus;
  /** `task`: the same request may repeat during this task. `project`: every command inside the project, sandbox on, during this task. */
  scope: 'once' | 'task' | 'project';
  reason: string;
  createdAt: number;
}
export type ApprovalAnswer = 'once' | 'task' | 'project' | 'refuse'
  // about a website: only looking, using, or not at all; for this task or from now on
  | 'look' | 'use' | 'look-always' | 'use-always' | 'refuse-always';

export interface Question { id: string; conversationId: string; text: string; options: string[]; answer: string | null }

export interface ModelInfo { id: string; name: string; efforts: string[]; defaultEffort: string | null; isDefault: boolean; /** Can look at pictures. */ images: boolean }
export interface Quota { name: string; usedPercent: number; resetsAt: number | null }
export interface Probe {
  provider: Provider;
  installed: boolean;
  version: string | null;
  signedIn: boolean;
  quota: Quota[];
  problem: string | null;
  /** Whose program it is: `editor` and `desktop` came with another app. */
  from?: string | null;
  /** The user pointed at a program; `broken` when it no longer answers and another one is used. */
  chosen?: 'used' | 'broken';
  /** Why nothing usable was found: nothing at all, only one that cannot do what is needed, or only the maker's desktop app. */
  missing?: 'none' | 'unfit' | 'app' | 'no-node' | 'empty' | 'late' | 'blocked' | 'failed';
  /** One that is here and does not start: which, and what it said. */
  stuck?: { path: string; words: string };
  /** The version of the one that cannot be used. */
  unfit?: string;
  /** The maker's desktop app is here too, which is another program. */
  app?: true;
  /** Works, but an old version cannot say this. */
  without?: ('quota' | 'effort' | 'thinking')[];
  /** Nobody can say now whether somebody is signed in; `signedIn` is what was known before. */
  unchecked?: Fault;
  /** Signed in, but the service could not be asked what is left. */
  offline?: Fault;
  /** How it reaches the internet: a proxy of Windows, one from a variable, or one of Windows it cannot use. */
  through?: 'windows' | 'field' | 'own' | 'unfit' | null;
  /** Found by looking through the drives, but Windows does not say whose it is. Used only when the user says so. */
  strange?: string;
  /** Everything was looked through, and nothing was there. */
  searched?: boolean;
  /** The VPN program that runs here, when a tool does not get out and Windows names no proxy for it. */
  vpn?: 'nekoray';
  /** The maker's installation can be started from here. */
  installer?: string;
  /** A personal instruction file that employees of this tool also read. */
  personalFile?: string;
}

/** Why a service was not reached, with the cleaned words of the tool. */
export interface Fault { fault: 'network' | 'proxy' | 'certificate' | 'time' | 'rights' | 'inuse' | 'space' | 'other'; words: string }
/** A sign-in or an installation that runs, or how the last one went. */
export interface Hookup { what: 'login' | 'install' | 'copy' | 'search' | 'choose' | 'update'; step: 'loading' | 'updating' | 'searching' | 'opening' | 'waiting' | 'window' | 'checking' | 'failed' | 'late' | 'cancelled'; words: string; fault: Fault['fault'] | null; /** How much of a copy is here. */ percent?: number | null }
/** What loading a copy of the office's own would mean. */
export interface CopyOffer { version: string; bytes: number | null; from: string }

/** Whose account a tool uses. Read while the window shows it; never stored, logged, exported or given to an agent. */
export interface Identity { address: string | null; plan: string | null }
/** The maker's own way to renew a tool. `byHand`: this way of installing it cannot update itself from here. `winget`: WinGet brought it, and
 *  its file is still the same as far as is known, or the tool changed it. */
export interface Updater { command: string; byHand: boolean; winget?: 'same' | 'changed' }
/** The newest version of a tool and how to get it. */
export interface Newest extends Updater { /** Null when nobody could be asked. */ version: string | null; /** What is on this computer now. */ here?: string | null }

export type Activity =
  | 'idle' | 'thinking' | 'coding' | 'designing' | 'data' | 'writing'
  | 'researching' | 'reviewing' | 'waiting' | 'done' | 'error';

/** One row of the append-only log, or, without `seq`, a live event that is not kept. */
export interface EngineEvent {
  seq: number | null;
  at: number;
  type: string;
  conversationId: string | null;
  employeeId: string | null;
  taskId: string | null;
  /** Made by the scripted fake adapter; the UI must label it. */
  simulated: boolean;
  data: Record<string, unknown>;
}

export interface Settings {
  retryLimit: number;
  maxAgents: number;
  silenceMinutes: number;
  approvalMinutes: number;
  /** Most tokens one employee may use on one task; 0 means no limit. */
  tokenLimit: number;
  language: 'fa' | 'en';
  /** `system` is whatever Windows shows. */
  theme: 'light' | 'dark' | 'system';
  notifyDone: boolean;
  notifyNeeds: boolean;
  /** Asks GitHub now and then whether there is a newer version of the app. Off means no request at all. */
  lookForUpdates: boolean;
  /** The first-start path was finished or skipped. */
  welcomed: boolean;
}
/** Where the user put a card of the drawing. */
export interface Card { id: string; x: number; y: number }

/** Desks for employees, in each project. */
export const MOST_EMPLOYEES = 6;
/** Largest attachment, in characters as sent. */
export const MOST_ATTACHED = 8_000_000;
/** Largest file the office copies, in bytes. */
export const MOST_KEPT = 200_000_000;

/** Why the branch of a folder cannot be changed now, and who is the reason. */
export interface BranchLock { why: 'works' | 'waits' | 'line' | 'apart' | 'switching'; who: Who[] }
export interface BranchNow { name: string; /** On a commit and no branch: `name` is that commit, in short. */ detached: boolean; lock: BranchLock | null }
export interface BranchList {
  local: { ref: string; name: string; at: number }[];
  /** Known only from a server, by the name the local one would get. */
  remote: { ref: string; name: string; from: string; at: number }[];
  /** So many files are not committed and go along. */
  changed: number;
}

/** The office of one project. */
export interface Team {
  employees: (Employee & { activity: Activity; taskId: string | null })[];
  /** People who left; their reports stay. */
  former: Employee[];
  routes: Route[];
  /** The cards of the drawing that the user moved. */
  cards: Card[];
  /** What the CEO decided about websites for good. */
  sites: SiteChoice[];
}

/** Who works in a new project: the team of `from`, or `alone` a PM with the same tool. `free`: whoever has full access there gets it here too. */
export interface NewTeam { from: string | null; alone: boolean; free: boolean }
/** The folder is a project now, or it is a new one and somebody must say who works there. */
export type Added = { project: Project } | { asks: { folder: string; name: string } };

export interface EngineState {
  /** By project; without any project the one team waits under `NOWHERE`. */
  teams: Record<string, Team>;
  projects: Project[];
  conversations: Conversation[];
  /** Everything under way or in line, the oldest first. */
  works: Work[];
  /** Messages that still wait for the one they go to. */
  queue: Queued[];
  /** Pages employees wait for until the user is done there. */
  pages: WaitingPage[];
  /** Work that is not finished, and all of the conversation the window shows. The rest is asked for with `tasks`. */
  tasks: Task[];
  /** Requests that wait for an answer. */
  approvals: Approval[];
  /** Open ones, and all of the conversation the window shows. */
  questions: Question[];
  /** Teams the PM proposed: open ones, and all of the conversation the window shows. */
  proposals: Proposal[];
  settings: Settings;
  notes: Note[];
  /** Changes of notes that can still be taken back. */
  undoable: string[];
  /** Tools this office can use. */
  providers: Provider[];
  /** Tools that are being connected or installed, or where that did not work. */
  doings: Partial<Record<Provider, Hookup>>;
  /** The proxy the user wrote down for the tools. */
  proxy: string;
  /** The copy of the data from before 1.8: when it was made and until when it stays, notes removed since and all. */
  oldCopy: { at: number; until: number } | null;
  /** By project, where its folder is in a Git repository. */
  branches: Record<string, BranchNow>;
}

type Optional = 'role' | 'look' | 'desk' | 'skills';
export type EmployeeInput = Omit<Employee, 'id' | 'projectId' | 'removed' | Optional> & Partial<Pick<Employee, Optional>> & { id?: string };
export type Tried = { ok: true; answer: string; ms: number } | { ok: false; code: CauseCode; message: string };

/** What the renderer may ask for. There is deliberately no general "run a command". */
/** So many steps have room in a list that still says something. */
export const MOST_STEPS = 10;
/** One step of a list that somebody made for their own work. Only they tick it. */
export interface Step { text: string; state: 'open' | 'now' | 'done' }
export type ActKind = 'command' | 'edit' | 'read' | 'search' | 'web' | 'page' | 'site' | 'hand' | 'skill' | 'window' | 'press' | 'write';
/** `bad` ran and failed; `not` was refused or never came to its end. */
export interface Act { name: string; state: 'on' | 'ok' | 'bad' | 'not'; exitCode?: number }
/** What happened between a question and its answer, in its order. `n` only grows. */
export type Part = { n: number } & ({ what: 'thought' | 'remark'; text: string } | { what: 'act'; kind: ActKind; acts: Act[] });
export type CourseEnd = 'done' | 'stopped' | 'failed' | 'interrupted';
/** One piece of work until its answer or report. */
export interface CourseHead {
  id: string;
  conversationId: string;
  employeeId: string;
  taskId: string | null;
  /** Grows with every change, so that nothing is taken twice. */
  version: number;
  startedAt: number;
  endedAt: number | null;
  /** Null while it goes on. */
  ended: CourseEnd | null;
  steps: Step[];
  /** So many parts of the beginning were left out, because it became too long. */
  left: number;
  files: number;
  commands: number;
}
export interface Course extends CourseHead { /** Whose work this is, for the one that follows it. */ key: string; simulated: boolean; parts: Part[] }
/** New and changed parts; what stands before `from` is gone. */
export interface CoursePatch { head: CourseHead; parts: Part[]; from: number }

export interface EngineApi {
  state(): Promise<EngineState>;
  events(filter: { conversationId?: string; taskId?: string; types?: string[]; after?: number; before?: number; limit?: number }): Promise<EngineEvent[]>;
  subscribe(listener: (event: EngineEvent) => void): () => void;
  newConversation(projectId: string, title: string): Promise<Conversation>;
  /** A new conversation that knows this one up to an answer; without `seq` up to the last finished one. Nobody starts to work. */
  fork(conversationId: string, seq?: number): Promise<Conversation>;
  sendToPm(conversationId: string, text: string, attachments?: Attachment[]): Promise<void>;
  /** A message to the PM or straight to an employee. It waits in line while that person works in this conversation. */
  send(conversationId: string, to: string, text: string, attachments?: Attachment[], extras?: Extras): Promise<void>;
  /** Copies a file the user picked or dropped into the office's data folder. Null when the system has no path for it, such as after pasting. */
  keepFile(file: Blob): Promise<KeptFile | null>;
  /** Opens the system folder picker for a folder that a conversation may read. */
  pickFolder(): Promise<string | null>;
  /** Files and folders of a project whose names fit, the best first. */
  findFiles(projectId: string, words: string): Promise<{ path: string; folder: boolean }[]>;
  /** What could be taken back of a task's changes. */
  backward(taskId: string): Promise<Backward[]>;
  /** Takes back whatever is still as the task left it. */
  undoWork(taskId: string): Promise<Backward[]>;
  /** Asks the tool to sum up this person's session, so that there is room again. */
  compact(conversationId: string, to: string): Promise<void>;
  /** Looks for skills now. */
  skills(projectId: string | null): Promise<SkillList>;
  skillText(id: string, projectId: string | null): Promise<string>;
  switchSkill(id: string, on: boolean): Promise<void>;
  /** Gives a waiting message into the running work, or starts it when nothing runs. */
  sendNow(id: string): Promise<void>;
  /** The user is done with the page this person waits for. */
  pageDone(who: Who, conversationId: string): Promise<void>;
  /** Takes a waiting message out of the line and gives it back. */
  takeBack(id: string): Promise<{ text: string; attachments: Attachment[]; skills?: { id: string; name: string }[]; plan?: true }>;
  /** Which conversation the window has open. While it can be seen, its answers count as seen. */
  watching(conversationId: string | null, seen?: boolean): Promise<void>;
  /** `archived` takes the forks under it along, and brings back those that went with it. `out`: whether it lies under its source. */
  changeConversation(id: string, change: ChatChange): Promise<void>;
  /** Marks every chat of a project as read. */
  readAll(projectId: string): Promise<void>;
  /** What deleting these chats would mean, for each of them and for the forks under them. */
  beforeDelete(ids: string[]): Promise<Deleting[]>;
  /** Deletes them for good, all of them or none; with `forks` also those that lie under them. `drafts`: files that waited in their boxes. */
  deleteConversations(ids: string[], forks: boolean, drafts?: string[]): Promise<void>;
  /** Asks where to, and writes the talk there as Markdown. False when the CEO chose no place. */
  saveConversation(id: string): Promise<boolean>;
  /** Shows the folder of a project in the Explorer. */
  showFolder(projectId: string): Promise<void>;
  /** Every task there is, for the reports. */
  tasks(): Promise<Task[]>;
  /** The courses of a conversation: of one that goes on with everything in it, of the others only the head. */
  courses(conversationId: string): Promise<(CourseHead & { parts?: Part[] })[]>;
  course(id: string): Promise<Course | null>;
  /** Every round of a task, whole. */
  coursesOf(taskId: string): Promise<Course[]>;
  attachment(id: string): Promise<Attachment | null>;
  /** Conversations with a message that contains this text. */
  search(text: string): Promise<string[]>;
  /** Writes a note of the CEO, new or in place of an old one. */
  saveNote(note: NoteInput): Promise<Note>;
  /** Deletes the text for good. */
  removeNote(id: string): Promise<void>;
  /** Takes back what the PM did to a note. */
  undoNote(undo: string): Promise<void>;
  /** What a task changed in the text files of the project. */
  diff(taskId: string): Promise<FileDiff[]>;
  /** Asks one tiny question with these settings, without saving anything. */
  tryEmployee(employee: EmployeeInput): Promise<Tried>;
  /** Opens a web page in the user's own browser. */
  openLink(url: string): Promise<void>;
  /** The version of the app, and whether the licences of what it contains are there. */
  about(): Promise<{ version: string; notices: boolean }>;
  /** Opens the sample day in a window of its own; this office waits behind it. */
  sample(language: Settings['language']): Promise<void>;
  /** Ends the sample. Only there. */
  leaveSample(): Promise<void>;
  /** Shows them in the user's own program for texts. */
  openNotices(): Promise<void>;
  /** `where`: the browser the user chose for a website. */
  answerApproval(approvalId: string, answer: ApprovalAnswer, where?: Where): Promise<void>;
  /** The next employee who wants to use this site asks again. */
  forgetSite(projectId: string, site: string): Promise<void>;
  answerQuestion(questionId: string, answer: string): Promise<void>;
  /** The CEO's yes to a proposed team as it was at `version`. Everybody comes or nobody; false when something does not fit any more, which the proposal then says. */
  hireProposed(proposalId: string, version: number): Promise<boolean>;
  /** Changes one proposed person. Nobody is hired by it. */
  changeProposed(proposalId: string, personId: string, person: EmployeeInput): Promise<void>;
  /** Leaves one proposed person out, or takes them in again. */
  leaveOut(proposalId: string, personId: string, out: boolean): Promise<void>;
  /** No, or another one: `wish` goes to the PM as a message of the CEO. */
  declineProposed(proposalId: string, wish: string | null): Promise<void>;
  /** Stops what this person does in the project, or only in one conversation. */
  stopEmployee(who: Who, conversationId?: string): Promise<void>;
  stopAll(conversationId?: string): Promise<void>;
  continueTask(taskId: string): Promise<void>;
  /** Throws away the separate copy of a task that nobody works on. What it changed there is gone. */
  dropWork(taskId: string): Promise<void>;
  /** The branches of the repository a project lies in. Nothing is fetched. */
  branchList(projectId: string): Promise<BranchList>;
  /** Switches to one of them. Refused while anybody works there, and whenever something would be lost. */
  switchBranch(projectId: string, ref: string): Promise<void>;
  /** Why people cannot work in separate copies of this project; null when they can. */
  apart(projectId: string): Promise<NoPlaces | null>;
  saveEmployee(projectId: string, employee: EmployeeInput): Promise<Employee>;
  removeEmployee(who: Who): Promise<void>;
  setRoutes(projectId: string, routes: RouteInput[]): Promise<void>;
  setCards(projectId: string, cards: Card[]): Promise<void>;
  /** The team of `from` takes the place of the one here. */
  takeTeam(projectId: string, from: string, free: boolean): Promise<void>;
  /** Opens the system folder picker; null when the user cancels. */
  addProject(): Promise<Added | null>;
  /** The answer to who works in the new project. */
  settleProject(folder: string, team: NewTeam): Promise<Project>;
  removeProject(projectId: string): Promise<void>;
  setSettings(settings: Partial<Settings>): Promise<Settings>;
  /** `anew` also looks for the program again. */
  probe(provider: Provider, anew?: boolean): Promise<Probe>;
  models(provider: Provider): Promise<ModelInfo[]>;
  /** Starts the tool's own official sign-in and resolves when it ends. */
  /** `own`: in a window of the tool's own. */
  connect(provider: Provider, own?: boolean): Promise<Probe>;
  /** Ends a sign-in or an installation that runs, and takes away what is said about the last one. */
  cancelConnect(provider: Provider): Promise<void>;
  /** Lets the maker's installation run in a window of its own, and looks again. */
  install(provider: Provider): Promise<Probe>;
  /** The user points at the program in a file dialog. Null when nothing was chosen. */
  chooseProgram(provider: Provider): Promise<Probe | null>;
  forgetProgram(provider: Provider): Promise<Probe>;
  /** Looks through all drives of this computer. */
  searchComputer(provider: Provider): Promise<Probe>;
  /** Uses what Windows could not name, on the word of the user. */
  trustFound(provider: Provider): Promise<Probe>;
  /** A program of the office's own, from the maker, beside whatever the user has. */
  copyOffer(provider: Provider): Promise<CopyOffer>;
  useCopy(provider: Provider): Promise<Probe>;
  dropCopy(provider: Provider): Promise<Probe>;
  /** `host:port`, or nothing. */
  setProxy(address: string): Promise<void>;
  /** Plain text about the tools of this computer, without anything personal. It is put on the clipboard. */
  toolReport(): Promise<string>;
  identity(provider: Provider): Promise<Identity>;
  /** Asked at the official source once a day at most; null when it cannot be told. */
  newest(provider: Provider): Promise<Newest | null>;
  /** Runs the tool's own official updater. Not while somebody works with this tool. */
  update(provider: Provider): Promise<Probe>;
}
