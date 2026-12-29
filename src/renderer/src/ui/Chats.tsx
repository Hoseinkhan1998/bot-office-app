// The list of conversations by project: one line each, quiet until something waits.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { aboveOf, below as under, DEEPEST, families, type Family, type Placed } from '../../../shared/chats';
import type { Conversation, Project } from '../../../shared/engine-types';
import { closeList, fold, useColumns } from '../columns';
import { sample } from '../sample';
import { act, addProject, engine, forgetProject, forkConversation, grouped, onGone, openConversation, openNotes, startConversation, useOffice } from '../store';
import { clock, number, useText } from '../text';
import { focusBox } from './Pop';
import { dirOf, Icon, IconButton } from './parts';

/** A name inside a line of words; the end is cut only when it is long. */
export const short = (title: string): string => (title.length > 34 ? `${title.slice(0, 32).trimEnd()}…` : title);

type State = NonNullable<Conversation['state']>;
/** The most important first. */
const WEIGHT: State[] = ['waits', 'failed', 'new', 'works'];
/** So many of a project are shown at first. */
const FEW = 6;

/** Something the CEO has not seen, or it went wrong. */
const news = (one: Conversation): boolean => one.unread === true || one.state === 'failed';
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
function Menu({ at, label, onClose, children }: { at: Spot; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(at);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const menu = ref.current!;
    const before = document.activeElement;
    menu.showPopover();
    const { width, height } = menu.getBoundingClientRect();
    const [x, y] = [Math.max(6, Math.min(at.end ? at.x - width : at.x, innerWidth - width - 6)), Math.max(6, Math.min(at.y, innerHeight - height - 6))];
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

type Spot = { x: number; y: number; /** The menu ends there and does not begin there. */ end?: boolean };
/** Below the button, or where the right button was pressed. */
const below = (button: Element): Spot => { const { left, right, bottom } = button.getBoundingClientRect(); return getComputedStyle(button).direction === 'rtl' ? { x: right, y: bottom + 4, end: true } : { x: left, y: bottom + 4 }; };

/** The chat that was archived a moment ago. */
const useArchived = create<{ one: Conversation | null }>()(() => ({ one: null }));
onGone.push((chats) => { if (chats.includes(useArchived.getState().one?.id ?? '')) useArchived.setState({ one: null }); });

const askDelete = (chats: string[], all = false): void => useOffice.setState({ window: { kind: 'delete', chats, all } });
/** So long one can take it back at once. */
const OFFERED = 9000;

export function Archived() {
  const text = useText();
  const { one } = useArchived();
  const [held, setHeld] = useState(false);
  const away = (): void => useArchived.setState({ one: null });
  useEffect(() => {
    if (!one || held) return;
    const timer = setTimeout(away, OFFERED);
    return () => clearTimeout(timer);
  }, [one, held]);
  if (!one) return null;
  return (
    <div className="archived" role="status" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}>
      <Icon name="box" /><span><bdi>{text.wasArchived(short(one.title))}</bdi></span>
      <button type="button" onClick={() => { away(); setHeld(false); void act(() => engine.changeConversation(one.id, { archived: false })); }}>{text.undone}</button>
    </div>
  );
}

/** What can be done with a chat, from its row and from the heading of the talk. */
function ChatMenu({ one, at, notes = false, onClose, onRename }: { one: Conversation; at: Spot; /** Also the way to the notes of its project. */ notes?: boolean; onClose: () => void; onRename: () => void }) {
  const text = useText();
  const conversations = useOffice((office) => office.state.conversations);
  const change = async (some: Parameters<typeof engine.changeConversation>[1]): Promise<void> => {
    onClose();
    const done = await act(async () => { await engine.changeConversation(one.id, some); return true; });
    if (done && some.archived !== undefined) useArchived.setState({ one: some.archived ? one : null });
  };
  const above = conversations.find((other) => other.id === one.under);
  const along = under(one.id, conversations).filter((other) => !other.archived).length;
  return (
    <Menu at={at} label={one.title} onClose={onClose}>
      {!one.archived && <>
        <button type="button" role="menuitem" data-do="pin" onClick={() => void change({ pinned: !one.pinned })}><Icon name="pin" />{one.pinned ? text.unpin : text.pin}</button>
        <button type="button" role="menuitem" data-do="unread" onClick={() => void change({ unread: !news(one) })}><Icon name="dot" />{news(one) ? text.read : text.unread}</button>
        <hr />
      </>}
      <button type="button" role="menuitem" data-do="rename" onClick={() => { onClose(); onRename(); }}><Icon name="pencil" />{text.rename}</button>
      <button type="button" role="menuitem" data-do="fork" onClick={() => { onClose(); void forkConversation(one.id).then((made) => { if (!made) return; closeList(); focusBox(); }); }}><Icon name="fork" />{text.fork}</button>
      {above && <button type="button" role="menuitem" data-do="out" onClick={() => void change({ out: !one.out })}><Icon name={one.out ? 'under' : 'above'} /><span>{(one.out ? text.putBack : text.takeOut)(short(above.title))}</span></button>}
      <hr />
      {notes && <button type="button" role="menuitem" data-do="notes" onClick={() => { onClose(); openNotes(one.projectId); }}><Icon name="note" />{text.notes}</button>}
      <button type="button" role="menuitem" data-do="save" onClick={() => { onClose(); void act(() => engine.saveConversation(one.id)); }}><Icon name="save" />{text.saveTalk}</button>
      <hr />
      <button type="button" role="menuitem" data-do="archive" onClick={() => void change({ archived: !one.archived })}><Icon name={one.archived ? 'undo' : 'box'} /><span>{one.archived ? text.unarchive : text.archive}{!one.archived && along > 0 && <small> ({text.withForks(number(along))})</small>}</span></button>
      <hr />
      <button type="button" role="menuitem" className="remove" data-do="delete" onClick={() => { onClose(); askDelete([one.id]); }}><Icon name="bin" />{text.deleting.menu}</button>
    </Menu>
  );
}

function Rename({ one, onDone }: { one: Conversation; onDone: () => void }) {
  const text = useText();
  // it may get a name of its own while the CEO is still in this box; what was not touched is not kept over it
  const [old] = useState(one.title);
  const [name, setName] = useState(old);
  const done = useRef(false);
  const end = (keep: boolean): void => {
    if (done.current) return;
    done.current = true;
    if (keep && name.trim() && name !== old) void act(() => engine.changeConversation(one.id, { title: name }));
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
      {menu && <ChatMenu notes one={one} at={menu} onClose={() => setMenu(null)} onRename={() => setNaming(true)} />}
    </h2>
  );
}

interface Line extends Placed { /** How many lie under it, and whether they are hidden. */ forks: number; folded: boolean; /** Its own state, or the strongest of those that are hidden under it. */ sign: State | null }

function Row({ chat: one, depth, soft, forks, folded, sign }: Line) {
  const text = useText();
  const above = useOffice((office) => office.state.conversations.find((chat) => chat.id === aboveOf(one)));
  const current = useOffice((office) => office.conversationId === one.id);
  const [naming, setNaming] = useState(false);
  const [menu, setMenu] = useState<Spot | null>(null);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => { if (current) row.current?.scrollIntoView({ block: 'nearest' }); }, [current]);
  if (naming) return <li><Rename one={one} onDone={() => setNaming(false)} /></li>;
  const time = clock(one.lastAt ?? one.createdAt);
  return (
    <li ref={row} data-depth={Math.min(depth, DEEPEST)} data-soft={soft} onContextMenu={(event) => { event.preventDefault(); setMenu({ x: event.clientX, y: event.clientY }); }}>
      <button type="button" className="open" data-chat={one.id} data-forks={forks > 0 ? (folded ? 'hidden' : 'shown') : undefined} aria-level={depth + 1} aria-current={current} title={`${one.title}\n${above ? `${text.forkOf(above.title)}\n` : ''}${time}`} onKeyDown={(event) => { if (event.key !== 'F2' && event.key !== 'Delete') return; event.preventDefault(); if (event.key === 'F2') setNaming(true); else askDelete([one.id]); }} onClick={() => { void openConversation(one.id); closeList(); focusBox(); }}>
        {above && <Icon name="fork" />}<span dir={dirOf(one.title)}>{one.title}</span><time>{time}</time>{one.pinned && !one.archived && <Icon name="pin" />}{sign && <Sign state={sign} />}
      </button>
      {forks > 0 && <button type="button" className="twist" aria-expanded={!folded} aria-label={folded ? text.showForks(number(forks)) : text.hideForks} data-tip={folded ? text.showForks(number(forks)) : text.hideForks} onClick={() => fold(one.id)}>{folded && number(forks)}<Icon name="down" /></button>}
      <IconButton icon="more" label={`${text.more_}: ${one.title}`} aria-haspopup="menu" aria-expanded={menu !== null} onClick={(event) => setMenu(below(event.currentTarget))} />
      {menu && <ChatMenu one={one} at={menu} onClose={() => setMenu(null)} onRename={() => setNaming(true)} />}
    </li>
  );
}

/** The lines of a family. What is folded away is hidden, but never the open chat. `all`: nothing is folded. */
function lines(family: Family, folds: string[], current: string | null, all: boolean): Line[] {
  const shown: Line[] = [];
  let away: { line: Line; depth: number } | null = null;
  for (const [i, one] of family.entries()) {
    if (away && one.depth <= away.depth) away = null;
    const { state } = one.chat;
    if (away) {
      if (one.chat.id !== current) { away.line.sign = strongest([one.chat, ...(away.line.sign ? [{ ...one.chat, state: away.line.sign }] : [])]); continue; }
      shown.push({ ...one, depth: away.depth + 1, forks: 0, folded: false, sign: state ?? null });
      continue;
    }
    const end = family.findIndex((other, n) => n > i && other.depth <= one.depth);
    const forks = (end < 0 ? family.length : end) - i - 1;
    const line: Line = { ...one, forks, folded: !all && forks > 0 && folds.includes(one.chat.id), sign: state ?? null };
    shown.push(line);
    if (line.folded) away = { line, depth: one.depth };
  }
  return shown;
}

function Group({ project, pinned, rest, all }: { project: Project; pinned: Family[]; rest: Family[]; /** While searching nothing is folded. */ all: boolean }) {
  const text = useText();
  const here = useOffice((office) => office.projectId === project.id);
  const current = useOffice((office) => office.conversationId);
  const folds = useColumns((now) => now.folds);
  const folded = folds.includes(project.id) && !all;
  const [more, setMore] = useState(false);
  const [menu, setMenu] = useState<Spot | null>(null);
  const [sure, setSure] = useState(false);
  const shut = (): void => { setMenu(null); setSure(false); };
  // the open one is always to be seen
  const mine = (family: Family): Family => family.filter(({ chat }) => chat.id === current);
  // what is pinned is seen even while the project is folded
  const shown = folded ? rest.map(mine).map((family) => family.map((one) => ({ ...one, depth: 0 }))) : rest.filter((family, i) => all || more || i < FEW || mine(family).length > 0);
  const hidden = folded ? [] : rest.filter((family) => !shown.includes(family));
  const loud = folded ? strongest(rest.flat().map(({ chat }) => chat).filter((chat) => chat.id !== current)) : null;
  const lost = strongest(hidden.flat().map(({ chat }) => chat));
  const list = [...pinned, ...shown].flatMap((family) => lines(family, folds, current, all));
  const unread = [...pinned, ...rest].flat().some(({ chat }) => news(chat));
  const forget = (): void => { shut(); void forgetProject(project.id); };
  return (
    <section aria-label={project.name} data-here={here && current === null}>
      <header onContextMenu={(event) => { event.preventDefault(); setMenu({ x: event.clientX, y: event.clientY }); }}>
        <h3><button type="button" className="fold" aria-expanded={!folded} title={project.folder} onClick={() => fold(project.id)}><bdi>{project.name}</bdi><Icon name="down" />{loud && <Sign state={loud} />}</button></h3>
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
          {unread && <button type="button" role="menuitem" data-do="read-all" onClick={() => { shut(); void act(() => engine.readAll(project.id)); }}><Icon name="check" />{text.readAll}</button>}
          <button type="button" role="menuitem" data-do="folder" onClick={() => { shut(); void act(() => engine.showFolder(project.id)); }}><Icon name="folder" />{text.showFolder}</button>
          <p className="soft"><code dir="ltr">{project.folder}</code></p>
          {!sample && <button type="button" role="menuitem" className="remove" onClick={() => setSure(true)}><Icon name="close" />{text.forgetProject}</button>}
        </>}
      </Menu>}
      {list.length > 0 && <ul>{list.map((one) => <Row key={one.chat.id} {...one} />)}</ul>}
      {(hidden.length > 0 || (more && !folded && !all && rest.length > FEW)) && <button type="button" className="rest" onClick={() => setMore(!more)}>{more ? text.showLess : text.showMore(number(hidden.length))}{lost && <Sign state={lost} />}</button>}
    </section>
  );
}

/** Up and down through the lines; to the side it opens what is folded, or folds it, or goes to the one above. */
function walk(event: KeyboardEvent<HTMLDivElement>): void {
  const at = event.target as HTMLElement;
  if (!at.matches('.open, .fold, .rest, summary') || event.ctrlKey || event.altKey) return;
  const all = [...event.currentTarget.querySelectorAll<HTMLElement>('.open, .fold, .rest, summary')].filter((one) => one.offsetParent);
  const forward = getComputedStyle(at).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight', back = forward === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
  const here = all.indexOf(at);
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') all[here + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
  else if (event.key === 'Home' || event.key === 'End') all.at(event.key === 'Home' ? 0 : -1)?.focus();
  else if (event.key === forward || event.key === back) {
    const open = event.key === forward;
    const isFold = at.classList.contains('fold');
    const folded = isFold ? at.getAttribute('aria-expanded') === 'false' : at.dataset['forks'] === 'hidden';
    const can = isFold || at.dataset['forks'] !== undefined;
    if (at.tagName === 'SUMMARY') { if (at.parentElement!.hasAttribute('open') !== open) at.click(); }
    else if (can && folded === open) { if (isFold) at.click(); else fold(at.dataset['chat']!); }
    else if (!open && at.dataset['chat']) all.slice(0, here).findLast((one) => !one.matches('.open') || Number(one.getAttribute('aria-level')) < Number(at.getAttribute('aria-level')))?.focus();
  } else return;
  event.preventDefault();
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
  const groups = grouped(state, wanted ? fits : undefined).filter(({ list }) => list.length || !wanted);
  const old = state.conversations.filter((one) => one.archived && fits(one) && state.projects.some((project) => project.id === one.projectId));
  const folds = useColumns((now) => now.folds);
  const current = useOffice((office) => office.conversationId);
  const stored = families(old.map((one) => ({ ...one, pinned: undefined })), state.conversations).rest.flatMap((family) => lines(family, folds, current, wanted !== ''));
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
      <div className="lines" onKeyDown={walk}>
        {!groups.some(({ list }) => list.length) && !old.length && <p className="soft">{wanted ? text.nothingFound : text.noChats}</p>}
        {groups.map(({ project, pinned, rest }) => <Group key={project.id} project={project} pinned={pinned} rest={rest} all={wanted !== ''} />)}
        {!sample && !wanted && <button type="button" className="rest" onClick={() => void addProject().then((id) => { if (id) closeList(); })}><Icon name="plus" />{text.addProject}</button>}
        {old.length > 0 && <div className="stored">{!wanted && <button type="button" className="rest" data-do="delete-all" aria-label={text.deleting.all} data-tip={text.deleting.all} onClick={() => askDelete(old.map((one) => one.id), true)}><Icon name="bin" />{text.deleting.allShort}</button>}<details open={wanted !== '' || undefined}><summary>{text.archived} ({number(old.length)}){old.some((one) => one.state === 'waits') && <Sign state="waits" />}</summary><ul>{stored.map((one) => <Row key={one.chat.id} {...one} />)}</ul></details></div>}
      </div>
    </nav>
  );
}
