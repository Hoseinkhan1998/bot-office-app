import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { EngineState } from '../src/shared/engine-types';
import { faultOf, headersToSend, holdOf, mayAsk, Refused, RELEASES, sameFile } from '../src/main/updates/rules';
import { isLater, measured, opened, publicOf, signed, type Update } from '../src/main/updates/update-file.mjs';
import { UPDATE_KEYS } from '../src/main/updates/update-keys.mjs';
import { checkUpdate } from '../scripts/check-update.mjs';

vi.mock('electron', () => ({ app: {}, Notification: {}, shell: {}, BrowserWindow: {}, dialog: {}, ipcMain: {} }));

mkdirSync('out', { recursive: true });
const folder = mkdtempSync(resolve('out', 'updates-test-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const pair = (): { secret: string; key: string } => { const secret = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }) as string; return { secret, key: publicOf(secret) }; };
const ours = pair(), theirs = pair();
const file = join(folder, 'Bot-Office-Setup-1.3.0.exe');
writeFileSync(file, randomBytes(100_000));
const update: Update = { version: '1.3.0', file: 'Bot-Office-Setup-1.3.0.exe', ...(await measured(file)), date: '2027-01-02', news: { en: ['Better.'], fa: ['بهتر.'] } };
const listed = { version: '1.3.0', files: [{ url: update.file, sha512: update.sha512, size: update.size }], path: update.file, sha512: update.sha512, releaseDate: 'x' };

describe('the signature of an update', () => {
  it('lets through what we signed, also with a second key', () => {
    expect(opened(signed(update, ours.secret), [ours.key])).toEqual(update);
    expect(opened(signed(update, ours.secret), [theirs.key, ours.key])).toEqual(update);
  });
  it('refuses another key, one changed letter, no key and no signature', () => {
    const text = signed(update, ours.secret);
    expect(() => opened(text, [theirs.key])).toThrow(/not signed/);
    expect(() => opened(text.replace('Better', 'better'), [ours.key])).toThrow(/not signed/);
    expect(() => opened(text.replace('1.3.0', '1.4.0'), [ours.key])).toThrow(/not signed/);
    expect(() => opened(text, [])).toThrow(/not signed/);
    expect(() => opened(JSON.stringify(update), [ours.key])).toThrow(/no signed/);
    expect(() => opened('<html>', [ours.key])).toThrow();
  });
  it('is not given for something incomplete or a file with a path', () => {
    for (const wrong of [{ file: '..\\Bot-Office-Setup-1.3.0.exe' }, { file: 'other-1.3.0.exe' }, { version: '1.4.0' }, { size: 0 }, { sha512: 'x' }, { news: { en: [] } }, { news: { en: ['a\nb'] } }, { news: { fa: ['ب'] } }]) {
      expect(() => signed({ ...update, ...wrong } as Update, ours.secret), JSON.stringify(wrong)).toThrow(/not complete/);
    }
  });
  it('goes along only with a latest.yml that names the same file', () => {
    expect(sameFile(listed, update)).toBe(true);
    const [one] = listed.files;
    for (const wrong of [{ version: '1.3.1' }, { files: [] }, { files: [one, one] }, { files: [{ ...one, url: 'https://evil.example/a.exe' }] }, { files: [{ ...one, sha512: 'x' }] }, { files: [{ ...one, size: 1 }] }, { files: [{ ...one, isAdminRightsRequired: true }] }, { path: 'b.exe' }, { sha512: 'x' }, { packages: { x64: {} } }]) {
      expect(sameFile({ ...listed, ...wrong }, update), JSON.stringify(wrong)).toBe(false);
    }
    expect(sameFile(null, update)).toBe(false);
  });
  it('is looked at once more before a release becomes the latest', async () => {
    const json = join(folder, 'update.json'), yml = join(folder, 'latest.yml');
    const text = `version: 1.3.0\nfiles:\n  - url: ${update.file}\n    sha512: ${update.sha512}\n    size: ${update.size}\npath: ${update.file}\nsha512: ${update.sha512}\nreleaseDate: '2027-01-02T10:00:00.000Z'\n`;
    writeFileSync(json, signed(update, ours.secret));
    writeFileSync(yml, text);
    await expect(checkUpdate('1.3.0', json, file, yml, [ours.key])).resolves.toEqual(update);
    await expect(checkUpdate('1.3.1', json, file, yml, [ours.key])).rejects.toThrow(/not for/);
    await expect(checkUpdate('1.3.0', json, file, yml, [theirs.key])).rejects.toThrow(/not signed/);
    writeFileSync(yml, `${text}packages: {}\n`);
    await expect(checkUpdate('1.3.0', json, file, yml, [ours.key])).rejects.toThrow(/latest\.yml/);
    writeFileSync(yml, text);
    writeFileSync(file, 'other');
    await expect(checkUpdate('1.3.0', json, file, yml, [ours.key])).rejects.toThrow(/not the one/);
  });
});

describe('what counts as newer', () => {
  it('knows numbers and betas, and never goes back', () => {
    for (const [one, other] of [['1.10.0', '1.9.9'], ['2.0.0', '1.9.9'], ['1.2.0', '1.2.0-beta.9'], ['1.2.0-beta.10', '1.2.0-beta.9'], ['1.2.1-beta.1', '1.2.0']] as const) {
      expect(isLater(one, other), `${one} ${other}`).toBe(true);
      expect(isLater(other, one), `${other} ${one}`).toBe(false);
    }
    expect(isLater('1.2.0', '1.2.0')).toBe(false);
    expect(() => isLater('latest', '1.2.0')).toThrow();
  });
});

describe('may it restart now', () => {
  const quiet = { works: [], queue: [], approvals: [], questions: [], proposals: [] };
  const asks = (answer: string | null) => ({ ...quiet, questions: [{ id: 'Q1', conversationId: 'C1', text: '?', options: [], answer }] });
  it('waits for work, questions, a running project and the sample', () => {
    expect(holdOf(quiet, [], false)).toBeNull();
    expect(holdOf({ ...quiet, works: [{}] as EngineState['works'] }, [], false)).toBe('work');
    expect(holdOf({ ...quiet, queue: [{}] as EngineState['queue'] }, [], false)).toBe('work');
    expect(holdOf({ ...quiet, approvals: [{}] as EngineState['approvals'] }, [], false)).toBe('question');
    expect(holdOf(asks(null), [], false)).toBe('question');
    expect(holdOf(asks('Teal'), [], false)).toBeNull();
    expect(holdOf({ ...quiet, proposals: [{ status: 'open' }] as EngineState['proposals'] }, [], false)).toBe('question');
    expect(holdOf({ ...quiet, proposals: [{ status: 'hired' }] as EngineState['proposals'] }, [], false)).toBeNull();
    for (const status of ['starting', 'running', 'stopping'] as const) expect(holdOf(quiet, [{ status }], false)).toBe('project');
    for (const status of ['stopped', 'ended'] as const) expect(holdOf(quiet, [{ status }], false)).toBeNull();
    expect(holdOf(quiet, [], true)).toBe('sample');
  });
});

describe('where the updater goes and what it says', () => {
  it('asks only our releases and the store of GitHub, over HTTPS', () => {
    for (const good of [`${RELEASES}latest/download/update.json`, `${RELEASES}download/v1.3.0/latest.yml?noCache=1`, 'https://release-assets.githubusercontent.com/a?b=c', 'https://objects.githubusercontent.com/a']) expect(mayAsk(good, false), good).toBe(true);
    for (const bad of ['http://github.com/Hoseinkhan1998/bot-office-app/releases/a', 'https://github.com/other/thing/releases/a', `${RELEASES}../../other/releases/a`, 'https://github.com.evil.example/', 'https://evilgithubusercontent.com/a', 'https://api.github.com/', `https://a@github.com/Hoseinkhan1998/bot-office-app/releases/`, 'https://a.githubusercontent.com:8443/', 'file:///C:/a', 'nothing']) expect(mayAsk(bad, true), bad).toBe(false);
  });
  it('asks this computer only in the check build', () => {
    expect(mayAsk('http://127.0.0.1:4000/a', true)).toBe(true);
    expect(mayAsk('http://127.0.0.1:4000/a', false)).toBe(false);
    for (const other of ['http://localhost:4000/a', 'http://127.0.0.1.evil.example/', 'http://192.168.0.2/']) expect(mayAsk(other, true), other).toBe(false);
  });
  it('sends no id of the installation and nothing else that was not asked for', () => {
    expect(headersToSend({ 'x-user-staging-id': 'a', Cookie: 'b', 'Accept-Language': 'fa', Range: 'bytes=0-1', Accept: '*/*', 'User-Agent': 'Windows NT' })).toEqual({ Range: 'bytes=0-1', Accept: '*/*', 'User-Agent': 'Bot-Office' });
  });
  it('has one plain reason for every fault', () => {
    expect(faultOf(new Refused('x'), true)).toBe('refused');
    expect(faultOf(Object.assign(new Error('sha512 checksum mismatch'), { code: 'ERR_CHECKSUM_MISMATCH' }), true)).toBe('refused');
    expect(faultOf(Object.assign(new Error('x'), { code: 'ENOSPC' }), true)).toBe('space');
    expect(faultOf(new Error('net::ERR_INTERNET_DISCONNECTED'), false)).toBe('offline');
    expect(faultOf(new Error('net::ERR_CONNECTION_RESET'), true)).toBe('stopped');
    expect(faultOf(new Error('HTTP 404'), false)).toBe('server');
  });
});

describe('the page and the updater', () => {
  it('takes only the known wishes', async () => {
    const { updateProblem } = await import('../src/main/updates');
    for (const when of ['free', 'close', null]) expect(updateProblem('install', [when])).toBeNull();
    for (const wrong of [[], ['now'], [{}], ['free', 'https://evil.example/']]) expect(updateProblem('install', wrong)).not.toBeNull();
    expect(updateProblem('load', ['https://evil.example/'])).not.toBeNull();
    expect(updateProblem('look', [])).toBeNull();
  });
});

describe('the key of the releases', () => {
  it('is an Ed25519 key wherever there is one', () => {
    for (const key of UPDATE_KEYS) expect(Buffer.from(key, 'base64').subarray(0, 12).toString('hex')).toBe('302a300506032b6570032100');
  });
  // release.yml sets this; an app without a key could never be updated
  it.runIf(process.env['BOT_OFFICE_RELEASE'] === '1')('is there in a release', () => { expect(UPDATE_KEYS.length).toBeGreaterThan(0); });
});
