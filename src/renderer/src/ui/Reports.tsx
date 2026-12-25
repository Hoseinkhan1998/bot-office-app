// Every task with its brief, its report and what the office itself saw.
import { structuredPatch } from 'diff';
import { useEffect, useMemo, useState } from 'react';
import type { Damage, Apart, EngineEvent, EngineState, FileDiff, SeenCommand, SeenPage, Task, TaskStatus } from '../../../shared/engine-types';
import { unwrapShell } from '../../../shared/shell';
import { sample } from '../sample';
import { act, engine, useOffice } from '../store';
import { clock, duration, number, useText, type Words } from '../text';
import { canContinue } from './Chat';
import { ApartLine, apartWords, causeText, Chip, Dialog, dirOf, Finding, Icon, nameOf, Picture, Rich } from './parts';

/** A report as one Markdown file. */
function asMarkdown(task: Task, state: EngineState, diffs: FileDiff[], text: Words): string {
  const { report, evidence } = task;
  const list = (items: string[]): string => items.map((item) => `- ${item}`).join('\n');
  const fence = (body: string, kind = ''): string => { const marks = '`'.repeat(Math.max(3, ...(body.match(/`+/g) ?? []).map((run) => run.length + 1))); return `${marks}${kind}\n${body}\n${marks}`; };
  const parts: [string, string][] = [
    [text.brief, `${task.brief}\n\n${list(task.criteria)}`],
    [text.theReport, report ? [report.summary, list(report.changes), list(report.checks.map((check) => `\`${check.command}\`: ${check.result}`)), list(report.problems), report.learned?.length ? `${text.learned}:\n${list(report.learned)}` : '', report.next].filter(Boolean).join('\n\n') : text.noReport],
    ...(evidence ? [
      [text.unproven, list(evidence.unproven)], [text.attention, list(evidence.warnings ?? [])],
      [text.files, list(evidence.files.map((file) => `${file.path} (${file.change})`))],
      [text.commands, evidence.commands.map((one) => fence(`${unwrapShell(one.command)}\n# ${one.approved === 'refused' ? refusal(one, (id) => nameOf(state, id, text), text) : `${text.exit} ${one.exitCode ?? '?'}`}`, 'sh')).join('\n\n')],
    ] as [string, string][] : []),
    [text.damaged, list((evidence?.damaged ?? []).map((one) => (one.line ? `${one.path} · ${text.line(number(one.line))}: ${one.right} ${text.became} ${one.broken}` : `${one.path} · ${text.notUtf8}`)))],
    [text.lookedAt, list((evidence?.pages ?? []).map((one) => `${one.path} · ${text.wide(number(one.width))} · ${clock(one.at)}${one.old ? ` · ${text.oldPicture}` : ''}`))],
    [text.changes, diffs.filter((file) => !file.hidden).map((file) => fence(hunksOf(file).flatMap((hunk) => [hunk.head, ...hunk.lines]).join('\n'), 'diff')).join('\n\n')],
  ];
  const facts = [`${nameOf(state, task.to, text)}`, text.states[task.status], new Date(task.createdAt).toISOString(), ...(evidence ? [`${text.took} ${duration(evidence.ms)}`, `${number(evidence.tokens)} ${text.tokens}`] : [])];
  return `# ${task.title}\n\n${sample ? `**${text.sample.badge}.** ${text.simulatedNote}\n\n` : ''}${facts.join(' · ')}\n\n${task.cause ? `${causeText(text, task.cause)}\n\n` : ''}${task.apart ? `${apartWords(task.apart, state, text)}\n\n` : ''}${parts.filter(([, body]) => body.trim()).map(([head, body]) => `## ${head}\n\n${body}`).join('\n\n')}\n`;
}

const hunksOf = (file: FileDiff): { head: string; lines: string[] }[] =>
  structuredPatch(file.path, file.path, file.before ?? '', file.after ?? '', undefined, undefined, { context: 3 }).hunks
    .map((hunk) => ({ head: `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`, lines: hunk.lines }));

function Diff({ file, mark }: { file: FileDiff | undefined; mark: string }) {
  const text = useText();
  const [open, setOpen] = useState(false);
  const hunks = useMemo(() => (open && file && !file.hidden ? hunksOf(file) : []), [open, file]);
  return (
    <details className="diff" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary><b data-mark={mark}>{mark}</b> <bdi dir="ltr">{file?.path}</bdi></summary>
      {file?.hidden ? <p className="soft">{text.hiddenDiff}</p> : <pre dir="ltr" tabIndex={0}>{hunks.map((hunk, i) => <span key={i}><i>{hunk.head}</i>{hunk.lines.slice(0, 1500).map((line, k) => <span key={k} data-mark={line[0]}>{line || ' '}</span>)}</span>)}</pre>}
    </details>
  );
}

/** The office took these itself. A click shows one in its full size. */
function Pages({ pages }: { pages: SeenPage[] }) {
  const text = useText();
  const [big, setBig] = useState('');
  const one = (id: string, at: number, page: SeenPage, before: boolean) => (
    <figure key={id} data-big={big === id}>
      <button type="button" aria-expanded={big === id} onClick={() => setBig(big === id ? '' : id)}><Picture id={id} name={page.path} /></button>
      <figcaption><bdi dir="ltr">{page.path}</bdi> · {text.wide(number(page.width))}<br />{before ? `${text.beforeChange} · ` : ''}{clock(at)}{!before && page.old && <b className="old">{text.oldPicture}</b>}</figcaption>
    </figure>
  );
  return <><h4>{text.lookedAt}</h4><div className="pages">{pages.flatMap((page) => [...(page.before ? [one(page.before.picture, page.before.at, page, true)] : []), one(page.picture, page.at, page, false)])}</div></>;
}

const refusal = (one: SeenCommand, name: (id: string) => string, text: Words): string =>
  !one.by ? text.refused : one.by === 'level' ? text.refusedLevel : one.by === 'nobody' ? text.refusedNobody : text.refusedBy(one.by === 'ceo' ? text.ceo : name(one.by));

const MARKS = { added: '+', changed: '±', deleted: '−' } as const;

/** What happened, one line each. */
function lineOf(event: EngineEvent, state: EngineState, text: Words, name: (id: string) => string): { what: string; code?: string; why?: string; tone?: string } | null {
  const data = event.data;
  const read = (key: string): string => (typeof data[key] === 'string' ? data[key] : '');
  switch (event.type) {
    case 'task': return { what: text.states[read('status') as TaskStatus], why: read('status') === 'returned' ? read('reason') : '', tone: read('status') };
    case 'tool': if (/page_(open|look|act)/.test(read('title')) && read('kind') === 'office') return { what: text.looksAtPage };
      return { what: text.doing[read('kind')] ?? text.doing['other']!, code: unwrapShell(read('title')), why: typeof data['exitCode'] === 'number' ? `${text.exit} ${number(data['exitCode'])}` : '' };
    case 'message': return { what: '', why: read('text') };
    case 'handover': return { what: `${name(read('from'))} ${text.right ? '←' : '→'} ${name(read('to'))}`, why: text.handed[read('what') as 'task'] ?? '' };
    case 'approval': return { what: read('approver') === 'ceo' ? text.activities.waiting : text.asksColleague(name(read('approver'))), code: unwrapShell(read('what')), tone: 'returned' };
    case 'approval-answered': return { what: read('status') === 'allowed' ? text.allowed : text.refused, code: unwrapShell(read('what')), why: read('by') === 'ceo' || read('by') === 'office' ? '' : `${name(read('by'))}: ${read('reason')}` };
    case 'outside-change': return { what: text.causes.outside, code: read('path'), tone: 'failed' };
    case 'apart': return { what: apartWords(data as unknown as Apart, state, text), tone: read('state') === 'clash' ? 'returned' : undefined };
    case 'damaged': return { what: data['again'] === true ? text.damagedBack : text.damaged, code: [...new Set((data['files'] as Damage[]).map((one) => one.path))].join(', '), tone: data['again'] === true ? 'returned' : 'failed' };
    case 'slept': return { what: text.slept };
    default: return null;
  }
}

function History({ task }: { task: Task }) {
  const text = useText();
  const live = task.status === 'running';
  const state = useOffice((office) => office.state);
  const name = (id: string): string => nameOf(state, id, text);
  const [events, setEvents] = useState<EngineEvent[]>([]);
  useEffect(() => {
    let here = true;
    const add = (more: EngineEvent[]): void => setEvents((old) => [...old, ...more.filter((event) => !old.some((one) => one.seq === event.seq))].sort((a, b) => a.seq! - b.seq!));
    setEvents([]);
    const stop = engine.subscribe((event) => { if (event.taskId === task.id && event.seq !== null) add([event]); });
    void engine.events({ taskId: task.id, limit: 2000 }).then((found) => { if (here) add(found); }, () => {});
    return () => { here = false; stop(); };
  }, [task.id]);
  return (
    <details open={live} key={`${task.id}${live}`}>
      <summary>{live ? <><i className="pulse" /> {text.liveLog}</> : text.history}</summary>
      <ol className="history">{events.map((event) => {
        const line = lineOf(event, state, text, name);
        return line && <li key={event.seq} data-tone={line.tone}><time>{clock(event.at)}</time><div>{line.what} {line.code && <code dir="ltr">{line.code.slice(0, 400)}</code>} {line.why && <span dir={dirOf(line.why)}>{line.why}</span>}</div></li>;
      })}</ol>
    </details>
  );
}

function Detail({ task }: { task: Task }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const [diffs, setDiffs] = useState<FileDiff[]>([]);
  const { report, evidence } = task;
  useEffect(() => {
    let here = true;
    setDiffs([]);
    void engine.diff(task.id).then((found) => { if (here) setDiffs(found); }, () => {});
    return () => { here = false; };
  }, [task.id, task.updatedAt]);
  const save = (): void => {
    const url = URL.createObjectURL(new Blob([asMarkdown(task, state, diffs, text)], { type: 'text/markdown' }));
    Object.assign(document.createElement('a'), { href: url, download: `${task.id} ${task.title.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 80)}.md` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const list = (title: string, items: string[] | undefined) => items && items.length > 0 && <><h4>{title}</h4><ul>{items.map((item, i) => <li key={i}><bdi dir={dirOf(item)}>{item}</bdi></li>)}</ul></>;
  return (
    <article className="report" tabIndex={0} aria-label={task.title}>
      <header>
        <h3 dir={dirOf(task.title)}>{task.title}</h3>
        <button type="button" onClick={save}>{text.exportMd}</button>
      </header>
      <p className="facts"><Chip status={task.status} /> <b>{nameOf(state, task.to, text)}</b> · {text.handedOut} {nameOf(state, task.from, text)} · {clock(task.createdAt)}{evidence && <> · {text.took} {duration(evidence.ms)} · {number(evidence.tokens)} {text.tokens}</>}{task.returns > 0 && <> · {text.returnedTimes(number(task.returns))}</>}</p>
      {task.cause && canContinue(task.status) && <p className="warn">{causeText(text, task.cause)}</p>}
      {!task.cause && canContinue(task.status) && task.reason && <p className="warn" dir={dirOf(task.reason)}>{task.reason}</p>}
      <ApartLine task={task} />
      {evidence?.damaged && <div className="card trouble"><b>{text.damaged}</b><ul>{evidence.damaged.map((one, i) => <li key={i}><code dir="ltr">{one.path}</code>{one.line ? <> · {text.line(number(one.line))}: «<bdi>{one.right}</bdi>» {text.became} <code dir="ltr">{one.broken}</code></> : <> · {text.notUtf8}</>}</li>)}</ul></div>}
      {evidence && evidence.unproven.length > 0 && <div className="card trouble"><b>{text.unproven}</b><ul>{evidence.unproven.map((claim, i) => <li key={i}><Finding text={claim} /></li>)}</ul></div>}
      {evidence?.warnings && evidence.warnings.length > 0 && <div className="card trouble"><b>{text.attention}</b><ul>{evidence.warnings.map((one, i) => <li key={i}><Finding text={one} /></li>)}</ul></div>}
      <h4>{text.theReport}</h4>
      {report ? <>
        <Rich text={report.summary} />
        {list(text.changes, report.changes)}
        {report.checks.length > 0 && <><h4>{text.checks}</h4><ul>{report.checks.map((check, i) => <li key={i}><code dir="ltr">{check.command}</code> <bdi>{check.result}</bdi></li>)}</ul></>}
        {list(text.problems, report.problems)}
        {list(text.learned, report.learned)}
        {report.next && <><h4>{text.nextStep}</h4><Rich text={report.next} /></>}
      </> : <p className="soft">{text.noReport}</p>}
      <details><summary>{text.brief}</summary><Rich text={task.brief} />{list(text.criteria, task.criteria)}</details>
      {evidence && <>
        <h3>{text.seen}</h3>
        <h4>{text.files}</h4>
        {evidence.shared && <p className="soft">{text.shared}</p>}
        {!evidence.files.length && <p className="soft">{text.noFiles}</p>}
        {evidence.files.map((file) => <Diff key={file.path} mark={MARKS[file.change]} file={diffs.find((one) => one.path === file.path) ?? { path: file.path, before: null, after: null, hidden: true }} />)}
        {evidence.pages && <Pages pages={evidence.pages} />}
        <h4>{text.commands}</h4>
        {!evidence.commands.length && <p className="soft">{text.noCommands}</p>}
        <ul className="commands">{evidence.commands.map((one, i) => <li key={i}><code dir="ltr" title={one.command}>{unwrapShell(one.command)}</code><small data-bad={one.approved === 'refused' || (one.exitCode ?? 0) !== 0}>{one.approved === 'refused' ? refusal(one, (id) => nameOf(state, id, text), text) : one.serves ? text.servedPage : one.exitCode === null ? '—' : `${text.exit} ${number(one.exitCode)}`}{one.unsandboxed && ` · ${text.withoutSandbox}`}</small></li>)}</ul>
      </>}
      <History task={task} />
      {canContinue(task.status) && state.employees.some((one) => one.id === task.to) && <div className="buttons"><button type="button" onClick={() => void act(() => engine.continueTask(task.id))}>{text.continueTask}</button></div>}
    </article>
  );
}

export function Reports({ task: first, person: only, onClose }: { task?: string; person?: string; onClose: () => void }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const [person, setPerson] = useState(only ?? '');
  const [status, setStatus] = useState('');
  const [project, setProject] = useState('');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState(first ?? null);
  const wanted = query.trim().toLowerCase();
  const list = state.tasks.filter((task) => (!person || task.to === person) && (!status || task.status === status) && (!project || task.projectId === project)
    && (!wanted || [task.id, task.title, task.brief, task.report?.summary ?? ''].some((one) => one.toLowerCase().includes(wanted)))).toReversed();
  const shown = state.tasks.find((task) => task.id === chosen) ?? list[0];
  const people = [...state.employees.filter((one) => one.id !== 'pm'), ...state.former.filter((one) => state.tasks.some((task) => task.to === one.id))];
  return (
    <Dialog title={text.reports} wide onClose={onClose}>
      {!state.tasks.length ? <div className="empty"><Icon name="report" /><p>{text.noReports}</p><p className="soft">{text.noReportsNote}</p></div> : <div className="reports">
        <div className="side">
          <label className="search"><Icon name="search" /><input type="search" dir="auto" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={text.search} aria-label={text.search} /></label>
          <div className="filters">
            <select aria-label={text.allPeople} value={person} onChange={(event) => setPerson(event.target.value)}><option value="">{text.allPeople}</option>{people.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}</select>
            <select aria-label={text.allStates} value={status} onChange={(event) => setStatus(event.target.value)}><option value="">{text.allStates}</option>{[...new Set(state.tasks.map((one) => one.status))].map((one) => <option key={one} value={one}>{text.states[one]}</option>)}</select>
            {state.projects.length > 1 && <select aria-label={text.allProjectsFilter} value={project} onChange={(event) => setProject(event.target.value)}><option value="">{text.allProjectsFilter}</option>{state.projects.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}</select>}
          </div>
          {!list.length && <p className="soft">{text.nothingFound}</p>}
          <ul>{list.map((task) => <li key={task.id}><button type="button" className="line" aria-current={task.id === shown?.id} onClick={() => setChosen(task.id)}>
            <span className="grow"><span dir={dirOf(task.title)}>{task.title}</span><small>{nameOf(state, task.to, text)} · {clock(task.createdAt)}</small></span><Chip status={task.status} /></button></li>)}</ul>
        </div>
        {shown && <Detail key={shown.id} task={shown} />}
      </div>}
    </Dialog>
  );
}
