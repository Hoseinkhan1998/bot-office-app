// The small window of the extension: whether the office is there, who works where and who waits for the user, and the way to
// end it all. It speaks English whatever the office speaks; names and titles keep their own direction.
import type { Press, Shown } from './background';

const STATES: Record<Shown['state'], string> = { off: 'Not connected', looking: 'Looking for the office…', nobody: 'Not connected', number: 'Connecting', said: 'Connecting', on: 'Connected' };
const DOING: Record<string, string> = { opens: 'Opens a page', looks: 'Looks at the page', reads: 'Reads', clicks: 'Clicks', types: 'Types', scrolls: 'Scrolls', waits: 'Waits for the page', thinks: 'Thinks', asks: 'Waits for your answer in Bot Office' };
/** Waits for the user: the first in the list. */
const calls = (state: string): boolean => state === 'taken' || state === 'asks';

const all = document.getElementById('all')!;
document.documentElement.classList.toggle('page', location.search === '?page');
let port: chrome.runtime.Port;
const press = (what: Press) => (): void => port.postMessage(what);
let asked = false;
/** What is drawn now, without what somebody does just then. */
let drawn = '';

/** Titles come from websites, so everything is set as text and nothing as HTML. */
function make(tag: string, name: string, ...inside: (string | Node)[]): HTMLElement { const one = document.createElement(tag); if (name) one.className = name; one.append(...inside); return one; }
const button = (name: string, words: string, what: () => void, icon?: Node): HTMLButtonElement => { const one = make('button', name, ...(icon ? [icon] : []), words) as HTMLButtonElement; one.type = 'button'; one.onclick = what; return one; };
const face = (size: number): HTMLImageElement => Object.assign(document.createElement('img'), { src: 'icons/128.png', width: size, height: size, alt: '' });
const own = (tag: string, name: string, words: string): HTMLElement => { const one = make(tag, name, words); one.dir = 'auto'; one.title = words; return one; };
/** A page that goes into the office. */
function handing(): SVGElement {
  const space = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(space, 'svg'), path = document.createElementNS(space, 'path');
  icon.setAttribute('viewBox', '0 0 20 20');
  icon.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', 'M10 3v8.500m0 0L6.500 8M10 11.500 13.500 8M3.500 12v3A1.500 1.500 0 0 0 5 16.500h10a1.500 1.500 0 0 0 1.500-1.500v-3');
  icon.append(path);
  return icon;
}
/** The quiet middle when there is nobody to show. */
const middle = (title: string, ...words: string[]): HTMLElement => make('section', 'quiet', face(72), make('h2', '', title), ...words.map((one) => make('p', 'soft', one)));
const siteOf = (url: string): string => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

function person(tab: Shown['tabs'][number]): HTMLElement {
  const wanted = calls(tab.state);
  const site = siteOf(tab.url);
  const words = wanted ? (tab.state === 'asks' ? 'Needs you on this page' : 'This page is with you') : tab.state === 'paused' ? 'Paused' : DOING[tab.doing] ?? 'Begins';
  const doing = make('span', 'doing', words);
  doing.dataset['tab'] = tab.tab;
  const about = make('div', 'about', own('b', '', tab.name), own('span', 'site', site || tab.title || 'A new tab'), make('p', '', make('i', 'dot'), doing));
  const done = press({ hold: 'give', tab: tab.tab });
  const one = make('li', wanted ? 'calls' : tab.state === 'paused' ? 'paused' : 'works', make('div', 'line', about, ...(wanted ? [] : [tab.state === 'paused' ? button('small', 'Done, go on', done) : button('small', 'Pause', press({ hold: 'pause', tab: tab.tab }))])));
  if (wanted) one.append(button('main', 'Done, go on', done));
  return one;
}

function draw(now: Shown): void {
  // what they do changes every moment; nothing else moves for it, and the dot goes on as it was
  const same = JSON.stringify([{ ...now, tabs: now.tabs.map(({ doing: _doing, ...one }) => one) }, asked]);
  if (same === drawn) {
    for (const one of all.querySelectorAll<HTMLElement>('.works .doing')) { const tab = now.tabs.find((it) => it.tab === one.dataset['tab']); if (tab) one.textContent = DOING[tab.doing] ?? 'Begins'; }
    return;
  }
  drawn = same;
  const sign = make('p', 'state', make('i', 'dot'), STATES[now.state]);
  sign.dataset['on'] = String(now.state === 'on');
  sign.setAttribute('role', 'status');
  const body: Node[] = [], foot: Node[] = [];
  const working = now.state === 'on' && now.tabs.length > 0;
  if (now.state === 'number') {
    const digits = make('p', 'number', make('span', '', now.number.slice(0, 3)), make('span', '', now.number.slice(3)));
    body.push(make('section', 'quiet', make('h2', '', 'Does Bot Office show the same number?'), digits));
    foot.push(make('div', 'row', button('main', 'Yes, the same', press('same')), button('', 'No', press('other'))));
  } else if (now.state === 'said') body.push(middle('Almost there', 'Now say yes in Bot Office too.'));
  else if (now.state === 'on') {
    if (now.note === 'old') body.push(make('p', 'warn', 'This extension and the app are not of the same version. Press the round arrow on the card “Bot Office” in chrome://extensions.'));
    if (working) body.push(make('ul', '', ...[...now.tabs].sort((a, b) => Number(calls(b.state)) - Number(calls(a.state))).map(person)));
    else body.push(middle('All quiet here', 'When someone from your office works in this Chrome, you see it here.'));
    const note = { typed: 'You typed something in this tab. It is loaded once more, and what you typed would be lost.', given: 'It waits in the message box of Bot Office. Write there what should be done with it.', no: 'This tab cannot be handed over: only ordinary public websites, and none that already belongs to the office.' }[now.note as 'typed' | 'given' | 'no'] ?? 'Whoever you write to works in this page.';
    const say = make('p', now.note === 'typed' ? 'warn' : 'soft under', note);
    if (now.note && now.note !== 'old') say.setAttribute('role', 'status');
    foot.push(now.note === 'typed' ? button('main', 'Give it anyway', press('give-sure')) : button(working ? '' : 'main', 'Give this tab to Bot Office', press('give'), handing()), say);
    if (working) foot.push(button('stop', 'Stop everything', press('stop')));
  } else if (now.paired) body.push(middle('Bot Office is not open', 'Nothing happens here until it is. Then it connects by itself.'));
  else {
    body.push(middle('Your office in this Chrome', 'The employees of your Bot Office can work here in tabs of their own, while you watch.', now.state === 'nobody' ? 'The office does not wait for Chrome now. In Bot Office open Settings, Chrome, and press “Begin”.' : 'Open Bot Office on this computer, go to Settings, Chrome, and press “Begin”. Then come back here.'));
    const go = button('main', now.state === 'looking' ? 'Looking for the office…' : 'Connect', press('pair'));
    go.disabled = now.state === 'looking';
    foot.push(go);
  }
  if (!now.paired) asked = false;
  else foot.push(asked ? make('div', 'end', make('span', '', 'Really? You would have to connect again.'), button('text', 'Disconnect', press('forget')), button('text', 'Keep', () => { asked = false; draw(now); }))
    : make('div', 'end', button('text', 'Disconnect', () => { asked = true; draw(now); })));
  // the keyboard and the place in a long list stay where they were
  const at = [...all.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement), scrolled = all.querySelector('.body')?.scrollTop ?? 0;
  const main = make('div', 'body', ...body);
  all.replaceChildren(make('header', '', face(36), make('div', '', make('h1', '', 'Bot Office'), sign)), main, make('footer', '', ...foot));
  main.scrollTop = scrolled;
  if (at >= 0) { const left = all.querySelectorAll('button'); left[Math.min(at, left.length - 1)]?.focus(); }
}
function open(): void {
  port = chrome.runtime.connect();
  port.onMessage.addListener(draw);
  // the other part sleeps when nothing happens, and is there again when it is called
  port.onDisconnect.addListener(() => setTimeout(open, 300));
}
open();
