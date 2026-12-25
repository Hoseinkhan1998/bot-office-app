// The conversation with the PM: messages, live lines, what waits for the user, and the box to write in.
import { memo, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import type { PageItem } from '../../../shared/browser-types';
import { itemFiles, itemText } from '../../../shared/page-item';
import { useWeb } from '../web';
import { MOST_ATTACHED, type Approval, type ApprovalAnswer, type Attachment, type CauseCode, type Conversation, type EngineEvent, type EngineState, type Evidence, type Question, type TaskStatus, type Work } from '../../../shared/engine-types';
import { Problem } from '../../../shared/problem';
import { unwrapShell } from '../../../shared/shell';
import { NoteLine } from './Notes';
import { SAMPLE_WAIT } from '../../../shared/sample';
import { sample } from '../sample';
import { act, addProject, addressee, conversationFor, engine, grouped, mates, newest, openConversation, openProject, startConversation, useOffice, workKey, writeTo } from '../store';
import { clock, duration, number, TOOLS, useText } from '../text';
import { flyTo } from './Labels';
import { Commands, Files } from './Facts';
import { ApartLine, causeText, Chip, dirOf, Face, Finding, Icon, IconButton, nameOf, Rich, useModels, usePerson, type Person, Picture } from './parts';

const HALTED = ['stopped', 'interrupted', 'failed', 'blocked'];
export const canContinue = (status: string): boolean => HALTED.includes(status);

// ------------------------------------------------------------- what waits for the user

export function ApprovalCard({ approval, small = false }: { approval: Approval; small?: boolean }) {
  const text = useText();
  const person = usePerson(approval.employeeId);
  const [busy, setBusy] = useState(false);
  const answer = (choice: ApprovalAnswer) => (): void => { setBusy(true); void act(() => engine.answerApproval(approval.id, choice)).finally(() => setBusy(false)); };
  const inner = approval.kind === 'command' ? unwrapShell(approval.what) : approval.what;
  const wide = !approval.human && approval.kind === 'command' && !approval.outside && !approval.unsandboxed;
  const state = useOffice((office) => office.state);
  const name = person ? nameOf(state, person.id, text) : '';
  // at the bottom of the office it may come from any project
  const from = small && state.projects.length > 1 && <p className="where"><bdi>{state.projects.find((one) => one.id === state.conversations.find((chat) => chat.id === chatOf(approval, state))?.projectId)?.name}</bdi></p>;
  if (approval.kind === 'handover') {
    const task = state.tasks.find((one) => one.id === approval.taskId);
    return (
      <section className="card ask" aria-label={text.asksHand}>
        <div className="who">{person && <Face look={person.look} size={30} />}<b>{(task?.returns ? text.asksBack : text.asksPass)(name, nameOf(state, task?.to ?? '', text))}</b></div>
        {from}
        <p dir={dirOf(approval.what)}>{approval.what}</p>
        <div className="buttons">
          <button type="button" className="main" disabled={busy} onClick={answer('once')}>{text.letGo}</button>
          <button type="button" disabled={busy} onClick={answer('refuse')}>{text.refuse}</button>
        </div>
      </section>
    );
  }
  const late = approval.passedBy ? nameOf(state, approval.passedBy, text) : '';
  return (
    <section className="card ask" aria-label={text.activities.waiting}>
      <div className="who">{person && <Face look={person.look} size={30} />}<b>{approval.kind === 'command' ? text.asks(name) : approval.kind === 'edit' ? text.asksEdit(name) : text.asksOther(name)}</b></div>
      {from}
      <pre className="command" dir="ltr" tabIndex={0}>{inner}</pre>
      <p className="where">{text.inFolder} <code dir="ltr">{approval.folder}</code></p>
      {approval.page && <p className="why">{text.forPage(approval.page, name)}</p>}
      {approval.human && <p className="warn">{text.human[approval.human]}</p>}
      {approval.why && <p className="why">{text.saysWhy(name)} <bdi>{approval.why}</bdi></p>}
      {late && <p className="where">{text.lateColleague(late)}</p>}
      {approval.unsandboxed && <p className="warn">{text.unsandboxed}</p>}
      {approval.outside && <p className="warn">{text.outside}</p>}
      {approval.kind === 'command' && !sample && person && person.provider !== 'codex' && <p className="warn">{text.commandFree}</p>}
      {sample && <GoesOn since={approval.createdAt} />}
      {inner !== approval.what && !small && <details><summary>{text.fullText}</summary><pre className="command" dir="ltr">{approval.what}</pre></details>}
      <div className="buttons">
        <button type="button" className="main" disabled={busy} onClick={answer('once')}>{text.once}</button>
        <button type="button" disabled={busy} onClick={answer('refuse')}>{text.refuse}</button>
        {!small && approval.kind === 'command' && <button type="button" className="text" disabled={busy} onClick={answer('task')}>{text.forTask}</button>}
        {!small && wide && <button type="button" className="text" disabled={busy} onClick={answer('project')}>{text.forProject}</button>}
      </div>
    </section>
  );
}

/** In the sample a question does not hold up the day for ever. */
function GoesOn({ since }: { since: number }) {
  const text = useText();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(timer); }, []);
  return <p className="goes-on">{text.sample.goesOn(number(Math.max(0, Math.ceil((since + SAMPLE_WAIT - now) / 1000))))}</p>;
}

function QuestionCard({ question }: { question: Question }) {
  const text = useText();
  const [own, setOwn] = useState('');
  const [busy, setBusy] = useState(false);
  const answer = (value: string): void => { if (!value.trim()) return; setBusy(true); void act(() => engine.answerQuestion(question.id, value)).finally(() => setBusy(false)); };
  return (
    <section className="card ask" aria-label={text.pmAsks}>
      <b>{text.pmAsks}</b>
      <Rich text={question.text} />
      {question.options.length > 0 && <div className="buttons">{question.options.map((option) => <button key={option} type="button" disabled={busy} onClick={() => answer(option)}><bdi>{option}</bdi></button>)}</div>}
      <form className="row" onSubmit={(event) => { event.preventDefault(); answer(own); }}>
        <input dir="auto" value={own} onChange={(event) => setOwn(event.target.value)} aria-label={text.answerIt} placeholder={text.answerIt} />
        <button type="submit" disabled={busy || !own.trim()}>{text.sendAnswer}</button>
      </form>
    </section>
  );
}

const chatOf = (approval: Approval, state: EngineState): string | undefined => approval.conversationId ?? state.tasks.find((one) => one.id === approval.taskId)?.conversationId;

/** What the user must decide, oldest first: in the open conversation, or everywhere else. */
export function useWaiting(where: 'here' | 'elsewhere' | 'all'): { approvals: Approval[]; questions: Question[] } {
  const state = useOffice((office) => office.state);
  const open = useOffice((office) => office.conversationId);
  const fits = (id: string | undefined): boolean => where === 'all' || (id === open) === (where === 'here');
  return { approvals: state.approvals.filter((one) => one.approver === 'ceo' && fits(chatOf(one, state))), questions: state.questions.filter((one) => one.answer === null && fits(one.conversationId)) };
}

// ------------------------------------------------------------- live lines

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  return <time>{duration(now - since)}</time>;
}

export const atWork = (person: Person): boolean => !['idle', 'done', 'error'].includes(person.activity);

const isPage = (doing: { kind: string; title: string }): boolean => doing.kind === 'office' && /page_(open|look|act)/.test(doing.title);

function LiveLine({ work }: { work: Work }) {
  const text = useText();
  const person = usePerson(work.employeeId);
  const doing = useOffice((office) => office.doing[workKey(work)]);
  if (!person) return null;
  const { activity, since } = work;
  const now = work.waits ? text.waitsFor[work.waits] : activity === 'waiting' || !doing ? text.activities[activity === 'idle' ? 'thinking' : activity] : isPage(doing) ? text.looksAtPage : text.doing[doing.kind] ?? text.doing['other'];
  const what = !work.waits && activity !== 'waiting' && doing && doing.kind !== 'office' ? unwrapShell(doing.title).split('\n')[0]! : '';
  return (
    <div className="live">
      <button type="button" onClick={() => { flyTo(person.id); useOffice.setState((old) => ({ card: person.id, cardWorks: false, chat: old.chat === 'full' ? 'beside' : old.chat })); }}>
        <i className="pulse" data-waiting={activity === 'waiting' || work.waits !== null} />
        <b>{person.id === 'pm' ? text.pm : person.name}</b>
        {work.title && !work.direct && <span className="task">· <bdi>{work.title}</bdi></span>}
        <span className="doing">· {now} {what && <code dir="ltr">{what}</code>}</span>
        <Elapsed since={since} />
      </button>
      <IconButton icon="stop" label={`${text.stop} · ${person.id === 'pm' ? text.pm : person.name}`} onClick={() => void act(() => engine.stopEmployee(person.id, work.conversationId))} />
    </div>
  );
}

// ------------------------------------------------------------- the timeline

const goOn = (text: string, to: string): void => {
  const { conversationId } = useOffice.getState();
  if (conversationId) void act(() => engine.send(conversationId, to, text));
};

/** An employee in the chat: under their own face and name. */
function Speaker({ id }: { id: string }) {
  const text = useText();
  const person = usePerson(id);
  const state = useOffice((office) => office.state);
  return <div className="who">{person && <Face look={person.look} size={26} />}<b><bdi>{nameOf(state, id, text)}</bdi></b>{person && <small>{person.title}</small>}</div>;
}

/** Folded under a direct answer: what the office itself saw of the work. */
function DirectFacts({ data }: { data: Record<string, unknown> }) {
  const text = useText();
  const { task: id, acted, status, files, commands, ms, tokens, warnings } = data as unknown as Pick<Evidence, 'files' | 'commands' | 'ms' | 'tokens'> & { task: string; acted: boolean; status: TaskStatus; warnings: string[] };
  const [open, setOpen] = useState(false);
  const task = useOffice((office) => office.state.tasks.find((one) => one.id === id));
  const spent = `${duration(ms)} · ${number(tokens)} ${text.tokens}`;
  if (!acted) return <p className="spent">{spent}</p>;
  const counts = [files.length > 0 && text.nFiles(number(files.length), files.length === 1), commands.length > 0 && text.nCommands(number(commands.length), commands.length === 1), spent].filter(Boolean).join(' · ');
  return (
    <>
      <details className="facts-seen" onToggle={(event) => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}>
        <summary>{text.saw} · {counts}{status !== 'accepted' && <> <Chip status={status} /></>}</summary>
        {open && <div>
          {files.length > 0 && <><h4>{text.files}</h4><Files task={id} files={files} stamp={task?.updatedAt} /></>}
          {commands.length > 0 && <><h4>{text.commands}</h4><Commands list={commands} /></>}
          {warnings.length > 0 && <><h4>{text.attention}</h4><ul>{warnings.map((one, i) => <li key={i}><Finding text={one} /></li>)}</ul></>}
          <button type="button" className="text" onClick={() => useOffice.setState({ window: { kind: 'reports', task: id } })}>{text.showReport}</button>
        </div>}
      </details>
      {task && <ApartLine task={task} />}
    </>
  );
}

function TaskLine({ id }: { id: string }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const task = state.tasks.find((one) => one.id === id);
  if (!task) return null;
  const stays = state.employees.some((one) => one.id === task.to);
  const page = task.evidence?.pages?.at(-1);
  const open = (): void => useOffice.setState({ window: { kind: 'reports', task: id } });
  return (
    <div className="step">
      <div className="row">
        <b>{task.via && <span className="soft">{nameOf(state, state.tasks.find((one) => one.id === task.via)?.to ?? '', text)} {text.right ? '←' : '→'} </span>}{nameOf(state, task.to, text)}</b>
        <span className="grow"><bdi>{task.title}</bdi></span>
        <Chip status={task.status} />
        <button type="button" className="text" onClick={open}>{text.showReport}</button>
        {stays && canContinue(task.status) && <button type="button" className="text" onClick={() => void act(() => engine.continueTask(id))}>{text.continueTask}</button>}
      </div>
      {task.why && <p className="why" dir={dirOf(task.why)}>{task.why}</p>}
      {canContinue(task.status) && (task.cause ? <p className="why">{causeText(text, task.cause)}</p> : task.reason && <p className="why" dir={dirOf(task.reason)}>{task.reason}</p>)}
      {!task.via && <ApartLine task={task} />}
      {page && <button type="button" className="glance" aria-label={text.lookedAt} onClick={open}><Picture id={page.picture} name={page.path} /></button>}
    </div>
  );
}

const Entry = memo(({ event, last }: { event: EngineEvent; last: boolean }) => {
  const text = useText();
  const question = useOffice((office) => (event.type === 'question' ? office.state.questions.find((one) => one.id === event.data['id']) : undefined));
  const data = event.data;
  const to = useOffice((office) => nameOf(office.state, String(data['to'] ?? 'pm'), text));
  // whoever stopped or failed goes on: the PM, or the person the CEO spoke to
  const whose = data['direct'] === true && event.employeeId ? event.employeeId : 'pm';
  const name = useOffice((office) => nameOf(office.state, whose, text));
  if (event.type === 'direct-ended') return <DirectFacts data={data} />;
  if (event.type === 'message') {
    const said = String(data['text']);
    if (data['from'] !== 'ceo') return <article className="pm">{data['from'] !== 'pm' && <Speaker id={String(data['from'])} />}<Rich text={said} /></article>;
    const files = (data['files'] ?? []) as { id: string; name: string; mime: string }[];
    return (
      <article className="me">
        {files.length > 0 && <div className="files">{files.map((file) => (file.mime.startsWith('image/') ? <Picture key={file.id} id={file.id} name={file.name} /> : <span key={file.id} className="file"><Icon name="clip" /><bdi>{file.name}</bdi></span>))}</div>}
        {said && <p dir={dirOf(said)}>{said}</p>}
        <time>{data['to'] ? <>{text.to} <bdi>{to}</bdi> · </> : null}{clock(event.at)}</time>
      </article>
    );
  }
  if (event.type === 'task') return <TaskLine id={event.taskId!} />;
  if (event.type === 'question') return question?.answer ? <div className="step"><p><bdi>{question.text}</bdi></p><p className="why">{text.answered}: <bdi>{question.answer}</bdi></p></div> : null;
  // the finished task beside it already says what happened to the letters
  if (event.type === 'needs-ceo' && event.data['why'] === 'damaged') return null;
  if (event.type === 'needs-ceo' && event.data['why'] === 'git') return <p className="note">{text.gitOpened} <code dir="ltr">{String(event.data['reason'])}</code></p>;
  if (event.type === 'needs-ceo') return <p className="note">{text.needsCeo}</p>;
  if (event.type === 'note') return <NoteLine event={event} />;
  if (event.type === 'unguarded') return <p className="note">{text.unguarded}</p>;
  if (event.type === 'slept') return <p className="note">{text.slept}</p>;
  if (event.type === 'turn-ended') return <div className="note">{whose !== 'pm' && <><b><bdi>{name}</bdi></b>: </>}{text.stoppedHere} {last && <button type="button" className="text" onClick={() => goOn(text.goOnText, whose)}>{text.goOn}</button>}</div>;
  if (event.type === 'problem') {
    const code = (String(data['reason']) in text.causes ? data['reason'] : 'failed') as CauseCode;
    return (
      <section className="card trouble" role={last ? 'alert' : undefined}>
        <p>{whose !== 'pm' && <><b><bdi>{name}</bdi></b>: </>}{causeText(text, { code, resetsAt: data['resetsAt'] as number | null })}</p>
        {data['message'] ? <details><summary>{text.fullText}</summary><pre className="command" dir="ltr">{String(data['message'])}</pre></details> : null}
        {last && <div className="buttons">
          {(code === 'signed-out' || code === 'not-installed') && <button type="button" onClick={() => useOffice.setState({ window: { kind: 'accounts' } })}>{text.openAccounts}</button>}
          {code === 'limit' && <button type="button" onClick={() => useOffice.setState({ window: { kind: 'person', id: whose } })}>{whose === 'pm' ? text.changePm : text.edit}</button>}
          <button type="button" className="main" onClick={() => goOn(text.goOnText, whose)}>{text.goOn}</button>
        </div>}
      </section>
    );
  }
  return null;
});

function Timeline() {
  const text = useText();
  const timeline = useOffice((office) => office.timeline);
  const streams = Object.entries(useOffice((office) => office.streams));
  const conversationId = useOffice((office) => office.conversationId);
  const people = useOffice((office) => office.state.employees);
  const projects = useOffice((office) => office.state.projects.length);
  const { approvals, questions } = useWaiting('here');
  const works = useOffice((office) => office.state.works);
  const to = useOffice(addressee);
  const name = useOffice((office) => nameOf(office.state, addressee(office), text));
  const ref = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const busy = conversationId ? works.filter((one) => one.conversationId === conversationId) : [];

  useEffect(() => { follow.current = true; }, [conversationId]);
  // stays at the end while the user is there, and never pulls them back when they read above
  useLayoutEffect(() => { const box = ref.current; if (box && follow.current) box.scrollTop = box.scrollHeight; });
  useEffect(() => {
    const box = ref.current!;
    const watch = new ResizeObserver(() => { if (follow.current) box.scrollTop = box.scrollHeight; });
    watch.observe(box);
    watch.observe(box.firstElementChild!);
    return () => watch.disconnect();
  }, []);

  const lastKey = timeline.at(-1)?.seq;
  return (
    <div className="timeline" ref={ref} tabIndex={0} role="log" aria-label={text.chatWithPm} onScroll={(event) => { const box = event.currentTarget; follow.current = box.scrollHeight - box.scrollTop - box.clientHeight < 60; }}>
      <div className="flow">
        {!timeline.length && !streams.length && (
          <div className="empty">
            <Icon name="chat" />
            <p>{projects ? to === 'pm' ? text.emptyChat : text.emptyDirect(name) : text.noProject}</p>
            {projects && to !== 'pm' ? null : projects ? people.length > 1
              ? <button type="button" className="example" onClick={() => useOffice.setState({ draft: text.example })}>{text.example}</button>
              : <><p className="soft">{text.noTeam}</p><button type="button" className="main" onClick={() => useOffice.setState({ window: { kind: 'person' } })}>{text.hire}</button></>
              : <button type="button" className="main" onClick={() => void addProject()}>{text.pickProject}</button>}
          </div>
        )}
        {timeline.map((event) => <Entry key={event.seq} event={event} last={event.seq === lastKey} />)}
        {streams.map(([who, said]) => <article key={who} className="pm" aria-busy="true">{who !== 'pm' && <Speaker id={who} />}<Rich text={said} /></article>)}
        {questions.map((one) => <QuestionCard key={one.id} question={one} />)}
        {approvals.map((one) => <ApprovalCard key={one.id} approval={one} />)}
        {busy.length > 0 && <div className="lives">
          {busy.map((work) => <LiveLine key={`${work.employeeId}${work.taskId}`} work={work} />)}
          {busy.length > 1 && <button type="button" className="text" title={text.stopHere} onClick={() => void act(() => engine.stopAll(conversationId!))}>{text.stopAll}</button>}
        </div>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------- the box to write in

const PICTURES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

/** Something of a page. It shows every word that goes to the PM, so nothing hidden travels along. */
function PageCard({ item, onDrop, onPlain }: { item: PageItem; onDrop: () => void; onPlain: () => void }) {
  const text = useText();
  const picture = item.kind === 'errors' ? null : item.picture;
  return (
    <article className="page-card" aria-label={text.web.items[item.kind]}>
      {picture && <img src={`data:image/jpeg;base64,${picture}`} alt={text.web.items.picture} />}
      <div className="grow"><b>{text.web.items[item.kind]}</b><pre dir="ltr" tabIndex={0}>{itemText(item)}</pre>
        {item.kind === 'element' && picture && <button type="button" className="text" onClick={onPlain}>{text.web.withoutPicture}</button>}</div>
      <IconButton icon="close" label={`${text.remove} ${text.web.items[item.kind]}`} onClick={onDrop} />
    </article>
  );
}

/** Who gets the message. An "@" at its beginning opens the same list. */
function Recipient({ query, onPick, onClose, onOpen }: { query: string | null; onPick: (id: string) => void; onClose: () => void; onOpen: () => void }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const projectId = useOffice((office) => office.projectId);
  const to = useOffice(addressee);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const people = mates(state, projectId);
  const list = query === null ? [] : people.filter((one) => [one.id === 'pm' ? `${text.pm} pm` : one.name, one.id === 'pm' ? '' : one.title].some((name) => name.toLowerCase().includes(query.toLowerCase())));
  const person = people.find((one) => one.id === to)!;
  useEffect(() => setAt(query ? 0 : Math.max(0, list.findIndex((one) => one.id === to))), [query]);
  useEffect(() => {
    if (query === null) return;
    // the keyboard stays in the message; the list only listens
    const key = (event: KeyboardEvent): void => {
      if (event.isComposing || !list.length) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') setAt((old) => (old + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length);
      else if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') onPick(list[Math.min(at, list.length - 1)]!.id);
      else if (event.key === 'Escape') onClose();
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    const away = (event: PointerEvent): void => { if (!box.current?.contains(event.target as Node)) onClose(); };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', away, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', away, true); };
  });
  return (
    <div className="recipient" ref={box}>
      {list.length > 0 && <ul role="listbox" aria-label={text.toWhom}>{list.map((one, i) => {
        const works = state.works.some((work) => work.employeeId === one.id);
        return (
          <li key={one.id} role="option" aria-selected={i === at}><button type="button" tabIndex={-1} onPointerMove={() => setAt(i)} onClick={() => onPick(one.id)}>
            <Face look={one.look} size={30} /><span className="grow"><b><bdi>{nameOf(state, one.id, text)}</bdi></b><small>{one.id === 'pm' ? '' : <>{one.title} · </>}<bdi>{TOOLS[one.provider]}</bdi></small></span>
            {works && <small className="busy"><i className="pulse" /> {text.worksNow}</small>}{one.id === to && <Icon name="check" />}
          </button></li>);
      })}</ul>}
      <button type="button" className="to" aria-haspopup="listbox" aria-expanded={query !== null} aria-label={`${text.toWhom}: ${nameOf(state, to, text)}`} onClick={query === null ? onOpen : onClose}>{text.to} <Face look={person.look} size={20} /><b><bdi>{nameOf(state, to, text)}</bdi></b> <i aria-hidden="true">▾</i></button>
    </div>
  );
}

/** Messages that wait until the one they go to is done. */
function InLine({ onBack }: { onBack: (text: string, files: Attachment[]) => void }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const conversationId = useOffice((office) => office.conversationId);
  const mine = state.queue.filter((one) => one.conversationId === conversationId);
  if (!mine.length) return null;
  return (
    <ul className="in-line">{mine.map((one) => (
      <li key={one.id}>
        <span className="chip">{text.inLine}</span>
        <span className="grow" dir={dirOf(one.text)}>{one.text || one.files.map((file) => file.name).join(', ')}</span>
        <small>{text.to} <bdi>{nameOf(state, one.to, text)}</bdi></small>
        <button type="button" className="text" onClick={() => void act(() => engine.sendNow(one.id))}>{text.sendNow}</button>
        <button type="button" className="text" onClick={() => void act(() => engine.takeBack(one.id)).then((back) => { if (back) onBack(back.text, back.attachments); })}>{text.takeBack}</button>
      </li>))}
    </ul>
  );
}

function Composer() {
  const text = useText();
  const to = useOffice(addressee);
  const name = useOffice((office) => nameOf(office.state, addressee(office), text));
  const conversationId = useOffice((office) => office.conversationId);
  const works = useOffice((office) => office.state.works.some((one) => one.employeeId === addressee(office) && one.conversationId === office.conversationId));
  const [picking, setPicking] = useState(false);
  const [hushed, setHushed] = useState(false);
  const draft = useOffice((office) => office.draft);
  const ready = useOffice((office) => office.projectId !== null);
  const pm = usePerson(to);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const items = useWeb((now) => now.items);
  const drop = (item: PageItem): void => useWeb.setState((old) => ({ items: old.items.filter((one) => one !== item) }));
  const all = [...files, ...items.flatMap(itemFiles)];
  const crowded = all.length > 10;
  const pictures = all.some((file) => file.mime.startsWith('image/'));
  const { models } = useModels(pictures ? pm?.provider : undefined);
  const model = models?.find((one) => (pm?.model ? one.id === pm.model : one.isDefault));
  const blind = pictures && model?.images === false;

  useEffect(() => { area.current?.focus(); }, []);
  useLayoutEffect(() => {
    const box = area.current!;
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, 180)}px`;
  }, [draft]);

  const add = async (list: Iterable<File>): Promise<void> => {
    setTrouble(null);
    for (const file of list) {
      if (file.size > MOST_ATTACHED * 0.7) { setTrouble(text.tooLarge(file.name)); continue; }
      if (PICTURES.includes(file.type)) {
        const data = await new Promise<string>((done) => { const reader = new FileReader(); reader.onload = () => done(String(reader.result).split(',')[1] ?? ''); reader.readAsDataURL(file); });
        setFiles((old) => [...old, { name: file.name, mime: file.type, data }].slice(0, 10));
      } else {
        const data = await file.text();
        if (data.includes('\0') || data.includes('\ufffd')) setTrouble(text.badFile(file.name));
        else setFiles((old) => [...old, { name: file.name, mime: 'text/plain', data }].slice(0, 10));
      }
    }
  };
  const mention = /^@([^\n]{0,40})$/.exec(draft)?.[1];
  const query = picking ? '' : mention !== undefined && !hushed ? mention : null;
  const pick = (id: string): void => {
    writeTo(id);
    if (mention !== undefined) useOffice.setState({ draft: '' });
    setPicking(false);
    area.current?.focus();
  };
  const write = (value: string): void => {
    setHushed(false);
    // "@Sara do this": a whole name and a space is a choice too, unless a longer name begins the same way
    const { state, projectId } = useOffice.getState();
    const names = mates(state, projectId).map((one) => ({ id: one.id, name: one.id === 'pm' ? text.pm : one.name }));
    const said = names.find((one) => value.toLowerCase().startsWith(`@${one.name.toLowerCase()} `) && !names.some((other) => other !== one && other.name.toLowerCase().startsWith(`${one.name.toLowerCase()} `)));
    if (said) writeTo(said.id);
    useOffice.setState({ draft: said ? value.slice(said.name.length + 2) : value });
  };
  const send = async (): Promise<void> => {
    if (sending || blind || crowded || (!draft.trim() && !all.length)) return;
    setSending(true);
    const sent = await act(async () => {
      const id = await conversationFor(draft.trim() || files[0]?.name || text.web.fromPage);
      if (!id) throw new Problem('no-project', 'No project is chosen.');
      await engine.send(id, to, draft, all);
      return true;
    });
    setSending(false);
    if (!sent) return;
    setFiles([]);
    // what was picked while this was on its way stays
    useWeb.setState((old) => ({ items: old.items.filter((one) => !items.includes(one)) }));
    useOffice.setState({ draft: '' });
    area.current?.focus();
  };

  return (
    <form className="composer" onSubmit={(event) => { event.preventDefault(); void send(); }}
      onDragOver={(event: DragEvent) => event.preventDefault()} onDrop={(event: DragEvent) => { event.preventDefault(); void add(event.dataTransfer.files); }}>
      <InLine onBack={(said, back) => { useOffice.setState((old) => ({ draft: [said, old.draft].filter(Boolean).join('\n') })); setFiles((old) => [...back, ...old].slice(0, 10)); area.current?.focus(); }} />
      <Recipient query={query} onPick={pick} onOpen={() => { setPicking(true); area.current?.focus(); }} onClose={() => { setPicking(false); setHushed(true); }} />
      {items.length > 0 && <div className="items">{items.map((item, index) => <PageCard key={index} item={item} onDrop={() => drop(item)} onPlain={() => useWeb.setState((old) => ({ items: old.items.map((one) => (one === item && one.kind === 'element' ? { ...one, picture: null } : one)) }))} />)}</div>}
      {files.length > 0 && <div className="files">{files.map((file, index) => (
        <span key={index} className="file">
          {file.mime.startsWith('image/') ? <img src={`data:${file.mime};base64,${file.data}`} alt="" /> : <Icon name="clip" />}<bdi>{file.name}</bdi>
          <IconButton icon="close" label={`${text.remove} ${file.name}`} onClick={() => setFiles(files.filter((one) => one !== file))} />
        </span>))}</div>}
      {(blind || crowded || trouble) && <p className="warn" role="alert">{blind ? text.noImages : crowded ? text.web.crowded : trouble}</p>}
      <div className="box">
        <textarea ref={area} rows={1} dir={draft ? dirOf(draft) : undefined} value={draft} placeholder={to === 'pm' ? text.composer : text.writeTo(name)} aria-label={to === 'pm' ? text.composer : text.writeTo(name)}
          onChange={(event) => write(event.target.value)}
          onPaste={(event: ClipboardEvent) => { if (event.clipboardData.files.length) { event.preventDefault(); void add(event.clipboardData.files); } }}
          // while a word is still being composed, Enter belongs to the keyboard
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }} />
        <input ref={picker} type="file" multiple hidden onChange={(event) => { void add([...event.target.files!]); event.target.value = ''; }} />
        <IconButton icon="clip" label={text.attach} onClick={() => picker.current?.click()} />
        {works && !draft.trim() && !all.length ? <button type="button" className="main round halt" aria-label={`${text.stop} · ${name}`} title={`${text.stop} · ${name}`} onClick={() => void act(() => engine.stopEmployee(to, conversationId!))}><Icon name="stop" /></button>
          : <button type="submit" className="main round" disabled={!ready || sending || blind || crowded || (!draft.trim() && !all.length)} aria-label={text.send} title={text.send}><Icon name="send" /></button>}
      </div>
    </form>
  );
}

// ------------------------------------------------------------- old conversations

function ChatRow({ one, onPick }: { one: Conversation; onPick: () => void }) {
  const text = useText();
  const current = useOffice((office) => office.conversationId);
  const [name, setName] = useState<string | null>(null);
  const change = (some: Parameters<typeof engine.changeConversation>[1]): void => void act(() => engine.changeConversation(one.id, some));
  const save = (): void => { if (name?.trim() && name !== one.title) change({ title: name }); setName(null); };
  if (name !== null) return <li><input autoFocus dir="auto" maxLength={200} value={name} aria-label={text.rename} onChange={(event) => setName(event.target.value)} onBlur={save} onKeyDown={(event) => { if (event.key === 'Enter') save(); if (event.key === 'Escape') { event.stopPropagation(); setName(null); } }} /></li>;
  return (
    <li>
      <button type="button" className="open" aria-current={one.id === current} onClick={() => { void openConversation(one.id); onPick(); }}>
        <span dir={dirOf(one.title)}>{one.title}</span><small>{one.state ? <b data-state={one.state}><i aria-hidden="true" />{text.chatStates[one.state]}</b> : clock(one.lastAt ?? one.createdAt)}</small>
      </button>
      <IconButton icon="pencil" label={text.rename} onClick={() => setName(one.title)} />
      <IconButton icon={one.archived ? 'undo' : 'box'} label={one.archived ? text.unarchive : text.archive} onClick={() => change({ archived: !one.archived })} />
    </li>
  );
}

function Conversations({ onPick }: { onPick: () => void }) {
  const text = useText();
  const state = useOffice((office) => office.state);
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
    <div className="chats">
      <label className="search"><Icon name="search" /><input type="search" dir="auto" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={text.search} aria-label={text.search} /></label>
      {!groups.some(({ list }) => list.length) && !old.length && <p className="soft">{wanted ? text.nothingFound : text.noChats}</p>}
      {groups.map(({ project, list }) => (
        <section key={project.id} aria-label={project.name}>
          <header><h3><bdi>{project.name}</bdi></h3><IconButton icon="plus" label={text.newIn(project.name)} onClick={() => { startConversation(project.id); onPick(); }} /></header>
          <ul>{list.map((one) => <ChatRow key={one.id} one={one} onPick={onPick} />)}</ul>
        </section>))}
      {old.length > 0 && <details open={wanted !== '' || undefined}><summary>{text.archived} ({number(old.length)})</summary><ul>{old.map((one) => <ChatRow key={one.id} one={one} onPick={onPick} />)}</ul></details>}
    </div>
  );
}

export function ProjectPicker() {
  const text = useText();
  const projects = useOffice((office) => office.state.projects);
  const projectId = useOffice((office) => office.projectId);
  if (!projects.length) return <button type="button" className="text" onClick={() => void addProject()}>{text.pickProject}</button>;
  return (
    <select aria-label={text.project} title={projects.find((one) => one.id === projectId)?.folder} value={projectId ?? ''}
      onChange={(event) => { if (event.target.value === '+') void addProject(); else openProject(event.target.value); }}>
      {projects.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
      {!sample && <option value="+">{text.addProject}</option>}
    </select>
  );
}

export function Chat() {
  const text = useText();
  const chat = useOffice((office) => office.chat);
  const projectId = useOffice((office) => office.projectId);
  const title = useOffice((office) => office.state.conversations.find((one) => one.id === office.conversationId)?.title);
  const [list, setList] = useState(false);
  const full = chat === 'full';
  return (
    <aside className="chat" aria-label={text.chatWithPm} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); if (list) setList(false); else useOffice.setState({ chat: 'closed' }); } }}>
      <header>
        <h2 title={title} dir={title ? dirOf(title) : undefined}>{title ?? text.newChat}</h2>
        {sample && chat === 'full' && <span className="chip sampled">{text.sample.badge}</span>}
        <ProjectPicker />
        {projectId && <IconButton icon="note" label={text.notes} onClick={() => useOffice.setState({ window: { kind: 'notes', project: projectId } })} />}
        <span className="grow" />
        <IconButton icon="plus" label={text.newChat} onClick={() => { setList(false); startConversation(); }} />
        {!full && <IconButton icon="list" label={text.chats} aria-expanded={list} onClick={() => setList(!list)} />}
        <IconButton icon={chat === 'full' ? 'side' : 'full'} label={chat === 'full' ? text.besideChat : text.fullChat} onClick={() => useOffice.setState({ chat: chat === 'full' ? 'beside' : 'full' })} />
        <IconButton icon="close" label={text.close} onClick={() => useOffice.setState({ chat: 'closed' })} />
      </header>
      {full ? <div className="wide-chat"><Conversations onPick={() => {}} /><div className="talk"><Timeline /><Composer /></div></div>
        : list ? <Conversations onPick={() => setList(false)} /> : <><Timeline /><Composer /></>}
    </aside>
  );
}

/** At the bottom of the office while the chat is closed: what waits, and the way in. */
/** The way into the chat, and whatever waits for the user. Over the drawing only the second. */
export function Doorway({ only = false, elsewhere = false }: { only?: boolean; elsewhere?: boolean }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const { approvals, questions } = useWaiting(elsewhere ? 'elsewhere' : 'all');
  const working = state.works.length;
  const show = (): void => {
    const [question] = questions;
    const chat = approvals[0] ? chatOf(approvals[0], state) : question?.conversationId;
    if (chat && chat !== useOffice.getState().conversationId) void openConversation(chat);
    useOffice.setState({ chat: 'beside' });
  };
  const more = approvals.length + questions.length - 1;
  if (only && more < 0) return null;
  return (
    <div className="doorway" data-only={only}>
      {approvals[0] ? <ApprovalCard key={approvals[0].id} approval={approvals[0]} small />
        : questions[0] && <button type="button" className="card ask" onClick={show}><b>{text.pmAsks}</b><p dir={dirOf(questions[0].text)}>{questions[0].text}</p></button>}
      {(more > 0 || (elsewhere && approvals[0])) && <button type="button" className="pill" onClick={show}>{more > 0 ? text.more(number(more)) : text.openChat}</button>}
      {!only && <button type="button" className="enter" onClick={show}><Icon name="chat" /><span>{text.composer}</span>{working > 0 && <i className="pulse" />}</button>}
    </div>
  );
}

