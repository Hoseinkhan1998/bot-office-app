// The one way in which the office starts Git: nothing of a repository's settings may start by itself, and nothing is fetched.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { findExe } from './adapters/common';
import { cleanEnv, endTree } from './process';

export interface Call { cwd?: string | undefined; index?: string | undefined; input?: string | Buffer | undefined; env?: Record<string, string>; /** Settings before the command, as `name=value`. */ set?: string[]; /** Ended after so many ms. */ limit?: number }
export interface Answer { code: number | null; out: Buffer; err: string; /** It was ended because it took too long. */ late: boolean }

export const findGit = (): string | null => findExe('git', [join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'Git', 'cmd', 'git.exe')]);

// Reading must not refresh the user's index, and no program of any settings may start: an agent may have written them.
// So nothing is ever fetched, and a folder that only looks like a repository is not taken for one.
const withSettings = (set: string[], args: string[]): string[] => ['core.fsmonitor=false', 'core.hooksPath=/dev/null', 'safe.bareRepository=explicit', ...set].flatMap((one) => ['-c', one]).concat(args);
const around = (env: Record<string, string>, index?: string): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(Object.entries(cleanEnv()).filter(([key]) => !/^GIT_/i.test(key))),
  ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none', LC_ALL: 'C', ...(index && { GIT_INDEX_FILE: index }),
});

export function runGit(exe: string, args: string[], { cwd, index, input, env = {}, set = [], limit }: Call = {}): Promise<Answer> {
  return new Promise((done, fail) => {
    const child = spawn(exe, withSettings(set, args), { cwd, windowsHide: true, env: around(env, index) });
    const out: Buffer[] = [], err: Buffer[] = [];
    let late = false;
    const timer = limit === undefined ? undefined : setTimeout(() => { late = true; if (child.pid) void endTree(child.pid); }, limit);
    child.stdout.on('data', (part: Buffer) => out.push(part));
    child.stderr.on('data', (part: Buffer) => err.push(part));
    child.on('error', (error) => { clearTimeout(timer); fail(error); });
    child.on('close', (code) => { clearTimeout(timer); done({ code, out: Buffer.concat(out), err: Buffer.concat(err).toString('utf8').trim(), late }); });
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
  });
}

/** The same while everything else waits, for the few moments that are one step. */
export function gitNow(exe: string, args: string[], cwd: string, most = 64 * 1024 * 1024): { code: number | null; out: Buffer } {
  const { status, stdout } = spawnSync(exe, withSettings([], args), { cwd, windowsHide: true, env: around({}), timeout: 10_000, maxBuffer: most });
  return { code: status, out: stdout ?? Buffer.alloc(0) };
}
