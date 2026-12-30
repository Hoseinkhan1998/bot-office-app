import { Canvas } from '@react-three/fiber';
import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PCFShadowMap } from 'three';
import { Panel } from './Panel';
import { demo } from './office';
import { Pace } from './scene/Pace';
import { Office } from './scene/Office';
import { beginDay, sample } from './sample';
import { act, engine, startConversation, step, useOffice } from './store';
import { closeList, showList, useColumns } from './columns';
import { useText } from './text';
import { useDark } from './theme';
import { openBrowser } from './web';
import { Browser } from './ui/Browser';
import { Floors, RidePictures } from './ui/Floors';
import { Flow, openFlow } from './ui/Flow';
import { Chat, Doorway } from './ui/Chat';
import { Chats } from './ui/Chats';
import { DeleteWindow } from './ui/Delete';
import { Edge } from './ui/Edge';
import { Labels } from './ui/Labels';
import { Icon, IconButton, Trouble } from './ui/parts';
import { Safe } from './ui/Safe';
import { PersonCard, PersonForm } from './ui/People';
import { Reports } from './ui/Reports';
import { NotesWindow } from './ui/Notes';
import { BackwardWindow } from './ui/Backward';
import { SkillsWindow } from './ui/Skills';
import { ChromeWindow } from './ui/Chrome';
import { Accounts, SettingsWindow, Welcome, WhoWindow } from './ui/Windows';
import { FullSign, FullWindow } from './ui/Full';
import { Tips } from './ui/Tip';
import { UpdateBar, UpdateSign, UpdateWindow } from './ui/Updates';
import { WebSigns } from './ui/Web';
import { isDefaultView, useView } from './view';

class SceneBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  override state = { error: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  override render() {
    return this.state.error ? <NoScene why={this.state.error} /> : this.props.children;
  }
}

function NoScene({ why }: { why: string }) {
  const text = useText();
  return <div className="status"><div><p>{text.noScene}</p><p><code dir="ltr">{why}</code></p><button type="button" className="main" onClick={() => location.reload()}>{text.retry}</button></div></div>;
}

/** Says all the time that nothing here is real; in the sample it is also the way out. */
function Simulated() {
  const text = useText();
  return sample
    ? <div className="simulated sample" title={text.simulatedNote}><span>{text.sample.badge}</span><button type="button" onClick={() => void engine.leaveSample()}>{text.sample.leave}</button></div>
    : <div className="simulated" title={text.simulatedNote}>{text.simulated}</div>;
}

/** Keys that belong to a field or a window must not move the camera. */
const typing = (target: EventTarget | null): boolean => target instanceof Element && target.closest('input, textarea, select, dialog, .chat, .chats, .browser, .edge, [contenteditable]') !== null;

function Windows() {
  const open = useOffice((office) => office.window);
  const close = (): void => useOffice.setState({ window: null });
  switch (open?.kind) {
    case 'person': return <PersonForm key={open.id ?? 'new'} id={open.id} desk={open.desk} proposal={open.proposal} onClose={close} />;
    case 'reports': return <Reports task={open.task} person={open.person} onClose={close} />;
    case 'accounts': return <Accounts onClose={close} />;
    case 'notes': return <NotesWindow project={open.project} onClose={close} />;
    case 'delete': return <DeleteWindow key={open.chats.join()} chats={open.chats} all={open.all} onClose={close} />;
    case 'skills': return <SkillsWindow onClose={close} />;
    case 'backward': return <BackwardWindow key={open.task} task={open.task} onClose={close} />;
    case 'chrome': return <ChromeWindow onClose={close} />;
    case 'settings': return <SettingsWindow onClose={close} />;
    case 'full': return <FullWindow onClose={close} />;
    case 'update': return <UpdateWindow onClose={close} />;
    case 'welcome': return <Welcome onClose={close} />;
    default: return null;
  }
}

function Failure() {
  const text = useText();
  const failure = useOffice((office) => office.failure);
  const open = useOffice((office) => office.window);
  const browser = useOffice((office) => office.browser);
  const [host, setHost] = useState<Element | null>(null);
  // everything outside an open window is out of reach, so the note must be inside it
  useEffect(() => { setHost(document.querySelector('dialog[open]') ?? document.querySelector('.app')); }, [open, failure]);
  useEffect(() => {
    if (!failure) return;
    const timer = setTimeout(() => useOffice.setState({ failure: null }), 12_000);
    return () => clearTimeout(timer);
  }, [failure]);
  // the browser shows it in its own frame, because a page would lie over it
  if (!failure || !host || (browser && !open)) return null;
  // when the window it was in has just closed, the next drawing puts it where it can be seen
  return createPortal(<div className="toast" role="alert" popover="manual" ref={(node) => { if (node?.isConnected) node.showPopover(); }}><b>{text.failure}</b><div><Trouble told={failure} /></div><IconButton icon="close" label={text.close} onClick={() => useOffice.setState({ failure: null })} /></div>, host);
}

export function App() {
  const atDefault = useView((state) => isDefaultView(state.goal));
  const reset = useView((state) => state.reset);
  const text = useText();
  const language = useOffice((office) => office.state.settings.language);
  const dark = useDark();
  const chat = useOffice((office) => office.chat);
  const card = useOffice((office) => office.card);
  const who = useOffice((office) => office.who);
  const cardWorks = useOffice((office) => office.cardWorks);
  const flow = useOffice((office) => office.flow);
  const browser = useOffice((office) => office.browser) && !demo;
  const seen = useOffice((office) => office.seen);
  const { list, office, talk, browser: wide } = useColumns((now) => now.layout);
  const conversation = useOffice((office) => office.conversationId);
  const shown = useOffice((office) => JSON.stringify(office.window));
  // out of sight it keeps the size it had, so that nothing is built anew when it comes back
  const last = useRef(1000);
  if (office) last.current = office;
  const simulated = useOffice((office) => office.state.providers.includes('fake'));

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'fa' ? 'rtl' : 'ltr';
  }, [language]);

  useEffect(beginDay, []);

  // these work everywhere, also while one writes
  useEffect(() => {
    if (demo) return;
    const onKey = (event: KeyboardEvent) => {
      if (useOffice.getState().dialogs) return;
      // wherever the keyboard is, a list that lies over the talk goes first
      if (event.key === 'Escape' && useColumns.getState().over && !(event.target instanceof Element && event.target.closest('.chat, .chats, .browser'))) return closeList();
      if (!event.ctrlKey || event.altKey) return;
      if (event.key === 'Tab') step(event.shiftKey ? -1 : 1);
      else if (event.code === 'KeyN' && !event.shiftKey) startConversation();
      else if (event.code === 'KeyB' && !event.shiftKey) { if (!event.repeat) showList(); }
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (typing(event.target) || !useOffice.getState().seen) return;
      if ((event.key === 'Home' || event.key === '0') && !useOffice.getState().flow) reset();
      if (event.key === 'Escape') useOffice.setState({ card: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reset]);

  return <>
    {!demo && <Safe what="signs"><UpdateBar /></Safe>}
    <div className="app" data-chat={demo ? 'closed' : chat}>
      {/* chats left, browser right in every language; the list opens on the side of its button, so in Persian to the right of the talk */}
      {list > 0 && <div className="side-list" style={{ width: list }}><Safe what="chats"><Chats /></Safe></div>}
      {list > 0 && <Edge which="list" />}
      {!demo && chat !== 'closed' && <Safe what="chat" of={conversation ?? ''} width={talk}><Chat /></Safe>}
      {!demo && chat === 'beside' && <Edge which="talk" />}
      <main className="stage" data-flow={flow} data-away={!seen} inert={!seen} style={seen ? undefined : { width: last.current }}>
        <SceneBoundary>
          <Canvas
            // Pace draws it
            frameloop="never"
            shadows={{ type: PCFShadowMap }}
            dpr={[1, 1.5]}
            camera={{ manual: true, near: 0.3, far: 60 }}
            gl={{ antialias: false, powerPreference: 'high-performance' }}
          >
            {/* nobody sees the office behind the browser or the large chat */}
            <Pace drawn={demo !== null || seen} />
            <Suspense fallback={null}>
              <Office />
            </Suspense>
          </Canvas>
        </SceneBoundary>
        <Safe what="labels"><Labels /></Safe>
        {!demo && <RidePictures />}
        {flow && <Safe what="flow"><Flow /></Safe>}
        {demo ? <Panel /> : <>
          <Safe what="menu"><nav className="menu" aria-label="Bot Office">
            <button type="button" title={text.hire} onClick={() => useOffice.setState({ window: { kind: 'person' } })}><Icon name="hire" /><span>{text.hire}</span></button>
            <button type="button" aria-pressed={flow} title={flow ? text.toOffice : text.flow} onClick={() => openFlow(!flow)}><Icon name={flow ? 'home' : 'flow'} /><span>{flow ? text.toOffice : text.flow}</span></button>
            <button type="button" className="web" aria-pressed={browser} title={text.web.browser} onClick={() => openBrowser(!browser)}><Icon name="globe" /><span>{text.web.browser}</span></button>
            <button type="button" title={text.reports} onClick={() => useOffice.setState({ window: { kind: 'reports' } })}><Icon name="report" /><span>{text.reports}</span></button>
            <button type="button" title={text.accounts} onClick={() => useOffice.setState({ window: { kind: 'accounts' } })}><Icon name="plug" /><span>{text.accounts}</span></button>
            <button type="button" title={text.settings} onClick={() => useOffice.setState({ window: { kind: 'settings' } })}><Icon name="gear" /><span>{text.settings}</span></button>
            <button type="button" className="theme" aria-label={dark ? text.toLight : text.toDark} data-tip={dark ? text.toLight : text.toDark} onClick={() => void act(() => engine.setSettings({ theme: dark ? 'light' : 'dark' }))}><Icon name={dark ? 'sun' : 'moon'} /></button>
          </nav></Safe>
          {simulated && <Simulated />}
          <Safe what="signs"><UpdateSign /><FullSign /><WebSigns /></Safe>
          {card && <Safe what="card" of={card}><PersonCard key={`${card}${cardWorks}`} id={card} brief={cardWorks} /></Safe>}
          {seen && !(flow && chat !== 'closed') && <Safe what="waits" of={chat}><Doorway key={chat} only={flow || chat !== 'closed'} elsewhere={chat !== 'closed'} /></Safe>}
        </>}
        {!flow && !demo && <Safe what="signs"><Floors /></Safe>}
        {!flow && <div className="views"><IconButton icon="home" label={`${text.homeView} (Home)`} aria-pressed={atDefault} onClick={reset} /></div>}
      </main>
      {browser && <Edge which="browser" />}
      {browser && <Safe what="browser" width={wide}><Browser>{simulated && <Simulated />}</Browser></Safe>}
      {!demo && <Safe what="window" of={shown}><Windows /></Safe>}
      {!demo && who && <Safe what="window" of={JSON.stringify(who)}><WhoWindow of={who} onClose={() => useOffice.setState({ who: null })} /></Safe>}
      <Failure />
      <Tips />
    </div>
  </>;
}
