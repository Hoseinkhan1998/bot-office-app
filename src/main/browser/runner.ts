// Runs one script of the user's project, or serves its pages. Only the user starts it; it belongs to no task and no agent.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { get as getHttp } from 'node:http';
import { get as getHttps } from 'node:https';
import { delimiter, dirname, join } from 'node:path';
import { Cage, cleanEnv } from '../../engine/process';
import { serverAddress } from '../../shared/address';
import type { Run, Runnable, Script } from '../../shared/browser-types';
import { Problem } from '../../shared/problem';
import { fileFor, serveFolder } from './static';

const MOST_OUTPUT = 200_000;

/** Everything that will really run, with the steps npm would add before and after, so that nothing stays unseen. */
export function scriptsOf(folder: string): Script[] {
  const file = join(folder, 'package.json');
  if (!existsSync(file) || statSync(file).size > 1_000_000) return [];
  let scripts: Record<string, unknown>;
  try { scripts = Object((JSON.parse(readFileSync(file, 'utf8').replace(/^\ufeff/, '')) as { scripts?: unknown } | null)?.scripts) as Record<string, unknown>; } catch { return []; }
  const command = (name: string): string => { const value = Object.hasOwn(scripts, name) ? scripts[name] : ''; return typeof value === 'string' ? value.trim() : ''; };
  const names = Object.keys(scripts).filter((name) => command(name));
  const added = (name: string): boolean => /^(pre|post)./.test(name) && names.includes(name.replace(/^(pre|post)/, ''));
  return names.filter((name) => !added(name)).slice(0, 60).map((name) => {
    const steps = [command(`pre${name}`), command(name), command(`post${name}`)].filter(Boolean);
    return { name, command: steps.length > 1 ? steps.map((step) => `(${step})`).join(' && ') : steps[0]! };
  });
}

export const runnable = (folder: string): Runnable => ({ scripts: scriptsOf(folder), page: fileFor(folder, '/index.html') !== null });

/** The tools a project brings along come first, as with npm. */
function pathOf(folder: string): string {
  const own: string[] = [];
  for (let at = folder; ; at = dirname(at)) {
    own.push(join(at, 'node_modules', '.bin'));
    if (dirname(at) === at) break;
  }
  return [...own, process.env['PATH'] ?? ''].join(delimiter);
}

export function runEnv(folder: string, script: string): NodeJS.ProcessEnv {
  const env = cleanEnv();
  for (const key of Object.keys(env)) if (/^path$/i.test(key) || /^npm_/i.test(key)) delete env[key];
  // its page opens here and not in another browser
  return { ...env, PATH: pathOf(folder), npm_lifecycle_event: script, NO_COLOR: '1', FORCE_COLOR: '0', BROWSER: 'none' };
}

/** Whether a server answers at all; what it says does not matter. */
const answers = (address: string): Promise<boolean> => new Promise((done) => {
  const request = (address.startsWith('https:') ? getHttps : getHttp)(address, { timeout: 1500, rejectUnauthorized: false }, (response) => { response.destroy(); done(true); });
  request.on('timeout', () => request.destroy());
  request.on('error', () => done(false));
});

interface Going { run: Run; end: () => Promise<void> }

export class Runner {
  private going: Going | null = null;
  private text = '';

  constructor(
    private readonly changed: () => void,
    private readonly said: (text: string) => void,
    /** Its page answers for the first time. */
    private readonly ready: (address: string) => void,
  ) {}

  get run(): Run | null { return this.going?.run ?? null; }
  get output(): string { return this.text; }

  private say(text: string): void {
    const plain = text.replace(/\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007]*\u0007?|.)/g, '').replace(/\r(?!\n)/g, '\n').replace(/\r\n/g, '\n');
    this.text = (this.text + plain).slice(-MOST_OUTPUT);
    this.said(plain);
  }

  async start(projectId: string, folder: string, script: string | null, command: string): Promise<void> {
    if (this.going && ['starting', 'running', 'stopping'].includes(this.going.run.status)) throw new Problem('run-busy', 'Something is already running. Stop it first.');
    const run: Run = { projectId, script, command, status: 'starting', address: null, code: null };
    if (script === null) {
      if (!runnable(folder).page) throw new Problem('script-gone', 'There is no index.html any more.');
      const going: Going = { run, end: async () => {} };
      this.going = going;
      this.text = '';
      const served = await serveFolder(folder);
      going.end = served.close;
      Object.assign(run, { status: 'running', address: served.address });
      this.changed();
      this.ready(served.address);
      return;
    }
    const now = scriptsOf(folder).find((one) => one.name === script);
    if (!now) throw new Problem('script-gone', 'This script is not in package.json any more.');
    if (now.command !== command) throw new Problem('script-changed', 'The command is not the one you saw any more. Look at it again.');

    const cage = new Cage();
    const going: Going = { run, end: () => cage.end() };
    this.going = going;
    this.text = '';
    this.changed();
    try {
      await cage.ready();
      if (run.status !== 'starting') return;
      // it waits for a line before it begins, so that nothing starts outside the cage
      const child = spawn(process.env['ComSpec'] ?? 'cmd.exe', ['/d', '/s', '/c', `"set /p _=&${command}"`], { cwd: folder, env: runEnv(folder, script), stdio: 'pipe', windowsHide: true, windowsVerbatimArguments: true });
      child.stdin.on('error', () => {});
      child.on('error', (error) => { this.say(`${error.message}\n`); void this.over(going, null); });
      child.on('exit', (code) => void this.over(going, code));
      let found = '';
      const hear = (text: string): void => {
        if (this.going !== going) return;
        this.say(text);
        if (run.address || found) return;
        found = serverAddress(this.text) ?? '';
        if (found) void this.wait(going, found);
      };
      child.stdout.setEncoding('utf8').on('data', hear);
      child.stderr.setEncoding('utf8').on('data', hear);
      if (!child.pid) throw new Error('The program could not be started.');
      await cage.hold(child.pid);
      if (run.status !== 'starting') return;
      run.status = 'running';
      this.changed();
      child.stdin.write('\r\n');
    } catch (error) {
      await cage.end();
      // stopped by the user in the meantime
      if (run.status !== 'starting') return;
      if (this.going === going) this.going = null;
      this.changed();
      throw new Problem('run-failed', error instanceof Error ? error.message : String(error));
    }
  }

  private async wait(going: Going, address: string): Promise<void> {
    const end = Date.now() + 120_000;
    while (going.run.status === 'running' && this.going === going && Date.now() < end) {
      if (await answers(address)) {
        if (going.run.status !== 'running') return;
        going.run.address = address;
        this.changed();
        this.ready(address);
        return;
      }
      await new Promise((done) => setTimeout(done, 300));
    }
  }

  /** The command ended by itself; what it left behind ends too. */
  private async over(going: Going, code: number | null): Promise<void> {
    if (going.run.status === 'stopping' || going.run.status === 'stopped') return;
    Object.assign(going.run, { status: 'ended', code, address: null });
    this.changed();
    await going.end();
  }

  async stop(): Promise<void> {
    const { going } = this;
    if (!going || !['starting', 'running'].includes(going.run.status)) return;
    going.run.status = 'stopping';
    this.changed();
    await going.end();
    Object.assign(going.run, { status: 'stopped', address: null });
    this.changed();
  }
}
