// A copy of a tool that belongs to the office: loaded from its maker when the user asks for it, and put beside nothing of theirs.
import { createHash, randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { dirname, join } from 'node:path';
import { Readable, type Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { isNewer } from '../shared/version';
import type { Tool } from './adapters/find';

export type Fetch = (url: string, options: RequestInit) => Promise<Response>;
export interface Offer { version: string; url: string; hash: Buffer; packed: boolean }
/** The makers' own places, and nothing else. */
const HOSTS: Record<Tool, string[]> = {
  codex: ['registry.npmjs.org'], claude: ['registry.npmjs.org'],
  antigravity: ['antigravity-cli-auto-updater-974169037036.us-central1.run.app', 'storage.googleapis.com'],
};
const MOST = 1_500_000_000;
/** Trying again would not help. */
class Refused extends Error {}
const TRIES = 4;
/** A virus scanner may still hold the new files, and Windows moves no folder with an open file in it. That passes in a moment. */
async function settle(from: string, to: string): Promise<void> {
  for (let left = 40; ; left--) {
    try { return renameSync(from, to); } catch (error) {
      if (!left || !['EPERM', 'EACCES', 'EBUSY'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
    }
    await new Promise((done) => setTimeout(done, 250));
  }
}
const BEGUN = '.new-';

function allowed(tool: Tool, address: string): string {
  const url = new URL(address);
  if (url.protocol !== 'https:' || url.port || url.username || !HOSTS[tool].includes(url.hostname)) throw new Error('This address is not the maker’s.');
  return url.href;
}
async function ask(get: Fetch, tool: Tool, address: string): Promise<Record<string, unknown>> {
  const response = await get(allowed(tool, address), { redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`The maker’s server answered ${response.status}.`);
  return (await response.json()) as Record<string, unknown>;
}
const isVersion = (value: unknown): value is string => typeof value === 'string' && /^\d+\.\d+\.\d+$/.test(value);

/** What the maker offers now, with the hash it must have. */
export async function offerOf(tool: Tool, arm: boolean, get: Fetch): Promise<Offer> {
  let version: unknown, url: unknown, hash: Buffer = Buffer.alloc(0);
  if (tool === 'antigravity') {
    const release = await ask(get, tool, `https://${HOSTS.antigravity[0]}/manifests/windows_${arm ? 'arm64' : 'amd64'}.json`);
    [version, url] = [release['version'], release['url']];
    if (/^[0-9a-f]{128}$/i.test(String(release['sha512']))) hash = Buffer.from(String(release['sha512']), 'hex');
  } else {
    const cpu = arm ? 'arm64' : 'x64', base = `https://${HOSTS[tool][0]}`;
    let release = await ask(get, tool, tool === 'claude' ? `${base}/@anthropic-ai%2fclaude-code-win32-${cpu}/latest` : `${base}/@openai%2fcodex/latest`);
    version = release['version'];
    if (!isVersion(version)) throw new Error('The maker named no version.');
    if (tool === 'codex') release = await ask(get, tool, `${base}/@openai%2fcodex/${version}-win32-${cpu}`);
    const dist = (release['dist'] ?? {}) as { tarball?: unknown; integrity?: unknown };
    url = dist.tarball;
    hash = Buffer.from(/^sha512-([A-Za-z0-9+/=]+)$/.exec(String(dist.integrity))?.[1] ?? '', 'base64');
  }
  if (!isVersion(version) || typeof url !== 'string' || hash.length !== 64) throw new Error('The maker’s answer was not complete.');
  return { version, url: allowed(tool, url), hash, packed: tool !== 'antigravity' };
}
/** How much would be loaded; null when the server does not say. */
export async function sizeOf(tool: Tool, offer: Offer, get: Fetch): Promise<number | null> {
  // npm answers a question for the head alone without a length, so one byte is asked for
  const response = await get(allowed(tool, offer.url), { headers: { Range: 'bytes=0-0' }, redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(20_000) }).catch(() => null);
  void response?.body?.cancel().catch(() => {});
  return Number(/\/(\d+)$/.exec(response?.headers.get('content-range') ?? '')?.[1]) || null;
}

/** The parts of a package that are taken; everything else, and every script, is left. */
const WANTED: Partial<Record<Tool, RegExp>> = { claude: /^package\/(claude\.exe)$/, codex: /^package\/(vendor\/[\w./-]+)$/ };

/** Writes the wanted files of a tar into a folder while it comes in. */
async function unpack(source: Transform, wanted: RegExp, folder: string): Promise<void> {
  let fault: Error | null = null;
  let rest: Buffer = Buffer.alloc(0), left = 0, pad = 0, long = '', header = '', total = 0;
  let file: ReturnType<typeof createWriteStream> | null = null;
  const closed = (one: ReturnType<typeof createWriteStream>): Promise<void> => new Promise((done, fail) => { one.on('error', fail); one.end(() => done()); });
  const text = (from: Buffer, at: number, size: number): string => from.toString('utf8', at, at + size).replace(/\0.*$/s, '');
  let kind = '';
  try {
    for await (const chunk of source) {
      total += (chunk as Buffer).length;
      if (total > MOST) throw new Error('The package is larger than expected.');
      rest = rest.length ? Buffer.concat([rest, chunk as Buffer]) : (chunk as Buffer);
      for (;;) {
        if (left > 0) {
          if (!rest.length) break;
          const part = rest.subarray(0, left);
          rest = rest.subarray(part.length);
          left -= part.length;
          if (kind === 'x') header += part.toString('utf8');
          else if (fault) throw fault;
          else if (file && !file.write(part)) await once(file, 'drain');
          if (left > 0) break;
          if (file) { await closed(file); file = null; }
          if (kind === 'x') { long = /(?:^|\n)\d+ path=([^\n]+)\n/.exec(header)?.[1] ?? ''; header = ''; }
        }
        if (pad > 0) { if (rest.length < pad) break; rest = rest.subarray(pad); pad = 0; }
        if (rest.length < 512) break;
        const block = rest.subarray(0, 512);
        rest = rest.subarray(512);
        if (block.every((byte) => byte === 0)) continue;
        const prefix = text(block, 345, 155), size = parseInt(text(block, 124, 12).trim(), 8);
        if (!Number.isSafeInteger(size) || size < 0) throw new Error('The package is damaged.');
        kind = String.fromCharCode(block[156]!);
        const name = long || (prefix ? `${prefix}/` : '') + text(block, 0, 100);
        if (kind !== 'x') long = '';
        left = size;
        pad = (512 - (size % 512)) % 512;
        const inside = kind === '0' || kind === '\0' ? wanted.exec(name)?.[1] : undefined;
        if (inside && !inside.split('/').some((one) => one === '..' || one === '.' || !one)) {
          const path = join(folder, inside);
          mkdirSync(dirname(path), { recursive: true });
          file = createWriteStream(path, { flags: 'wx' }).on('error', (error) => { fault = error; });
          if (!size) { await closed(file); file = null; }
        }
      }
    }
    if (left > 0 || file) throw new Error('The package ended too early.');
  } finally { file?.destroy(); }
}

export class Copies {
  constructor(private readonly folder: string, readonly get: Fetch, private readonly isMakers: (tool: Tool, path: string) => Promise<boolean>,
    /** How long a line may be silent, and how long to wait before the next try. */
    private readonly quiet = 60_000, private readonly pause = 2000) {}

  /** The program of the newest whole copy. */
  find(tool: Tool): string | null {
    let versions: string[] = [];
    try { versions = readdirSync(join(this.folder, tool)); } catch { return null; }
    // an office that was closed in the middle left these
    for (const one of versions) if (one.startsWith(BEGUN)) rmSync(join(this.folder, tool, one), { recursive: true, force: true });
    versions = versions.filter(isVersion);
    for (const version of versions.sort((a, b) => (isNewer(a, b) ? -1 : 1))) {
      try {
        const { program } = JSON.parse(readFileSync(join(this.folder, tool, version, 'whole.json'), 'utf8')) as { program: string };
        const path = join(this.folder, tool, version, program);
        if (!program.includes('..') && existsSync(path)) return path;
      } catch { /* not whole */ }
    }
    return null;
  }

  /** Loads, compares, asks Windows whose it is, and only then puts it in its place. */
  async load(tool: Tool, arm: boolean, signal: AbortSignal, told: (part: number | null) => void): Promise<string> {
    const offer = await offerOf(tool, arm, this.get);
    const place = join(this.folder, tool), ready = join(place, offer.version), begun = join(place, `${BEGUN}${randomBytes(6).toString('hex')}`);
    if (existsSync(join(ready, 'whole.json'))) return ready;
    mkdirSync(begun, { recursive: true });
    try {
      const hash = createHash('sha512');
      let last = -1;
      const body = Readable.from(this.arriving(offer.url, signal, (part, seen, all) => {
        hash.update(part);
        const now = all ? Math.floor((seen / all) * 100) : null;
        if (now !== last) { last = now ?? -1; told(now); }
      }));
      if (offer.packed) await pipeline(body, createGunzip(), (source) => unpack(source as Transform, WANTED[tool]!, begun), { signal });
      else await pipeline(body, createWriteStream(join(begun, 'agy.exe'), { flags: 'wx' }), { signal });
      if (!hash.digest().equals(offer.hash)) throw new Error('What arrived is not what the maker published, so it was thrown away.');
      const triple = `${arm ? 'aarch64' : 'x86_64'}-pc-windows-msvc`;
      const program = tool === 'codex' ? [`vendor/${triple}/bin/codex.exe`, `vendor/${triple}/codex/codex.exe`].find((one) => existsSync(join(begun, one))) : tool === 'claude' ? 'claude.exe' : 'agy.exe';
      if (!program || !existsSync(join(begun, program))) throw new Error('The program was not in the package.');
      if (!(await this.isMakers(tool, join(begun, program)))) throw new Error('Windows does not confirm that this program is the maker’s, so it was thrown away.');
      signal.throwIfAborted();
      writeFileSync(join(begun, 'whole.json'), JSON.stringify({ program }));
      rmSync(ready, { recursive: true, force: true });
      await settle(begun, ready);
    } catch (error) {
      rmSync(begun, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      throw error;
    }
    this.clean(tool, offer.version);
    return ready;
  }

  /** A file in pieces. A line that breaks goes on where it stopped, as long as something still arrives. */
  private async *arriving(url: string, signal: AbortSignal, heard: (part: Buffer, seen: number, all: number | null) => void): AsyncGenerator<Buffer> {
    let seen = 0, all: number | null = null, mark = '', fruitless = 0;
    for (;;) {
      const line = new AbortController(), before = seen;
      const stop = (): void => line.abort();
      signal.addEventListener('abort', stop);
      let quiet = setTimeout(stop, this.quiet);
      try {
        const response = await this.get(url, { ...(seen && { headers: { Range: `bytes=${seen}-`, ...(mark && { 'If-Range': mark }) } }), redirect: 'error', credentials: 'omit', signal: line.signal });
        if (response.status >= 400 && response.status < 500) throw new Refused(`The maker’s server answered ${response.status}.`);
        if (!response.ok || !response.body) throw new Error(`The maker’s server answered ${response.status}.`);
        if (seen && response.status !== 206) throw new Refused('The maker’s server cannot go on where the line broke.');
        if (!seen) { all = Number(response.headers.get('content-length')) || null; const tag = response.headers.get('etag') ?? ''; mark = tag.startsWith('W/') ? '' : tag; }
        for await (const piece of response.body as unknown as AsyncIterable<Uint8Array>) {
          const part = Buffer.from(piece);
          seen += part.length;
          if (seen > MOST) throw new Refused('The file is larger than expected.');
          heard(part, seen, all);
          clearTimeout(quiet);
          yield part;
          // counts only the time the line is silent, not the time the disk needs
          quiet = setTimeout(stop, this.quiet);
        }
        if (all !== null && seen < all) throw new Error('The line broke.');
        return;
      } catch (error) {
        signal.throwIfAborted();
        fruitless = seen > before ? 0 : fruitless + 1;
        if (error instanceof Refused || fruitless >= TRIES) throw line.signal.aborted ? new Error('Timed out: nothing arrived for a minute.') : error;
        await new Promise((done) => setTimeout(done, this.pause * (fruitless + 1)));
        signal.throwIfAborted();
      } finally {
        clearTimeout(quiet);
        signal.removeEventListener('abort', stop);
      }
    }
  }

  /** What is still open now goes the next time. */
  clean(tool: Tool, keep: string | null): void {
    let all: string[] = [];
    try { all = readdirSync(join(this.folder, tool)); } catch { return; }
    // the mark goes first: what is only half deleted is never started again
    for (const one of all) if (one !== keep) try { rmSync(join(this.folder, tool, one, 'whole.json'), { force: true }); rmSync(join(this.folder, tool, one), { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* open */ }
  }
}
