// How a piece of work goes and went: its list of steps, and below it what was thought, said and done, in its order.
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Act, ActKind, Course, Part, Step, Work } from '../../../shared/engine-types';
import { engine, useOffice, type LiveCourse } from '../store';
import { duration, number, useText, type Words } from '../text';
import { Icon, Rich } from './parts';
import { Safe } from './Safe';

export const useRunning = (work: Pick<Work, 'employeeId'>): LiveCourse | undefined =>
  useOffice((office) => Object.values(office.courses).find((one) => !one.ended && one.employeeId === work.employeeId));
export const nowStep = (course: LiveCourse | undefined): string => course?.steps.find((one) => one.state === 'now')?.text ?? '';

export function Steps({ steps }: { steps: Step[] }) {
  const text = useText().course;
  if (!steps.length) return null;
  return (
    <ol className="todo" aria-label={text.steps}>
      {steps.map((step, i) => <li key={i} data-state={step.state} aria-current={step.state === 'now' ? 'step' : undefined}>
        <i aria-hidden="true">{step.state === 'done' && <Icon name="check" />}</i><span className="aside">{text.states[step.state]}: </span><bdi>{step.text}</bdi>
      </li>)}
    </ol>
  );
}

/** Says a tick once and calmly, and never reads the thoughts. */
function Ticks({ steps }: { steps: Step[] }) {
  const text = useText().course;
  const done = steps.filter((one) => one.state === 'done');
  const [said, setSaid] = useState('');
  const known = useRef(done.length);
  useEffect(() => {
    if (done.length > known.current) setSaid(`${text.states.done}: ${done.at(-1)!.text}`);
    known.current = done.length;
  }, [done.length]);
  return <p className="aside" role="status">{said}</p>;
}

/** Names of windows and of what is in them are words of people, not code. */
const dirIn = (kind: ActKind): 'auto' | 'ltr' => (kind === 'window' || kind === 'press' || kind === 'write' ? 'auto' : 'ltr');
const result = (act: Act, kind: ActKind, text: Words): ReactNode =>
  act.state === 'bad' ? <small data-bad="true">{act.exitCode ? `${text.exit} ${number(act.exitCode)}` : text.course.failed}</small>
    : act.state === 'not' ? <small data-bad="true">{text.course.not}</small>
      : kind === 'command' && act.state === 'ok' ? <small>{text.course.good}</small> : null;

/** Neighbours of one kind are one line. A click opens what they were. */
function Acts({ kind, acts }: { kind: ActKind; acts: Act[] }) {
  const text = useText();
  const [open, setOpen] = useState(false);
  const names = [...new Set(acts.map((act) => act.name).filter(Boolean))];
  const on = acts.some((act) => act.state === 'on');
  const bad = acts.filter((act) => act.state === 'bad' || act.state === 'not').length;
  // what was run twice was run twice; a file that was read twice is one file
  const many = kind === 'command' ? acts.length : names.length;
  const { one, many: several } = text.course;
  const line = many > 1 ? <span>{several[kind](number(many))}</span>
    : <><span>{one[kind]}</span>{names[0] && <code dir={dirIn(kind)}>{names[0]}</code>}</>;
  const end = acts.length === 1 ? result(acts[0]!, kind, text) : bad > 0 && <small data-bad="true">{text.course.nFailed(number(bad))}</small>;
  if (!names.length) return <p className="act" data-on={on}>{line}{end}</p>;
  return (
    <details className="act" data-on={on} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{line}{end}<Icon name="down" /></summary>
      {open && <ul>{acts.filter((act) => act.name).map((act, i) => <li key={i}><code dir={dirIn(kind)}>{act.name}</code>{result(act, kind, text)}</li>)}</ul>}
    </details>
  );
}

const Piece = memo(({ part }: { part: Part }) => (part.what === 'act' ? <Acts kind={part.kind} acts={part.acts} /> : <div className={part.what}><Rich text={part.text} /></div>));

/** So much of the end is drawn; the rest is one click away. */
const SOME = 40;

/** A window onto the course, at its end while the reader is there. There has to be something in it. */
function Stream({ parts, left, live = false }: { parts: Part[]; left: number; live?: boolean }) {
  const text = useText().course;
  const ref = useRef<HTMLDivElement>(null);
  const follow = useRef(live);
  const [count, setCount] = useState(SOME);
  /** How far the end was away before older parts came in above. */
  const below = useRef<number | null>(null);
  const put = useRef(0);
  const settle = (): void => {
    const box = ref.current!;
    // moved up since the last time: on a busy computer new words can come before the news of the scrolling does
    if (box.scrollTop < put.current - 2 && box.scrollHeight - box.scrollTop - box.clientHeight > 30) follow.current = false;
    if (!follow.current) return;
    box.scrollTop = box.scrollHeight;
    put.current = box.scrollTop;
  };
  useLayoutEffect(() => {
    const box = ref.current!;
    if (below.current !== null) { box.scrollTop = box.scrollHeight - below.current; below.current = null; } else settle();
  });
  useEffect(() => {
    const watch = new ResizeObserver(settle);
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  const shown = parts.slice(-count);
  return (
    <div className="course" ref={ref} tabIndex={0} role="region" aria-label={text.title} aria-live="off" onScroll={() => { const box = ref.current!; follow.current = live && box.scrollHeight - box.scrollTop - box.clientHeight < 30; if (follow.current) put.current = box.scrollTop; }}>
      {shown.length < parts.length ? <button type="button" className="text" onClick={() => { const box = ref.current!; below.current = box.scrollHeight - box.scrollTop; follow.current = false; setCount(count + SOME * 2); }}>{text.earlier}</button>
        : left > 0 && <p className="soft">{text.left(number(left))}</p>}
      {shown.map((part) => <Piece key={part.n} part={part} />)}
    </div>
  );
}

/** What the reader chose for a course, as long as it goes on. */
const folds = new Map<string, boolean>();

/** Below the line of somebody who works. The list always stands there; the rest is open when nobody else works here. */
export const LiveWork = (props: Parameters<typeof Working>[0]) => <Safe what="course"><Working {...props} /></Safe>;
function Working({ course, alone }: { course: LiveCourse; alone: boolean }) {
  const text = useText().course;
  const [chosen, choose] = useState(folds.get(course.id));
  const open = chosen ?? alone;
  const parts = course.parts ?? [];
  if (!parts.length && !course.steps.length) return null;
  return (
    <div className="working" aria-live="off">
      <Steps steps={course.steps} />
      <Ticks steps={course.steps} />
      {parts.length > 0 && <button type="button" className="text unfold" aria-expanded={open} onClick={() => { folds.set(course.id, !open); choose(!open); }}><Icon name="down" />{text.live}</button>}
      {open && parts.length > 0 && <Stream parts={parts} left={course.left} live />}
    </div>
  );
}

const took = (one: LiveCourse): number => (one.endedAt ? one.endedAt - one.startedAt : 0);
const ticked = (one: LiveCourse | undefined): number => one?.steps.filter((step) => step.state === 'done').length ?? 0;

/** The parts of the one folded line. `seen` counts for more than what was counted on the way. */
function countsOf(rounds: LiveCourse[], text: Words, seen?: { files: number; commands: number }): string {
  const last = rounds.at(-1);
  const sum = (of: (one: LiveCourse) => number): number => rounds.reduce((all, one) => all + of(one), 0);
  const { files, commands } = seen ?? { files: sum((one) => one.files), commands: sum((one) => one.commands) };
  const ms = sum(took);
  return [
    ms > 0 && duration(ms), last && last.steps.length > 0 && text.course.nSteps(number(ticked(last)), number(last.steps.length)),
    files > 0 && text.nFiles(number(files), files === 1), commands > 0 && text.nCommands(number(commands), commands === 1),
  ].filter(Boolean).join(' · ');
}

/** The work of a course after its end, read when somebody opens it. */
function Whole({ load, stamp }: { load: () => Promise<Course[]>; stamp: string }) {
  const text = useText().course;
  const [rounds, setRounds] = useState<Course[] | null>(null);
  useEffect(() => {
    let here = true;
    void load().then((found) => { if (here) setRounds(found); }, () => { if (here) setRounds([]); });
    return () => { here = false; };
  }, [stamp]);
  if (!rounds) return <p className="soft">{text.reading}</p>;
  return <>{rounds.map((one) => <div key={one.id} className="working">
    <Steps steps={one.steps} />
    {one.parts.length > 0 && <Stream parts={one.parts} left={one.left} />}
    {one.ended && one.ended !== 'done' && <p className="soft">{text.ends[one.ended]}</p>}
  </div>)}</>;
}

/**
 * One line for what lies behind an answer or a task; a click opens all of it. Where the work broke off, its list stays in
 * sight until the same person goes on.
 */
export const Folded = (props: Parameters<typeof Line>[0]) => <Safe what="course"><Line {...props} /></Safe>;
function Line({ rounds, task, seen, chip, children, plain = false }: { rounds: LiveCourse[]; /** Every round of this task, not only this one. */ task?: string; seen?: { files: number; commands: number }; chip?: ReactNode; children?: ReactNode; /** Without the list below the line. */ plain?: boolean }) {
  const text = useText();
  const [open, setOpen] = useState(false);
  const last = rounds.at(-1);
  const newer = useOffice((office) => last !== undefined && Object.values(office.courses).some((one) => one.employeeId === last.employeeId && one.startedAt > last.startedAt && (one.steps.length > 0 || !one.ended)));
  if (!last) return null;
  const broken = !plain && last.ended !== null && last.ended !== 'done' && last.steps.length > 0 && !newer;
  const counts = countsOf(rounds, text, seen);
  return (
    <>
      {broken && !open && <div className="working"><Steps steps={last.steps} /><p className="soft">{text.course.ends[last.ended as 'stopped']}</p></div>}
      <details className="facts-seen" onToggle={(event) => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}>
        <summary>{text.course.title}{counts && ` · ${counts}`}{chip}</summary>
        {open && <div><Whole load={() => (task ? engine.coursesOf(task) : engine.course(last.id).then((one) => (one ? [one] : [])))} stamp={rounds.map((one) => `${one.id}${one.version}`).join()} />{children}</div>}
      </details>
    </>
  );
}
