// What the office itself saw of some work: changed files and commands. The reports and direct answers show the same.
import { structuredPatch } from 'diff';
import { useEffect, useMemo, useState } from 'react';
import type { Evidence, FileDiff, SeenCommand } from '../../../shared/engine-types';
import { unwrapShell } from '../../../shared/shell';
import { engine, useOffice } from '../store';
import { number, useText, type Words } from '../text';
import { nameOf } from './parts';

export const hunksOf = (file: FileDiff): { head: string; lines: string[] }[] =>
  structuredPatch(file.path, file.path, file.before ?? '', file.after ?? '', undefined, undefined, { context: 3 }).hunks
    .map((hunk) => ({ head: `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`, lines: hunk.lines }));

export function Diff({ file, mark }: { file: FileDiff | undefined; mark: string }) {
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

export const refusal = (one: SeenCommand, name: (id: string) => string, text: Words): string =>
  !one.by ? text.refused : one.by === 'level' ? text.refusedLevel : one.by === 'office' ? text.refusedOffice : one.by === 'nobody' ? text.refusedNobody : text.refusedBy(one.by === 'ceo' ? text.ceo : name(one.by));

export const MARKS = { added: '+', changed: '±', deleted: '−' } as const;

export function Commands({ list }: { list: SeenCommand[] }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  return <ul className="commands">{list.map((one, i) => <li key={i}><code dir="ltr" title={one.command}>{unwrapShell(one.command)}</code><small data-bad={one.approved === 'refused' || (one.exitCode ?? 0) !== 0}>{one.approved === 'refused' ? refusal(one, (id) => nameOf(state, id, text), text) : one.serves ? text.servedPage : one.exitCode === null ? '—' : `${text.exit} ${number(one.exitCode)}`}{one.unsandboxed && ` · ${text.withoutSandbox}`}</small></li>)}</ul>;
}

/** Files elsewhere on the computer that the work touched. */
export function Outside({ files }: { files: Evidence['files'] }) {
  const text = useText().full;
  return <><h4>{text.outside}</h4><p className="soft">{text.outsideNote}</p><ul className="outside">{files.map((file) => <li key={file.path}><b data-mark={MARKS[file.change]}>{MARKS[file.change]}</b> <code dir="ltr">{file.path}</code></li>)}</ul></>;
}

/** The changed files of a task; what is in them is read when somebody wants to see it. */
export function Files({ task, files, stamp }: { task: string; files: Evidence['files']; stamp?: number }) {
  const [diffs, setDiffs] = useState<FileDiff[]>([]);
  useEffect(() => {
    let here = true;
    setDiffs([]);
    void engine.diff(task).then((found) => { if (here) setDiffs(found); }, () => {});
    return () => { here = false; };
  }, [task, stamp]);
  return <>{files.map((file) => <Diff key={file.path} mark={MARKS[file.change]} file={diffs.find((one) => one.path === file.path) ?? { path: file.path, before: null, after: null, hidden: true }} />)}</>;
}
