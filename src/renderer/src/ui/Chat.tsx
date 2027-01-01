// The conversation with the PM: messages, live lines, what waits for the user, and the box to write in.
import { memo, startTransition, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type Approval, type ApprovalAnswer, type CauseCode, type EngineEvent, type EngineState, type Evidence, type Question, type SentFile, type Task, type TaskStatus, type Work } from '../../../shared/engine-types';
import { unwrapShell } from '../../../shared/shell';
import { NoteLine } from './Notes';
import { SAMPLE_WAIT } from '../../../shared/sample';
import { sample } from '../sample';
import { closeList, fillWindow, showList, toggleList, useColumns } from '../columns';
import { act, addProject, addressee, engine, forkConversation, type LiveCourse, onGone, openConversation, startConversation, useOffice, workKey, writeTo } from '../store';
import { openBrowser } from '../web';
import { Archived, Chats, ChatsButton, Heading } from './Chats';
import { Composer, sayAgain } from './Composer';
import { focusBox } from './Pop';
import { clock, duration, number, sizeOf, useText, type Words } from '../text';
import { flyTo } from './Labels';
import { Commands, Files, Outside } from './Facts';
import { Folded, LiveWork, nowStep, useRunning } from './Course';
import { FullSign } from './Full';
import { folding, Long } from './Long';
import { UpdateChip } from './Updates';
import { Decided, ProposalCard } from './Proposal';
import type { Proposal } from '../../../shared/hiring';
import { WebCard } from './Web';
import { ApartLine, causeText, Chip, CopyButton, dirOf, Face, Finding, Icon, IconButton, nameOf, Rich, usePerson, type Person, Picture } from './parts';

const HALTED = ['stopped', 'interrupted', 'failed', 'blocked'];
export const canContinue = (status: string): boolean => HALTED.includes(status);

// ------------------------------------------------------------- what waits for the user

export function ApprovalCard({ approval, small = false }: { approval: Approval; small?: boolean }) {
  const text = useText();
  const home = useOffice((office) => office.state.conversations.find((one) => one.id === chatOf(approval, office.state))?.projectId ?? office.state.home);
  const person = usePerson(approval.employeeId, home);
  const [busy, setBusy] = useState(false);
  const answer = (choice: ApprovalAnswer) => (): void => { setBusy(true); void act(() => engine.answerApproval(approval.id, choice, 'office')).finally(() => setBusy(false)); };
  const inner = approval.kind === 'command' ? unwrapShell(approval.what) : approval.what;
  const wide = !approval.human && approval.kind === 'command' && !approval.outside && !approval.unsandboxed;
  const state = useOffice((office) => office.state);
  const name = person ? nameOf(state, person.id, text, home) : '';
  // at the bottom of the office it may come from any project
  const from = small && <From chat={chatOf(approval, state)} />;
  if (approval.kind === 'handover') {
    const task = state.tasks.find((one) => one.id === approval.taskId);
    return (
      <section className="card ask" aria-label={text.asksHand}>
        <div className="who">{person && <Face look={person.look} size={30} />}<b>{(task?.returns ? text.asksBack : text.asksPass)(name, nameOf(state, task?.to ?? '', text, home))}</b></div>
        {from}
        <p dir={dirOf(approval.what)}>{approval.what}</p>
        <div className="buttons">
          <button type="button" className="main" disabled={busy} onClick={answer('once')}>{text.letGo}</button>
          <button type="button" disabled={busy} onClick={answer('refuse')}>{text.refuse}</button>
        </div>
      </section>
    );
  }
  if (approval.web) return <WebCard approval={approval} web={approval.web} person={person} home={home} name={name} from={from} />;
  const late = approval.passedBy ? nameOf(state, approval.passedBy, text, home) : '';
  return (
    <section className="card ask" data-approval={approval.id} aria-label={text.activities.waiting}>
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

/** Which project something comes from, and the way to its conversation. */
function From({ chat: id }: { chat: string | undefined }) {
  const text = useText();
  const { projects, conversations } = useOffice((office) => office.state);
  const chat = conversations.find((one) => one.id === id);
  if (!chat || projects.length < 2) return null;
  return <button type="button" className="text from" title={text.openChat} onClick={() => goTo(chat.id)}><Icon name="folder" /><bdi>{projects.find((one) => one.id === chat.projectId)?.name}</bdi></button>;
}

/** Opens a conversation from the office or the browser, also when the browser stands where the talk belongs. */
export function goTo(chat: string | undefined): void {
  fillWindow(false);
  if (chat && chat !== useOffice.getState().conversationId) void openConversation(chat);
  if (useOffice.getState().chat === 'closed') useOffice.setState({ chat: 'beside' });
  if (useColumns.getState().layout.covers === 'talk') openBrowser(false);
  focusBox();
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
export function useWaiting(where: 'here' | 'elsewhere' | 'all'): { approvals: Approval[]; questions: Question[]; proposals: Proposal[] } {
  const state = useOffice((office) => office.state);
  const open = useOffice((office) => office.conversationId);
  const fits = (id: string | undefined): boolean => where === 'all' || (id === open) === (where === 'here');
  return { approvals: state.approvals.filter((one) => one.approver === 'ceo' && fits(chatOf(one, state))), questions: state.questions.filter((one) => one.answer === null && fits(one.conversationId)), proposals: state.proposals.filter((one) => one.status === 'open' && fits(one.conversationId)) };
}

// ------------------------------------------------------------- live lines

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  return <time>{duration(now - since)}</time>;
}

export const atWork = (person: Person): boolean => !['idle', 'done', 'error'].includes(person.activity);

/** The office's own tools for looking at something. */
const looking = (doing: { kind: string; title: string }, text: Words): string | null => (doing.kind !== 'office' ? null : /page_(open|look|act)/.test(doing.title) ? text.looksAtPage : /web_(open|look|read|act)/.test(doing.title) ? text.sites.onWeb : null);

function LiveLine({ work, alone }: { work: Work; alone: boolean }) {
  const text = useText();
  const person = usePerson(work.employeeId);
  const doing = useOffice((office) => office.doing[workKey(work)]);
  const course = useRunning(work);
  // while the user has the page, nobody does anything
  const atPage = useOffice((office) => office.state.pages.some((one) => one.employeeId === work.employeeId && one.conversationId === work.conversationId && one.state !== 'kept'));
  const { since } = work, activity = atPage ? 'waiting' : work.activity;
  if (!person) return null;
  const step = work.waits || activity === 'waiting' ? '' : nowStep(course);
  const now = work.preparing ? text.preparesNow : work.waits ? text.waitsFor[work.waits] : activity === 'waiting' || !doing ? text.activities[activity === 'idle' ? 'thinking' : activity] : looking(doing, text) ?? text.doing[doing.kind] ?? text.doing['other'];
  const what = !step && !work.waits && activity !== 'waiting' && doing && doing.kind !== 'office' ? unwrapShell(doing.title).split('\n')[0]! : '';
  return (
    <section className="lively" aria-label={person.id === 'pm' ? text.pm : person.name}>
    <div className="live">
      <button type="button" onClick={() => { flyTo(person.id); useOffice.setState((old) => ({ card: person.id, cardWorks: false, chat: old.chat === 'full' ? 'beside' : old.chat })); }}>
        <i className="pulse" data-waiting={activity === 'waiting' || work.waits !== null} />
        <b>{person.id === 'pm' ? text.pm : person.name}</b>
        {work.title && !work.direct && <span className="task">· <bdi>{work.title}</bdi></span>}
        <span className="doing">· {step ? <bdi className="at">{step}</bdi> : now} {what && <code dir="ltr">{what}</code>}</span>
        <Elapsed since={since} />
      </button>
      <IconButton icon="stop" label={`${text.stop} · ${person.id === 'pm' ? text.pm : person.name}`} onClick={() => void act(() => engine.stopEmployee({ projectId: work.projectId, id: person.id }, work.conversationId))} />
    </div>
    {work.preparing && <p className="prepares" role="status">{text.prepares}</p>}
    {course && <LiveWork key={course.id} course={course} alone={alone} />}
    </section>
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

/** The way to take back what a piece of work changed. The window behind it shows the files first. */
export function Backwards({ task }: { task: string }) {
  const text = useText();
  return <button type="button" className="text backwards" onClick={() => useOffice.setState({ window: { kind: 'backward', task } })}><Icon name="undo" />{text.box.backward.open}</button>;
}

/** Folded under a direct answer: what the office itself saw of the work. */
function DirectFacts({ data }: { data: Record<string, unknown> }) {
  const text = useText();
  const { task: id, acted, status, files, outside = [], commands, ms, tokens, warnings, skills = [], course, shared } = data as unknown as Pick<Evidence, 'files' | 'outside' | 'commands' | 'ms' | 'tokens' | 'skills'> & { task: string; acted: boolean; status: TaskStatus; warnings: string[]; course?: string; shared?: number };
  const [open, setOpen] = useState(false);
  const task = useOffice((office) => office.state.tasks.find((one) => one.id === id));
  const how = useOffice((office) => (course ? office.courses[course] : undefined));
  const spent = `${duration(ms)} · ${number(tokens)} ${text.tokens}`;
  if (!acted) return how ? <Folded rounds={[how]}><p className="soft">{spent}</p></Folded> : <p className="spent">{spent}</p>;
  const counts = [files.length > 0 && text.nFiles(number(files.length), files.length === 1), outside.length > 0 && text.full.nOutside(text.nFiles(number(outside.length), outside.length === 1)), commands.length > 0 && text.nCommands(number(commands.length), commands.length === 1), skills.length > 0 && `${text.box.skills}: ${skills.join(text.comma)}`, spent].filter(Boolean).join(' · ');
  const chip = status !== 'accepted' && <> <Chip status={status} /></>;
  const seen = <>
          {files.length > 0 && <><h4>{text.files}</h4><Files task={id} files={files} stamp={task?.updatedAt} /></>}
          {outside.length > 0 && <Outside files={outside} />}
          {commands.length > 0 && <><h4>{text.commands}</h4><Commands list={commands} /></>}
          {warnings.length > 0 && <><h4>{text.attention}</h4><ul>{warnings.map((one, i) => <li key={i}><Finding text={one} /></li>)}</ul></>}
          <button type="button" className="text" onClick={() => useOffice.setState({ window: { kind: 'reports', task: id } })}>{text.showReport}</button>
  </>;
  return (
    <>
      {how ? <Folded rounds={[how]} seen={{ files: files.length, commands: commands.length }} chip={chip}><h3>{text.saw}</h3>{seen}</Folded> : <details className="facts-seen" onToggle={(event) => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}>
        <summary>{text.saw} · {counts}{chip}</summary>
        {open && <div>{seen}</div>}
      </details>}
      {files.length > 0 && <Backwards task={id} />}
      {task && !shared && <ApartLine task={task} />}
    </>
  );
}

/** The finished rounds of a task. */
export function useRounds(id: string): LiveCourse[] {
  const courses = useOffice((office) => office.courses);
  return Object.values(courses).filter((one) => one.taskId === id && one.ended);
}

/** The course that ended where no other line stands below the answer. */
function CourseLine({ id }: { id: string }) {
  const course = useOffice((office) => office.courses[id]);
  return course ? <Folded rounds={[course]} /> : null;
}

/** `was`: a finished task of the chat this one was forked from, as it was then. */
function TaskLine({ id, was, via }: { id: string; was?: Task | undefined; via?: string | undefined }) {
  const text = useText();
  const rounds = useRounds(id);
  const state = useOffice((office) => office.state);
  const task = was ?? state.tasks.find((one) => one.id === id);
  if (!task) return null;
  const stays = state.employees.some((one) => one.id === task.to);
  const page = task.evidence?.pages?.at(-1);
  const open = (): void => useOffice.setState({ window: { kind: 'reports', task: id } });
  return (
    <div className="step">
      <div className="row">
        <b>{task.via && <span className="soft">{nameOf(state, via ?? state.tasks.find((one) => one.id === task.via)?.to ?? '', text)} {text.right ? '←' : '→'} </span>}{nameOf(state, task.to, text)}</b>
        <span className="grow"><bdi>{task.title}</bdi></span>
        <Chip status={task.status} />
        <button type="button" className="text" onClick={open}>{text.showReport}</button>
        {stays && !was && canContinue(task.status) && <button type="button" className="text" onClick={() => void act(() => engine.continueTask(id))}>{text.continueTask}</button>}
      </div>
      {task.why && <p className="why" dir={dirOf(task.why)}>{task.why}</p>}
      {canContinue(task.status) && (task.cause ? <p className="why">{causeText(text, task.cause)}</p> : task.reason && <p className="why" dir={dirOf(task.reason)}>{task.reason}</p>)}
      {!['queued', 'running'].includes(task.status) && <Folded rounds={rounds} task={id} seen={task.evidence ? { files: task.evidence.files.length, commands: task.evidence.commands.length } : undefined} />}
      {!task.via && <ApartLine task={task} />}
      {(task.evidence?.files.length ?? 0) > 0 && !['queued', 'running'].includes(task.status) && <Backwards task={id} />}
      {page && <button type="button" className="glance" aria-label={text.lookedAt} onClick={open}><Picture id={page.picture} name={page.path} /></button>}
    </div>
  );
}

/** Where the shared part ends, and the way back to it. */
function ForkLine({ data }: { data: Record<string, unknown> }) {
  const text = useText();
  const from = String(data['from']);
  const title = useOffice((office) => office.state.conversations.find((one) => one.id === from)?.title);
  const go = (): void => { places.set(from, { seq: String(data['seq']), top: 60 }); void openConversation(from); };
  return (
    <div className="note forked">
      <Icon name="fork" /><span>{text.forkedFrom} {title === undefined ? text.goneChat : <button type="button" className="text" title={text.forkedOpen} onClick={go}><bdi>{title}</bdi></button>}</span>
      <small>{text.forkedFiles}</small>
    </div>
  );
}

const Entry = memo(({ event, last }: { event: EngineEvent; last: boolean }) => {
  const text = useText();
  const question = useOffice((office) => (event.type === 'question' ? office.state.questions.find((one) => one.id === event.data['id']) : undefined));
  const offer = useOffice((office) => (event.type === 'proposal' ? office.state.proposals.find((one) => one.id === event.data['id']) : undefined));
  const data = event.data;
  const to = useOffice((office) => nameOf(office.state, String(data['to'] ?? 'pm'), text));
  // whoever stopped or failed goes on: the PM, or the person the CEO spoke to
  const whose = data['direct'] === true && event.employeeId ? event.employeeId : 'pm';
  const name = useOffice((office) => nameOf(office.state, whose, text));
  if (event.type === 'direct-ended') return <DirectFacts data={data} />;
  if (event.type === 'course') return <CourseLine id={String(data['id'])} />;
  if (event.type === 'message') {
    const said = String(data['text']);
    if (data['from'] !== 'ceo') return <article className="pm">{data['from'] !== 'pm' && <Speaker id={String(data['from'])} />}<Rich text={said} /><div className="acts"><CopyButton small read={() => said} /><IconButton icon="fork" label={text.forkHere} data-do="fork" onClick={() => void forkConversation(event.conversationId!, event.seq!).then((made) => { if (made) focusBox(); })} /></div></article>;
    const files = (data['files'] ?? []) as SentFile[];
    const skills = (data['skills'] ?? []) as { id: string; name: string }[];
    const page = data['tab'] as { url: string; title: string } | undefined;
    return (
      <article className="me">
        {(files.length > 0 || skills.length > 0 || data['plan'] === true || page) && <div className="files">{page && <span className="file" title={page.url}><Icon name="globe" /><bdi>{page.title || page.url}</bdi></span>}{data['plan'] === true && <span className="file"><Icon name="list" />{text.box.plan}</span>}{skills.map((one) => <span key={one.id} className="file"><Icon name="spark" /><bdi>{one.name}</bdi></span>)}{files.map((file) => (file.mime.startsWith('image/') ? <Picture key={file.id} id={file.id} name={file.name} opens /> : <span key={file.id} className="file"><Icon name="clip" /><bdi>{file.name}</bdi>{file.size !== undefined && <small>{sizeOf(file.size)}</small>}</span>))}</div>}
        {said && <Long chat={event.conversationId ?? ''} seq={event.seq ?? 0} dir={dirOf(said)}>{said.split(/((?:^|(?<=\s))@(?:"[^"\n]+"|[^\s"]*[./][^\s"]*))/).map((one, i) => (i % 2 ? <code key={i} dir="ltr">{one}</code> : one))}</Long>}
        <div className="foot"><time>{data['to'] ? <>{text.to} <bdi>{to}</bdi> · </> : null}{clock(event.at)}</time>
        <div className="acts"><CopyButton small read={() => said} /><IconButton icon="pencil" label={text.box.again} onClick={() => { if (typeof data['to'] === 'string') writeTo(data['to']); void sayAgain({ text: said, files, skills, plan: data['plan'] === true }); }} /></div></div>
      </article>
    );
  }
  if (event.type === 'task') return <TaskLine id={event.taskId!} was={data['was'] as Task | undefined} via={data['viaTo'] as string | undefined} />;
  if (event.type === 'question') {
    // one of the shared part brings its answer along
    const answer = data['answer'] ?? question?.answer;
    return answer ? <div className="step"><p><bdi>{String(data['text'])}</bdi></p><p className="why">{text.answered}: <bdi>{String(answer)}</bdi></p></div> : null;
  }
  if (event.type === 'proposal') {
    const was = (data['was'] as Proposal | undefined) ?? offer;
    return was && was.status !== 'open' ? <Decided proposal={was} /> : null;
  }
  if (event.type === 'forked') return <ForkLine data={data} />;
  // the finished task beside it already says what happened to the letters
  if (event.type === 'needs-ceo' && event.data['why'] === 'damaged') return null;
  if (event.type === 'needs-ceo' && event.data['why'] === 'git') return <p className="note">{text.gitOpened} <code dir="ltr">{String(event.data['reason'])}</code></p>;
  if (event.type === 'needs-ceo') return <p className="note">{text.needsCeo}</p>;
  if (event.type === 'note') return <NoteLine event={event} />;
  if (event.type === 'taken-back') return <p className="note">{text.box.backward.done(number((data['files'] as string[]).length))} <bdi>{String(data['title'])}</bdi></p>;
  if (event.type === 'compacted') return <p className="note">{text.box.compacted}</p>;
  if (event.type === 'unguarded') return <p className="note">{text.unguarded}</p>;
  if (event.type === 'slept') return <p className="note">{text.slept}</p>;
  if (event.type === 'turn-ended') return <div className="note">{whose === 'pm' ? text.stoppedHere : <>{text.stoppedOther[0]} <b><bdi>{name}</bdi></b> {text.stoppedOther[1]}</>} {last && <button type="button" className="text" onClick={() => goOn(text.goOnText, whose)}>{text.goOn}</button>}</div>;
  if (event.type === 'problem') {
    const code = (String(data['reason']) in text.causes ? data['reason'] : 'failed') as CauseCode;
    return (
      <section className="card trouble" role={last ? 'alert' : undefined}>
        <p>{whose !== 'pm' && <><b><bdi>{name}</bdi></b>: </>}{causeText(text, { code, resetsAt: data['resetsAt'] as number | null })}</p>
        {data['message'] ? <details><summary>{text.fullText}</summary><pre className="command" dir="ltr">{String(data['message'])}</pre></details> : null}
        {last && <div className="buttons">
          {(code === 'signed-out' || code === 'not-installed' || code === 'too-old') && <button type="button" onClick={() => useOffice.setState({ window: { kind: 'accounts' } })}>{text.openAccounts}</button>}
          {code === 'limit' && <button type="button" onClick={() => useOffice.setState({ window: { kind: 'person', id: whose } })}>{whose === 'pm' ? text.changePm : text.edit}</button>}
          <button type="button" className="main" onClick={() => goOn(text.goOnText, whose)}>{text.goOn}</button>
        </div>}
      </section>
    );
  }
  return null;
});

/** Where the user stood in each conversation: the first entry in sight and how far it was from the top. Nothing means at the end. */
const places = new Map<string, { seq: string; top: number }>();
onGone.push((chats) => { for (const one of chats) places.delete(one); });
/** So many entries are drawn at once; the ones above follow a moment later, so that a long conversation opens as quickly as a short one. */
const FIRST = 20;
const MORE = 40;

function Timeline() {
  const text = useText();
  const timeline = useOffice((office) => office.timeline);
  const streams = Object.entries(useOffice((office) => office.streams));
  const conversationId = useOffice((office) => office.conversationId);
  const state = useOffice((office) => office.state);
  const people = state.employees;
  const projects = useOffice((office) => office.state.projects.length);
  const project = useOffice((office) => office.state.projects.find((one) => one.id === office.projectId)?.name);
  const reading = useOffice((office) => office.reading);
  const { approvals, questions, proposals } = useWaiting('here');
  const works = useOffice((office) => office.state.works);
  const to = useOffice(addressee);
  const name = useOffice((office) => nameOf(office.state, addressee(office), text));
  const ref = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  /** Where the end was when it was last gone to. */
  const put = useRef(0);
  const busy = conversationId ? works.filter((one) => one.conversationId === conversationId) : [];

  const place = conversationId ? places.get(conversationId) : undefined;
  const [drawn, setDrawn] = useState({ of: conversationId, count: FIRST });
  const reached = place ? timeline.findIndex((event) => String(event.seq) === place.seq) : -1;
  // as far up as the user had read
  const count = Math.max(drawn.of === conversationId ? drawn.count : FIRST, reached < 0 ? 0 : timeline.length - reached + 5);
  const more = count < timeline.length;
  useEffect(() => {
    if (!more) return;
    const timer = setTimeout(() => startTransition(() => setDrawn({ of: conversationId, count: count + MORE })), 60);
    return () => clearTimeout(timer);
  }, [more, count, conversationId]);

  /** To the end while the user is there; otherwise what they read stays where it was, whatever changes above it. */
  const settle = (): void => {
    const box = ref.current!;
    // moved up since the last time: on a busy computer new words can come before the news of the scrolling does
    if (follow.current && box.scrollTop < put.current - 2 && box.scrollHeight - box.scrollTop - box.clientHeight > 60) look();
    if (follow.current) { box.scrollTop = box.scrollHeight; put.current = box.scrollTop; return; }
    const { conversationId: open } = useOffice.getState();
    const kept = open ? places.get(open) : undefined;
    const entry = kept && box.querySelector(`[data-seq="${kept.seq}"]`)?.firstElementChild;
    if (entry) box.scrollTop += entry.getBoundingClientRect().top - box.getBoundingClientRect().top - kept.top;
  };
  const look = (): void => {
    const box = ref.current!;
    // the watcher below keeps the function of the first drawing, so this asks for what is open now
    const { conversationId, reading, timeline } = useOffice.getState();
    // an emptied box says nothing about where the user was
    if (!conversationId || reading || !timeline.length) return;
    follow.current = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    if (follow.current) { places.delete(conversationId); put.current = box.scrollTop; return; }
    const { top } = box.getBoundingClientRect();
    for (const one of box.querySelectorAll<HTMLElement>('[data-seq]')) {
      const spot = one.firstElementChild?.getBoundingClientRect();
      if (spot && spot.bottom > top) { places.set(conversationId, { seq: one.dataset['seq']!, top: spot.top - top }); return; }
    }
  };
  /** Who opens a fold wants to read from its first line, so the end does not pull them away. Closed again, it counts where they are. */
  const unfolding = (event: { target: EventTarget }): void => {
    const fold = (event.target as Element).closest('summary')?.parentElement;
    if (!fold?.matches('.facts-seen')) return;
    if ((fold as HTMLDetailsElement).open) requestAnimationFrame(look); else follow.current = false;
  };
  /** A long message opens downwards from where it is. Closed, it leaves what is below it in place when its beginning was out of sight. */
  useEffect(() => {
    folding.change = (message, change) => {
      const box = ref.current!, edge = box.getBoundingClientRect().top;
      const at = (): { top: number; bottom: number } => message.getBoundingClientRect();
      const was = at();
      change();
      const now = at();
      if (now.bottom - now.top < was.bottom - was.top && was.top < edge) {
        box.scrollTop += at().bottom - was.bottom;
        const over = edge + 8 - at().top;
        if (over > 0) box.scrollTop -= over;
      }
      look();
    };
  }, []);
  useLayoutEffect(() => { follow.current = !conversationId || !places.has(conversationId); put.current = 0; settle(); }, [conversationId, reading]);
  // new words at the end
  useLayoutEffect(() => { if (follow.current) settle(); });
  useEffect(() => {
    const box = ref.current!;
    const watch = new ResizeObserver(settle);
    watch.observe(box);
    watch.observe(box.firstElementChild!);
    return () => watch.disconnect();
  }, []);

  const lastKey = timeline.at(-1)?.seq;
  // a plan waits for its answer as long as nothing was said after it
  const said = timeline.findLast((event) => event.type === 'message');
  const example = people.length > 1 ? text.example : text.exampleAlone;
  const planner = said?.data['plan'] === true && said.data['from'] !== 'ceo' && said.employeeId && !busy.some((one) => one.employeeId === said.employeeId) && people.some((one) => one.id === said.employeeId) ? said.employeeId : null;
  return (
    <div className="timeline" ref={ref} tabIndex={0} role="log" aria-label={text.chatWithPm} onScroll={look} onClickCapture={unfolding}>
      <div className="flow">
        {!timeline.length && !streams.length && !reading && (
          <div className="empty">
            <Icon name="chat" />
            {project && <p className="soft">{text.emptyIn} <b><bdi>{project}</bdi></b></p>}
            <p>{projects ? to === 'pm' ? text.emptyChat : text.emptyDirect(name) : text.noProject}</p>
            {projects && to !== 'pm' ? null : projects
              ? <><button type="button" className="example" onClick={() => useOffice.setState({ draft: example })}>{example}</button>
                {people.length < 2 && <><p className="soft">{people.find((one) => one.id === 'pm')?.level === 'read' ? text.noHands : text.noTeam}</p><button type="button" className="text" onClick={() => useOffice.setState({ window: { kind: 'person' } })}>{text.hire}</button></>}</>
              : <button type="button" className="main" onClick={() => void addProject()}>{text.pickProject}</button>}
          </div>
        )}
        {(more ? timeline.slice(-count) : timeline).map((event) => <div key={event.seq} className="entry" data-seq={event.seq}><Entry event={event} last={event.seq === lastKey} /></div>)}
        {busy.length > 0 && <div className="lives">
          {busy.map((work) => <LiveLine key={`${work.employeeId}${work.taskId}`} work={work} alone={busy.length === 1} />)}
          {busy.length > 1 && <button type="button" className="text" title={text.stopHere} onClick={() => void act(() => engine.stopAll(conversationId!))}>{text.stopAll}</button>}
        </div>}
        {streams.map(([who, said]) => <article key={who} className="pm" aria-busy="true">{who !== 'pm' && <Speaker id={who} />}<Rich text={said} /></article>)}
        {planner && <section className="card planned" aria-label={text.box.plan}><p>{text.box.planned(nameOf(state, planner, text))}</p><div className="buttons">
          <button type="button" className="main" onClick={() => { useOffice.setState((old) => ({ cargo: { ...old.cargo, plan: false } })); goOn(text.box.doItText, planner); }}>{text.box.doIt}</button>
          <button type="button" onClick={() => { writeTo(planner); useOffice.setState((old) => ({ cargo: { ...old.cargo, plan: true } })); focusBox(); }}>{text.box.changeIt}</button>
        </div></section>}
        {questions.map((one) => <QuestionCard key={one.id} question={one} />)}
        {proposals.map((one) => <ProposalCard key={one.id} proposal={one} />)}
        {approvals.map((one) => <ApprovalCard key={one.id} approval={one} />)}
      </div>
    </div>
  );
}

/** What waits in another conversation, in one line, while the office that shows it is not to be seen. */
function Elsewhere() {
  const text = useText();
  const state = useOffice((office) => office.state);
  // over the drawing a card would hide what is being drawn
  const shown = useOffice((office) => office.seen && !office.flow);
  const { approvals, questions, proposals } = useWaiting('elsewhere');
  const [first, ...others] = [...approvals.map((one) => chatOf(one, state)), ...[...questions, ...proposals].map((one) => one.conversationId)].filter((one) => one !== undefined);
  if (shown || !first) return null;
  const chat = state.conversations.find((one) => one.id === first);
  return (
    <button type="button" className="elsewhere-waits" onClick={() => { void openConversation(first); focusBox(); }}>
      <i className="pulse" data-waiting="true" /><span><b><bdi>{state.projects.find((one) => one.id === chat?.projectId)?.name}</bdi></b> · <bdi>{chat?.title}</bdi> · {text.chatStates.waits}{others.length > 0 && ` · ${text.more(number(others.length))}`}</span>
    </button>
  );
}

export function Chat() {
  const text = useText();
  const chat = useOffice((office) => office.chat);
  const seen = useOffice((office) => office.seen);
  const browser = useOffice((office) => office.browser);
  const project = useOffice((office) => office.state.projects.find((one) => one.id === office.projectId));
  const simulated = useOffice((office) => office.state.providers.includes('fake'));
  const named = useOffice((office) => office.conversationId !== null);
  const over = useColumns((now) => now.over);
  const { list, talk, covers } = useColumns((now) => now.layout);
  const full = chat === 'full';
  // out of sight it keeps its width, so that it comes back at the same line
  const last = useRef(talk);
  if (talk) last.current = talk;
  return (
    <aside className="chat" data-size={full ? 'full' : 'beside'} data-away={covers === 'talk'} inert={covers === 'talk'} style={{ width: talk || last.current || undefined }} aria-label={text.chatWithPm} onKeyDown={(event) => { if (event.key !== 'Escape') return; event.stopPropagation(); if (over) closeList(); else useOffice.setState({ chat: 'closed' }); }}>
      {/* it reaches over the list beside it, so that the button stays at its place in every language */}
      <header style={list ? { [text.right ? 'marginRight' : 'marginLeft']: -list } : undefined}>
        <ChatsButton open={list > 0 || over} onClick={toggleList} />
        <div className="grow name">
          <Heading />
          {project && <small title={project.folder}><bdi>{project.name}</bdi></small>}
        </div>
        {!seen && (sample || simulated) && <span className="chip sampled" title={text.simulatedNote}>{sample ? text.sample.badge : text.simulated}</span>}
        <UpdateChip on="chat" />
        {/* beside the office the name needs the room; the notes are in its menu, which a new chat does not have */}
        {(full || !named) && project && <IconButton icon="note" data-do="notes" label={text.notes} onClick={() => useOffice.setState({ window: { kind: 'notes', project: project.id } })} />}
        {!list && !over && <IconButton icon="plus" data-do="new" label={text.newChat} keys="Ctrl+N" onClick={() => { startConversation(); focusBox(); }} />}
        {full && <IconButton icon="globe" data-do="web" label={text.web.browser} aria-expanded={browser} onClick={() => openBrowser(!browser)} />}
        <IconButton icon={full ? 'side' : 'full'} data-do="full" label={full ? text.besideChat : text.fullChat} onClick={() => useOffice.setState({ chat: full ? 'beside' : 'full' })} />
        <IconButton icon="close" data-do="close" label={text.close} keys="Esc" onClick={() => useOffice.setState({ chat: 'closed' })} />
      </header>
      <Elsewhere />
      {!seen && <FullSign line />}
      <Timeline />
      <Archived />
      <Composer />
      {over && <><div className="veil" onClick={closeList} /><Chats /></>}
    </aside>
  );
}

/** At the bottom of the office while the chat is closed: what waits, and the way in. */
/** The way into the chat, and whatever waits for the user. Over the drawing only the second. */
export function Doorway({ only = false, elsewhere = false }: { only?: boolean; elsewhere?: boolean }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const { approvals, questions, proposals } = useWaiting(elsewhere ? 'elsewhere' : 'all');
  const [asked] = [...questions, ...proposals.map(({ conversationId, why }) => ({ conversationId, text: why, team: true }))];
  const working = state.works.length;
  const show = (): void => goTo(approvals[0] ? chatOf(approvals[0], state) : asked?.conversationId);
  const more = approvals.length + questions.length + proposals.length - 1;
  if (only && more < 0) return null;
  return (
    <div className="doorway" data-only={only}>
      {approvals[0] ? <ApprovalCard key={approvals[0].id} approval={approvals[0]} small />
        : asked && <section className="card ask"><b>{'team' in asked ? text.hiring.title : text.pmAsks}</b><From chat={asked.conversationId} /><p dir={dirOf(asked.text)}>{asked.text}</p><div className="buttons"><button type="button" className="main" onClick={show}>{'team' in asked ? text.hiring.look : text.answerIt}</button></div></section>}
      {(more > 0 || (elsewhere && approvals[0])) && <button type="button" className="pill" onClick={show}>{more > 0 ? text.more(number(more)) : text.openChat}</button>}
      {!only && <div className="ways-in"><ChatsButton open={false} onClick={showList} /><button type="button" className="enter" onClick={show}><Icon name="chat" /><span>{text.composer}</span>{working > 0 && <i className="pulse" />}</button></div>}
    </div>
  );
}

