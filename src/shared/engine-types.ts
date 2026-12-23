/** Words the engine, the preload API and the screens share. No code that touches the system. */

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

export interface Employee {
  id: string;
  name: string;
  /** Role title, such as "Developer". */
  title: string;
  job: string;
  provider: Provider;
  model: string;
  effort: string | null;
  level: Level;
  /** `ceo`, or the id of an employee with a higher level. */
  approver: string;
  extra: string;
  removed: boolean;
}

export interface Route { from: string; to: string }
export interface Project { id: string; name: string; folder: string }
export interface Conversation { id: string; projectId: string; title: string; createdAt: number }

export interface Check { command: string; result: string }
export interface Report {
  status: 'done' | 'failed' | 'blocked';
  summary: string;
  changes: string[];
  checks: Check[];
  problems: string[];
  next: string;
}

export interface SeenCommand { command: string; exitCode: number | null; approved: 'sandbox' | 'allowed' | 'refused'; unsandboxed?: boolean }
/** What the engine itself saw while the task ran. */
export interface Evidence {
  files: { path: string; change: 'added' | 'changed' | 'deleted' }[];
  /** Files changed while someone else also worked, so they may not all be this task's. */
  shared: boolean;
  commands: SeenCommand[];
  ms: number;
  tokens: number;
  /** Claims in the report the engine saw no proof of. */
  unproven: string[];
  /** Things the engine saw that the reader should know, such as a reading task that changed files. */
  warnings?: string[];
}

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
  /** Why it ended, when it did not end with an accepted report. */
  reason: string | null;
  report: Report | null;
  evidence: Evidence | null;
  createdAt: number;
  updatedAt: number;
}

export type ApprovalStatus = 'pending' | 'allowed' | 'refused' | 'expired';
export interface Approval {
  id: string;
  employeeId: string;
  taskId: string | null;
  approver: string;
  kind: 'command' | 'edit' | 'other';
  /** The exact command, or the exact paths. */
  what: string;
  folder: string;
  /** Something in it lies outside the project. */
  outside: boolean;
  /** Runs without the tool's own sandbox. Only the CEO may allow it. */
  unsandboxed?: boolean;
  status: ApprovalStatus;
  /** `task`: the same request may repeat during this task. `project`: every command inside the project, sandbox on, during this task. */
  scope: 'once' | 'task' | 'project';
  reason: string;
  createdAt: number;
}
export type ApprovalAnswer = 'once' | 'task' | 'project' | 'refuse';

export interface Question { id: string; text: string; options: string[]; answer: string | null }

export interface ModelInfo { id: string; name: string; efforts: string[]; defaultEffort: string | null; isDefault: boolean }
export interface Quota { name: string; usedPercent: number; resetsAt: number | null }
export interface Probe {
  provider: Provider;
  installed: boolean;
  version: string | null;
  signedIn: boolean;
  quota: Quota[];
  problem: string | null;
}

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

export interface Settings { retryLimit: number; maxAgents: number; silenceMinutes: number; approvalMinutes: number }

export interface EngineState {
  employees: (Employee & { activity: Activity; taskId: string | null })[];
  routes: Route[];
  projects: Project[];
  conversations: Conversation[];
  tasks: Task[];
  approvals: Approval[];
  questions: Question[];
  settings: Settings;
}

export type EmployeeInput = Omit<Employee, 'id' | 'removed'> & { id?: string };

/** What the renderer may ask for. There is deliberately no general "run a command". */
export interface EngineApi {
  state(): Promise<EngineState>;
  events(filter: { conversationId?: string; taskId?: string; after?: number; limit?: number }): Promise<EngineEvent[]>;
  subscribe(listener: (event: EngineEvent) => void): () => void;
  newConversation(projectId: string, title: string): Promise<Conversation>;
  sendToPm(conversationId: string, text: string): Promise<void>;
  answerApproval(approvalId: string, answer: ApprovalAnswer): Promise<void>;
  answerQuestion(questionId: string, answer: string): Promise<void>;
  stopEmployee(employeeId: string): Promise<void>;
  stopAll(): Promise<void>;
  continueTask(taskId: string): Promise<void>;
  saveEmployee(employee: EmployeeInput): Promise<Employee>;
  removeEmployee(employeeId: string): Promise<void>;
  setRoutes(routes: Route[]): Promise<void>;
  /** Opens the system folder picker; null when the user cancels. */
  addProject(): Promise<Project | null>;
  removeProject(projectId: string): Promise<void>;
  setSettings(settings: Partial<Settings>): Promise<Settings>;
  probe(provider: Provider): Promise<Probe>;
  models(provider: Provider): Promise<ModelInfo[]>;
  /** Starts the tool's own official sign-in and resolves when it ends. */
  connect(provider: Provider): Promise<Probe>;
}
