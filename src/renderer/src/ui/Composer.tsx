// The box to write in. Everything a message can carry is behind one "+", and three small choices stand beside it.
import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode } from 'react';
import type { PageItem } from '../../../shared/browser-types';
import { LEVELS, MOST_ATTACHED, type Attachment, type EmployeeInput, type SentFile } from '../../../shared/engine-types';
import { itemFiles, itemText, markWords } from '../../../shared/page-item';
import { Problem } from '../../../shared/problem';
import { useColumns } from '../columns';
import { sample } from '../sample';
import { act, addressee, conversationFor, engine, loadSkills, mates, NOTHING, startConversation, useOffice, writeTo, type Cargo } from '../store';
import { number, percent, sizeOf, TOOLS, useText } from '../text';
import { attach, browser, startMarking, useWeb, web } from '../web';
import { FullSure } from './Full';
import { dirOf, Face, Icon, IconButton, nameOf, Zoom, useModels, usePerson, type Person } from './parts';
import { ModelFields } from './People';
import { Quotas } from './Windows';

const PICTURES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
/** Longer texts are read by the person themselves, from a copy. */
const MOST_INLINE = 100_000;
const MOST_FILES = 10;
const TEXTS = /\.(txt|md|csv|json|xml|ya?ml|toml|ini|log|js|ts|jsx|tsx|css|html?|py|java|c|h|cpp|cs|go|rs|rb|php|sql|sh|ps1|bat|srt)$/i;

const load = (change: (old: Cargo) => Partial<Cargo>): void => useOffice.setState((old) => ({ cargo: { ...old.cargo, ...change(old.cargo) } }));
export const focusBox = (): void => { setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 0); };

/** Puts something that was already said into the box, with everything it carried. */
export async function sayAgain(said: { text: string; files?: SentFile[]; skills?: { id: string; name: string }[]; plan?: boolean }): Promise<void> {
  const files = (await Promise.all((said.files ?? []).map(async (file): Promise<Attachment[]> => {
    const found = await engine.attachment(file.id).catch(() => null);
    return found ? [{ ...found, ...(file.page && { page: true }), ...(file.size !== undefined && { kept: file.id, size: file.size }) }] : [];
  }))).flat();
  useOffice.setState((old) => ({ draft: said.text, cargo: { ...old.cargo, files, skills: said.skills ?? [], plan: said.plan === true } }));
  focusBox();
}

/** Something of a page. It shows every word that goes along, so nothing hidden travels. */
function PageCard({ item, onDrop, onPlain }: { item: PageItem; onDrop: () => void; onPlain: () => void }) {
  const text = useText();
  const picture = item.kind === 'errors' ? null : item.picture;
  if (item.kind === 'marked') return (
    <article className="page-card marked" aria-label={text.web.items.marked}>
      <header><b className="grow">{text.web.items.marked}</b><IconButton icon="close" label={`${text.remove} ${text.web.items.marked}`} onClick={onDrop} /></header>
      <Zoom src={`data:image/jpeg;base64,${item.picture}`} name={text.web.items.marked} />
      {markWords([item]) && <p className="soft" dir={dirOf(markWords([item]))}>{markWords([item])}</p>}
      <details><summary>{text.web.marks.along}</summary><pre dir="ltr" tabIndex={0}>{itemText(item)}</pre></details>
    </article>
  );
  return (
    <article className="page-card" aria-label={text.web.items[item.kind]}>
      {picture && <img src={`data:image/jpeg;base64,${picture}`} alt={text.web.items.picture} />}
      <div className="grow"><b>{text.web.items[item.kind]}</b><pre dir="ltr" tabIndex={0}>{itemText(item)}</pre>
        {item.kind === 'element' && picture && <button type="button" className="text" onClick={onPlain}>{text.web.withoutPicture}</button>}</div>
      <IconButton icon="close" label={`${text.remove} ${text.web.items[item.kind]}`} onClick={onDrop} />
    </article>
  );
}

interface Option { key: string; group: string; name: string; note?: ReactNode; face?: ReactNode; sign?: ReactNode; pick: () => void }

/** A list above the box. The keyboard stays in the message; the list only listens. */
function Options({ list, label, start = 0, onClose }: { list: Option[]; label: string; start?: number; onClose: () => void }) {
  const [at, setAt] = useState(start);
  const box = useRef<HTMLUListElement>(null);
  const first = list[0]?.key, many = list.length;
  useEffect(() => setAt(start), [first, many]);
  useEffect(() => { box.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  useEffect(() => {
    const key = (event: KeyboardEvent): void => {
      if (event.isComposing || !list.length) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') setAt((old) => (old + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length);
      else if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') list[Math.min(at, list.length - 1)]!.pick();
      else if (event.key === 'Escape') onClose();
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    const away = (event: PointerEvent): void => { if (!box.current?.parentElement?.contains(event.target as Node)) onClose(); };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', away, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', away, true); };
  });
  if (!list.length) return null;
  return (
    <ul role="listbox" aria-label={label} ref={box}>{list.map((one, i) => (
      <li key={one.key} role="option" aria-selected={i === at}>
        {one.group !== list[i - 1]?.group && <small className="group" role="presentation">{one.group}</small>}
        <button type="button" tabIndex={-1} onPointerMove={() => setAt(i)} onClick={one.pick}>
          {one.face}<span className="grow"><b><bdi>{one.name}</bdi></b>{one.note && <small>{one.note}</small>}</span>{one.sign}
        </button>
      </li>))}
    </ul>
  );
}

type Which = 'plus' | 'model' | 'level' | 'memory';
/** A small window above the box, opened by its button. */
function Pop({ which, open, onOpen, label, face, className, children }: { which: Which; open: Which | null; onOpen: (which: Which | null) => void; label: string; face: ReactNode; className: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const here = open === which;
  useEffect(() => {
    if (!here) return;
    box.current?.querySelector<HTMLElement>('.pop button, .pop select')?.focus();
    const away = (event: PointerEvent): void => { if (!box.current?.contains(event.target as Node)) onOpen(null); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [here]);
  return (
    <div className="popper" ref={box} onKeyDown={(event) => {
      if (!here) return;
      if (event.key === 'Escape') { event.stopPropagation(); onOpen(null); focusBox(); }
      if (which === 'plus' && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault();
        const all = [...box.current!.querySelectorAll<HTMLElement>('.pop button:not(:disabled)')];
        all[(all.indexOf(document.activeElement as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
      }
    }}>
      <button type="button" className={className} aria-haspopup={which === 'plus' ? 'menu' : 'dialog'} aria-expanded={here} aria-label={label} title={label} onClick={() => onOpen(here ? null : which)}>{face}</button>
      {here && <div className="pop" data-pop={which} role={which === 'plus' ? 'menu' : 'dialog'} aria-label={label}>{children}</div>}
    </div>
  );
}

function Choice({ icon, name, note, onClick, on }: { icon: Parameters<typeof Icon>[0]['name']; name: string; note: string; onClick: () => void; on?: boolean }) {
  return <button type="button" role={on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={on} onClick={onClick}><Icon name={icon} /><span className="grow"><b>{name}</b><small>{note}</small></span>{on && <Icon name="check" />}</button>;
}

/** The same person with something changed; what the engine finds out by itself stays out. */
async function savePerson(person: Person, some: Partial<EmployeeInput>): Promise<void> {
  const { activity: _a, taskId: _t, removed: _r, ...rest } = person;
  await act(() => engine.saveEmployee({ ...rest, ...some }));
}

/** Model and effort. A person without a model gets one only when the user chooses. */
function ModelChoice({ person, name }: { person: Person; name: string }) {
  const text = useText();
  const [chosen, setChosen] = useState({ model: person.model, effort: person.effort });
  return (
    <>
      <div className="fields"><ModelFields provider={person.provider} model={chosen.model} effort={chosen.effort} onChange={(model, effort) => { const first = !chosen.model; setChosen({ model, effort }); if (!first) void savePerson(person, { model, effort }); }} /></div>
      <p className="soft">{text.box.changes(name)}</p>
    </>
  );
}

function LevelChoice({ person, name }: { person: Person; name: string }) {
  const text = useText();
  const people = useOffice((office) => office.state.employees);
  const [sure, setSure] = useState(false);
  const choose = (level: Person['level'], agreed = person.agreed): void => {
    if (level === 'full' && !agreed) return setSure(true);
    // only someone with a higher level may answer for another
    const approver = people.find((one) => one.id === person.approver);
    void savePerson(person, { level, ...(agreed && { agreed }), ...(approver && LEVELS.indexOf(approver.level) <= LEVELS.indexOf(level) && { approver: 'ceo' }) });
  };
  return (
    <>
      <div className="levels" role="radiogroup" aria-label={text.permission}>{LEVELS.map((level) => <button key={level} type="button" role="radio" aria-checked={person.level === level} onClick={() => choose(level)}><span className="grow"><b>{text.levels[level]}</b><small>{text.levelNotes[level]}</small></span>{person.level === level && <Icon name="check" />}</button>)}</div>
      <p className="soft">{text.box.changes(name)}</p>
      {sure && <FullSure name={name} onClose={() => setSure(false)} onYes={() => { setSure(false); choose('full', true); }} />}
    </>
  );
}

function Ring({ part }: { part: number }) {
  const around = 2 * Math.PI * 7;
  return <svg className="ring" viewBox="0 0 20 20" aria-hidden="true" data-full={part >= 0.8}><circle cx="10" cy="10" r="7" /><circle cx="10" cy="10" r="7" strokeDasharray={`${around * Math.min(1, part)} ${around}`} transform="rotate(-90 10 10)" /></svg>;
}

/** Messages that wait until the one they go to is done. */
function InLine({ onBack }: { onBack: (back: Awaited<ReturnType<typeof engine.takeBack>>) => void }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const conversationId = useOffice((office) => office.conversationId);
  const mine = state.queue.filter((one) => one.conversationId === conversationId);
  if (!mine.length) return null;
  return (
    <ul className="in-line">{mine.map((one) => (
      <li key={one.id}>
        <span className="chip">{one.plan ? text.box.plan : text.inLine}</span>
        <span className="grow" dir={dirOf(one.text)}>{one.text || [...one.files, ...(one.skills ?? [])].map((file) => file.name).join(', ')}</span>
        <small>{text.to} <bdi>{nameOf(state, one.to, text)}</bdi></small>
        {!one.plan && <button type="button" className="text" onClick={() => void act(() => engine.sendNow(one.id))}>{text.sendNow}</button>}
        <button type="button" className="text" onClick={() => void act(() => engine.takeBack(one.id)).then((back) => { if (back) onBack(back); })}>{text.takeBack}</button>
      </li>))}
    </ul>
  );
}

const quoted = (path: string): string => (/\s/.test(path) ? `@"${path}"` : `@${path}`);

export function Composer() {
  const text = useText();
  const say = text.box;
  const state = useOffice((office) => office.state);
  const projectId = useOffice((office) => office.projectId);
  const conversationId = useOffice((office) => office.conversationId);
  const conversation = state.conversations.find((one) => one.id === conversationId);
  const to = useOffice(addressee);
  const person = usePerson(to);
  const name = nameOf(state, to, text);
  const works = state.works.some((one) => one.employeeId === to && one.conversationId === conversationId);
  const draft = useOffice((office) => office.draft);
  const cargo = useOffice((office) => office.cargo);
  const skills = useOffice((office) => office.skills[projectId ?? '']);
  const quota = useOffice((office) => (person ? office.accounts[person.provider]?.quota : undefined));
  const pageOpen = useOffice((office) => office.browser);
  const pageHere = useWeb((now) => pageOpen && now.state.tabs.some((one) => one.id === now.state.active && one.url !== '' && !one.fault));
  const items = useWeb((now) => now.items);
  const [picking, setPicking] = useState(false);
  const [hushed, setHushed] = useState(false);
  const [caret, setCaret] = useState(0);
  const [pop, setPop] = useState<Which | null>(null);
  const [found, setFound] = useState<{ path: string; folder: boolean }[]>([]);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const talk = useColumns((now) => now.layout.talk);
  const area = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const drop = (item: PageItem): void => useWeb.setState((old) => ({ items: old.items.filter((one) => one !== item) }));
  const all = [...cargo.files, ...items.flatMap(itemFiles)];
  const crowded = all.length > MOST_FILES;
  const pictures = all.some((file) => file.mime.startsWith('image/'));
  const { models } = useModels(pictures ? person?.provider : undefined);
  const blind = pictures && models?.find((one) => (person?.model ? one.id === person.model : one.isDefault))?.images === false;
  const folders = conversation ? conversation.folders ?? [] : cargo.folders;
  const memory = conversation?.memory?.[to];
  const full = draft.trim() !== '' || all.length > 0 || cargo.skills.length > 0;

  useEffect(() => { area.current?.focus(); }, []);
  useLayoutEffect(() => {
    const box = area.current!;
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, 180)}px`;
  }, [draft, talk]);

  // ---- what is being typed just before the caret
  const before = draft.slice(0, Math.min(caret, draft.length));
  const whom = picking ? '' : hushed ? null : /^@([^\n]{0,40})$/.exec(before)?.[1] ?? null;
  const path = picking || hushed ? null : /(?:^|\s)@([^\s@"]*)$/.exec(before)?.[1] ?? null;
  const slash = picking || hushed ? null : /(?:^|\s)\/([^\s/]*)$/.exec(before)?.[1] ?? null;
  useEffect(() => {
    if (path === null || !projectId) return setFound([]);
    let here = true;
    const timer = setTimeout(() => void engine.findFiles(projectId, path).then((list) => { if (here) setFound(list); }, () => {}), 80);
    return () => { here = false; clearTimeout(timer); };
  }, [path, projectId]);
  useEffect(() => { if (slash !== null) void loadSkills(projectId); }, [slash === null, projectId]);

  /** Puts something in the place of the last letters before the caret. */
  const replace = (length: number, by: string): void => {
    const start = before.length - length;
    useOffice.setState({ draft: draft.slice(0, start) + by + draft.slice(before.length) });
    setPicking(false);
    setTimeout(() => { area.current?.focus(); area.current?.setSelectionRange(start + by.length, start + by.length); setCaret(start + by.length); }, 0);
  };
  /** Begins a search from the menu, as if its sign had been typed. */
  const begin = (sign: '@' | '/'): void => { setPop(null); setHushed(false); replace(0, `${before && !/\s$/.test(before) ? ' ' : ''}${sign}`); };

  const pickFiles = (): void => { setPop(null); picker.current?.click(); };
  const addFolder = async (): Promise<void> => {
    setPop(null);
    const folder = await act(() => engine.pickFolder());
    if (folder && !folders.includes(folder)) setFolders([...folders, folder].slice(-5));
    focusBox();
  };
  const setFolders = (next: string[]): void => { if (conversationId) void act(() => engine.changeConversation(conversationId, { folders: next })); else load(() => ({ folders: next })); };
  const togglePlan = (): void => { setPop(null); load((old) => ({ plan: !old.plan })); focusBox(); };
  const openSkills = (): void => { setPop(null); useOffice.setState({ window: { kind: 'skills' } }); };
  const compact = async (): Promise<void> => { if (!conversationId) return; setPop(null); await act(() => engine.compact(conversationId, to)); };
  // only this tool can be asked for it
  const compacts = person?.provider !== 'claude' && person?.provider !== 'antigravity' && memory !== undefined && !works;

  const commands: { key: string; name: string; note: string; words: string; icon: Parameters<typeof Icon>[0]['name']; run: () => void }[] = [
    { key: 'plan', ...say.commands.plan, icon: 'list', run: togglePlan },
    { key: 'new', ...say.commands.new, icon: 'plus', run: () => startConversation() },
    ...(works && conversationId ? [{ key: 'stop', ...say.commands.stop, icon: 'stop' as const, run: () => void act(() => engine.stopEmployee(to, conversationId)) }] : []),
    { key: 'model', ...say.commands.model, icon: 'gear', run: () => setPop('model') },
    { key: 'skills', ...say.commands.skills, icon: 'spark', run: openSkills },
    ...(projectId ? [{ key: 'notes', ...say.commands.notes, icon: 'note' as const, run: () => useOffice.setState({ window: { kind: 'notes', project: projectId } }) }] : []),
    { key: 'usage', ...say.commands.usage, icon: 'plug', run: () => useOffice.setState({ window: { kind: 'accounts' } }) },
    ...(compacts ? [{ key: 'compact', ...say.commands.compact, icon: 'box' as const, run: () => void compact() }] : []),
  ];

  const people = mates(state, projectId);
  const list: Option[] = [];
  if (whom !== null) for (const one of people) {
    if (![one.id === 'pm' ? `${text.pm} pm` : one.name, one.id === 'pm' ? '' : one.title].some((word) => word.toLowerCase().includes(whom.toLowerCase()))) continue;
    list.push({
      key: one.id, group: path === null ? '' : text.toWhom, name: nameOf(state, one.id, text), face: <Face look={one.look} size={30} />, note: <>{one.id === 'pm' ? '' : <>{one.title} · </>}<bdi>{TOOLS[one.provider]}</bdi></>,
      sign: <>{state.works.some((work) => work.employeeId === one.id) && <small className="busy"><i className="pulse" /> {text.worksNow}</small>}{one.id === to && <Icon name="check" />}</>,
      pick: () => { writeTo(one.id); if (picking) { setPicking(false); area.current?.focus(); } else replace(before.length, ''); },
    });
  }
  if (path !== null) for (const one of found) list.push({
    key: `f:${one.path}`, group: say.files, name: one.path.split('/').at(-1)!, note: <bdi dir="ltr">{one.path}{one.folder ? '/' : ''}</bdi>, face: <Icon name={one.folder ? 'folder' : 'note'} />,
    pick: () => { const whole = one.folder ? `${one.path}/` : one.path; load((old) => ({ paths: [...new Set([...old.paths, quoted(whole)])] })); replace(path.length + 1, `${quoted(whole)} `); },
  });
  if (slash !== null) {
    const wanted = slash.toLowerCase();
    for (const one of commands) if (`${one.name} ${one.words}`.toLowerCase().includes(wanted)) list.push({ key: one.key, group: say.office, name: one.name, note: one.note, face: <Icon name={one.icon} />, pick: () => { replace(slash.length + 1, ''); one.run(); } });
    const named = (skills?.skills ?? []).filter((one) => one.on && !cargo.skills.some((other) => other.id === one.id));
    const fit = !wanted ? named : [...named.filter((one) => one.name.toLowerCase().includes(wanted)), ...named.filter((one) => !one.name.toLowerCase().includes(wanted) && one.description.toLowerCase().includes(wanted))];
    for (const one of fit.slice(0, 40)) list.push({
      key: one.id, group: say.skills, name: one.name, note: <bdi>{one.description}</bdi>, face: <Icon name="spark" />,
      pick: () => { load((old) => ({ skills: [...old.skills, { id: one.id, name: one.name }].slice(0, MOST_FILES) })); replace(slash.length + 1, ''); },
    });
  }

  const add = async (files: Iterable<File>): Promise<void> => {
    setTrouble(null);
    const put = (file: Attachment): void => load((old) => ({ files: [...old.files, file].slice(0, MOST_FILES) }));
    for (const file of files) {
      const small = file.size <= MOST_ATTACHED * 0.7;
      const bytes = (): Promise<string> => new Promise((done) => { const reader = new FileReader(); reader.onload = () => done(String(reader.result).split(',')[1] ?? ''); reader.readAsDataURL(file); });
      if (small && PICTURES.includes(file.type)) { put({ name: file.name, mime: file.type, data: await bytes() }); continue; }
      if (file.size <= MOST_INLINE && (file.type.startsWith('text/') || TEXTS.test(file.name))) {
        const data = await file.text();
        if (!data.includes('\0') && !data.includes('\ufffd')) { put({ name: file.name, mime: 'text/plain', data }); continue; }
      }
      const kept = await act(() => engine.keepFile(file));
      if (kept === undefined) continue;
      if (kept) put({ name: kept.name, mime: 'application/octet-stream', data: '', kept: kept.kept, size: kept.size });
      else if (small) put({ name: file.name, mime: 'application/octet-stream', data: await bytes(), size: file.size });
      else setTrouble(text.tooLarge(file.name));
    }
  };

  const write = (value: string, at: number): void => {
    setHushed(false);
    // "@Sara do this": a whole name and a space is a choice too, unless a longer name begins the same way
    const names = people.map((one) => ({ id: one.id, name: one.id === 'pm' ? text.pm : one.name }));
    const said = names.find((one) => value.toLowerCase().startsWith(`@${one.name.toLowerCase()} `) && !names.some((other) => other !== one && other.name.toLowerCase().startsWith(`${one.name.toLowerCase()} `)));
    if (said) writeTo(said.id);
    const cut = said ? said.name.length + 2 : 0;
    useOffice.setState({ draft: value.slice(cut) });
    setCaret(Math.max(0, at - cut));
  };

  const send = async (): Promise<void> => {
    if (sending || blind || crowded || !full) return;
    setSending(true);
    const sent = await act(async () => {
      const isNew = !conversationId;
      const id = await conversationFor(draft.trim() || cargo.files[0]?.name || cargo.skills[0]?.name || text.web.fromPage);
      if (!id) throw new Problem('no-project', 'No project is chosen.');
      if (isNew && cargo.folders.length) await engine.changeConversation(id, { folders: cargo.folders });
      await engine.send(id, to, [draft.trimEnd(), markWords(items)].filter(Boolean).join('\n'), all, { ...(cargo.skills.length && { skills: cargo.skills.map((one) => one.id) }), ...(cargo.plan && { plan: true }), ...(cargo.tab && { tab: cargo.tab.id }) });
      return true;
    });
    setSending(false);
    if (!sent) return;
    // the choice to plan stays until the plan is carried out; what was picked while this was on its way stays too
    useWeb.setState((old) => ({ items: old.items.filter((one) => !items.includes(one)) }));
    useOffice.setState({ draft: '', cargo: { ...NOTHING, plan: cargo.plan } });
    area.current?.focus();
  };

  /** Arrow up in an empty box brings the last own message. */
  const recall = (): boolean => {
    const last = useOffice.getState().timeline.findLast((one) => one.type === 'message' && one.data['from'] === 'ceo');
    if (!last || full) return false;
    const data = last.data as { text: string; files?: SentFile[]; skills?: { id: string; name: string }[] };
    void sayAgain({ ...data, plan: cargo.plan });
    return true;
  };

  const label = to === 'pm' ? text.composer : text.writeTo(name);
  const marked = cargo.paths.length ? draft.split(new RegExp(`(${cargo.paths.toSorted((a, b) => b.length - a.length).map((one) => one.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`)) : [];
  const part = memory ? memory.used / memory.size : 0;
  return (
    <form className="composer" onSubmit={(event) => { event.preventDefault(); void send(); }}
      onDragOver={(event: DragEvent) => event.preventDefault()} onDrop={(event: DragEvent) => { event.preventDefault(); void add(event.dataTransfer.files); }}>
      <InLine onBack={(back) => {
        useOffice.setState((old) => ({ draft: [back.text, old.draft].filter(Boolean).join('\n'), cargo: { ...old.cargo, files: [...back.attachments, ...old.cargo.files].slice(0, MOST_FILES), skills: [...(back.skills ?? []), ...old.cargo.skills], plan: back.plan ?? old.cargo.plan } }));
        area.current?.focus();
      }} />
      {items.length > 0 && <div className="items">{items.map((item, index) => <PageCard key={index} item={item} onDrop={() => drop(item)} onPlain={() => useWeb.setState((old) => ({ items: old.items.map((one) => (one === item && one.kind === 'element' ? { ...one, picture: null } : one)) }))} />)}</div>}
      {(blind || crowded || trouble) && <p className="warn" role="alert">{blind ? text.noImages : crowded ? text.web.crowded : trouble}</p>}
      <div className="box" data-plan={cargo.plan}>
        {(cargo.files.length > 0 || cargo.skills.length > 0 || folders.length > 0 || cargo.plan || cargo.tab) && <div className="files">
          {cargo.plan && <span className="file" data-kind="plan"><Icon name="list" /><bdi>{say.plan}</bdi><IconButton icon="close" label={`${text.remove} ${say.plan}`} onClick={togglePlan} /></span>}
          {cargo.tab && <span className="file" data-kind="tab" title={cargo.tab.url}><Icon name="globe" /><bdi>{cargo.tab.title || cargo.tab.url}</bdi><small>{text.sites.handed}</small><IconButton icon="close" label={`${text.remove} ${cargo.tab.title}`} onClick={() => load(() => ({ tab: null }))} /></span>}
          {folders.map((folder) => <span key={folder} className="file" title={folder}><Icon name="folder" /><bdi>{folder.split(/[\\/]/).at(-1) || folder}</bdi><IconButton icon="close" label={`${text.remove} ${folder}`} onClick={() => setFolders(folders.filter((one) => one !== folder))} /></span>)}
          {cargo.skills.map((one) => <span key={one.id} className="file" data-kind="skill"><Icon name="spark" /><bdi>{one.name}</bdi><IconButton icon="close" label={`${text.remove} ${one.name}`} onClick={() => load((old) => ({ skills: old.skills.filter((other) => other.id !== one.id) }))} /></span>)}
          {cargo.files.map((file, index) => (
            <span key={index} className="file" title={file.name}>
              {file.mime.startsWith('image/') ? <img src={`data:${file.mime};base64,${file.data}`} alt="" /> : <Icon name="clip" />}<bdi>{file.name}</bdi>{file.size !== undefined && <small>{sizeOf(file.size)}</small>}
              <IconButton icon="close" label={`${text.remove} ${file.name}`} onClick={() => load((old) => ({ files: old.files.filter((one) => one !== file) }))} />
            </span>))}
        </div>}
        <div className="written">
          {marked.length > 1 && <div className="mirror" ref={mirror} aria-hidden="true" dir={dirOf(draft)}>{marked.map((one, i) => (i % 2 ? <mark key={i}>{one}</mark> : one))}{'\n'}</div>}
          <textarea ref={area} rows={1} dir={draft ? dirOf(draft) : undefined} value={draft} placeholder={label} aria-label={label}
            onChange={(event) => write(event.target.value, event.target.selectionStart)}
            onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
            onScroll={(event) => { if (mirror.current) mirror.current.scrollTop = event.currentTarget.scrollTop; }}
            onPaste={(event: ClipboardEvent) => { if (event.clipboardData.files.length) { event.preventDefault(); void add(event.clipboardData.files); } }}
            onKeyDown={(event) => {
              // while a word is still being composed, Enter belongs to the keyboard
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); }
              if (event.key === 'ArrowUp' && !draft && recall()) event.preventDefault();
            }} />
        </div>
        <input ref={picker} type="file" multiple hidden onChange={(event) => { void add([...event.target.files!]); event.target.value = ''; }} />
        <div className="kit">
          <Pop which="plus" open={pop} onOpen={setPop} label={say.add} className="quiet plus" face={<Icon name="plus" />}>
            <Choice icon="clip" {...say.menu.file} onClick={pickFiles} />
            {!sample && <Choice icon="folder" {...say.menu.folder} onClick={() => void addFolder()} />}
            {projectId && <Choice icon="note" {...say.menu.path} onClick={() => begin('@')} />}
            <Choice icon="spark" {...say.menu.skill} onClick={() => begin('/')} />
            {pageHere && <Choice icon="camera" {...say.menu.page} onClick={() => { setPop(null); void web(browser.picture(false)).then((picture) => { if (picture) attach({ kind: 'picture', ...picture }); }); }} />}
            {pageHere && <Choice icon="draw" {...say.menu.draw} onClick={() => { setPop(null); void startMarking(); }} />}
            {pageHere && <Choice icon="globe" {...say.menu.hand} onClick={() => { setPop(null); const { tabs, active } = useWeb.getState().state; const page = tabs.find((one) => one.id === active); if (page) load(() => ({ tab: { id: page.id, title: page.title, url: page.url } })); focusBox(); }} />}
            <Choice icon="list" {...say.menu.plan} on={cargo.plan} onClick={togglePlan} />
          </Pop>
          <div className="recipient">
            <Options list={list} label={whom !== null ? text.toWhom : path !== null ? say.files : say.commandsAnd} start={picking ? Math.max(0, list.findIndex((one) => one.key === to)) : 0} onClose={() => { setPicking(false); setHushed(true); }} />
            <button type="button" className="to small" aria-haspopup="listbox" aria-expanded={whom !== null} aria-label={`${text.toWhom}: ${name}`} title={`${text.toWhom}: ${name}`} onClick={() => { setPop(null); setPicking(!picking); area.current?.focus(); }}>{person && <Face look={person.look} size={20} />}<b><bdi>{name}</bdi></b></button>
          </div>
          {person && <Pop which="model" open={pop} onOpen={setPop} label={`${text.model}: ${person.model || '-'}${person.effort ? ` · ${person.effort}` : ''}`} className="small" face={<bdi>{(person.provider !== 'fake' && person.model) || text.model}{person.effort ? ` · ${person.effort}` : ''}</bdi>}><ModelChoice key={to} person={person} name={name} /></Pop>}
          {person && to !== 'pm' && <Pop which="level" open={pop} onOpen={setPop} label={`${text.permission}: ${text.levels[person.level]}`} className="small" face={<bdi>{say.levels[person.level]}</bdi>}><LevelChoice person={person} name={name} /></Pop>}
          <span className="grow" />
          {memory && <Pop which="memory" open={pop} onOpen={setPop} label={say.full(percent(Math.round(part * 100)))} className="quiet" face={<Ring part={part} />}>
            <b>{say.full(percent(Math.round(part * 100)))}</b>
            <p className="soft">{say.fullNote(name, number(Math.round(memory.used / 1000)), number(Math.round(memory.size / 1000)))}</p>
            {compacts && <button type="button" onClick={() => void compact()}>{say.commands.compact.name}</button>}
            {person && quota && quota.length > 0 && <><b><bdi>{TOOLS[person.provider]}</bdi></b><Quotas quota={quota} /></>}
          </Pop>}
          {works && !full ? <button type="button" className="main round halt" aria-label={`${text.stop} · ${name}`} title={`${text.stop} · ${name}`} onClick={() => void act(() => engine.stopEmployee(to, conversationId!))}><Icon name="stop" /></button>
            : <button type="submit" className="main round" disabled={!projectId || sending || blind || crowded || !full} aria-label={text.send} title={text.send}><Icon name="send" /></button>}
        </div>
      </div>
    </form>
  );
}
