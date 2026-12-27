// The door for the extension: who gets in, and what everybody else hears, which is nothing.
import { connect } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BROKEN, Link } from '../src/main/chrome/link';
import { EXTENSION_ID, fresh, half, meet, MOST_BEFORE, ORIGIN, PATH, promise, proof, type FromChrome } from '../src/shared/chrome-link';

const until = async (test: () => boolean): Promise<void> => { for (let i = 0; i < 10_000; i++) { if (test()) return; await new Promise((done) => setTimeout(done, 5)); } throw new Error('never'); };
const links: Link[] = [];
afterEach(() => { for (const one of links.splice(0)) one.close(); });

function office(secret: string | null = fresh()) {
  const box = { secret, joined: 0, left: 0, said: [] as FromChrome[], now: Date.now() };
  const link = new Link({ read: () => box.secret, write: (value) => { box.secret = value; } }, { changed: () => {}, language: () => 'en', joined: () => { box.joined++; }, left: () => { box.left++; }, says: (one) => box.said.push(one) }, [0], () => box.now);
  links.push(link);
  return { link, box };
}
/** Somebody at the door. Everything heard is kept. */
async function guest(link: Link, { origin = ORIGIN, path = PATH, host = '' } = {}) {
  const it = new WebSocket(`ws://127.0.0.1:${link.port}${path}`, { origin, ...(host && { headers: { host } }) });
  const heard: Record<string, unknown>[] = [];
  let state = '';
  it.on('message', (data: Buffer) => heard.push(JSON.parse(data.toString())));
  it.on('open', () => { state = 'open'; });
  it.on('error', () => {});
  it.on('close', () => { state = 'closed'; });
  await until(() => state !== '');
  return { it, heard, say: (message: unknown) => it.send(JSON.stringify(message)), state: () => state };
}
async function join(link: Link, secret: string, now = Date.now()) {
  const me = await guest(link);
  const hello = fresh();
  me.say({ hello, at: now, proof: await proof(secret, 'hello', hello, String(now)) });
  await until(() => me.heard.length === 1 || me.state() === 'closed');
  const [first] = me.heard;
  if (first) {
    expect(first['proof']).toBe(await proof(secret, 'app', hello, String(first['hello'])));
    me.say({ proof: await proof(secret, 'chrome', String(first['hello']), hello), version: '1', talk: 1 });
    await until(() => me.heard.length === 2 || me.state() === 'closed');
  }
  return { ...me, hello };
}

describe('the door for Chrome', () => {
  it('has the id that follows from the key', () => {
    const { key, externally_connectable: may } = JSON.parse(readFileSync('extension/manifest.json', 'utf8')) as { key: string; externally_connectable: unknown };
    const id = [...createHash('sha256').update(Buffer.from(key, 'base64')).digest().subarray(0, 16)].map((one) => String.fromCharCode(97 + (one >> 4), 97 + (one & 15))).join('');
    expect(id).toBe(EXTENSION_ID);
    // nobody else may connect; an empty list would mean the same, but Chrome shows it as an error
    expect(may).toEqual({ ids: [EXTENSION_ID] });
  });

  it('is not there at all before the user wants it', async () => {
    const { link } = office(null);
    await link.start();
    expect(link.port).toBeNull();
  });

  it('says not one letter to a page, another extension, another way or plain HTTP', async () => {
    const { link } = office();
    await link.start();
    for (const wrong of [{ origin: 'https://evil.example' }, { origin: 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }, { path: '/' }, { host: 'evil.example' }]) expect((await guest(link, wrong)).state(), JSON.stringify(wrong)).toBe('closed');
    for (const words of [`GET ${PATH} HTTP/1.1\r\nHost: 127.0.0.1:${link.port}\r\nOrigin: ${ORIGIN}\r\n\r\n`, 'GET / HTTP/1.1\r\n\r\n', 'POST / HTTP/1.1\r\nHost: a\r\nExpect: 100-continue\r\nContent-Length: 5\r\n\r\n', 'POST / HTTP/1.1\r\nHost: a\r\nExpect: x\r\n\r\n', 'CONNECT a:1 HTTP/1.1\r\nHost: a\r\n\r\n', 'nonsense\r\n\r\n', `GET ${PATH} HTTP/1.1\r\nHost: 127.0.0.1:${link.port}\r\nOrigin: https://evil.example\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${'A'.repeat(22)}==\r\n\r\n`]) {
      const heard = await new Promise<number>((done) => { let got = 0; const raw = connect(link.port!, '127.0.0.1', () => raw.write(words)); raw.on('data', (data) => { got += data.length; }); raw.on('error', () => {}); raw.on('close', () => done(got)); });
      expect(heard, words.slice(0, 40)).toBe(0);
    }
  });

  it('lets in who has the secret, and nobody with a wrong, old or heard one', async () => {
    const { link, box } = office();
    await link.start();
    const good = await join(link, box.secret!);
    expect(good.heard[1]).toEqual({ welcome: true });
    expect(box.joined).toBe(1);
    const wrong = await join(link, fresh());
    expect([wrong.heard, wrong.state()]).toEqual([[], 'closed']);
    const late = await join(link, box.secret!, Date.now() - 120_000);
    expect(late.heard).toEqual([]);
    // the same words once more, as somebody who listened would say them
    const again = await guest(link);
    const at = Date.now(), hello = fresh(), shown = await proof(box.secret!, 'hello', hello, String(at));
    again.say({ hello, at, proof: shown });
    await until(() => again.heard.length === 1);
    const echo = await guest(link);
    echo.say({ hello, at, proof: shown });
    await until(() => echo.state() === 'closed');
    expect(echo.heard).toEqual([]);
    // and its own proof given back is no proof
    again.say({ proof: again.heard[0]!['proof'] });
    await until(() => again.state() === 'closed');
    expect(box.joined).toBe(1);
    expect(link.connected).toBe(true);
  });

  it('refuses long and strange words, and shuts after too many wrong tries', async () => {
    const { link, box } = office();
    await link.start();
    for (const words of ['x'.repeat(MOST_BEFORE + 1), 'no json', '[]', '{"n":1,"fine":true}', '{"pair":"x"}', '{"proof":"x"}', 'null', '{"hello":1}', '{"hello":"a","at":"b"}', '{}']) {
      const me = await guest(link);
      me.it.send(words);
      await until(() => me.state() === 'closed');
      expect(me.heard, words.slice(0, 20)).toEqual([]);
    }
    expect((await guest(link)).state()).toBe('closed');
    box.now += 61_000;
    expect((await guest(link)).state()).toBe('open');
  });

  it('pairs only while the user waits for it, with the same number on both sides and a yes from both', async () => {
    const { link, box } = office(null);
    await link.invite(60_000);
    const me = await guest(link);
    const mine = await half();
    me.say({ pair: await promise(mine.open, mine.salt) });
    await until(() => me.heard.length === 1);
    me.say({ open: mine.open, salt: mine.salt });
    await until(() => link.number !== null);
    const theirs = me.heard[0] as { open: string; salt: string };
    const { secret, number } = await meet(mine, theirs, false);
    expect(number).toMatch(/^\d{6}$/);
    expect(link.number).toBe(number);
    link.answer(true);
    await until(() => me.heard.length === 2);
    expect(box.secret).toBeNull();
    expect(me.heard[1]!['yes']).toBe(await proof(secret, 'yes', 'app'));
    me.say({ yes: await proof(secret, 'yes', 'chrome') });
    await until(() => box.secret !== null);
    expect(box.secret).toBe(secret);
    await until(() => me.state() === 'closed');
    // the invitation is used up
    const next = await guest(link);
    next.say({ pair: 'x' });
    await until(() => next.state() === 'closed');
    expect((await join(link, secret)).heard).toHaveLength(2);
    link.forget();
    await until(() => link.port === null);
    expect(box.secret).toBeNull();
  });

  it('notices a half that is not what was promised', async () => {
    const { link, box } = office(null);
    await link.invite(60_000);
    const me = await guest(link);
    const [mine, other] = [await half(), await half()];
    me.say({ pair: await promise(mine.open, mine.salt) });
    await until(() => me.heard.length === 1);
    me.say({ open: other.open, salt: other.salt });
    await until(() => me.state() === 'closed');
    expect([link.number, box.secret]).toEqual([null, null]);
  });

  it('asks nothing twice when the line breaks, and drops answers nobody waits for', async () => {
    const { link, box } = office();
    await link.start();
    const me = await join(link, box.secret!);
    const click = link.ask({ do: 'order', tab: 'a', method: 'Input.dispatchMouseEvent', params: {} });
    await until(() => me.heard.length === 3);
    me.say({ n: 99, fine: 'wrong' });
    const failed = expect(click).rejects.toThrow(BROKEN);
    me.it.terminate();
    await failed;
    expect(box.left).toBe(1);
    const back = await join(link, box.secret!);
    await new Promise((done) => setTimeout(done, 50));
    expect(back.heard).toHaveLength(2);
    const fine = link.ask({ do: 'back', tab: 'a' });
    await until(() => back.heard.length === 3);
    back.say({ n: back.heard[2]!['n'], fine: true });
    back.say({ n: back.heard[2]!['n'], fine: false });
    expect(await fine).toBe(true);
  });
});
