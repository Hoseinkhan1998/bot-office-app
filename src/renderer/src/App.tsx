import { Canvas } from '@react-three/fiber';
import { Component, Suspense, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PCFShadowMap } from 'three';
import { Panel } from './Panel';
import { demo } from './office';
import { Pace } from './scene/Pace';
import { Office } from './scene/Office';
import { beginDay, sample } from './sample';
import { act, engine, startConversation, step, useOffice } from './store';
import { useText } from './text';
import { useDark } from './theme';
import { openBrowser } from './web';
import { Browser } from './ui/Browser';
import { Flow, openFlow } from './ui/Flow';
import { Chat, Doorway } from './ui/Chat';
import { Labels } from './ui/Labels';
import { Icon, IconButton, Trouble } from './ui/parts';
import { PersonCard, PersonForm } from './ui/People';
import { Reports } from './ui/Reports';
import { NotesWindow } from './ui/Notes';
import { BackwardWindow } from './ui/Backward';
import { SkillsWindow } from './ui/Skills';
import { ChromeWindow } from './ui/Chrome';
import { Accounts, SettingsWindow, Welcome } from './ui/Windows';
import { UpdateSign, UpdateWindow } from './ui/Updates';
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
const typing = (target: EventTarget | null): boolean => target instanceof Element && target.closest('input, textarea, select, dialog, .chat, [contenteditable]') !== null;

function Windows() {
  const open = useOffice((office) => office.window);
  const close = (): void => useOffice.setState({ window: null });
  switch (open?.kind) {
    case 'person': return <PersonForm key={open.id ?? 'new'} id={open.id} desk={open.desk} onClose={close} />;
    case 'reports': return <Reports task={open.task} person={open.person} onClose={close} />;
    case 'accounts': return <Accounts onClose={close} />;
    case 'notes': return <NotesWindow project={open.project} onClose={close} />;
    case 'skills': return <SkillsWindow onClose={close} />;
    case 'backward': return <BackwardWindow key={open.task} task={open.task} onClose={close} />;
    case 'chrome': return <ChromeWindow onClose={close} />;
    case 'settings': return <SettingsWindow onClose={close} />;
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
  const cardWorks = useOffice((office) => office.cardWorks);
  const flow = useOffice((office) => office.flow);
  const browser = useOffice((office) => office.browser);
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
      if (!event.ctrlKey || event.altKey || useOffice.getState().dialogs) return;
      if (event.key === 'Tab') step(event.shiftKey ? -1 : 1);
      else if (event.code === 'KeyN' && !event.shiftKey) startConversation();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (typing(event.target) || useOffice.getState().browser) return;
      if ((event.key === 'Home' || event.key === '0') && !useOffice.getState().flow) reset();
      if (event.key === 'Escape') useOffice.setState({ card: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reset]);

  return (
    <div className="app" data-chat={demo ? 'closed' : chat}>
      <main className="stage" data-flow={flow} data-browser={browser}>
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
            <Pace drawn={!browser && (demo !== null || chat !== 'full')} />
            <Suspense fallback={null}>
              <Office />
            </Suspense>
          </Canvas>
        </SceneBoundary>
        <Labels />
        {flow && !browser && <Flow />}
        {demo ? <Panel /> : browser ? <><Browser />{simulated && <Simulated />}</> : <>
          <nav className="menu" aria-label="Bot Office">
            <button type="button" onClick={() => useOffice.setState({ window: { kind: 'person' } })}><Icon name="hire" />{text.hire}</button>
            <button type="button" aria-pressed={flow} onClick={() => openFlow(!flow)}><Icon name={flow ? 'home' : 'flow'} />{flow ? text.toOffice : text.flow}</button>
            <button type="button" className="web" onClick={() => openBrowser(true)}><Icon name="globe" />{text.web.browser}</button>
            <button type="button" onClick={() => useOffice.setState({ window: { kind: 'reports' } })}><Icon name="report" />{text.reports}</button>
            <button type="button" onClick={() => useOffice.setState({ window: { kind: 'accounts' } })}><Icon name="plug" />{text.accounts}</button>
            <button type="button" onClick={() => useOffice.setState({ window: { kind: 'settings' } })}><Icon name="gear" />{text.settings}</button>
            <button type="button" className="theme" aria-label={dark ? text.toLight : text.toDark} title={dark ? text.toLight : text.toDark} onClick={() => void act(() => engine.setSettings({ theme: dark ? 'light' : 'dark' }))}><Icon name={dark ? 'sun' : 'moon'} /></button>
          </nav>
          {simulated && <Simulated />}
          <UpdateSign />
          <WebSigns />
          {card && <PersonCard key={`${card}${cardWorks}`} id={card} brief={cardWorks} />}
          {chat !== 'full' && <Doorway key={chat} only={flow || chat !== 'closed'} elsewhere={chat !== 'closed'} />}
        </>}
        {!flow && !browser && <div className="views"><IconButton icon="home" label={`${text.homeView} (Home)`} aria-pressed={atDefault} onClick={reset} /></div>}
      </main>
      {!demo && chat !== 'closed' && <Chat />}
      {!demo && <Windows />}
      <Failure />
    </div>
  );
}
