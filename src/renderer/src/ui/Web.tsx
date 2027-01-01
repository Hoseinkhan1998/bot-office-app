// Everything the window says about websites that employees use: the cards, the bar above such a page, the sign in the
// office, the list in the settings and the part of a report. Words of a page are always shown as words of a page.
import { useState, type ReactNode } from 'react';
import type { Tab } from '../../../shared/browser-types';
import { CHROME_TAB } from '../../../shared/chrome-types';
import type { Approval, ApprovalAnswer } from '../../../shared/engine-types';
import { Problem } from '../../../shared/problem';
import type { Grip, SeenSite, SentField, WebAsk, Where } from '../../../shared/web-types';
import { ownChrome, useChrome } from '../chrome';
import { act, engine, fail, openConversation, useOffice } from '../store';
import { clock, number, useText } from '../text';
import { focusBox } from './Pop';
import { browser, openBrowser, toFront, useWeb, web } from '../web';
import { Face, Icon, IconButton, nameOf, Picture, type Person } from './parts';

/** The tab somebody works in now, if there is one. */
const heldBy = (projectId: string, employeeId: string, conversationId?: string): { id: string } | undefined => [...useWeb.getState().state.tabs, ...useChrome.getState().tabs].find((tab) => tab.held?.projectId === projectId && tab.held.employeeId === employeeId && (!conversationId || tab.held.conversationId === conversationId));

export function goToTab(id: string): void {
  if (id.startsWith(CHROME_TAB)) return void act(() => ownChrome.show(id));
  openBrowser(true);
  void web(browser.selectTab(id));
}

/** What was or would be sent, field by field. */
function Values({ values, more, window = false }: { values: SentField[]; more: number; window?: boolean }) {
  const text = useText().sites;
  if (!values.length && !more) return null;
  return (
    <>
      <p className="where">{window ? text.fieldsWindow : text.wouldSend}</p>
      <dl className="values" tabIndex={0}>{values.map((one, i) => <div key={i}><dt><bdi>{one.name || '-'}</bdi></dt><dd>{one.hidden ? <i>{text.unseen}</i> : <bdi>{one.value}</bdi>}</dd></div>)}</dl>
      {more > 0 && <p className="where">{text.moreFields(number(more))}</p>}
    </>
  );
}

/** The question about a website. Only the user answers it. */
export function WebCard({ approval, web: ask, person, home, name, from }: { approval: Approval; web: WebAsk; person: Person | undefined; home: string; name: string; from: ReactNode }) {
  const all = useText();
  const text = all.sites;
  const [busy, setBusy] = useState(false);
  const [always, setAlways] = useState(false);
  const ready = useChrome((now) => now.state === 'on');
  const choice = ask.type === 'site' && ask.chrome !== undefined && ask.chrome !== 'away' && ready;
  const [where, setWhere] = useState<Where>(ask.type === 'site' && ask.chrome === 'wanted' ? 'chrome' : 'office');
  const there: Where = choice ? where : ask.where ?? 'office';
  const mine = (one: { held?: Grip }): boolean => one.held?.projectId === home && one.held.employeeId === approval.employeeId && (!approval.conversationId || one.held.conversationId === approval.conversationId);
  const inOffice = useWeb((now) => now.state.tabs.find(mine)), inChrome = useChrome((now) => now.tabs.find(mine));
  const tab = inOffice ?? inChrome;
  // signed in as the user, looking is the safer beginning
  const main = there === 'chrome' || (ask.type === 'site' && ask.wants === 'look') ? 'look' : 'use';
  const answer = async (choice: ApprovalAnswer): Promise<boolean> => {
    setBusy(true);
    try { return (await act(async () => { await engine.answerApproval(approval.id, choice, there); return true; })) === true; } finally { setBusy(false); }
  };
  const site = <bdi dir="ltr" className="site">{ask.site}</bdi>;
  const kind = (choice: 'look' | 'use' | 'refuse'): ApprovalAnswer => (always ? `${choice}-always` : choice);
  const title = ask.type === 'site' ? (ask.wants === 'use' ? text.asksUse(name) : text.asksLook(name)) : ask.type === 'act' ? text.asksAct[ask.reason](name) : text.asksHand(name);
  return (
    <section className="card ask web-ask" data-approval={approval.id} data-type={ask.type} aria-label={title}>
      <div className="who">{person && <Face look={person.look} size={30} />}<b>{title}</b></div>
      {from}
      <p className="place"><Icon name={ask.window ? 'wide' : 'globe'} />{ask.window ? <><b className="grow"><bdi>{ask.site}</bdi></b><code dir="ltr">{ask.window}</code></> : site}{ask.url && ask.type !== 'act' && <code dir="ltr" title={ask.url}>{ask.url}</code>}</p>
      {ask.type !== 'site' && ask.label && <p className="called">{ask.type === 'act' ? ask.window ? text.pressedWindow : text.pressed : text.about} <bdi>«{ask.label}»</bdi></p>}
      {ask.type === 'act' && ask.to && <p className="warn">{text.elsewhere} <bdi dir="ltr" className="site">{ask.to}</bdi></p>}
      {ask.type === 'act' && ask.lost && <p className="warn">{text.lost}</p>}
      {ask.type === 'act' && <Values values={ask.values} more={ask.more} window={Boolean(ask.window)} />}
      {ask.type === 'hand' && ask.reason !== 'asked' && <p>{text.handWhy[ask.reason]}</p>}
      {approval.why && <p className="why">{all.saysWhy(name)} <bdi>{approval.why}</bdi></p>}
      {choice && <div className="choices where-to" role="group" aria-label={text.whereTo}>
        <button type="button" aria-pressed={where === 'office'} onClick={() => setWhere('office')}><Icon name="home" /><span>{text.inOffice}</span></button>
        <button type="button" aria-pressed={where === 'chrome'} onClick={() => setWhere('chrome')}><Icon name="globe" /><span>{text.inChrome}<small>{text.signedIn}</small></span></button>
      </div>}
      {ask.type === 'site' && ask.chrome === 'away' && <p className="where">{text.chromeAway} <button type="button" className="text" onClick={() => useOffice.setState({ window: { kind: 'chrome' } })}>{all.chrome.setUp}</button></p>}
      {!choice && there === 'chrome' && <p className="where">{text.isChrome}</p>}
      {ask.type === 'site' && (there === 'chrome' ? <p className="warn">{text.chromeKnown}</p> : ask.known && <p className="warn">{text.known}</p>)}
      {ask.type === 'site' && <>
        <p className="where">{text.means}</p>
        <label className="tick"><input type="checkbox" checked={always} onChange={(event) => setAlways(event.target.checked)} />{there === 'chrome' ? text.alwaysChrome : text.always}</label>
      </>}
      <div className="buttons">
        {ask.type === 'site' ? <>
          <button type="button" className={main === 'look' ? 'main' : ''} disabled={busy} onClick={() => void answer(kind('look'))}>{text.onlyLook}</button>
          <button type="button" className={main === 'use' ? 'main' : ''} disabled={busy} onClick={() => void answer(kind('use'))}>{text.useIt}</button>
          <button type="button" disabled={busy} onClick={() => void answer(kind('refuse'))}>{text.no}</button>
        </> : ask.type === 'act' ? <>
          <button type="button" className="main" disabled={busy} onClick={() => void answer('once')}>{all.once}</button>
          <button type="button" disabled={busy} onClick={() => void answer('refuse')}>{all.refuse}</button>
          {tab && <button type="button" className="text" onClick={() => goToTab(tab.id)}>{text.showPage}</button>}
        </> : <>
          <button type="button" className="main" disabled={busy} onClick={() => void answer('once').then(async (fine) => {
            if (!fine) return;
            // its tabs are seen only with its project
            if (useOffice.getState().projectId !== home) { await openConversation(approval.conversationId ?? null, home); await toFront(); }
            const mine = heldBy(home, approval.employeeId, approval.conversationId);
            if (mine) goToTab(mine.id); else fail(new Problem('tab-gone', 'This tab is not there any more.'));
          })}>{text.goThere}</button>
          <button type="button" disabled={busy} onClick={() => void answer('refuse')}>{text.notNow}</button>
        </>}
      </div>
    </section>
  );
}

/** Above a page an employee has: who it is, what is done, and how to take it. */
export function HoldBar({ tab }: { tab: Tab }) {
  const all = useText();
  const text = all.sites;
  const state = useOffice((office) => office.state);
  const { held } = tab;
  if (!held) return null;
  const person = state.employees.find((one) => one.id === held.employeeId);
  const name = nameOf(state, held.employeeId, all);
  const hold = (how: 'pause' | 'take' | 'give'): void => void web(browser.holdTab(tab.id, how));
  const taken = held.state === 'taken';
  return (
    <div className="strip hold" data-state={held.state} role="group" aria-label={text.worksHere(name)}>
      {person && <Face look={person.look} size={28} />}
      <span className="grow" role="status"><b><bdi>{name}</bdi></b> · {taken ? text.youHave : held.state === 'paused' ? text.paused : <>{text.doing[held.doing]}{held.detail && held.doing !== 'asks' && <> <bdi className="soft">{held.detail}</bdi></>}</>}</span>
      {held.state === 'works' && !held.wants ? <button type="button" onClick={() => hold('pause')}>{text.pause}</button> : <button type="button" className="main" onClick={() => hold('give')}>{text.done}</button>}
      {!taken && <button type="button" onClick={() => hold('take')}><Icon name="point" />{text.takeOver}</button>}
      <button type="button" className="danger" onClick={() => void act(() => engine.stopEmployee({ projectId: held.projectId, id: held.employeeId }, held.conversationId))}><Icon name="stop" />{all.stop}</button>
    </div>
  );
}

/** Directly above the message box: an employee waits for a page in the hands of the user. It is there wherever the office is out of sight, and from another chat it leads to its own. */
export function PageStrips() {
  const all = useText();
  const text = all.sites;
  const state = useOffice((office) => office.state);
  const open = useOffice((office) => office.conversationId);
  const [busy, setBusy] = useState('');
  // with an open card another chat has its own sign already
  const pages = state.pages.filter((one) => one.conversationId === open || one.state !== 'asked').sort((a, b) => Number(b.conversationId === open) - Number(a.conversationId === open));
  return pages.length > 0 && <div className="page-strips">{pages.map((page) => {
    const here = page.conversationId === open, key = `${page.conversationId} ${page.employeeId}`;
    const person = state.teams[page.projectId]?.employees.find((one) => one.id === page.employeeId);
    const name = nameOf(state, page.employeeId, all, page.projectId);
    const [before, after] = page.state === 'kept' ? text.pageKept : text.pageOf;
    const words = <><b><bdi>{name}</bdi></b> · <i>{before} </i><bdi dir="ltr" className="site">{page.site}</bdi><span> {after}</span>{!here && <> · <bdi>{state.conversations.find((one) => one.id === page.conversationId)?.title}</bdi></>}</>;
    const show = async (): Promise<void> => {
      // its tabs are seen only with its project
      if (useOffice.getState().projectId !== page.projectId) { await openConversation(page.conversationId, page.projectId); await toFront(); }
      const tab = heldBy(page.projectId, page.employeeId, page.conversationId);
      if (tab) goToTab(tab.id); else fail(new Problem('tab-gone', 'This tab is not there any more.'));
    };
    const done = async (): Promise<void> => { setBusy(key); await act(() => engine.pageDone({ projectId: page.projectId, id: page.employeeId }, page.conversationId)); setBusy(''); };
    return (
      <div key={key} className="page-strip" data-state={page.state} role="group" aria-label={`${name} · ${before} ${page.site} ${after}`}>
        {person && <Face look={person.look} size={24} />}
        <span className="grow" role="status" title={`${before} ${page.site} ${after}`.trim()}>{words}</span>
        {here ? <button type="button" className="text" aria-label={text.showPage} title={text.showPage} onClick={() => void show()}><Icon name="globe" /><span>{text.showPage}</span></button>
          : <button type="button" className="text" aria-label={all.openChat} title={all.openChat} onClick={() => { void openConversation(page.conversationId, page.projectId); focusBox(); }}><Icon name="chat" /><span>{all.openChat}</span></button>}
        <button type="button" className="main" disabled={busy === key} onClick={() => void done()}>{text.done}</button>
      </div>
    );
  })}</div>;
}

/** In the office: somebody works on a website, and one click leads there. The page never comes forward by itself. */
export function WebSigns() {
  const all = useText();
  const text = all.sites;
  const state = useOffice((office) => office.state);
  const tabs = useWeb((now) => now.state.tabs);
  const chrome = useChrome((now) => now.tabs);
  const held: { id: string; url: string; held?: Grip }[] = [...tabs, ...chrome].filter((one) => one.held?.projectId === state.home);
  if (!held.length) return null;
  return (
    <div className="web-signs">{held.map((tab) => {
      const person = state.employees.find((one) => one.id === tab.held!.employeeId);
      let site = '';
      try { site = new URL(tab.url).hostname.replace(/^www\./, ''); } catch { /* not opened yet */ }
      const own = tab.id.startsWith(CHROME_TAB);
      const now_ = tab.held!.state;
      const sign = <button key={tab.id} type="button" className="web-sign" data-state={tab.held!.state} title={own ? text.watchChrome : text.watch} onClick={() => goToTab(tab.id)}>{person && <Face look={person.look} size={22} />}<span>{nameOf(state, tab.held!.employeeId, all)}</span>{site ? <bdi dir="ltr">{site}</bdi> : <span className="soft">{text.doing.opens}</span>}{own && <small>Chrome</small>}</button>;
      // a tab in Chrome has no bar of ours above it
      return !own ? sign : <div key={tab.id} className="web-pair">{sign}{now_ === 'works' ? <IconButton icon="pause" label={text.pause} onClick={() => void act(() => ownChrome.holdTab(tab.id, 'pause'))} /> : <button type="button" className="main small" onClick={() => void act(() => ownChrome.holdTab(tab.id, 'give'))}>{text.done}</button>}</div>;
    })}</div>
  );
}

/** What the user decided about sites for good, with a way back. */
export function SiteList() {
  const text = useText().sites;
  const { sites, home, projects } = useOffice((office) => office.state);
  const project = projects.length > 1 && projects.find((one) => one.id === home)?.name;
  return (
    <fieldset className="site-list"><legend>{text.title}{project && <> · <bdi>{project}</bdi></>}</legend>
      <p className="soft">{text.listNote}</p>
      {!sites.length ? <p className="soft">{text.listEmpty}</p> : [...new Set(sites.map((one) => one.site))].sort((a, b) => a.localeCompare(b)).map((site) => (
        <div key={site} className="row"><bdi dir="ltr" className="grow site">{site}</bdi><span className="soft">{sites.filter((one) => one.site === site).map((one) => `${one.where === 'chrome' ? 'Chrome: ' : ''}${text.rules[one.rule]}`).join(' · ')}</span><IconButton icon="close" label={`${text.takeBack}: ${site}`} onClick={() => void act(() => engine.forgetSite(home, site))} /></div>
      ))}
    </fieldset>
  );
}

/** In a report: the sites, how each looked last, and what went out with the user's yes. */
export function Sites({ sites }: { sites: SeenSite[] }) {
  const all = useText();
  const text = all.sites;
  const [big, setBig] = useState('');
  return (
    <>
      <h4>{text.visited}</h4>
      <div className="pages">{sites.filter((one) => one.picture).map((one) => (
        <figure key={one.site} data-big={big === one.site}>
          <button type="button" aria-expanded={big === one.site} onClick={() => setBig(big === one.site ? '' : one.site)}><Picture id={one.picture!} name={one.site} /></button>
          <figcaption><bdi dir="ltr">{one.site}</bdi> · {clock(one.at)}<br /><bdi>{one.title}</bdi></figcaption>
        </figure>
      ))}</div>
      <ul>{sites.map((one) => <li key={one.site}><code dir="ltr">{one.url || one.site}</code>{one.where === 'chrome' && <> · {text.isChrome}</>}{one.sent.length === 0 ? <> · <span className="soft">{text.nothingSent}</span></> : <ul>{one.sent.map((sent, i) => <li key={i}>{text.acts[sent.reason]} <bdi>«{sent.label}»</bdi>{sent.to && <> · {text.elsewhere} <bdi dir="ltr">{sent.to}</bdi></>} · {clock(sent.at)}{sent.free && <> · <span className="soft">{all.full.free}</span></>}{sent.values.length > 0 && <Values values={sent.values} more={0} />}</li>)}</ul>}</li>)}</ul>
    </>
  );
}

/** The same as lines of text, for the file. */
export const sitesText = (sites: SeenSite[], text: ReturnType<typeof useText>): string => sites.map((one) => `- ${one.site} · ${one.url} · ${one.where === 'chrome' ? `${text.sites.isChrome} · ` : ''}${clock(one.at)}${one.sent.length ? one.sent.map((sent) => `\n  - ${text.sites.acts[sent.reason]} «${sent.label}»${sent.to ? ` · ${text.sites.elsewhere} ${sent.to}` : ''}${sent.values.map((it) => `\n    - ${it.name || '-'}: ${it.hidden ? text.sites.unseen : it.value.replaceAll('\n', ' ')}`).join('')}`).join('') : ` · ${text.sites.nothingSent}`}`).join('\n');
