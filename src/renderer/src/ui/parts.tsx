// Small pieces the windows share.
import { memo, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import Markdown, { type Components } from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import type { Apart, Attachment, Cause, Clash, ModelInfo, Provider, Task } from '../../../shared/engine-types';
import type { Look } from '../../../shared/office/types';
import { otherSite } from '../../../shared/address';
import { unpack, type ProblemCode, type Told } from '../../../shared/problem';
import { sample } from '../sample';
import { act, engine, modelsOf, useOffice, type View } from '../store';
import { clock, useText, type Words } from '../text';

export type Person = View['employees'][number];

const PATHS = {
  globe: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM3 10h14M10 3c2.500 2 3.200 4.500 3.200 7s-.7 5-3.200 7c-2.500-2-3.200-4.500-3.200-7s.7-5 3.200-7', back: 'M12 5l-5 5 5 5', forward: 'M8 5l5 5-5 5', reload: 'M15.500 7.500A6 6 0 1 0 16 11M16 4v4h-4', out: 'M8 5H4.500v10.500H15V12M11 4h5v5M16 4l-7 7',
  sun: 'M10 13.200a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400ZM10 2.500v1.800M10 15.700v1.800M2.500 10h1.800M15.700 10h1.800M4.700 4.700 6 6M14 14l1.300 1.300M15.300 4.700 14 6M6 14l-1.300 1.300', moon: 'M16 11.800A6.600 6.600 0 0 1 8.200 4a6.600 6.600 0 1 0 7.800 7.800Z',
  phone: 'M6.500 3h7v14h-7zM9 14.500h2', tablet: 'M4.500 3h11v14h-11zM9 14.500h2', wide: 'M2.500 4.500h15v9h-15zM7 16.500h6', play: 'M7 4.500v11l8.500-5.500z', pause: 'M7 5v10M13 5v10', point: 'M5 4l10 4.500-4.300 1.700L9 14.500zM11 10.500l4.500 5', camera: 'M3 6.500h3.500L8 4.500h4l1.500 2H17v9H3zM10 13.500a2.700 2.700 0 1 0 0-5.400 2.700 2.700 0 0 0 0 5.400Z',
  flow: 'M6.500 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM17.500 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM12 15.500a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM6.500 5h7M5.500 6.700l3.500 7M14.500 6.700l-3.500 7', undo: 'M4 8h8.500a4 4 0 0 1 0 8H8M7.500 4.500 4 8l3.500 3.500', redo: 'M16 8H7.500a4 4 0 0 0 0 8H12M12.500 4.500 16 8l-3.500 3.500', arrow: 'M4.500 10h11M11 5.500l4.500 4.500-4.500 4.500', bin: 'M4 6h12M8 6V4h4v2M5.500 6l.8 10h7.400l.8-10',
  fork: 'M7.500 4.500a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM16.500 4.500a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM12 15.500a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM5.500 6.500V8c0 2 4.500 1.500 4.500 4v1.500M14.500 6.500V8c0 2-4.500 1.500-4.500 4',
  box: 'M3 4.5h14v3.500H3zM4.500 8v8h11V8M8 11h4', pencil: 'M4 16l.8-3.6L13 4.2l2.8 2.8-8.200 8.200zM11.500 5.700l2.800 2.800', note: 'M5 3.5h10v9l-4 4H5zM15 12.5h-4v4M7.5 7h5M7.5 10h3', close: 'M5 5l10 10M15 5 5 15', plus: 'M10 4v12M4 10h12', send: 'M10 16V4M5 9l5-5 5 5', stop: 'M6 6h8v8H6z', clip: 'M14.5 9.5 9.8 14.2a3 3 0 0 1-4.3-4.3l5.6-5.6a2 2 0 0 1 2.9 2.9l-5.5 5.4a1 1 0 0 1-1.4-1.4l4.7-4.7',
  folder: 'M3 5.500h5l1.500 2H17v8.500H3z', spark: 'M10 3.500l1.700 4.800 4.800 1.700-4.800 1.700L10 16.500l-1.700-4.800L3.500 10l4.800-1.700zM16 3v3M14.500 4.500h3', draw: 'M3.500 5h9M3.500 5v10h13v-4M9 11.500l.6-2.700 5.900-5.900 2.100 2.100-5.900 5.900z', square: 'M3.500 5h13v10h-13z', oval: 'M10 15.500c4 0 7-2.400 7-5.500s-3-5.500-7-5.500-7 2.400-7 5.500 3 5.500 7 5.500Z', line: 'M3.500 13c2-6 4-7 5.500-4s3 4 7.500-3',
  whole: 'M5.500 3h9v14h-9zM10 6.500v7M7.800 11.300l2.200 2.200 2.200-2.200M7.800 8.700 10 6.500l2.200 2.200', more: 'M4.500 10h.01M10 10h.01M15.500 10h.01', down: 'M6 8.500l4 4 4-4', panel: 'M3.500 4.500h13v11h-13zM8 4.500v11',
  list: 'M4 6h12M4 10h12M4 14h8', full: 'M4 8V4h4M16 12v4h-4M4 4l5 5M16 16l-5-5', side: 'M3.5 4.5h13v11h-13zM12 4.5v11', home: 'M3 9.5 10 3.5l7 6M5.5 8v8h9V8',
  hire: 'M8 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2.8 16c.4-3 2.500-4.500 5.200-4.500s4.800 1.500 5.200 4.500M15.500 6.500v5M13 9h5', report: 'M5.500 3h6l3 3v11h-9zM8 9h4M8 12h4', plug: 'M7 3v4M13 3v4M5 7h10v3a5 5 0 0 1-10 0zM10 15v3',
  gear: 'M3 6h8.200M15.300 6H17M3 14h1.700M8.800 14H17M13.200 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM6.800 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', copy: 'M7.500 7.500h8v8h-8zM12.500 7.500v-3h-8v8h3', check: 'M4 10.500l4 4 8-9', save: 'M10 3.500v9M6 9l4 4 4-4M4 16.500h12', dot: 'M10 13.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7Z', above: 'M15.500 16.500h-6a3 3 0 0 1-3-3V4M3 7.500 6.500 4 10 7.500', under: 'M4.500 3.500v6a3 3 0 0 0 3 3H16M12.500 9l3.500 3.500-3.500 3.500', chats: 'M2.500 3.500H13V11H7.500L5 13.300V11H2.500zM15.500 7h2v7.500h-2v2.300L13 14.500H9', pin: 'M7 3h6M8 3v5l-2.500 3h9L12 8V3M10 11v6', search: 'M9 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12.800 12.800 17 17', chat: 'M3.500 4.500h13v9h-7l-3.500 3v-3H3.500z',
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => <svg className="icon" viewBox="0 0 20 20" aria-hidden="true"><path d={PATHS[name]} /></svg>;

/** With a small label of ours (Tip.tsx); `keys` is the shortcut that does the same. */
export function IconButton({ icon, label, keys, ...rest }: { icon: keyof typeof PATHS; label: string; keys?: string } & ComponentProps<'button'>) {
  return <button type="button" className="quiet" aria-label={label} data-tip={label} data-keys={keys} {...rest}><Icon name={icon} /></button>;
}

/** A person's robot as a small drawing: the same colour, antenna, headphones and face as in the office. */
export function Face({ look, size = 36 }: { look: Look; size?: number }) {
  const line = { fill: 'none', stroke: '#8ff3ff', strokeWidth: 2.4, strokeLinecap: 'round' as const };
  const arc = (x: number) => <path key={x} d={`M${x - 3.5} 27q3.500-5 7 0`} {...line} />;
  const eye = (x: number) => <ellipse key={x} cx={x} cy={25.500} rx={2.500} ry={3.300} fill="#8ff3ff" />;
  return (
    <svg className="face" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {look.antenna === 'sprout'
        ? <><path d="M24 12V6" stroke="#6b5b4b" strokeWidth="2" /><path d="M24 7c-6 1-7-4-7-4s6-1 7 4c1-5 7-4 7-4s-1 5-7 4" fill="#5fae3a" /></>
        : <><path d="M24 12V6" stroke="#8d8378" strokeWidth="2" /><circle cx="24" cy="4.500" r="3" fill={look.color} /></>}
      {look.headphones === 'band' && <path d="M7 27C6 6 42 6 41 27" fill="none" stroke={look.color} strokeWidth="3" />}
      <rect x="8" y="11" width="32" height="28" rx="12" fill="#fff" stroke="#d9cfc0" />
      <rect x="12" y="16" width="24" height="18" rx="7" fill="#17252b" />
      {look.face === 'laugh' ? [arc(18.500), arc(29.500)] : look.face === 'wink' ? [eye(18.500), arc(29.500)] : [eye(18.500), eye(29.500)]}
      <path d={look.face === 'smile' ? 'M21.500 30q2.500 2 5 0' : 'M21 29.500q3 4 6 0'} {...line} strokeWidth="1.800" />
      {look.glasses && <g fill="none" stroke="#fff" strokeWidth="1.500"><circle cx="18.500" cy="25" r="5" /><circle cx="29.500" cy="25" r="5" /><path d="M23.500 25h1" /></g>}
      <rect x="4" y="21" width="6" height="11" rx="3" fill={look.color} /><rect x="38" y="21" width="6" height="11" rx="3" fill={look.color} />
      {look.bowtie && <path d="M24 42l-6-3v6zM24 42l6-3v6z" fill={look.color} />}
      {look.star && <path d="M37 37l1.500 3 3.300.4-2.400 2.300.6 3.300-3-1.600-3 1.600.6-3.300-2.400-2.300 3.300-.4z" fill="#f7bd1c" />}
    </svg>
  );
}

/** A window over the office. The browser's own dialog keeps the focus inside and closes on Escape. */
export function Dialog({ title, onClose, children, wide = false, footer }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const text = useText();
  useEffect(() => {
    ref.current?.showModal();
    useOffice.setState((old) => ({ dialogs: old.dialogs + 1 }));
    return () => useOffice.setState((old) => ({ dialogs: old.dialogs - 1 }));
  }, []);
  return (
    <dialog ref={ref} className={wide ? 'window wide' : 'window'} aria-label={title}
      // a window may stand inside the chat, and Escape means only the window
      onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation(); }}
      onCancel={(event) => { if (event.target === ref.current) { event.preventDefault(); onClose(); } }}
      onMouseDown={(event) => { if (event.target === ref.current) onClose(); }}>
      <div className="frame" tabIndex={-1} autoFocus>
        <header><h2>{title}</h2>{sample && <span className="chip sampled">{text.sample.badge}</span>}<IconButton icon="close" label={text.close} onClick={onClose} /></header>
        <div className="content">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  );
}

const RIGHT = /[\u0590-\u08ff\ufb1d-\ufefc]/g;
const LEFT = /[a-z\u00c0-\u024f]/gi;
/** The direction of a text by most of its letters, so that a Persian sentence may begin with a file name. */
export function dirOf(text: string): 'rtl' | 'ltr' {
  const right = text.match(RIGHT)?.length ?? 0;
  return right > 0 && right * 2 >= (text.match(LEFT)?.length ?? 0) * 0.6 ? 'rtl' : 'ltr';
}

interface Node { type?: string; value?: string; tagName?: string; children?: Node[] }
/** Words only: code inside a sentence does not decide its direction. */
const words = (node: Node | undefined): string => (!node || node.tagName === 'code' ? '' : (node.value ?? '') + (node.children ?? []).map(words).join(''));

export function CopyButton({ read, small = false }: { read: () => string; small?: boolean }) {
  const text = useText();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(timer);
  }, [done]);
  const copy = (): void => {
    // the page has no clipboard permission; the selection command needs none
    const area = Object.assign(document.createElement('textarea'), { value: read() });
    (document.querySelector('dialog[open]') ?? document.body).append(area);
    area.select();
    setDone(document.execCommand('copy'));
    area.remove();
  };
  if (small) return <IconButton icon={done ? 'check' : 'copy'} label={done ? text.copied : text.copy} onClick={copy} />;
  return <button type="button" className="copy" onClick={copy}><Icon name={done ? 'check' : 'copy'} />{done ? text.copied : text.copy}</button>;
}

function Code({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  return <div className="code" dir="ltr"><CopyButton read={() => ref.current?.textContent ?? ''} /><pre ref={ref} tabIndex={0}>{children}</pre></div>;
}

const every = (node: Node | undefined): string => (node?.value ?? '') + (node?.children ?? []).map(every).join('');
/** Shows where it really leads, and asks once more when its own words name another place. */
function Link({ href, said, children }: { href: string | undefined; said: string; children?: ReactNode }) {
  const text = useText();
  const [asks, setAsks] = useState(false);
  if (!href) return <span>{children}</span>;
  const named = otherSite(said, href);
  const open = (): void => { setAsks(false); void act(() => engine.openLink(href)); };
  return <>
    <a href={href} data-goes={href} onClick={(event) => { event.preventDefault(); if (named) setAsks(!asks); else open(); }}>{children}</a>
    {asks && named && <span className="elsewhere" role="alert">{text.elsewhere} <code dir="ltr">{href}</code> <button type="button" onClick={open}>{text.openAnyway}</button> <button type="button" onClick={() => setAsks(false)}>{text.cancel}</button></span>}
  </>;
}

const COMPONENTS: Components = {
  p: ({ node, children }) => <p dir={dirOf(words(node as Node))}>{children}</p>,
  ul: ({ node, children }) => <ul dir={dirOf(words(node as Node))}>{children}</ul>,
  ol: ({ node, children, start }) => <ol start={start} dir={dirOf(words(node as Node))}>{children}</ol>,
  h1: ({ node, children }) => <h3 dir={dirOf(words(node as Node))}>{children}</h3>,
  h2: ({ node, children }) => <h3 dir={dirOf(words(node as Node))}>{children}</h3>,
  h3: ({ node, children }) => <h4 dir={dirOf(words(node as Node))}>{children}</h4>,
  blockquote: ({ node, children }) => <blockquote dir={dirOf(words(node as Node))}>{children}</blockquote>,
  table: ({ node, children }) => <div className="table" dir={dirOf(words(node as Node))}><table>{children}</table></div>,
  pre: ({ children }) => <Code>{children}</Code>,
  code: ({ className, children }) => <code dir="ltr" className={className}>{children}</code>,
  a: ({ node, href, children }) => <Link href={href} said={every(node as Node)}>{children}</Link>,
  // nothing is loaded from the web by itself
  img: ({ alt, src }) => <span>[{alt || String(src ?? '')}]</span>,
};
const REMARK = [remarkGfm];
const REHYPE = [rehypeHighlight];
export const Rich = memo(({ text }: { text: string }) => <div className="rich"><Markdown remarkPlugins={REMARK} rehypePlugins={REHYPE} components={COMPONENTS}>{text}</Markdown></div>);

/** What went wrong in the user's language, with the original words folded below it. */
export function Trouble({ told, say }: { told: Told; say?: string }) {
  const text = useText();
  const words = say ?? (told.code && told.code in text.troubles ? text.troubles[told.code as ProblemCode](told.values) : told.code && told.code in text.causes ? text.causes[told.code as Cause['code']] : text.unknownProblem);
  return <><p>{words}</p>{told.text && <details><summary>{text.fullText}</summary><pre className="command" dir="ltr">{told.text}</pre></details>}</>;
}

/** One of the engine's own findings in the user's language; names and commands stay as they are. */
export function Finding({ text: said }: { text: string }) {
  const known = useText().findings.find(([start]) => said.startsWith(start));
  if (!known) return <bdi>{said}</bdi>;
  const rest = said.slice(known[0].length).trim();
  return <>{known[1]} {rest && <code dir="ltr">{rest}</code>}</>;
}

/** A picture that opens large. */
export function Zoom({ src, name }: { src: string; name: string }) {
  const text = useText();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="zoom" aria-label={`${text.larger}: ${name}`} title={text.larger} onClick={() => setOpen(true)}><img src={src} alt={name} /></button>
    {open && <Dialog title={name} wide onClose={() => setOpen(false)}><img className="large" src={src} alt={name} /></Dialog>}
  </>;
}

const shown = new Map<string, Promise<Attachment | null>>();
/** A picture the office keeps. Pictures are read once. */
export function Picture({ id, name, opens = false }: { id: string; name: string; opens?: boolean }) {
  const [file, setFile] = useState<Attachment | null>(null);
  useEffect(() => {
    let here = true;
    if (!shown.has(id)) shown.set(id, engine.attachment(id));
    void shown.get(id)!.then((found) => { if (here) setFile(found); });
    return () => { here = false; };
  }, [id]);
  if (file && opens) return <Zoom src={`data:${file.mime};base64,${file.data}`} name={name} />;
  return file ? <img src={`data:${file.mime};base64,${file.data}`} alt={name} /> : <span className="file">{name}</span>;
}

export const Chip = ({ status }: { status: Task['status'] }) => <span className="chip" data-status={status}>{useText().states[status]}</span>;

export function causeText(text: Words, cause: Cause): string {
  return `${text.causes[cause.code]}${cause.resetsAt ? ` ${text.reopens} ${clock(cause.resetsAt)}` : ''}${cause.tasks?.length ? ` (${cause.tasks.join(', ')})` : ''}`;
}

/** Where the work of a task is, in few words; null when it was done in the project like any other. */
export function apartWords(apart: Apart, state: View, text: Words): string {
  const say = text.apart;
  if (apart.state === 'joined') return apart.files ? say.joined(say.files(apart.files)) : say.nothing;
  if (apart.state === 'alone') return `${say.alone}: ${text.noPlaces[apart.why ?? 'failed']}`;
  return apart.state === 'clash' ? clashWords(apart.clashes ?? [], state, text) : say[apart.state];
}

/** One phrase for everybody the work clashed with. */
export function clashWords(clashes: Clash[], state: View, text: Words): string {
  const whose = [...new Set(clashes.map((one) => one.with))];
  return whose.map((id) => text.apart.clash([...new Set(clashes.filter((one) => one.with === id).map((one) => `\u2068${one.path}\u2069`))].join(text.comma), id ? text.apart.work(nameOf(state, id, text)) : text.apart.outside)).join(text.comma);
}

/** The same with the clashes so far, and the way to throw away what nobody works on any more. */
export function ApartLine({ task }: { task: Task }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const [sure, setSure] = useState(false);
  const { apart } = task;
  if (!apart) return null;
  const past = apart.state !== 'clash' && apart.clashes?.length ? clashWords(apart.clashes, state, text) : '';
  return (
    <div className="apart" data-state={apart.state}>
      <p className="why">{past && <>{past}. </>}{apartWords(apart, state, text)} {apart.state === 'kept' && !sure && <button type="button" className="text" onClick={() => setSure(true)}>{text.drop}</button>}</p>
      {sure && apart.state === 'kept' && <div className="card trouble"><p>{text.dropSure}</p><div className="buttons"><button type="button" className="danger" onClick={() => { setSure(false); void act(() => engine.dropWork(task.id)); }}>{text.drop}</button><button type="button" autoFocus onClick={() => setSure(false)}>{text.cancel}</button></div></div>}
    </div>
  );
}

/** The models of an account: null while they are being read. */
export function useModels(provider: Provider | undefined): { models: ModelInfo[] | null; problem: Told | null; again: () => void } {
  const [found, setFound] = useState<{ provider?: Provider; models: ModelInfo[] | null; problem: Told | null }>({ models: null, problem: null });
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!provider) return;
    let here = true;
    setFound({ provider, models: null, problem: null });
    modelsOf(provider).then((models) => here && setFound({ provider, models, problem: null }), (error: Error) => here && setFound({ provider, models: null, problem: unpack(error) }));
    return () => { here = false; };
  }, [provider, round]);
  // while another tool is being read, its answer must not look like this one's
  return { ...(found.provider === provider ? found : { models: null, problem: null }), again: () => setRound(round + 1) };
}

/** Somebody of the project in front, or of the one that is named. */
export const usePerson = (id: string | null | undefined, projectId?: string): Person | undefined => useOffice((office) => (projectId && projectId !== office.state.home ? office.state.teams[projectId]?.employees ?? [] : office.state.employees).find((one) => one.id === id));

/** Also those who left, so that old reports keep a name. */
export function nameOf(state: View, id: string, text: Words, projectId = state.home): string {
  if (id === 'ceo') return text.you;
  if (id === 'pm') return text.pm;
  const team = state.teams[projectId];
  return (team && [...team.employees, ...team.former].find((one) => one.id === id)?.name) ?? id;
}

/** What a window says it is about, and of which project once there are several. */
export function titled(title: string, state: View): string {
  const project = state.projects.length > 1 && state.projects.find((one) => one.id === state.home)?.name;
  return project ? `${title} · \u2068${project}\u2069` : title;
}
