// When the app looks for a newer version by itself, what the bar shows, and when Windows says a word.
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UpdateState } from '../src/shared/update-types';
import { Later, Rhythm } from '../src/main/updates/rhythm';
import { publicOf, signed } from '../src/main/updates/update-file.mjs';

const at = vi.hoisted(() => ({ folder: '', keys: [] as string[], notes: [] as { title: string; click: () => void }[], able: true }));
vi.mock('electron', () => ({
  app: { getPath: () => at.folder, getVersion: () => '1.10.0' }, shell: {}, BrowserWindow: {}, dialog: {}, ipcMain: {}, powerMonitor: {},
  Notification: class { static isSupported = () => at.able; click = (): void => {}; constructor(readonly of: { title: string }) {} on(_: string, go: () => void): void { this.click = go; } show(): void { at.notes.push({ title: this.of.title, click: this.click }); } },
}));
vi.mock('../src/main/updates/update-keys.mjs', () => ({ UPDATE_KEYS: at.keys }));

mkdirSync('out', { recursive: true });
const secret = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
at.keys.push(publicOf(secret));
at.folder = mkdtempSync(resolve('out', 'looks-test-'));
afterAll(() => rmSync(at.folder, { recursive: true, force: true }));
const { Updates } = await import('../src/main/updates/updater');
const { shoutOf } = await import('../src/main/updates');
type Any = InstanceType<typeof Updates>;

const MINUTE = 60_000, START = new Date(2027, 0, 20, 10).getTime();
const signedOf = (version: string): string => signed({ version, file: `Bot-Office-Setup-${version}.exe`, size: 5, sha512: Buffer.alloc(64, 1).toString('base64'), date: '2027-01-02', news: { en: ['Better.'], fa: ['بهتر.'] } }, secret);

describe('the times of looking', () => {
  it('begins some seconds after the start, then every half hour', () => {
    const one = new Rhythm(0);
    one.front(1000);
    expect([one.due(4000), one.due(5000)]).toEqual([false, true]);
    one.began(5000); one.ended(6000, true);
    expect([one.due(29 * MINUTE), one.due(6000 + 30 * MINUTE)]).toEqual([false, true]);
  });
  it('tries again after 1, 2, 5 and 10 minutes when it failed, then as usual', () => {
    const one = new Rhythm(0), gaps: number[] = [];
    let now = 5000;
    for (let i = 0; i < 6; i++) {
      one.began(now); one.ended(now, false);
      const from = now;
      while (!one.due(now)) now += 1000;
      gaps.push((now - from) / MINUTE);
    }
    expect(gaps).toEqual([1, 2, 5, 10, 30, 30]);
    one.began(now); one.ended(now, true);
    one.began(now += 30 * MINUTE); one.ended(now, false);
    expect([one.due(now + MINUTE - 1), one.due(now + MINUTE)]).toEqual([false, true]);
  });
  it('looks after sleep, at the front when the last look is old, and never twice in a minute', () => {
    const one = new Rhythm(0);
    one.began(5000); one.ended(5000, true);
    one.front(10 * MINUTE);
    expect(one.due(10 * MINUTE)).toBe(false);
    one.woke(10 * MINUTE);
    expect([one.due(10 * MINUTE), one.due(10 * MINUTE + 5000)]).toEqual([false, true]);
    one.began(11 * MINUTE); one.ended(11 * MINUTE, true);
    one.woke(11 * MINUTE + 1000);
    expect([one.due(11 * MINUTE + 30_000), one.due(12 * MINUTE)]).toEqual([false, true]);
    one.began(12 * MINUTE); one.ended(12 * MINUTE, true);
    one.front(43 * MINUTE);
    expect(one.due(43 * MINUTE)).toBe(true);
  });
  it('goes on when the clock was set back', () => {
    const one = new Rhythm(START);
    one.began(START); one.ended(START, true);
    expect(one.due(START - 86_400_000)).toBe(true);
  });
});

describe('"later"', () => {
  it('holds until the next morning, and for that version only', () => {
    const one = new Later(), late = new Date(2027, 0, 20, 23, 50).getTime();
    expect(one.holds('1.11.0', late)).toBe(false);
    one.say('1.11.0', late);
    expect([one.holds('1.11.0', late + 20 * MINUTE), one.holds('1.11.0', late + 6 * 60 * MINUTE), one.holds('1.12.0', late)]).toEqual([true, false, false]);
  });
});

describe('the app', () => {
  beforeEach(() => { vi.useFakeTimers({ now: START }); rmSync(join(at.folder, 'updates.json'), { force: true }); });
  afterEach(() => vi.useRealTimers());

  function made(wanted = (): boolean => true) {
    const asked: number[] = [], shouted: string[] = [], seen: UpdateState[] = [], net = { answer: async (): Promise<string> => signedOf('1.11.0') };
    const updates: Any = new Updates(true, wanted, () => null, () => null, (state) => seen.push(state), (version) => shouted.push(version));
    let version = '';
    const library = {
      netSession: { fetch: async () => { asked.push(Date.now()); const text = await net.answer(); version = (JSON.parse((JSON.parse(text) as { update: string }).update) as { version: string }).version; return { ok: true, text: async () => text }; } },
      setFeedURL: () => {}, downloadUpdate: () => new Promise(() => {}),
      checkForUpdates: async () => ({ isUpdateAvailable: true, updateInfo: { version, files: [{ url: `Bot-Office-Setup-${version}.exe`, sha512: Buffer.alloc(64, 1).toString('base64'), size: 5 }] } }),
    };
    (updates as unknown as { library: () => unknown }).library = () => library;
    return { updates, asked, shouted, seen, net };
  }
  const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

  it('finds a new version by itself, says it once, and stays as it is at the next looks', async () => {
    const { updates, asked, shouted, seen } = made();
    await pass(4000);
    expect(asked).toEqual([]);
    await pass(2000);
    expect(updates.state()).toMatchObject({ phase: 'found', later: false, offer: { version: '1.11.0' } });
    const before = seen.length;
    await pass(61 * MINUTE);
    expect(asked).toHaveLength(3);
    expect(seen).toHaveLength(before);
    expect(shouted).toEqual(['1.11.0']);
    // nor after the next start
    const again = made();
    await pass(6000);
    expect([again.updates.state().phase, again.shouted]).toEqual(['found', []]);
  });

  it('is quiet about a missing network, and tries again after a minute', async () => {
    const { updates, asked, net } = made(), { answer } = net;
    net.answer = async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); };
    await pass(6000);
    expect(updates.state()).toMatchObject({ phase: 'idle', fault: null });
    net.answer = answer;
    await pass(MINUTE + 1000);
    expect([asked.length, updates.state().phase]).toEqual([2, 'found']);
  });

  it('asks nobody while the switch is off, and soon after it is on', async () => {
    let on = false;
    const { updates, asked } = made(() => on);
    await pass(3 * 60 * MINUTE);
    expect(asked).toEqual([]);
    on = true;
    await pass(2000);
    expect(updates.state().phase).toBe('found');
  });

  it('never looks twice at once', async () => {
    const { updates, asked, net } = made(), { answer } = net;
    net.answer = async () => { await new Promise((done) => setTimeout(done, 10_000)); return answer(); };
    await pass(6000);
    void updates.look(); void updates.look();
    updates.woke();
    await pass(3000);
    expect(asked).toHaveLength(1);
  });

  it('later makes it small until the next day, a newer version or the next start', async () => {
    const { updates, net } = made();
    await pass(6000);
    updates.wait();
    await pass(2 * 60 * MINUTE);
    expect(updates.state()).toMatchObject({ later: true, phase: 'found' });
    net.answer = async () => signedOf('1.12.0');
    await pass(31 * MINUTE);
    expect(updates.state()).toMatchObject({ later: false, offer: { version: '1.12.0' } });
    updates.wait();
    await pass(19 * 60 * MINUTE);
    expect(updates.state().later).toBe(false);
    updates.wait();
    expect(readFileSync(join(at.folder, 'updates.json'), 'utf8')).not.toMatch(/later/);
    updates.back();
    expect(updates.state().later).toBe(false);
  });

  it('a press while it looks is not lost, and loads what the look brings', async () => {
    const { updates, net } = made();
    await pass(6000);
    net.answer = async () => { await new Promise((done) => setTimeout(done, 5000)); return signedOf('1.12.0'); };
    await pass(30 * MINUTE);
    void updates.load();
    await pass(0);
    expect(updates.state()).toMatchObject({ phase: 'loading', offer: { version: '1.11.0' } });
    await pass(6000);
    expect(updates.state()).toMatchObject({ phase: 'loading', offer: { version: '1.12.0' } });
  });
});

describe('the word of Windows', () => {
  const settings = { language: 'en', notifyDone: true, notifyNeeds: false };
  const window = (front: boolean) => ({ isFocused: () => front, isMinimized: () => true, restore: vi.fn(), show: vi.fn(), focus: vi.fn() });
  beforeEach(() => { at.notes = []; });
  it('comes when the window is not in front, and a press opens the window with the bar', () => {
    const office = window(false), back = vi.fn();
    shoutOf(() => settings, () => office as never, back)('1.11.0');
    expect(at.notes.map((one) => one.title)).toEqual(['Bot Office 1.11.0 is here']);
    at.notes[0]!.click();
    for (const done of [back, office.restore, office.show, office.focus]) expect(done).toHaveBeenCalledOnce();
  });
  it('does not come to somebody who sees the window, or wants no notifications', () => {
    shoutOf(() => settings, () => window(true) as never, () => {})('1.11.0');
    shoutOf(() => ({ ...settings, notifyDone: false }), () => window(false) as never, () => {})('1.11.0');
    shoutOf(() => undefined, () => window(false) as never, () => {})('1.11.0');
    expect(at.notes).toEqual([]);
  });
});
