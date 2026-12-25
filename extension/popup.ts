// The small window of the extension: whether the office is there, who works where, and one big button that ends it all.
import type { Press, Shown } from './background';

const EN = {
  states: { off: 'not connected', looking: 'looks for the office…', nobody: 'not connected', number: 'connecting', said: 'connecting', on: 'connected' },
  hello: 'The employees of your Bot Office can work here in tabs of their own.', first: 'Open Bot Office on this computer, go to Settings, Chrome, and press “Begin”. Then come back here.', connect: 'Connect', nobody: 'The office does not wait for Chrome now. In Bot Office open Settings, Chrome, and press “Begin”.',
  away: 'Bot Office is not open. Nothing happens here until it is.', same: 'Does Bot Office show the same number?', yes: 'Yes, the same', no: 'No', said: 'Now say yes in Bot Office too.',
  nobodyWorks: 'Nobody works in this Chrome now.', works: 'They work here:', stop: 'Stop everything', give: 'Give this tab to Bot Office', given: 'It waits in the message box of Bot Office. Write there what should be done with it.',
  typed: 'You typed something in this tab. It has to be loaded once more, and what you typed would be lost.', sure: 'Give it anyway', no_: 'This tab cannot be handed over: only ordinary public websites, and none that already belongs to the office.', old: 'This extension and the app are not of the same version. Press the round arrow on the card “Bot Office” in chrome://extensions.',
  end: 'Disconnect for good', ends: 'Really disconnect? You would have to connect again.', pause: 'Pause', back: 'Give back', on: 'Go on', yours: 'you have it', paused: 'paused', opens: 'opens…',
};
const FA: typeof EN = {
  states: { off: 'وصل نیست', looking: 'دنبال دفتر می‌گردد…', nobody: 'وصل نیست', number: 'در حال اتصال', said: 'در حال اتصال', on: 'وصل است' },
  hello: 'کارمندهای Bot Office شما می‌توانند اینجا در زبانه‌های خودشان کار کنند.', first: 'Bot Office را روی همین کامپیوتر باز کنید، به تنظیمات و بخش Chrome بروید و «شروع» را بزنید. بعد برگردید اینجا.', connect: 'وصل شو', nobody: 'دفتر الان منتظر Chrome نیست. در Bot Office به تنظیمات و بخش Chrome بروید و «شروع» را بزنید.',
  away: 'Bot Office باز نیست. تا باز نشود اینجا هیچ کاری انجام نمی‌شود.', same: 'آیا Bot Office همین عدد را نشان می‌دهد؟', yes: 'بله، همین است', no: 'نه', said: 'حالا در Bot Office هم بله بگویید.',
  nobodyWorks: 'الان کسی در این Chrome کار نمی‌کند.', works: 'اینجا کار می‌کنند:', stop: 'توقف همه چیز', give: 'این زبانه را به Bot Office بده', given: 'در جعبهٔ پیام Bot Office منتظر است. آنجا بنویسید با آن چه کنند.',
  typed: 'در این زبانه چیزی نوشته‌اید. باید یک بار از نو بارگذاری شود و نوشتهٔ شما از بین می‌رود.', sure: 'با این حال بده', no_: 'این زبانه را نمی‌شود داد: فقط سایت‌های معمولی و عمومی، و نه زبانه‌ای که از قبل مال دفتر است.', old: 'نسخهٔ افزونه و برنامه یکی نیست. در chrome://extensions روی کارت «Bot Office» پیکان گرد را بزنید.',
  end: 'قطع اتصال برای همیشه', ends: 'واقعاً قطع شود؟ باید دوباره وصل کنید.', pause: 'مکث', back: 'پس بده', on: 'ادامه بده', yours: 'دست شماست', paused: 'مکث', opens: 'باز می‌شود…',
};

const all = document.getElementById('all')!;
document.documentElement.classList.toggle('page', location.search === '?page');
let port: chrome.runtime.Port;
const press = (what: Press) => (): void => port.postMessage(what);
let asked = false;

/** Titles come from websites, so everything is set as text and nothing as HTML. */
function make(tag: string, name: string, ...inside: (string | Node)[]): HTMLElement { const one = document.createElement(tag); if (name) one.className = name; one.append(...inside); return one; }
const button = (name: string, words: string, what: () => void): HTMLElement => { const one = make('button', name, words); one.onclick = what; return one; };

function draw(now: Shown): void {
  const language = now.language || (/^fa/i.test(chrome.i18n.getUILanguage()) ? 'fa' : 'en');
  const text = language === 'fa' ? FA : EN;
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'fa' ? 'rtl' : 'ltr';
  const face = make('img', '') as HTMLImageElement;
  Object.assign(face, { src: 'icons/48.png', width: 32, height: 32, alt: '' });
  const parts: Node[] = [make('header', '', face, make('h1', '', 'Bot Office'), make('small', '', text.states[now.state]))];
  const add = (...more: Node[]): void => { parts.push(...more); };
  if (now.state === 'number') {
    const digits = make('p', 'number', make('span', '', now.number.slice(0, 3)), make('span', '', now.number.slice(3)));
    digits.dir = 'ltr';
    add(make('p', '', text.same), digits, make('div', 'row', button('main', text.yes, press('same')), button('', text.no, press('other'))));
  } else if (now.state === 'said') add(make('p', '', text.said));
  else if (now.state === 'on') {
    if (now.note === 'old') add(make('p', 'warn', text.old));
    if (now.tabs.length) add(make('p', 'soft', text.works), make('ul', '', ...now.tabs.map((tab) => {
      const row = make('div', '', make('b', '', tab.name), make('span', '', `${tab.state === 'taken' ? `${text.yours} · ` : tab.state === 'paused' ? `${text.paused} · ` : ''}${tab.title || tab.url || text.opens}`));
      row.dir = 'auto';
      return make('li', '', row, tab.state === 'taken' ? button('main', text.back, press({ hold: 'give', tab: tab.tab })) : tab.state === 'paused' ? button('main', text.on, press({ hold: 'give', tab: tab.tab })) : button('', text.pause, press({ hold: 'pause', tab: tab.tab })));
    }))); else add(make('p', 'soft', text.nobodyWorks));
    add(button('stop', text.stop, press('stop')));
    if (now.note === 'typed') add(make('p', 'warn', text.typed), button('', text.sure, press('give-sure')));
    else add(button('', text.give, press('give')));
    if (now.note === 'given') add(make('p', 'soft', text.given));
    if (now.note === 'no') add(make('p', 'soft', text.no_));
  } else if (now.paired) add(make('p', '', text.away));
  else { add(make('p', '', text.hello), make('p', 'soft', now.state === 'nobody' ? text.nobody : text.first)); const go = button('main', text.connect, press('pair')); if (now.state === 'looking') (go as HTMLButtonElement).disabled = true; add(go); }
  if (now.paired) add(asked ? button('text', text.ends, press('forget')) : button('text', text.end, () => { asked = true; draw(now); }));
  if (!now.paired) asked = false;
  // the keyboard stays where it was
  const at = [...all.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
  all.replaceChildren(...parts);
  if (at >= 0) all.querySelectorAll('button')[at]?.focus();
}
function open(): void {
  port = chrome.runtime.connect();
  port.onMessage.addListener(draw);
  // the other part sleeps when nothing happens, and is there again when it is called
  port.onDisconnect.addListener(() => setTimeout(open, 300));
}
open();
