import type { Attachment, CauseCode, Identity, ModelInfo, Probe, Provider, Quota, Step } from '../../shared/engine-types';
import type { Outcome, Watch } from '../login';
import type { Ask } from '../rules';
import type { Program } from './program';

export type EndReason = 'completed' | Exclude<CauseCode, 'interrupted' | 'no-report' | 'waited-for' | 'retry-limit' | 'removed' | 'no-project' | 'not-allowed' | 'clash' | 'join' | 'damaged'>;

/** The one stream every tool is translated into. Nothing above an adapter knows a tool's own names. */
export type AgentEvent =
  | { type: 'delta'; text: string }
  | { type: 'message'; text: string }
  /** Said on the way, before going on with the work; never the answer. */
  | { type: 'remark'; text: string }
  /** With words where the tool shows them, piece by piece and unchanged. */
  | { type: 'thinking'; text?: string }
  /** The tool's own list of steps, whole every time. */
  | { type: 'steps'; steps: Step[] }
  /** The tool makes the project ready for its first command here, which can take minutes; it says nothing meanwhile. */
  | { type: 'preparing'; on: boolean }
  /** The tool cannot reach its service and tries again by itself. */
  | { type: 'offline'; message: string }
  | {
      type: 'tool';
      phase: 'start' | 'end';
      id: string;
      kind: 'command' | 'edit' | 'read' | 'web' | 'office' | 'other';
      title: string;
      paths: string[];
      exitCode: number | null;
      /** False when the tool was refused or failed before running. */
      ran: boolean;
      /** It ran, but the tool's own sandbox kept it from working. */
      sandboxed?: boolean;
      /** It only searched in the path; that is no reading of the file. */
      searched?: boolean;
      /** What was read or looked for, in short, where the title does not say it. */
      names?: string[];
    }
  /** Sent when a tool only says after the first message what the agent can reach. */
  | { type: 'tools'; tools: string[] }
  | { type: 'settings'; model: string; effort: string | null }
  | { type: 'usage'; input: number; cached: number; output: number; total: number }
  /** How full the session is, where the tool says it. */
  | { type: 'memory'; used: number; size: number }
  | { type: 'quota'; quota: Quota[] }
  /** The tool's own name for the end of this turn, for a fork that ends there. Comes right before it ends. */
  | { type: 'point'; id: string }
  | { type: 'ended'; reason: EndReason; message: string; resetsAt: number | null };

export interface Fork { id: string; point: string | null; whole: boolean }

export interface OpenOptions {
  folder: string;
  model: string;
  effort: string | null;
  instructions: string;
  /** May edit files and run commands at all, once approved. The PM may not. */
  hands: boolean;
  /** The tool's own sandbox, where it has one. */
  sandbox: 'read-only' | 'project';
  /** Continue this conversation instead of starting a new one. */
  resume: string | null;
  /**
   * Begin a new conversation that knows an old one: up to and with the turn that ended at `point`, or all of it when `whole`
   * allows that. A tool that can do neither throws, and must never hand over more than that.
   */
  fork?: Fork | undefined;
  office: { url: string; token: string };
  /** Whoever opens it has given up. A tool that can take long to open ends at once then. */
  signal?: AbortSignal;
  onEvent(event: AgentEvent): void;
  /** Resolves true when the engine allows the action. Words mean no, and say what to do instead. */
  onAsk(ask: Ask): Promise<boolean | string>;
}

export interface Session {
  /** The tool's own id of the conversation, for `resume`. */
  readonly id: string;
  /** What the agent can reach, as reported by the tool at start. */
  readonly tools: string[];
  send(text: string, images?: Attachment[]): void;
  /** Says something into the running turn. False when it came too late. Missing where the tool cannot do it. */
  steer?(text: string, images?: Attachment[]): Promise<boolean>;
  /** Sums the session up to make room. Missing where the tool cannot be asked for it. */
  compact?(): Promise<void>;
  /** Asks the tool to stop the running turn; an `ended` event follows. */
  stop(): Promise<void>;
  /** Ends the tool and everything it started. */
  close(): Promise<void>;
  /** How a fork was made: it ends at the point that was asked for, or it is everything the old one had. */
  readonly forked?: 'point' | 'whole';
}

export interface Adapter {
  readonly provider: Provider;
  /** The tool writes the office's token into a file of its own. */
  readonly keepsToken?: true;
  probe(): Promise<Probe>;
  models(): Promise<ModelInfo[]>;
  open(options: OpenOptions): Promise<Session>;
  /** The program that is used; a scripted team has none. */
  readonly program?: Program;
  /** Runs the tool's own official sign-in until it ends. */
  connect(watch: Watch): Promise<Outcome>;
  /** Whose account this is. Only for the window: nobody may store, log or pass it on. */
  identity(): Promise<Identity>;
  /** The newest version, from the maker's own source; null when it cannot be told. */
  newest(): Promise<string | null>;
  /** The tool's own updater, or the command for people whose way of installing it does not let the tool update itself. */
  updater(): Promise<{ command: string; byHand: boolean } | null>;
  /** Runs that updater until it ends. */
  update(): Promise<void>;
}

/** An error with a reason the engine can show and act on. */
export class AgentError extends Error {
  constructor(readonly reason: EndReason, message: string, readonly resetsAt: number | null = null) {
    super(message);
  }
}
