// The Git branch of the project's folder, quietly below the box, and the way to another one. Without Git there is nothing here.
import { useEffect, useRef, useState } from 'react';
import type { BranchList, BranchNow } from '../../../shared/engine-types';
import { unpack, type Told } from '../../../shared/problem';
import { engine, refresh, useOffice } from '../store';
import { number, useText } from '../text';
import { Pop, type Which } from './Pop';
import { Icon, nameOf, Trouble } from './parts';

/** Beyond so many there is a field to search in. */
const MANY = 8;
const SHOWN = 200;

/** The beginning and the end of a long name say more than its beginning alone. */
export function cut(name: string, most: number): string {
  const letters = [...name];
  if (letters.length <= most) return name;
  const end = Math.floor((most - 1) * 0.45);
  return `${letters.slice(0, most - 1 - end).join('')}…${letters.slice(-end).join('')}`;
}
const Name = ({ name, most }: { name: string; most: number }) => <bdi dir="ltr" className="branch-name">{cut(name, most)}</bdi>;

export function Branch({ projectId, filled, open, onOpen, onDone }: { projectId: string | null; /** The box holds something. */ filled: boolean; open: Which | null; onOpen: (which: Which | null) => void; onDone: () => void }) {
  const now = useOffice((office) => (projectId ? office.state.branches[projectId] : undefined));
  // another project is another button, with nothing left from the last one
  return now ? <Button key={projectId} projectId={projectId!} now={now} filled={filled} open={open} onOpen={onOpen} onDone={onDone} /> : null;
}

function Button({ projectId, now, filled, open, onOpen, onDone }: { projectId: string; now: BranchNow; filled: boolean; open: Which | null; onOpen: (which: Which | null) => void; onDone: () => void }) {
  const text = useText();
  const say = text.branch;
  const state = useOffice((office) => office.state);
  const here = open === 'branch';
  const [list, setList] = useState<BranchList | null>(null);
  const [told, setTold] = useState<Told | null>(null);
  const [going, setGoing] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const box = useRef<HTMLDivElement>(null);
  /** While it switches, only how that ends is worth telling. */
  const busy = useRef(false);
  useEffect(() => {
    if (!here) { setQuery(''); setTold(null); setList(null); return; }
    let still = true;
    void engine.branchList(projectId).then((found) => { if (still) setList(found); }, (error: unknown) => { if (still && !busy.current) setTold(unpack(error)); });
    return () => { still = false; };
  }, [here, projectId, now.name]);

  // the names come a moment after the window, and the keyboard waits for them
  useEffect(() => {
    if (list && !box.current?.contains(document.activeElement)) (box.current?.querySelector<HTMLElement>('input') ?? box.current?.querySelector<HTMLElement>('[aria-current]') ?? box.current?.querySelector<HTMLElement>('li button'))?.focus();
  }, [list]);

  const names = (now.lock?.who ?? []).map(({ projectId: of, id }) => (of === state.home ? nameOf(state, id, text) : `${nameOf(state, id, text, of)} (${state.projects.find((one) => one.id === of)?.name ?? ''})`)).join(text.comma);
  const moving = going !== null || now.lock?.why === 'switching';
  const lock = moving ? null : now.lock && now.lock.why !== 'switching' ? say.locks[now.lock.why](names) : filled ? say.locks.box : null;
  const shut = lock !== null || moving;
  const go = async (ref: string, name: string): Promise<void> => {
    if (shut) return;
    busy.current = true;
    setGoing(name);
    setTold(null);
    try {
      await engine.switchBranch(projectId, ref);
      onDone();
    } catch (error) {
      setTold(unpack(error));
      void engine.branchList(projectId).then(setList, () => {});
    } finally { busy.current = false; setGoing(null); refresh(); }
  };
  const wanted = query.trim().toLowerCase();
  const fits = (one: { name: string }): boolean => !wanted || one.name.toLowerCase().includes(wanted);
  const local = list?.local.filter(fits) ?? [], remote = list?.remote.filter(fits) ?? [];
  const many = (list?.local.length ?? 0) + (list?.remote.length ?? 0) > MANY;
  const files = String(told?.values['files'] ?? '').split('\n').filter(Boolean), more = Number(told?.values['more'] ?? 0);
  const label = `${now.detached ? say.commit : say.name}: ${now.name}${lock ? `. ${lock}` : ''}`;
  const keys = (event: React.KeyboardEvent): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const all = [...box.current!.querySelectorAll<HTMLElement>('input, li button')];
    all[(all.indexOf(document.activeElement as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
  };
  const row = (one: { ref: string; name: string; from?: string }) => {
    const current = !now.detached && !one.from && one.name === now.name;
    return (
      <li key={one.ref}><button type="button" aria-current={current || undefined} aria-disabled={shut || current} title={one.name} onClick={() => { if (!current) void go(one.ref, one.name); }}>
        <span className="grow"><Name name={one.name} most={36} /></span>{one.from && <small><bdi dir="ltr">{one.from}</bdi></small>}{current && <Icon name="check" />}
      </button></li>
    );
  };
  return (
    <div className="branch" data-locked={lock !== null}>
      <Pop which="branch" open={open} onOpen={onOpen} label={label} className="small" face={<><Icon name="fork" />{moving ? <span className="soft"><i className="pulse" /> {say.going}</span> : <Name name={now.name} most={34} />}</>}>
        <div className="branches" ref={box} onKeyDown={keys}>
          <div role="status">
            {moving && <p className="soft"><i className="pulse" /> {say.going} {going && <Name name={going} most={34} />}</p>}
            {lock && <p className="why locked">{lock}</p>}
          </div>
          {told && <div className="card trouble" role="alert">
            <Trouble told={{ ...told, text: '' }} />
            {files.length > 0 && <ul className="files-named">{files.map((file) => <li key={file}><code dir="ltr">{file}</code></li>)}{more > 0 && <li>{say.more(number(more))}</li>}</ul>}
            {told.text && <details><summary>{say.gitSays}</summary><pre className="command" dir="ltr">{told.text}</pre></details>}
          </div>}
          {many && <input type="search" dir="auto" value={query} placeholder={say.search} aria-label={say.search} onChange={(event) => setQuery(event.target.value)} />}
          {!list && !told && <p className="soft">{text.loading}</p>}
          {list && !local.length && !remote.length && <p className="soft">{wanted ? text.nothingFound : say.none}</p>}
          {local.length > 0 && <ul aria-label={say.name}>{local.slice(0, SHOWN).map(row)}</ul>}
          {remote.length > 0 && <><small className="soft">{say.server}</small><ul className="far" aria-label={say.server}>{remote.slice(0, SHOWN).map(row)}</ul></>}
          {list && list.changed > 0 && <p className="soft">{say.along(number(list.changed), list.changed === 1)}</p>}
        </div>
      </Pop>
    </div>
  );
}
