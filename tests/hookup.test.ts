import { cleanEnv } from '../src/engine/process';
// Signing in, what is said about it, the way through a proxy, and the report.
import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Accounts } from '../src/engine/accounts';
import { agyStatus } from '../src/engine/adapters/antigravity';
import { updaterOf } from '../src/engine/adapters/common';
import { FakeAdapter } from '../src/engine/adapters/fake';
import { Program } from '../src/engine/adapters/program';
import type { Adapter } from '../src/engine/adapters/types';
import type { Outcome, Watch } from '../src/engine/login';
import { wayFrom } from '../src/engine/network';
import { cleaned, faultIn, updateFaultIn, withoutName } from '../src/engine/words';
import type { Hookup, Probe } from '../src/shared/engine-types';

const REFUSED = 'Error: could not verify saved credentials: Post "https://oauth2.googleapis.com/token": read tcp 127.0.0.1:56120->127.0.0.1:56112: wsarecv: An existing connection was forcibly closed by the remote host.';

it('shows the words of a tool without anything that belongs to an account', () => {
  const said = cleaned('Opening https://auth.example.com/x?code=abc&state=9f\nSigned in as someone.else@example.com\nuse device code ABCD-12345\ntoken: sk-ant-oat01-abcdefghijklmnop12345\nexpired eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0\n\u001b[31mlogin failed\u001b[0m');
  expect(said).toContain('login failed');
  expect(said).not.toMatch(/example|ABCD|sk-ant|eyJ|9f|\u001b/);
  expect(cleaned('a line\nPaste code here if prompted >')).toBe('a line');
  expect(cleaned('x '.repeat(900)).length).toBeLessThanOrEqual(300);
  const [here, there] = ['Sara N', 'Other'].map((name) => ['D:', 'Users', name].join('\\')) as [string, string];
  expect(withoutName(`${here}\\AppData and Sara N, ${there.replaceAll('\\', '/')}/x`, here, 'Sara N')).toBe('%USERPROFILE%\\AppData and %USERNAME%, %USERPROFILE%/x');
});
it('tells a network that is gone from an account that is gone', () => {
  expect(agyStatus(REFUSED, false)).toMatchObject({ state: 'unknown', fault: 'proxy' });
  expect(agyStatus('Not signed in.', false)).toMatchObject({ state: 'out' });
  expect(agyStatus('Error: could not verify saved credentials: oauth2: "invalid_grant" "Token has been expired or revoked."', false)).toMatchObject({ state: 'out' });
  expect(agyStatus('', true)).toMatchObject({ state: 'unknown', fault: 'time' });
  expect(['dial tcp: lookup x: no such host', 'x509: certificate signed by unknown authority', 'context deadline exceeded', 'proxyconnect tcp: refused', 'odd'].map(faultIn)).toEqual(['network', 'certificate', 'time', 'proxy', null]);
});
it('gives a tool the proxy of Windows, and leaves the own one of the user', () => {
  expect(wayFrom('codex', 'PROXY 127.0.0.1:2081; DIRECT', {})).toEqual({ through: 'windows', proxy: 'http://127.0.0.1:2081', env: { HTTPS_PROXY: 'http://127.0.0.1:2081', HTTP_PROXY: 'http://127.0.0.1:2081', NO_PROXY: 'localhost,127.0.0.1,::1' } });
  expect(wayFrom('codex', 'DIRECT', {})).toEqual({ through: null, proxy: null, env: {} });
  expect(wayFrom('codex', 'PROXY 127.0.0.1:2081', { https_proxy: 'http://own:1', no_proxy: 'corp,localhost' })).toEqual({ through: 'own', proxy: 'http://own:1', env: { NO_PROXY: 'corp,localhost,127.0.0.1,::1' } });
  expect(wayFrom('claude', 'SOCKS5 127.0.0.1:1080', {})).toMatchObject({ through: 'unfit', env: {} });
  expect(wayFrom('antigravity', 'SOCKS5 127.0.0.1:1080', {}).env['HTTPS_PROXY']).toBe('socks5://127.0.0.1:1080');
});
it('offers no update for the program of another app', () => {
  const own = { command: 'x update', byHand: false };
  expect([updaterOf('editor', 'codex', own), updaterOf('desktop', 'claude', own), updaterOf('maker', 'claude', own), updaterOf('winget', 'claude', own)?.command]).toEqual([null, null, own, 'winget upgrade --id Anthropic.ClaudeCode --exact']);
});

function office(change: Partial<Adapter>) {
  const kept = new Map<string, unknown>(), steps: (Hookup | null)[] = [];
  const store = { kept: <T>(key: string) => kept.get(key) as T | undefined, keep: (key: string, value: unknown) => void kept.set(key, value) };
  const adapter = Object.assign(new FakeAdapter(async () => {}), change);
  return { steps, kept, accounts: new Accounts({ fake: adapter }, store, (_provider, doing, probe) => { if (!probe) steps.push(doing); }) };
}
const probe = (some: Partial<Probe>): Probe => ({ provider: 'fake', installed: true, version: '1.0.0', signedIn: false, quota: [], problem: null, ...some });
/** A sign-in that waits until it is ended. */
const waits = (seen: Watch[]) => (watch: Watch): Promise<Outcome> => new Promise((done) => {
  seen.push(watch); watch.step(watch.own ? 'window' : 'waiting');
  watch.signal.addEventListener('abort', () => done({ step: 'cancelled', words: '', fault: null, code: null }));
});

it('keeps what was known when nobody could be asked', async () => {
  let now = probe({ signedIn: true });
  const { accounts } = office({ probe: async () => ({ ...now }) });
  await accounts.probe('fake');
  now = probe({ unchecked: { fault: 'network', words: '' } });
  expect((await accounts.probe('fake')).signedIn).toBe(true);
  now = probe({});
  expect((await accounts.probe('fake')).signedIn).toBe(false);
  now = probe({ unchecked: { fault: 'network', words: '' } });
  expect((await accounts.probe('fake')).signedIn).toBe(false);
});
it('never runs two sign-ins, and the own window takes the place of the hidden one', async () => {
  const seen: Watch[] = [];
  const { accounts, steps } = office({ connect: waits(seen) });
  const one = accounts.connect('fake'), two = accounts.connect('fake');
  expect(seen.length).toBe(1);
  const own = accounts.connect('fake', true);
  await Promise.all([one, two]);
  await new Promise((done) => setTimeout(done, 20));
  expect(seen.map((watch) => watch.own)).toEqual([false, true]);
  expect(seen[0]!.signal.aborted).toBe(true);
  void accounts.connect('fake');
  expect(seen.length).toBe(2);
  await accounts.cancel('fake');
  await own;
  expect(accounts.doings).toEqual({});
  expect(steps.at(-1)).toBeNull();
});
it('says why a sign-in failed, until somebody closes it', async () => {
  const { accounts } = office({ connect: async () => ({ step: 'failed', words: 'no', fault: 'network', code: 1 }) });
  await accounts.connect('fake');
  expect(accounts.doings.fake).toEqual({ what: 'login', step: 'failed', words: 'no', fault: 'network' });
  await accounts.cancel('fake');
  expect(accounts.doings).toEqual({});
  const thrown = office({ connect: async () => { throw new Error('ENOTFOUND'); } });
  await thrown.accounts.connect('fake');
  expect(thrown.accounts.doings.fake).toMatchObject({ step: 'failed', fault: 'network' });
});
it('ends a sign-in with the app', async () => {
  const seen: Watch[] = [];
  const { accounts } = office({ connect: waits(seen) });
  void accounts.connect('fake');
  await accounts.close();
  expect(seen[0]!.signal.aborted).toBe(true);
});
it('reports what was found, and nothing personal', async () => {
  const program = new Program('antigravity', () => null, async () => false, async () => ({ env: { LOCALAPPDATA: join(homedir(), 'nowhere') }, home: join(homedir(), 'nowhere'), path: [], arm: false }));
  const { accounts } = office({
    program, probe: async () => probe({ unchecked: { fault: 'proxy', words: '' }, problem: `${REFUSED} for some.one@example.com token=abcdef0123456789abcdef` }),
    connect: async () => ({ step: 'failed', words: 'Visit https://auth.example.com/?code=1 as some.one@example.com', fault: null, code: 1 }),
  });
  await accounts.connect('fake');
  const before = process.env['HTTPS_PROXY'];
  process.env['HTTPS_PROXY'] = 'http://sara:secret@proxy.corp.example:8080';
  const report = await accounts.report('1.3.1');
  if (before === undefined) delete process.env['HTTPS_PROXY']; else process.env['HTTPS_PROXY'] = before;
  expect(report).toContain('Bot Office 1.3.1');
  expect(report).toContain('looked: [maker] %USERPROFILE%\\nowhere\\agy\\bin\\agy.exe: nothing');
  expect(report).toContain('could not be checked (proxy)');
  expect(report).toContain('last login: failed, exit code 1');
  expect(report).toContain('proxy: yes, from a variable, http, on another computer');
  expect(report).not.toMatch(/@example|https?:\/\/|abcdef0123|sara|secret|corp/);
  expect(report.toLowerCase()).not.toContain(`users\\${userInfo().username.toLowerCase()}`);
});

it('gives a tool no session of another one, but the place of its settings', () => {
  const names = ['CODEX_HOME', 'CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_SESSION_ID', 'ANTHROPIC_API_KEY', 'CODEX_THREAD_ID'];
  const before = names.map((name) => process.env[name]);
  for (const name of names) process.env[name] = 'x';
  try { expect(names.filter((name) => name in cleanEnv())).toEqual(['CODEX_HOME', 'CLAUDE_CONFIG_DIR']); } finally { names.forEach((name, i) => { if (before[i] === undefined) delete process.env[name]; else process.env[name] = before[i]; }); }
});

it('names the command that fits how the tool came here, for every tool', () => {
  const own = { command: 'x update', byHand: false }, of = (tool: 'antigravity' | 'codex' | 'claude', ...kinds: Parameters<typeof updaterOf>[0][]) => kinds.map((kind) => updaterOf(kind, tool, own)?.command ?? null);
  expect(of('antigravity', 'winget', 'scoop', 'maker', 'path', 'copy', null)).toEqual(['winget upgrade --id Google.AntigravityCLI --exact', 'scoop update agy', 'x update', 'x update', '', null]);
  expect(of('codex', 'winget', 'scoop', 'pnpm', 'volta', 'bun', 'npm', 'editor')).toEqual([expect.stringMatching(/^winget upgrade --id OpenAI\.\S+ --exact$/), 'scoop update codex', 'pnpm add -g @openai/codex@latest', 'volta install @openai/codex@latest', 'bun add -g @openai/codex@latest', 'x update', null]);
  expect(of('claude', 'winget', 'scoop', 'desktop')).toEqual(['winget upgrade --id Anthropic.ClaudeCode --exact', 'scoop update claude-code', null]);
  // only what the tool does by itself is started from here
  for (const kind of ['winget', 'scoop', 'pnpm', 'volta', 'bun'] as const) expect(updaterOf(kind, 'codex', own)?.byHand).toBe(true);
});

it('knows why an update did not work', () => {
  expect(['write a.exe: There is not enough space on the disk.', 'The process cannot access the file because it is being used by another process.', 'open agy.exe: Access is denied.', 'npm error EACCES', 'dial tcp: no such host', 'EPERM: file is in use', 'odd'].map(updateFaultIn))
    .toEqual(['space', 'inuse', 'rights', 'rights', 'network', 'inuse', null]);
});

it('an update shows its steps, says why it failed and looks again', async () => {
  let asked = 0;
  const { accounts, steps } = office({ probe: async () => { asked++; return probe({}); } });
  await accounts.update('fake', async () => {});
  expect(steps.map((one) => one?.step ?? null)).toEqual(['updating', 'checking', null]);
  expect(asked).toBe(1);
  await accounts.update('fake', async () => { throw new Error('open agy.exe: Access is denied.'); });
  expect(steps.at(-1)).toMatchObject({ what: 'update', step: 'failed', fault: 'rights' });
  expect(asked).toBe(2);
  // the app closes while it runs, and does not wait for it
  const never = accounts.update('fake', () => new Promise(() => {}));
  await new Promise((done) => setTimeout(done, 10));
  await accounts.close();
  await never;
});
