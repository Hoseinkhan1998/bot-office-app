// The parts of the browser that need no window: addresses, cards, what is run and what is served.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { addressOf, isLocal, isNear, otherSite, serverAddress } from '../src/shared/address';
import { itemFiles, itemText, seen } from '../src/shared/page-item';
import { BROWSER_METHODS } from '../src/shared/ipc';

vi.mock('electron', () => ({ app: {}, dialog: {}, session: {}, shell: {}, ipcMain: {}, WebContentsView: class {} }));
const { BROWSER_INPUTS, browserProblem } = await import('../src/main/browser/index');
const { fileName } = await import('../src/main/browser/browser');
const { agentOf, headersFor } = await import('../src/main/browser/guard');
const { foundOf } = await import('../src/main/browser/pick');
const { Runner } = await import('../src/main/browser/runner');
const { runEnv, scriptsOf } = await import('../src/engine/scripts');
const { fileFor, serveFolder } = await import('../src/engine/static');

mkdirSync(resolve('out'), { recursive: true });
const root = mkdtempSync(resolve('out', 'browser-test-'));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
const folder = (name: string, files: Record<string, string> = {}): string => {
  const at = join(root, name);
  mkdirSync(at, { recursive: true });
  for (const [file, text] of Object.entries(files)) { mkdirSync(join(at, file, '..'), { recursive: true }); writeFileSync(join(at, file), text); }
  return at;
};

describe('links and numbers', () => {
  it('know what belongs to this computer and the network around it', () => {
    const near = ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.9.9', '192.168.1.1', '169.254.169.254', '100.64.0.1', '100.127.1.1', '0.0.0.0', '::1', '::', '[::1]', 'fc00::1', 'fd12:3::1', 'fe80::1%eth0', 'febf::1', '::ffff:192.168.1.1', '::ffff:c0a8:101', '64:ff9b::a00:1'];
    expect(near.filter((one) => !isNear(one))).toEqual([]);
    expect(['8.8.8.8', '172.15.0.1', '172.32.0.1', '100.63.0.1', '100.128.0.1', '192.169.0.1', '2606:4700::1111', '::ffff:8.8.8.8', 'example.com', 'fc.example.com'].filter(isNear)).toEqual([]);
  });
  it('say when their words name another site than they lead to', () => {
    for (const [words, to, named] of [
      ['github.com', 'https://evil.example/', 'github.com'], ['https://github.com/a/b', 'https://github.com.evil.example/a/b', 'github.com'], ['Sign in at www.bank.com now', 'https://x.io', 'bank.com'], ['github.com', 'https://github.com@evil.example/', 'github.com'],
      ['docs.github.com', 'https://github.com/', 'docs.github.com'], ['localhost:3000', 'https://x.io', 'localhost'], ['аpple.com', 'https://apple.com', 'xn--pple-43d.com'],
    ] as const) expect([words, otherSite(words, to)]).toEqual([words, named]);
    for (const [words, to] of [['github.com', 'https://github.com/a'], ['www.github.com', 'https://github.com'], ['github.com', 'https://docs.github.com/x'], ['the docs', 'https://x.io'], ['README.md', 'https://github.com/a'], ['three.js', 'https://threejs.org'], ['version 1.2.3', 'https://x.io'], ['node 22.12', 'https://nodejs.org'], ['x', 'nonsense']] as const) expect([words, otherSite(words, to)]).toEqual([words, null]);
  });
});

describe('the address bar', () => {
  it.each([
    ['3000', 'http://localhost:3000/'], [':3000/a?b=1', 'http://localhost:3000/a?b=1'], ['۳۰۰۰', 'http://localhost:3000/'], ['localhost:3000', 'http://localhost:3000/'], [' LOCALHOST:5173/x ', 'http://localhost:5173/x'], ['localhost', 'http://localhost/'],
    ['127.0.0.1:8080', 'http://127.0.0.1:8080/'], ['[::1]:3000', 'http://[::1]:3000/'], ['192.168.1.4:3000', 'http://192.168.1.4:3000/'], ['example.com', 'https://example.com/'], ['example.com:8443/a', 'https://example.com:8443/a'], ['http://example.com', 'http://example.com/'], ['HTTPS://Example.com', 'https://example.com/'],
  ])('%s opens %s', (typed, address) => { expect(addressOf(typed)).toBe(address); });
  it.each([
    '', '  ', 'javascript:alert(1)', 'JavaScript:alert(1)', 'java\nscript:alert(1)', 'file:///C:/x', 'C:\\x', 'C:/x', '//host/share', '\\\\host\\share', 'app://office/index.html', 'data:text/html,x', 'ms-settings:display', 'mailto:a@b.c', 'view-source:https://a.b', 'about:blank', 'blob:https://a.b/x',
    'hello world', 'hello', '99999', 'https://user:pass@example.com', 'https://', 'ftp://a.b',
  ])('refuses %s', (typed) => { expect(addressOf(typed)).toBeNull(); });
  it('knows this computer', () => {
    expect(['localhost', 'app.localhost', '127.0.0.1', '127.0.0.2', '[::1]'].every(isLocal)).toBe(true);
    expect(['localhost.example.com', '10.0.0.1', '127.0.0.1.example.com', 'mylocalhost'].some(isLocal)).toBe(false);
  });
  it.each([
    ['  ➜  Local:   http://localhost:5173/\n  ➜  Network: http://192.168.1.4:5173/', 'http://localhost:5173/'], ['Listening on http://0.0.0.0:8000', 'http://localhost:8000/'], ['Open http://localhost:8000.', 'http://localhost:8000/'], ['Server listening on port 3000', 'http://localhost:3000/'], ['listening at http://[::]:4000/', 'http://localhost:4000/'], ['running on 4321\n', 'http://localhost:4321/'],
  ])('finds the server in %j', (output, address) => { expect(serverAddress(output)).toBe(address); });
  it.each(['see http://evil.example:3000', 'done in 1234 ms', 'version 22.17.0', 'http://localhost.evil.example:3000/'])('finds none in %j', (output) => { expect(serverAddress(output)).toBeNull(); });
});

describe('the card of an element', () => {
  const item = { kind: 'element', page: 'http://localhost:3000/', selector: '#buy', text: 'Buy', width: 10, height: 20, picture: 'abc' } as const;
  it('sends exactly what it shows', () => {
    expect(itemText(item)).toBe('Page: http://localhost:3000/\nElement: #buy\nSize: 10 × 20\nText: Buy');
    expect(itemFiles(item, 0)).toEqual([{ name: 'element-1.txt', mime: 'text/plain', data: itemText(item), page: true }, { name: 'element-1.jpg', mime: 'image/jpeg', data: 'abc', page: true }]);
    expect(itemFiles({ ...item, picture: null }, 0)).toHaveLength(1);
    expect(itemFiles({ kind: 'errors', page: 'p', errors: [{ text: 'a', from: 'b' }] }, 1)[0]!.data).toBe('Page: p\n- a (b)');
  });
  it('drops letters nobody sees, and keeps Persian', () => {
    expect(seen('Buy\u200b \u{e0041}\u{e0042}now\u202e\ufeff\n\n  x', 50)).toBe('Buy now\nx');
    expect(seen('می\u200cخواهم', 50)).toBe('می\u200cخواهم');
    expect(seen('x'.repeat(20), 10)).toBe(`${'x'.repeat(10)}…`);
  });
  it('trusts nothing the process of the page answers', () => {
    const rect = { x: 1, y: 2, width: 3, height: 4 };
    expect(foundOf({ rect, selector: 'a', text: 'b' })).toEqual({ rect, selector: 'a', text: 'b' });
    for (const wrong of [null, 'x', {}, { rect, selector: 1, text: 'b' }, { rect: { ...rect, x: 'a' }, selector: 'a', text: 'b' }, { rect: { ...rect, width: Infinity }, selector: 'a', text: 'b' }]) expect(foundOf(wrong)).toBeNull();
    expect(foundOf({ rect, selector: 'a'.repeat(9999), text: 'b'.repeat(9999) })!.text.length).toBeLessThan(700);
  });
});

describe('what the window may ask of the browser', () => {
  it('has a rule for every call', () => { expect(Object.keys(BROWSER_INPUTS).sort()).toEqual([...BROWSER_METHODS].sort()); });
  it('looks at every value', () => {
    expect(browserProblem('place', [null])).toBeNull();
    expect(browserProblem('place', [{ x: 0, y: 0, width: 5, height: 5 }])).toBeNull();
    expect(browserProblem('run', ['P1', null, ''])).toBeNull();
    expect(browserProblem('place', [{ x: -1, y: 0, width: 5, height: 5 }])).not.toBeNull();
    expect(browserProblem('go', [null])).not.toBeNull();
    expect(browserProblem('go', [])).not.toBeNull();
    expect(browserProblem('run', [null, null, ''])).not.toBeNull();
    expect(browserProblem('answerDownload', ['D1', 'open'])).not.toBeNull();
  });
});

describe('names of downloads', () => {
  it.each([['a.txt', 'a.txt'], ['..\\..\\a.txt', 'a.txt'], ['../../a.txt', 'a.txt'], ['CON.txt', '_CON.txt'], ['a.exe. .', 'a.exe'], ['photo\u202egpj.exe', 'photogpj.exe'], ['..', 'download'], ['', 'download'], ['a:b.txt', 'b.txt'], ['a<b.txt', 'a_b.txt'], ['گزارش.pdf', 'گزارش.pdf']])('%j becomes %j', (given, name) => { expect(fileName(given)).toBe(name); });
});

describe('the scripts of a project', () => {
  it('shows all that will run', () => {
    const at = folder('scripts', { 'package.json': JSON.stringify({ scripts: { predev: 'a || b', dev: 'c', postdev: 'd', build: 'e', prepare: 'f', empty: ' ', bad: 3 } }) });
    expect(scriptsOf(at)).toEqual([{ name: 'dev', command: '(a || b) && (c) && (d)' }, { name: 'build', command: 'e' }, { name: 'prepare', command: 'f' }]);
  });
  it('copes with odd files', () => {
    for (const [i, text] of ['', '{', 'null', '[]', '{"scripts":null}', '{"scripts":"x"}'].entries()) expect(scriptsOf(folder(`odd${i}`, { 'package.json': text })).filter((one) => one.command.length > 1)).toEqual([]);
    expect(scriptsOf(folder('none'))).toEqual([]);
  });
  it('hands over no key of the office or its tools', () => {
    vi.stubEnv('CLAUDE_X', '1'); vi.stubEnv('ANTHROPIC_API_KEY', '1'); vi.stubEnv('BOT_OFFICE_TOKEN', '1'); vi.stubEnv('ELECTRON_RUN_AS_NODE', '1');
    const env = runEnv(root, 'dev');
    vi.unstubAllEnvs();
    expect(Object.keys(env).filter((key) => /claude|anthropic|bot_office|electron/i.test(key))).toEqual([]);
    expect(env['PATH']!.startsWith(join(root, 'node_modules', '.bin'))).toBe(true);
    expect(Object.keys(env).filter((key) => /^path$/i.test(key))).toHaveLength(1);
  });
  it('starts nothing when the command is another one by now', async () => {
    const at = folder('changed', { 'package.json': JSON.stringify({ scripts: { dev: 'echo new' } }) });
    const runner = new Runner(() => {}, () => {}, () => {});
    await expect(runner.start('P1', at, 'dev', 'echo old')).rejects.toMatchObject({ code: 'script-changed' });
    await expect(runner.start('P1', at, 'gone', 'x')).rejects.toMatchObject({ code: 'script-gone' });
    await expect(runner.start('P1', at, null, '')).rejects.toMatchObject({ code: 'script-gone' });
    expect(runner.runs).toEqual([]);
  });
  it('tells how a script ended', async () => {
    const at = folder('ends', { 'package.json': JSON.stringify({ scripts: { dev: 'echo hello && exit 3' } }) });
    const runner = new Runner(() => {}, () => {}, () => {});
    await runner.start('P1', at, 'dev', 'echo hello && exit 3');
    await vi.waitFor(() => { expect(runner.runs[0]).toMatchObject({ status: 'ended', code: 3, address: null }); }, 10_000);
    expect(runner.output['P1']).toContain('hello');
  }, 120_000);
});

describe('the pages of a folder', () => {
  const at = folder('site', { 'index.html': '<h1>x</h1>', 'a b.css': 'a{}', 'sub/index.html': 'sub', '.env': 'KEY=1', '.git/config': 'x', 'sub/.hidden/a.txt': 'x' });
  folder('outside', { 'secret.txt': 'x' });
  symlinkSync(join(root, 'outside'), join(at, 'way-out'), 'junction');
  symlinkSync(join(at, '.git'), join(at, 'shown'), 'junction');
  it.each(['/', '/index.html', '/a%20b.css', '/sub/', '/sub', '/index.html?x=1'])('serves %s', (path) => { expect(fileFor(at, path)).not.toBeNull(); });
  it.each(['/.env', '/%2eenv', '/.git/config', '/sub/.hidden/a.txt', '/way-out/secret.txt', '/shown/config', '/../outside/secret.txt', '/..%2foutside/secret.txt', '/..%5Coutside%5Csecret.txt', '/index.html::$DATA', '/C:/Windows/win.ini', '/.env.', '/index.html.', '/%00', '/%zz', '/nothing', '/ENV~1'])('keeps %s to itself', (path) => { expect(fileFor(at, path)).toBeNull(); });
  it('answers only this computer by its own name', async () => {
    const { address, close } = await serveFolder(at);
    const status = (host: string, method = 'GET'): Promise<number> => new Promise((done, fail) => { request(address, { method, headers: { host } }, (response) => { response.resume(); done(response.statusCode!); }).on('error', fail).end(); });
    const { host } = new URL(address);
    expect([await status(host), await status('evil.example'), await status(host, 'POST')]).toEqual([200, 403, 405]);
    await close();
  });

  it('runs one script of each project beside the other', async () => {
    const at = folder('ends', { 'package.json': JSON.stringify({ scripts: { dev: 'echo hello && exit 3' } }) });
    const runner = new Runner(() => {}, () => {}, () => {});
    const wait = 'node -e "setTimeout(() => {}, 60000)"';
    writeFileSync(join(at, 'package.json'), JSON.stringify({ scripts: { dev: wait } }));
    await runner.start('P1', at, 'dev', wait);
    await runner.start('P2', at, 'dev', wait);
    await expect(runner.start('P1', at, 'dev', wait)).rejects.toMatchObject({ code: 'run-busy' });
    await runner.stop('P1');
    expect(runner.runs.map((one) => [one.projectId, one.status])).toEqual([['P1', 'stopped'], ['P2', 'running']]);
    await runner.stopAll();
    expect(runner.runs.map((one) => one.status)).toEqual(['stopped', 'stopped']);
  });
});

describe('what the browser is called', () => {
  const real = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) bot-office/1.12.0 Chrome/146.0.0.0 Electron/45.8.2 Safari/537.36';
  const plain = real.replace(' bot-office/1.12.0', '').replace(' Electron/45.8.2', ''), whole = real.replace(' bot-office/1.12.0', '');
  it('is plain everywhere, and true at the sign-in page of Google alone', () => {
    expect(agentOf(real)).toBe(plain);
    for (const url of ['https://accounts.google.com/signin', 'https://accounts.google.com:443/o/oauth2?x=1']) expect(headersFor(url, { Accept: '*/*', 'User-Agent': plain }, real), url).toEqual({ Accept: '*/*', 'User-Agent': whole });
    for (const url of ['http://accounts.google.com/', 'https://accounts.google.com:8443/', 'https://accounts.google.com.evil.example/', 'https://x.accounts.google.com/', 'https://google.com/', 'https://evil.example/?https://accounts.google.com/', 'https://accounts.google.com@evil.example/', 'wss://accounts.google.com/', 'nothing']) {
      expect(headersFor(url, { 'User-Agent': plain }, real), url).toBeNull();
      // led there from the sign-in page
      expect(headersFor(url, { 'user-agent': whole }, real), url).toEqual({ 'user-agent': plain });
    }
    expect(headersFor('https://accounts.google.com/', {}, real)).toBeNull();
    expect(headersFor('https://accounts.google.com/', { 'User-Agent': 'a phone' }, real)).toBeNull();
  });
});
