// The list of conversations by project: one line each, quiet until something waits.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Conversation, Project } from '../../../shared/engine-types';
import { closeList, foldProject, toggleList, useColumns } from '../columns';
import { sample } from '../sample';
import { act, addProject, engine, forkConversation, grouped, newest, openConversation, startConversation, useOffice } from '../store';
import { clock, number, useText } from '../text';
import { focusBox } from './Composer';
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
  return (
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
    </div>
  );
}

type Spot = { x: number; y: number };
/** Below the button, or where the right button was pressed. */
const below = (button: Element): Spot => { const { left, right, bottom } = button.getBoundingClientRect(); return { x: getComputedStyle(button).direction === 'rtl' ? right - 190 : left, y: bottom + 4 }; };

function Row({ one }: { one: Conversation }) {
  const text = useText();
  const current = useOffice((office) => office.conversationId === one.id);
  const [name, setName] = useState<string | null>(null);
  const [menu, setMenu] = useState<Spot | null>(null);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => { if (current) row.current?.scrollIntoView({ block: 'nearest' }); }, [current]);
  const change = (some: Parameters<typeof engine.changeConversation>[1]): void => { setMenu(null); void act(() => engine.changeConversation(one.id, some)); };
  const save = (): void => { if (name?.trim() && name !== one.title) change({ title: name }); setName(null); };
  if (name !== null) return <li><input autoFocus dir="auto" maxLength={200} value={name} aria-label={text.rename} onFocus={(event) => event.target.select()} onChange={(event) => setName(event.target.value)} onBlur={save} onKeyDown={(event) => { if (event.key === 'Enter') save(); if (event.key === 'Escape') { event.stopPropagation(); setName(null); } }} /></li>;
  const time = clock(one.lastAt ?? one.createdAt);
  return (
    <li ref={row} onContextMenu={(event) => { event.preventDefault(); setMenu({ x: event.clientX, y: event.clientY }); }}>
      <button type="button" className="open" aria-current={current} title={`${one.title}\n${time}`} onClick={() => { void openConversation(one.id); closeList(); focusBox(); }}>
        <span dir={dirOf(one.title)}>{one.title}</span><time>{time}</time>{one.state && <Sign state={one.state} />}
      </button>
      <IconButton icon="more" label={`${text.more_}: ${one.title}`} aria-haspopup="menu" aria-expanded={menu !== null} onClick={(event) => setMenu(below(event.currentTarget))} />
      {menu && <Menu at={menu} label={one.title} onClose={() => setMenu(null)}>
        <button type="button" role="menuitem" onClick={() => { setMenu(null); setName(one.title); }}><Icon name="pencil" />{text.rename}</button>
        <button type="button" role="menuitem" data-do="fork" onClick={() => { setMenu(null); void forkConversation(one.id).then((made) => { if (!made) return; closeList(); focusBox(); }); }}><Icon name="fork" />{text.fork}</button>
        <button type="button" role="menuitem" onClick={() => change({ archived: !one.archived })}><Icon name={one.archived ? 'undo' : 'box'} />{one.archived ? text.unarchive : text.archive}</button>
      </Menu>}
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
  const forget = (): void => { shut(); void act(async () => { await engine.removeProject(project.id); if (useOffice.getState().projectId === project.id) useOffice.setState({ projectId: null, conversationId: null, timeline: [] }); }); };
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
          <button type="button" role="menuitem" onClick={() => { shut(); useOffice.setState({ window: { kind: 'notes', project: project.id } }); }}><Icon name="note" />{text.notes}</button>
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
  const old = newest(state.conversations.filter((one) => one.archived && fits(one)));
  return (
    <nav className="chats" data-over={over} aria-label={text.chats} onKeyDown={(event) => { if (event.key !== 'Escape' || !over) return; event.stopPropagation(); closeList(); focusBox(); }}>
      <div className="top">
        <button type="button" className="fresh-chat" onClick={() => { startConversation(); closeList(); focusBox(); }}><Icon name="plus" />{text.newChat}</button>
        <IconButton icon="panel" label={text.hideChats} data-do="list" onClick={toggleList} />
      </div>
      <label className="search"><Icon name="search" /><input type="search" dir="auto" autoFocus={over} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={text.search} aria-label={text.search} /></label>
      <div className="lines">
        {!groups.some(({ list }) => list.length) && !old.length && <p className="soft">{wanted ? text.nothingFound : text.noChats}</p>}
        {groups.map(({ project, list }) => <Group key={project.id} project={project} list={list} all={wanted !== ''} />)}
        {!sample && !wanted && <button type="button" className="rest" onClick={() => void addProject().then((id) => { if (id) closeList(); })}><Icon name="plus" />{text.addProject}</button>}
        {old.length > 0 && <details open={wanted !== '' || undefined}><summary>{text.archived} ({number(old.length)})</summary><ul>{old.map((one) => <Row key={one.id} one={one} />)}</ul></details>}
      </div>
    </nav>
  );
}
