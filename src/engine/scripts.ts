// The scripts of a project, and one of them running in a Windows job of its own.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { get as getHttp } from 'node:http';
import { get as getHttps } from 'node:https';
import { delimiter, dirname, join } from 'node:path';
import type { Runnable, Script } from '../shared/browser-types';
import { unwrapShell } from '../shared/shell';
import { Cage, cleanEnv, type Listener } from './process';
import { fileFor } from './static';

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

const SERVER = /^(?:npx\s+(?:(?:--yes|-y)\s+)?)?(?:vite(?:\s+(?:dev|serve|preview)\b|\s+-|\s*$)|(?:next|nuxt|astro)\s+(?:dev|start|preview)\b|ng\s+serve\b|webpack\s+serve\b|webpack-dev-server\b|react-scripts\s+start\b|(?:http-server|live-server|serve)(?:\s|$)|parcel(?:\s+serve\b|\s+\S+\.html))|^(?:python3?|py)(?:\.exe)?\s+(?:-\d\S*\s+)?-m\s+http\.server\b|^php\s+-S\b/i;
/** Whether a command would start the pages of the project by hand. Gives the script that does it, or '' when there is none. */
export function startsPages(command: string, folder: string): string | null {
  const scripts = scriptsOf(folder);
  for (const part of unwrapShell(command).split(/&&|\|\|?|[;&\n]/)) {
    const line = part.trim().replace(/^(?:start-process|start)\s+(?:-filepath\s+)?/i, '').replace(/\s-argumentlist\b/i, '').replace(/["',]/g, ' ').replace(/^(?:\w+=\S*\s+)+/, '').replace(/\s+/g, ' ').trim();
    const name = /^(?:npm|pnpm|yarn|bun)(?:\.cmd)?(?: --?\S+)* (?:run(?:-script)? )?([\w:.-]+)/i.exec(line)?.[1];
    const script = scripts.find((one) => one.name === name);
    if (script && (/^(?:dev|serve|preview|start)(?:$|[:-])/.test(script.name) || SERVER.test(script.command))) return script.name;
    if (!name && line && (SERVER.test(line) || scripts.some((one) => /^(?:dev|serve|preview|start)$/.test(one.name) && one.command === line))) return scripts.find((one) => one.command === line || (SERVER.test(line) && SERVER.test(one.command)))?.name ?? '';
  }
  return null;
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
export const answers = (address: string): Promise<boolean> => new Promise((done) => {
  const request = (address.startsWith('https:') ? getHttps : getHttp)(address, { timeout: 1500, rejectUnauthorized: false }, (response) => { response.destroy(); done(true); });
  request.on('timeout', () => request.destroy());
  request.on('error', () => done(false));
});

/** Colours and other orders to a terminal are taken out. */
const plain = (text: string): string => text.replace(/\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007]*\u0007?|.)/g, '').replace(/\r(?!\n)/g, '\n').replace(/\r\n/g, '\n');

/** One command with everything it starts. It ends with `end`, and with the app in any case. */
export class Program {
  private readonly cage = new Cage();
  output = '';

  constructor(private readonly said: (text: string) => void, private readonly over: (code: number | null) => void) {}

  /** `wanted` is asked before the command really begins, because the job takes a moment. */
  async start(folder: string, command: string, env: NodeJS.ProcessEnv, wanted: () => boolean = () => true): Promise<boolean> {
    await this.cage.ready();
    if (!wanted()) return false;
    // it waits for a line before it begins, so that nothing starts outside the cage
    const child = spawn(process.env['ComSpec'] ?? 'cmd.exe', ['/d', '/s', '/c', `"set /p _=&${command}"`], { cwd: folder, env, stdio: 'pipe', windowsHide: true, windowsVerbatimArguments: true });
    const say = (text: string): void => { const words = plain(text); this.output = (this.output + words).slice(-MOST_OUTPUT); this.said(words); };
    child.stdin.on('error', () => {});
    child.on('error', (error) => { say(`${error.message}\n`); this.over(null); });
    child.on('exit', (code) => this.over(code));
    child.stdout.setEncoding('utf8').on('data', say);
    child.stderr.setEncoding('utf8').on('data', say);
    if (!child.pid) throw new Error('The program could not be started.');
    await this.cage.hold(child.pid);
    if (!wanted()) return false;
    child.stdin.write('\r\n');
    return true;
  }

  listeners(): Promise<Listener[]> { return this.cage.ports(); }
  end(): Promise<void> { return this.cage.end(); }
}
