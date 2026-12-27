import { createHash, randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { Tool } from '../src/engine/adapters/find';
import { Copies, offerOf, type Fetch } from '../src/engine/copies';
import { isAside, walk } from '../src/engine/drives';
import { proxyOf, wayFrom } from '../src/engine/network';

let root = '';
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'copies-')); });
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

function entry(name: string, body: string | Buffer, kind = '0'): Buffer {
  const data = Buffer.from(body), head = Buffer.alloc(512);
  head.write(name, 0); head.write(data.length.toString(8).padStart(11, '0'), 124); head.write(kind, 156);
  return Buffer.concat([head, data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
}
const pack = (...parts: Buffer[]): Buffer => gzipSync(Buffer.concat([...parts, Buffer.alloc(1024)]));
const sha = (body: Buffer): string => createHash('sha512').update(body).digest('base64');

const never = new AbortController().signal;
/** A maker who offers one version of Claude Code. */
function shop(body: Buffer, version = '3.0.0', integrity = `sha512-${sha(body)}`, tarball = 'https://registry.npmjs.org/x.tgz'): Fetch & { asked: string[] } {
  const asked: string[] = [];
  return Object.assign((url: string): Promise<Response> => {
    asked.push(url);
    return Promise.resolve(url.endsWith('/latest') ? Response.json({ version, dist: { tarball, integrity } }) : new Response(new Uint8Array(body), { headers: { 'content-length': String(body.length) } }));
  }, { asked });
}
const here = (tool: Tool = 'claude'): string[] => (existsSync(join(root, tool)) ? readdirSync(join(root, tool)) : []);

it('takes only the program out of a package, and only into its own folder', async () => {
  const big = Buffer.alloc(300_000, 7), long = `package/vendor/x/${'a'.repeat(120)}.txt`;
  const line = ` path=${long}\n`, size = String(line.length + 3);
  const body = pack(entry('package/package.json', '{"scripts":{"postinstall":"bad"}}'), entry('package/../../claude.exe', 'evil'), entry('package/claude.exe', big), entry('x', `${size}${line}`, 'x'), entry('short', 'long name'), entry('package/link', '', '2'));
  const parts: (number | null)[] = [];
  const copies = new Copies(root, shop(body), async () => true);
  await copies.load('claude', false, never, (part) => parts.push(part));
  expect(readdirSync(join(root, 'claude/3.0.0')).sort()).toEqual(['claude.exe', 'whole.json']);
  expect(readFileSync(join(root, 'claude/3.0.0/claude.exe')).equals(big)).toBe(true);
  expect(copies.find('claude')).toBe(join(root, 'claude', '3.0.0', 'claude.exe'));
  expect(parts.at(-1)).toBe(100);
  expect(existsSync(join(root, '..', 'claude.exe'))).toBe(false);
});

it('leaves nothing behind when the hash, the maker or the end is wrong', async () => {
  const good = pack(entry('package/claude.exe', 'program'));
  const load = (get: Fetch, maker = true): Promise<string> => new Copies(root, get, async () => maker).load('claude', false, never, () => {});
  await expect(load(shop(good, '3.0.0', `sha512-${sha(Buffer.from('other'))}`))).rejects.toThrow('not what the maker published');
  await expect(load(shop(good), false)).rejects.toThrow('does not confirm');
  await expect(load(shop(good.subarray(0, 40)))).rejects.toThrow();
  await expect(load(shop(pack(entry('package/readme', 'x'))))).rejects.toThrow('not in the package');
  const stop = new AbortController(); stop.abort();
  await expect(new Copies(root, shop(good), async () => true).load('claude', false, stop.signal, () => {})).rejects.toThrow();
  expect(here()).toEqual([]);
});

it('goes on where the line broke, and gives up when nothing comes any more', async () => {
  const body = pack(entry('package/claude.exe', randomBytes(200_000)));
  const from: string[] = [];
  const whole = shop(body);
  const breaking = (gives: number): Fetch => (url, options) => {
    if (!url.endsWith('.tgz')) return whole(url, options);
    const range = new Headers(options.headers).get('range') ?? '';
    from.push(range);
    const at = Number(/\d+/.exec(range)?.[0] ?? 0);
    let sent = false;
    const stream = new ReadableStream<Uint8Array>({ pull(way) { if (!sent && gives) { sent = true; way.enqueue(new Uint8Array(body.subarray(at, at + gives))); } else if (at + gives >= body.length) way.close(); else way.error(new Error('socket hang up')); } });
    return Promise.resolve(new Response(stream, { status: range ? 206 : 200, headers: { 'content-length': String(body.length - at) } }));
  };
  await new Copies(root, breaking(50_000), async () => true, 1000, 1).load('claude', false, never, () => {});
  expect(from).toEqual(['', 'bytes=50000-', 'bytes=100000-', 'bytes=150000-', 'bytes=200000-']);
  expect(new Copies(root, whole, async () => true).find('claude')).not.toBeNull();
  rmSync(join(root, 'claude'), { recursive: true, maxRetries: 20, retryDelay: 100 });
  from.length = 0;
  await expect(new Copies(root, breaking(0), async () => true, 1000, 1).load('claude', false, never, () => {})).rejects.toThrow('hang up');
  expect(from).toHaveLength(4);
  expect(here()).toEqual([]);
  const silent: Fetch = (url, options) => (url.endsWith('.tgz') ? new Promise((_, fail) => options.signal!.addEventListener('abort', () => fail(new Error('aborted')))) : whole(url, options));
  await expect(new Copies(root, silent, async () => true, 5, 1).load('claude', false, never, () => {})).rejects.toThrow('Timed out');
});

it('waits for a scanner that still holds the new files', async () => {
  let held: number | null = null;
  const copies = new Copies(root, shop(pack(entry('package/claude.exe', 'program'))), async (_, exe) => { held = openSync(exe, 'r'); setTimeout(() => closeSync(held!), 600); return true; });
  await copies.load('claude', false, never, () => {});
  expect(held).not.toBeNull();
  expect(copies.find('claude')).not.toBeNull();
});

it('goes only to the makers', async () => {
  const body = pack(entry('package/claude.exe', 'program'));
  for (const tarball of ['http://registry.npmjs.org/x.tgz', 'https://registry.npmjs.org.example.com/x', 'https://a:b@registry.npmjs.org/x', 'https://registry.npmjs.org:444/x', 'https://127.0.0.1/x']) {
    const get = shop(body, '3.0.0', undefined, tarball);
    await expect(offerOf('claude', false, get)).rejects.toThrow('not the maker');
    expect(get.asked).toHaveLength(1);
  }
  await expect(offerOf('claude', false, shop(body, '../../x'))).rejects.toThrow();
  await expect(offerOf('claude', false, shop(body, '3.0.0', 'sha1-abc'))).rejects.toThrow('not complete');
});

it('uses the newest whole copy, clears the older one, and can be taken away', async () => {
  const body = pack(entry('package/claude.exe', 'program'));
  const all = (version: string): Copies => new Copies(root, shop(body, version), async () => true);
  await all('3.9.0').load('claude', false, never, () => {});
  mkdirSync(join(root, 'claude', '9.0.0')); writeFileSync(join(root, 'claude', '9.0.0', 'claude.exe'), 'half');
  expect(all('1.0.0').find('claude')).toBe(join(root, 'claude', '3.9.0', 'claude.exe'));
  await all('3.10.0').load('claude', false, never, () => {});
  expect(here()).toEqual(['3.10.0']);
  all('1.0.0').clean('claude', null);
  expect(all('1.0.0').find('claude')).toBeNull();
});

it('walks through everything but links, and says what is somebody else’s', async () => {
  const put = (path: string): string => { const file = join(root, path); mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, ''); return file; };
  const good = put('Tools/بسته (1)/AGY.EXE'), aside = put('me/.bun/install/cache/x/codex.exe'), script = put('old/npm/node_modules/@anthropic-ai/claude-code/cli.js');
  put('$Recycle.Bin/claude.exe'); put('other/cli.js');
  symlinkSync(join(root, 'Tools'), join(root, 'link'), 'junction');
  const found: [Tool, string][] = [];
  expect(await walk([root], (tool, path) => found.push([tool, path]), never)).toBe(true);
  expect(found.sort()).toEqual([['antigravity', good], ['claude', script], ['codex', aside]]);
  expect([good, aside, script].map((path) => isAside(path.slice(root.length)))).toEqual([false, true, false]);
  expect(await walk([root], () => {}, never, -1)).toBe(false);
});

it('takes a proxy the user writes, without a name or password in it', () => {
  expect(['127.0.0.1:2081', ' http://localhost:8080/ ', 'socks5://127.0.0.1:2081', '[::1]:90'].map(proxyOf)).toEqual(['http://127.0.0.1:2081', 'http://localhost:8080', 'socks5://127.0.0.1:2081', 'http://[::1]:90']);
  expect(['127.0.0.1', 'me:secret@host:80', 'file:///c:/x', 'a b:80', 'x:99999', 'host:80/path'].map(proxyOf)).toEqual([null, null, null, null, null, null]);
  expect(wayFrom('claude', 'PROXY a:1', { HTTPS_PROXY: 'http://b:2' }, 'http://c:3')).toMatchObject({ through: 'field', proxy: 'http://c:3', env: { HTTPS_PROXY: 'http://c:3' } });
  expect(wayFrom('claude', '', {}, 'socks5://c:3').through).toBe('unfit');
  expect(wayFrom('antigravity', '', {}, 'socks5://c:3').through).toBe('field');
});
