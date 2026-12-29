// The list of conversations by project: one line each, quiet until something waits.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Conversation, Project } from '../../../shared/engine-types';
import { closeList, foldProject, useColumns } from '../columns';
import { sample } from '../sample';
import { act, addProject, engine, forgetProject, forkConversation, grouped, newest, openConversation, openNotes, startConversation, useOffice } from '../store';
import { clock, number, useText } from '../text';
import { focusBox } from './Pop';
import { dirOf, Icon, IconButton } from './parts';

type State = NonNullable<Conversation['state']>;
/** The most important first. */
const WEIGHT: State[] = ['waits', 'failed', 'new', 'works'];
/** So many of a project are shown at first. */
const FEW = 6;

const strongest = (list: Conversation[]): State | null => WEIGHT.find((state) => list.some((one) => one.state === state)) ?? null;

function Sign({ state }: { state: State }) {
  const words = useText().chatStates[state];
  return <i className="state" data-state={state} role="img" aria-label={words} title={words} />;
}

/** What the CEO should look at in another chat than the open one, the strongest first. */
function useNews(): { state: State; count: number }[] {
  const conversations = useOffice((office) => office.state.conversations);
  const projects = useOffice((office) => office.state.projects);
  const open = useOffice((office) => (office.chat === 'closed' ? null : office.conversationId));
  const there = conversations.filter((one) => one.id !== open && (!one.archived || one.state === 'waits') && projects.some((project) => project.id === one.projectId));
  return WEIGHT.filter((state) => state !== 'works').map((state) => ({ state, count: there.filter((one) => one.state === state).length })).filter(({ count }) => count > 0);
}

/** The way to all chats: the same button in the head of the chat and beside the pill of the office. */
export function ChatsButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  const text = useText();
  const news = useNews();
  const first = open ? undefined : news[0];
  const told = news.map(({ state, count }) => `${text.chatStates[state]}: ${number(count)}`).join(text.comma);
  const label = open ? text.hideChats : text.showChats;
  return (
    <button type="button" className="to-chats" data-do="list" aria-expanded={open} aria-label={`${text.chats}${told && `. ${told}`}`} data-tip={told ? `${label} · ${told}` : label} data-keys="Ctrl+B" onClick={onClick}>
      <Icon name="chats" /><span>{text.chats}</span>
      {first && <span className="news"><Sign state={first.state} />{first.count > 1 && <b>{number(first.count)}</b>}</span>}
    </button>
  );
}

/** A small menu at a point of the window. A page of the browser makes room when the menu reaches over it. */
function Menu({ at, label, onClose, children }: { at: { x: number; y: number }; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(at);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const menu = ref.current!;
    const before = document.activeElement;
    menu.showPopover();
    const { width, height } = menu.getBoundingClientRect();
    const [x, y] = [Math.max(6, Math.min(at.x, innerWidth - width - 6)), Math.max(6, Math.min(at.y, innerHeight - height - 6))];
    setPlace({ x, y });
    const page = document.querySelector('.browser .screen')?.getBoundingClientRect();
    const over = page !== undefined && x + width > page.left && x < page.right && y + height > page.top && y < page.bottom;
    if (over) useColumns.setState((old) => ({ above: old.above + 1 }));
    menu.querySelector<HTMLElement>('button')?.focus();
    // a click into a page is not seen here, but the keyboard goes there
    const away = (): void => close.current();
    window.addEventListener('blur', away);
    return () => {
      window.removeEventListener('blur', away);
      if (over) useColumns.setState((old) => ({ above: old.above - 1 }));
      if (menu.contains(document.activeElement) && before instanceof HTMLElement) before.focus();
    };
  }, [at]);
  // where it was opened may be cut or bold; nothing of that is for the menu
  return createPortal(
    <div ref={ref} popover="auto" role="menu" aria-label={label} className="little" style={{ left: place.x, top: place.y }}
      onToggle={(event) => { if (event.newState === 'closed') onClose(); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); onClose(); }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        const all = [...event.currentTarget.querySelectorAll<HTMLElement>('button')];
        all[(all.indexOf(document.activeElement as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
      }}>
      {children}
    </div>,
    document.querySelector('.app')!,
  );
}

type Spot = { x: number; y: number };
/** Below the button, or where the right button was pressed. */
const below = (button: Element): Spot => { const { left, right, bottom } = button.getBoundingClientRect(); return { x: getComputedStyle(button).direction === 'rtl' ? right - 190 : left, y: bottom + 4 }; };

/** What can be done with a chat, from its row and from the heading of the talk. */
function ChatMenu({ one, at, onClose, onRename }: { one: Conversation; at: Spot; onClose: () => void; onRename: () => void }) {
  const text = useText();
  const change = (some: Parameters<typeof engine.changeConversation>[1]): void => { onClose(); void act(() => engine.changeConversation(one.id, some)); };
  return (
    <Menu at={at} label={one.title} onClose={onClose}>
      <button type="button" role="menuitem" onClick={() => { onClose(); onRename(); }}><Icon name="pencil" />{text.rename}</button>
      <button type="button" role="menuitem" data-do="fork" onClick={() => { onClose(); void forkConversation(one.id).then((made) => { if (!made) return; closeList(); focusBox(); }); }}><Icon name="fork" />{text.fork}</button>
      <button type="button" role="menuitem" onClick={() => change({ archived: !one.archived })}><Icon name={one.archived ? 'undo' : 'box'} />{one.archived ? text.unarchive : text.archive}</button>
    </Menu>
  );
}

function Rename({ one, onDone }: { one: Conversation; onDone: () => void }) {
  const text = useText();
  const [name, setName] = useState(one.title);
  const done = useRef(false);
  const end = (keep: boolean): void => {
    if (done.current) return;
    done.current = true;
    if (keep && name.trim() && name !== one.title) void act(() => engine.changeConversation(one.id, { title: name }));
    onDone();
  };
  return <input className="rename" autoFocus dir="auto" maxLength={200} value={name} aria-label={text.rename} onFocus={(event) => event.target.select()} onChange={(event) => setName(event.target.value)} onBlur={() => end(true)}
    onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); end(true); } if (event.key === 'Escape') { event.stopPropagation(); end(false); } }} />;
}

/** The name of the open chat, which is also the way to its menu. */
export function Heading() {
  const text = useText();
  const one = useOffice((office) => office.state.conversations.find((chat) => chat.id === office.conversationId));
  const [menu, setMenu] = useState<Spot | null>(null);
  const [naming, setNaming] = useState(false);
  useEffect(() => { setMenu(null); setNaming(false); }, [one?.id]);
  if (!one) return <h2>{text.newChat}</h2>;
  if (naming) return <Rename one={one} onDone={() => setNaming(false)} />;
  return (
    <h2 onContextMenu={(event) => { event.preventDefault(); setMenu({ x: event.clientX, y: event.clientY }); }}>
      <button type="button" className="titled" aria-haspopup="menu" aria-expanded={menu !== null} title={one.title} onClick={(event) => setMenu(below(event.currentTarget))}><span dir={dirOf(one.title)}>{one.title}</span><Icon name="down" /></button>
      {menu && <ChatMenu one={one} at={menu} onClose={() => setMenu(null)} onRename={() => setNaming(true)} />}
    </h2>
  );
}

function Row({ one }: { one: Conversation }) {
  const text = useText();
  const current = useOffice((office) => office.conversationId === one.id);
  const [naming, setNaming] = useState(false);
  const [menu, setMenu] = useState<Spot | null>(null);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => { if (current) row.current?.scrollIntoView({ block: 'nearest' }); }, [current]);
  if (naming) return <li><Rename one={one} onDone={() => setNaming(false)} /></li>;
  const time = clock(one.lastAt ?? one.createdAt);
  return (
    <li ref={row} onContextMenu={(event) => { event.preventDefault(); setMenu({ x: event.clientX, y: event.clientY }); }}>
      <button type="button" className="open" aria-current={current} title={`${one.title}\n${time}`} onClick={() => { void openConversation(one.id); closeList(); focusBox(); }}>
        <span dir={dirOf(one.title)}>{one.title}</span><time>{time}</time>{one.state && <Sign state={one.state} />}
      </button>
      <IconButton icon="more" label={`${text.more_}: ${one.title}`} aria-haspopup="menu" aria-expanded={menu !== null} onClick={(event) => setMenu(below(event.currentTarget))} />
      {menu && <ChatMenu one={one} at={menu} onClose={() => setMenu(null)} onRename={() => setNaming(true)} />}
    </li>
  );
}

function Group({ project, list, all }: { project: Project; list: Conversation[]; /** While searching nothing is folded. */ all: boolean }) {
  const text = useText();
  const here = useOffice((office) => office.projectId === project.id);
  const current = useOffice((office) => office.conversationId);
  const folded = useColumns((now) => now.folds.includes(project.id)) && !all;
  const [more, setMore] = useState(false);
  const [menu, setMenu] = useState<Spot | null>(null);
  const [sure, setSure] = useState(false);
  const shut = (): void => { setMenu(null); setSure(false); };
  // the open one is always to be seen
  const shown = all ? list : list.filter((one, i) => one.id === current || (!folded && (more || i < FEW)));
  const hidden = folded ? [] : list.filter((one) => !shown.includes(one));
  const loud = folded ? strongest(list.filter((one) => !shown.includes(one))) : null;
  const lost = strongest(hidden);
  const forget = (): void => { shut(); void forgetProject(project.id); };
  return (
    <section aria-label={project.name} data-here={here && current === null}>
      <header onContextMenu={(event) => { event.preventDefault(); setMenu({ x: event.clientX, y: event.clientY }); }}>
        <h3><button type="button" className="fold" aria-expanded={!folded} title={project.folder} onClick={() => foldProject(project.id)}><bdi>{project.name}</bdi><Icon name="down" />{loud && <Sign state={loud} />}</button></h3>
        <IconButton icon="more" label={`${text.more_}: ${project.name}`} aria-haspopup="menu" aria-expanded={menu !== null} onClick={(event) => setMenu(below(event.currentTarget))} />
        <IconButton icon="plus" label={text.newIn(project.name)} onClick={() => { startConversation(project.id); closeList(); focusBox(); }} />
      </header>
      {menu && <Menu key={String(sure)} at={menu} label={project.name} onClose={shut}>
        {sure ? <>
          <p>{text.forgetSure(project.name)}</p>
          <button type="button" role="menuitem" onClick={shut}>{text.cancel}</button>
          <button type="button" role="menuitem" className="remove" onClick={forget}><Icon name="close" />{text.forgetProject}</button>
        </> : <>
          <button type="button" role="menuitem" onClick={() => { shut(); openNotes(project.id); }}><Icon name="note" />{text.notes}</button>
          <p className="soft"><Icon name="folder" /><code dir="ltr">{project.folder}</code></p>
          {!sample && <button type="button" role="menuitem" className="remove" onClick={() => setSure(true)}><Icon name="close" />{text.forgetProject}</button>}
        </>}
      </Menu>}
      {shown.length > 0 && <ul>{shown.map((one) => <Row key={one.id} one={one} />)}</ul>}
      {(hidden.length > 0 || (more && !folded && !all && list.length > FEW)) && <button type="button" className="rest" onClick={() => setMore(!more)}>{more ? text.showLess : text.showMore(number(hidden.length))}{lost && <Sign state={lost} />}</button>}
    </section>
  );
}

export function Chats() {
  const text = useText();
  const state = useOffice((office) => office.state);
  const over = useColumns((now) => now.over);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<string[]>([]);
  useEffect(() => {
    let here = true;
    const timer = setTimeout(() => void engine.search(query).then((ids) => { if (here) setFound(ids); }, () => {}), 150);
    return () => { here = false; clearTimeout(timer); };
  }, [query]);
  const wanted = query.trim().toLowerCase();
  const fits = (one: Conversation): boolean => !wanted || one.title.toLowerCase().includes(wanted) || found.includes(one.id);
  const groups = grouped(state).map(({ project, list }) => ({ project, list: list.filter(fits) })).filter(({ list }) => list.length || !wanted);
  const old = newest(state.conversations.filter((one) => one.archived && fits(one) && state.projects.some((project) => project.id === one.projectId)));
  // a click beside it closes it; its own button, menus and windows are not beside it
  useEffect(() => {
    if (!over) return;
    const away = (event: PointerEvent): void => { if (event.target instanceof Element && !event.target.closest('.chats, .little, dialog, [data-do=list]')) closeList(); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [over]);
  return (
    <nav className="chats" data-over={over} aria-label={text.chats} onKeyDown={(event) => { if (event.key !== 'Escape' || !over) return; event.stopPropagation(); closeList(); focusBox(); }}>
      <div className="top">
        <button type="button" className="fresh-chat" onClick={() => { startConversation(); closeList(); focusBox(); }}><Icon name="plus" />{text.newChat}</button>
      </div>
      <label className="search"><Icon name="search" /><input type="search" dir="auto" autoFocus={over} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={text.search} aria-label={text.search} /></label>
      <div className="lines">
        {!groups.some(({ list }) => list.length) && !old.length && <p className="soft">{wanted ? text.nothingFound : text.noChats}</p>}
        {groups.map(({ project, list }) => <Group key={project.id} project={project} list={list} all={wanted !== ''} />)}
        {!sample && !wanted && <button type="button" className="rest" onClick={() => void addProject().then((id) => { if (id) closeList(); })}><Icon name="plus" />{text.addProject}</button>}
        {old.length > 0 && <details open={wanted !== '' || undefined}><summary>{text.archived} ({number(old.length)}){old.some((one) => one.state === 'waits') && <Sign state="waits" />}</summary><ul>{old.map((one) => <Row key={one.id} one={one} />)}</ul></details>}
      </div>
    </nav>
  );
}
