import { isAbsolute } from 'node:path';
import type { Level, TaskKind } from '../shared/engine-types';
import { unwrapShell } from '../shared/shell';
import { isLooking } from './looking';
import { isInside } from './paths';

export { unwrapShell };

export interface Ask {
  /** `read`: only looks at files, as judged by the tool itself while its sandbox stays on. */
  kind: 'command' | 'edit' | 'read' | 'web' | 'other';
  /** The exact command, or the paths on separate lines. */
  what: string;
  paths: string[];
  folder: string;
  /** The tool wants to run this without its own sandbox. That says nothing about where it works. */
  unsandboxed: boolean;
  /** What the agent itself gives as its reason, where the tool passes it on. */
  why?: string;
  /** The office itself would start it, to show a page: the name of the script. */
  page?: string;
}
export type Decision = 'allow' | 'refuse' | 'ask';

const READING: TaskKind[] = ['research', 'review'];
export const isReading = (kind: TaskKind, level: Level): boolean => level === 'read' || READING.includes(kind);

/** The table in docs/ENGINE.md. A reading task never edits, whoever does it. */
export function decide(level: Level, reading: boolean, ask: Ask, project: string): { decision: Decision; outside: boolean; unsandboxed: boolean; looking?: boolean } {
  // looking something up on the web changes nothing here; the log still shows it
  if (ask.kind === 'web') return { decision: 'allow', outside: false, unsandboxed: false };
  const outside = leavesProject(ask, project);
  const { unsandboxed } = ask;
  const say = (decision: Decision) => ({ decision, outside, unsandboxed });
  if (ask.kind === 'edit' && reading) return say('refuse');
  if (level === 'full') return say('allow');
  if (!outside && !unsandboxed && ask.kind === 'command' && isLooking(ask.what, ask.folder, project)) return { ...say('allow'), looking: true };
  if (outside) return say(level === 'trusted' ? 'ask' : 'refuse');
  // the normal way to run tests on Codex; the engine takes this one to the CEO only
  if (unsandboxed) return say('ask');
  if (ask.kind === 'edit' || ask.kind === 'read') return say('allow');
  return say(level === 'trusted' ? 'allow' : 'ask');
}

export function leavesProject(ask: Ask, project: string): boolean {
  if (!isInside(project, ask.folder)) return true;
  if (ask.paths.some((path) => !isInside(project, isAbsolute(path) ? path : `${ask.folder}/${path}`))) return true;
  return (ask.kind === 'command' || ask.kind === 'read') && pathsIn(ask.what).some((path) => !isInside(project, isAbsolute(path) ? path : `${ask.folder}/${path}`));
}

/**
 * Paths written in a command that could point outside: absolute ones and ones with `..`.
 * Best effort. A program can still build a path itself; only the tool's sandbox stops that.
 */
export function pathsIn(command: string): string[] {
  const body = unwrapShell(command);
  const found: string[] = [];
  for (const match of body.matchAll(/(["'`]?)((?:[a-z]:[\\/]|\\\\|~[\\/]|\$(?:env:|HOME)|%\w+%|(?:[\w.-]+[\\/])*\.\.(?:[\\/]|(?=["'`\s;|&)]|$)))[^"'`;|&<>\r\n]*)/gi)) {
    const quoted = match[1] !== '';
    const path = (quoted ? match[2]! : match[2]!.split(/\s/)[0]!).trim();
    // the program itself may live anywhere: "C:\Program Files\nodejs\node.exe" test.mjs
    if (match.index <= 2 && /\.(exe|cmd|bat)$/i.test(path)) continue;
    // a variable we cannot resolve counts as outside
    found.push(/^(~|\$|%)/.test(path) ? 'Z:\\unresolved' : path);
  }
  return found;
}
