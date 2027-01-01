// The frame around the pages: tabs, address, tools and our own pages. A page is drawn by the system above this window,
// so everything here lies beside it and never on it; when a window of the office opens, the page makes room.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Runnable, Tab } from '../../../shared/browser-types';
import { fillWindow, useColumns } from '../columns';
import { openProject, useOffice } from '../store';
import { number, useText } from '../text';
import { attach, browser, openBrowser, startMarking, useWeb, web } from '../web';
import { MarkSheet, MarkTools } from './Marks';
import { Doorway, goTo } from './Chat';
import { HoldBar } from './Web';
import { UpdateChip } from './Updates';
import { Face, Icon, IconButton, Trouble } from './parts';

function Tabs({ tabs, active, children }: { tabs: Tab[]; active: string; children?: ReactNode }) {
  const text = useText().web;
  const all = useText();
  const people = useOffice((office) => office.state.employees);
  const covers = useColumns((now) => now.layout.covers);
  const whole = useColumns((now) => now.whole);
  return (
    <div className="tabs">
      {/* where it stands in the place of something else, the way back says what that is */}
      {whole ? <button type="button" className="home" data-do="chat" onClick={() => goTo(undefined)}><Icon name="chat" />{all.toChat}</button>
        : covers && <button type="button" className="home" onClick={() => openBrowser(false)}><Icon name={covers === 'talk' ? 'chat' : 'home'} />{covers === 'talk' ? all.toChat : text.toOffice}</button>}
      <div className="list" role="tablist" aria-label={text.tabs}>
        {tabs.map((tab) => {
          const holder = tab.held && people.find((one) => one.id === tab.held!.employeeId);
          const name = tab.title || tab.url.replace(/^https?:\/\//, '') || text.newTab;
          return (
            <span key={tab.id} className="tab" data-active={tab.id === active} data-asleep={tab.asleep} data-held={tab.held?.state}>
              <button type="button" role="tab" aria-selected={tab.id === active} title={tab.url || name} onClick={() => void web(browser.selectTab(tab.id))}>{holder && <Face look={holder.look} size={20} />}{tab.loading && !holder && <i className="pulse" />}<bdi>{name}</bdi></button>
              <IconButton icon="close" label={`${text.closeTab}: ${name}`} onClick={() => void web(browser.closeTab(tab.id))} />
            </span>
          );
        })}
      </div>
      <IconButton icon="plus" label={text.newTab} onClick={() => void web(browser.newTab()).then(() => document.querySelector<HTMLInputElement>('.address')?.focus())} />
      <span className="grow" />
      {children}
      <IconButton icon={whole ? 'side' : 'full'} data-do="whole" label={whole ? all.besideBrowser : all.fullChat} onClick={() => fillWindow(!whole)} />
      {(whole || !covers) && <IconButton icon="close" className="quiet home" label={all.hideBrowser} onClick={() => openBrowser(false)} />}
    </div>
  );
}

function Address({ tab }: { tab: Tab }) {
  const text = useText().web;
  const [typed, setTyped] = useState<string | null>(null);
  // a page that goes elsewhere meanwhile takes away neither what is typed nor the marked address that typing replaces
  useEffect(() => setTyped(null), [tab.id]);
  return (
    <form className="grow" onSubmit={(event) => { event.preventDefault(); if (typed?.trim() && typed !== tab.url) void web(browser.go(typed).then(() => setTyped(null))); else if (tab.url) void web(browser.reload()); }}>
      <input className="address" dir="ltr" spellCheck={false} autoComplete="off" value={typed ?? tab.url} placeholder="localhost:3000" aria-label={text.address}
        onFocus={(event) => { setTyped(tab.url); event.target.select(); }} onBlur={() => setTyped(null)} onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') setTyped(null); }} />
    </form>
  );
}

function RunPanel() {
  const all = useText();
  const text = all.web;
  const project = useOffice((office) => office.projectId);
  const projects = useOffice((office) => office.state.projects);
  const runs = useWeb((now) => now.state.runs);
  const run = runs.find((one) => one.projectId === project) ?? null;
  const others = runs.filter((one) => one.projectId !== project && ['starting', 'running', 'stopping'].includes(one.status));
  const output = useWeb((now) => now.output[project ?? ''] ?? '');
  const [found, setFound] = useState<Runnable | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const end = useRef<HTMLPreElement>(null);
  const busy = run !== null && ['starting', 'running', 'stopping'].includes(run.status);
  useEffect(() => {
    if (!project || busy) return;
    let here = true;
    void web(browser.runnable(project)).then((now) => {
      if (!here || !now) return;
      setFound(now);
      setChosen((old) => (now.scripts.some((one) => one.name === old) ? old : (['dev', 'start', 'serve', 'preview'].find((name) => now.scripts.some((one) => one.name === name)) ?? now.scripts[0]?.name ?? null)));
    });
    return () => { here = false; };
  }, [project, busy, round]);
  useLayoutEffect(() => { const box = end.current; if (box) box.scrollTop = box.scrollHeight; }, [output, run?.status]);

  const script = found?.scripts.find((one) => one.name === chosen);
  const start = async (name: string | null, command: string): Promise<void> => {
    useWeb.setState((old) => ({ output: { ...old.output, [project!]: '' } }));
    await web(browser.run(project!, name, command));
    // when it was refused because the file changed, the new command is shown
    setRound((old) => old + 1);
  };
  const name = (id: string): string => projects.find((one) => one.id === id)?.name ?? '';
  return (
    <section className="runner" aria-label={text.run}>
      {busy ? (
        <div className="row">
          <i className="pulse" data-waiting={!run.address} />
          <span className="grow"><b><bdi>{name(run.projectId)}</bdi></b> · {run.script ? <code dir="ltr">{run.script}</code> : text.pages} · {run.status === 'stopping' ? text.stopping : run.address ? text.answers : run.status === 'starting' ? text.starting : text.noAnswer}</span>
          {run.address && <button type="button" className="text" dir="ltr" onClick={() => void web(browser.go(run.address!))}>{run.address}</button>}
          <button type="button" className="danger" disabled={run.status === 'stopping'} onClick={() => void web(browser.stopRun(run.projectId))}><Icon name="stop" />{text.stop}</button>
        </div>
      ) : !project ? <p className="soft">{text.noProject}</p> : found && (
        <>
          {found.scripts.length > 0 && <div className="row">
            <label className="row"><span>{text.script}</span><select dir="ltr" value={chosen ?? ''} onChange={(event) => setChosen(event.target.value)}>{found.scripts.map((one) => <option key={one.name}>{one.name}</option>)}</select></label>
            <span className="grow soft">{text.runNote}</span>
            <button type="button" className="main" disabled={!script} onClick={() => void start(script!.name, script!.command)}><Icon name="play" />{text.start}</button>
          </div>}
          {script && <pre className="command" dir="ltr" aria-label={text.exact}>{script.command}</pre>}
          {found.page && <div className="row"><span className="grow soft">{text.pageNote}</span><button type="button" onClick={() => void start(null, '')}>{text.openPages}</button></div>}
          {!found.scripts.length && !found.page && <p className="soft">{text.nothingToRun}</p>}
          {run && <p className="soft">{run.status === 'stopped' ? text.stopped : `${text.ended}${run.code === null ? '' : ` (${run.code})`}`}</p>}
        </>
      )}
      {run?.script && <pre ref={end} className="command output" dir="ltr" tabIndex={0} aria-label={text.output}>{output || all.checking}</pre>}
      {others.length > 0 && <p className="soft">{text.alsoRuns} {others.map((one) => <button key={one.projectId} type="button" className="text" onClick={() => openProject(one.projectId)}><bdi>{name(one.projectId)}</bdi></button>)}</p>}
    </section>
  );
}

/** Our own page in place of one that cannot be shown. */
function FaultPage({ tab }: { tab: Tab }) {
  const all = useText();
  const text = all.web;
  const { fault } = tab;
  if (!fault) return null;
  const [title, help] = text.faults[fault.kind];
  return (
    <div className="empty" role="alert">
      <Icon name="globe" /><h2>{title}</h2><p>{help}</p><p><code dir="ltr">{tab.url}</code></p>
      <div className="buttons">
        <button type="button" className="main" onClick={() => void web(browser.reload())}>{all.retry}</button>
        {fault.mayContinue && <button type="button" onClick={() => void web(browser.trustPage())}>{text.goOn}</button>}
      </div>
      {fault.mayContinue && <p className="soft">{text.goOnNote}</p>}
      <p className="soft"><code dir="ltr">{fault.detail}</code></p>
    </div>
  );
}

function size(bytes: number, unknown: string): string {
  if (!bytes) return unknown;
  const [value, unit] = bytes < 1e6 ? [bytes / 1e3, 'KB'] : bytes < 1e9 ? [bytes / 1e6, 'MB'] : [bytes / 1e9, 'GB'];
  return `\u2068${number(Math.max(0.1, Math.round(value * 10) / 10))} ${unit}\u2069`;
}

/** What needs a word from the user, one below the other above the page. */
function Strips({ clearing, onCleared }: { clearing: boolean; onCleared: () => void }) {
  const all = useText();
  const text = all.web;
  const { download } = useWeb((now) => now.state);
  const notice = useWeb((now) => now.notice);
  const failure = useOffice((office) => office.failure);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => useWeb.setState({ notice: null }), 9000);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <>
      {clearing && <div className="strip" role="alertdialog" aria-label={text.clear}><p className="grow">{text.clearSure}</p><button type="button" className="danger" onClick={() => { onCleared(); void web(browser.clear()); }}>{text.clear}</button><button type="button" autoFocus onClick={onCleared}>{all.cancel}</button></div>}
      {download && <div className="strip ask" role="alertdialog" aria-label={text.download}>
        <div className="grow"><b>{text.download}</b> <code dir="ltr">{download.name}</code> · {size(download.size, text.unknownSize)} · {text.from} <code dir="ltr">{download.from}</code><br /><small>{text.savedIn} <code dir="ltr">{download.place}</code>. {text.neverOpened}</small></div>
        <button type="button" className="main" onClick={() => void web(browser.answerDownload(download.id, 'save'))}>{text.save}</button>
        <button type="button" onClick={() => void web(browser.answerDownload(download.id, 'choose'))}>{text.choosePlace}</button>
        <button type="button" onClick={() => void web(browser.answerDownload(download.id, 'refuse'))}>{text.refuse}</button>
      </div>}
      {notice && <div className="strip" role="status"><p className="grow">{text.notices[notice.kind](notice.kind === 'permission' ? (text.permissions[notice.what] ?? text.permissions['other']!) : `\u2068${notice.what}\u2069`)}{notice.from && <> <code dir="ltr">{notice.from}</code></>}</p><IconButton icon="close" label={all.close} onClick={() => useWeb.setState({ notice: null })} /></div>}
      {failure && <div className="strip trouble" role="alert"><div className="grow"><Trouble told={failure} /></div><IconButton icon="close" label={all.close} onClick={() => useOffice.setState({ failure: null })} /></div>}
    </>
  );
}

/** Tells the system where the page belongs, and takes it away while something of the office needs the place. */
function Screen({ tab }: { tab: Tab }) {
  const text = useText().web;
  const width = useWeb((now) => now.width);
  const marking = useWeb((now) => now.marking !== null);
  const under = useOffice((office) => office.window !== null || office.dialogs > 0);
  const above = useColumns((now) => now.above > 0);
  const covered = under || marking || above;
  // the columns move it without changing its size
  const layout = useColumns((now) => now.layout);
  const place = useRef<HTMLDivElement>(null);
  const [still, setStill] = useState<string | null>(null);
  const empty = !tab.url;
  // the coloured edge of a page an employee has lies around it, because nothing can lie on it
  const edge = tab.held ? 3 : 0;

  useLayoutEffect(() => {
    const box = place.current!;
    if (covered) {
      let here = true;
      void browser.still().then((picture) => { if (here) setStill(picture); }, () => {});
      return () => { here = false; };
    }
    const tell = (): void => { const { x, y, width: w, height: h } = box.getBoundingClientRect(); void browser.place({ x: Math.max(0, x) + edge, y: Math.max(0, y) + edge, width: Math.max(0, w - 2 * edge), height: Math.max(0, h - 2 * edge) }).catch(() => {}); };
    tell();
    setStill(null);
    // the narrow page also moves when only the room around it grows
    const watch = new ResizeObserver(tell);
    watch.observe(box);
    watch.observe(box.parentElement!);
    window.addEventListener('resize', tell);
    return () => { watch.disconnect(); window.removeEventListener('resize', tell); };
  }, [covered, layout, width, edge]);
  useEffect(() => () => void browser.place(null).catch(() => {}), []);

  return (
    <div className="room">
      <div ref={place} className="screen" data-width={width} data-held={tab.held?.state}>
        {marking ? <MarkSheet /> : still && <img src={`data:image/jpeg;base64,${still}`} alt="" />}
        {tab.fault ? <FaultPage tab={tab} /> : empty && (
          <div className="empty"><Icon name="globe" /><h2>{text.emptyTitle}</h2><p className="soft">{text.emptyHelp}</p><button type="button" className="main" onClick={() => useWeb.setState({ runOpen: true })}><Icon name="play" />{text.run}</button></div>
        )}
      </div>
    </div>
  );
}

export function Browser({ children }: { children?: ReactNode }) {
  const text = useText().web;
  const { tabs, active, picking, runs } = useWeb((now) => now.state);
  const width = useWeb((now) => now.width);
  const runOpen = useWeb((now) => now.runOpen);
  const marking = useWeb((now) => now.marking !== null);
  const { browser: wide, covers } = useColumns((now) => now.layout);
  const whole = useColumns((now) => now.whole);
  const chat = useOffice((office) => office.chat);
  const [clearing, setClearing] = useState(false);
  const tab = tabs.find((one) => one.id === active);

  if (!tab) return <section className="browser" style={{ width: wide }} />;
  const live = Boolean(tab.url) && !tab.fault;
  const picture = async (whole: boolean): Promise<void> => { const made = await web(browser.picture(whole)); if (made) attach({ kind: 'picture', ...made }); };
  const errors = async (): Promise<void> => { const found = await web(browser.errors()); if (found?.errors.length) attach({ kind: 'errors', ...found }); };
  // an employee's tab does not come to the front while the user is busy here
  const used = (): void => { const at = document.activeElement; void browser.used(at instanceof HTMLInputElement && at.className === 'address' && at.value !== tab.url).catch(() => {}); };
  return (
    <section className="browser" style={{ width: wide }} aria-label={text.browser} onPointerDown={used} onKeyUp={used} onBlur={used}>
      <Tabs tabs={tabs} active={active}>{covers && (whole || chat === 'closed') && children}<UpdateChip on="browser" /></Tabs>
      <div className="bar">
        <IconButton icon="back" label={text.back} disabled={!tab.canBack} onClick={() => void web(browser.back())} />
        <IconButton icon="forward" label={text.forward} disabled={!tab.canForward} onClick={() => void web(browser.forward())} />
        <IconButton icon="reload" label={text.reload} disabled={!tab.url} onClick={() => void web(browser.reload())} />
        <Address tab={tab} />
        <IconButton icon="out" label={text.outside} disabled={!tab.url} onClick={() => void web(browser.outside())} />
        <span className="group" role="group" aria-label={text.width}>
          {(['phone', 'tablet', 'full'] as const).map((one) => <IconButton key={one} icon={one === 'full' ? 'wide' : one} label={text.widths[one]} aria-pressed={width === one} onClick={() => useWeb.setState({ width: one })} />)}
        </span>
        <IconButton icon="bin" label={text.clear} onClick={() => setClearing(true)} />
        <button type="button" title={text.run} aria-pressed={runOpen} onClick={() => useWeb.setState({ runOpen: !runOpen })}>{runs.some((one) => ['starting', 'running'].includes(one.status)) ? <i className="pulse" /> : <Icon name="play" />}<span>{text.run}</span></button>
      </div>
      {marking ? <MarkTools /> : <div className="bar tell">
        <span className="soft">{text.tell}</span>
        <button type="button" className="pick" title={text.pick} aria-pressed={picking} disabled={!live} onClick={() => void web(browser.pick(!picking))}><Icon name="point" /><span>{picking ? text.picking : text.pick}</span></button>
        <button type="button" title={text.marks.start} disabled={!live} onClick={() => void startMarking()}><Icon name="draw" /><span>{text.marks.start}</span></button>
        <button type="button" title={text.visible} disabled={!live} onClick={() => void picture(false)}><Icon name="camera" /><span>{text.visible}</span></button>
        <button type="button" title={text.whole} disabled={!live} onClick={() => void picture(true)}><Icon name="whole" /><span>{text.whole}</span></button>
        {tab.errors > 0 && <button type="button" className="errors" onClick={() => void errors()}>{text.errors(number(tab.errors), tab.errors)}</button>}
      </div>}
      {runOpen && <RunPanel />}
      <HoldBar tab={tab} />
      <Strips clearing={clearing} onCleared={() => setClearing(false)} />
      <Screen tab={tab} />
      {covers === 'office' && chat === 'closed' && !whole ? <Doorway /> : (whole || covers === 'talk') && <Doorway only />}
    </section>
  );
}
