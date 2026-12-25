// The skills on this computer: where they come from, what they say, and which of them the office offers.
import { useEffect, useMemo, useState } from 'react';
import type { Skill } from '../../../shared/engine-types';
import { act, engine, loadSkills, useOffice } from '../store';
import { number, useText, type Words } from '../text';
import { focusBox } from './Composer';
import { Dialog, dirOf, Icon, Rich } from './parts';

/** More rows than anybody reads only make the window slow. */
const SHOWN = 60;

const groupOf = (one: Skill, text: Words): string => (one.plugin ? text.skillWindow.plugin(one.plugin) : text.skillWindow.origins[one.origin]);

/** What fits the words, names before descriptions. */
export function fitting(skills: Skill[], query: string): Skill[] {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return skills;
  const named = skills.filter((one) => one.name.toLowerCase().includes(wanted));
  return [...named, ...skills.filter((one) => !named.includes(one) && `${one.description} ${one.plugin ?? ''}`.toLowerCase().includes(wanted))];
}

/** All skills of the open project, looked for again each time. */
export function useSkills() {
  const projectId = useOffice((office) => office.projectId);
  const found = useOffice((office) => office.skills[projectId ?? '']);
  useEffect(() => { void loadSkills(projectId); }, [projectId]);
  return { projectId, found };
}

function Row({ one, projectId }: { one: Skill; projectId: string | null }) {
  const text = useText();
  const say = text.skillWindow;
  const [words, setWords] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const show = (): void => { setOpen(!open); if (words === null) void act(() => engine.skillText(one.id, projectId)).then((said) => setWords(said ?? '')); };
  const turn = (): void => void act(() => engine.switchSkill(one.id, !one.on)).then(() => loadSkills(projectId));
  const use = (): void => {
    useOffice.setState((old) => ({ window: null, chat: old.chat === 'closed' ? 'beside' : old.chat, cargo: { ...old.cargo, skills: [...old.cargo.skills.filter((other) => other.id !== one.id), { id: one.id, name: one.name }].slice(-10) } }));
    focusBox();
  };
  return (
    <li data-on={one.on}>
      <div className="row">
        <button type="button" className="open grow" aria-expanded={open} title={say.read} onClick={show}><b><bdi>{one.name}</bdi></b><small><bdi dir={dirOf(one.description)}>{one.description}</bdi></small></button>
        {one.on && <button type="button" className="text" onClick={use}>{say.use}</button>}
        <label className="tick"><input type="checkbox" checked={one.on} onChange={turn} aria-label={`${one.name}: ${one.on ? say.on : say.off}`} />{one.on ? say.on : say.off}</label>
      </div>
      {open && <div className="reading" tabIndex={0}>{words === null ? <p className="soft">{text.loading}</p> : <Rich text={words.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')} />}</div>}
    </li>
  );
}

export function SkillsWindow({ onClose }: { onClose: () => void }) {
  const text = useText();
  const say = text.skillWindow;
  const { projectId, found } = useSkills();
  const [query, setQuery] = useState('');
  const fit = useMemo(() => fitting(found?.skills ?? [], query), [found, query]);
  const shown = fit.slice(0, query ? SHOWN : Infinity);
  const groups = new Map<string, Skill[]>();
  for (const one of shown) { const name = groupOf(one, text); groups.set(name, [...(groups.get(name) ?? []), one]); }
  const own = say.origins.project;
  const sorted = [...groups].toSorted(([a], [b]) => Number(b === own) - Number(a === own));
  return (
    <Dialog title={say.title} wide onClose={onClose}>
      <p className="soft">{say.note}</p>
      <label className="search"><Icon name="search" /><input type="search" dir="auto" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={say.search} aria-label={say.search} /></label>
      {!found ? <p className="soft" role="status"><i className="pulse" /> {say.loading}</p> : !fit.length && <p className="soft">{query ? say.nothing : say.none}</p>}
      <div className="skills">{sorted.map(([name, list]) => {
        const left = found?.plugins.find((one) => list[0]!.plugin === one.name)?.left ?? [];
        return (
          <details key={name} open={query !== '' || name === own || sorted.length === 1 || undefined}>
            <summary><bdi>{name}</bdi> ({number(list.length)})</summary>
            {name === own && <p className="soft">{say.projectOff}</p>}
            {left.length > 0 && <p className="soft">{say.left(left.map((one) => say.parts[one]).join(text.comma))}</p>}
            <Group list={list} projectId={projectId} />
          </details>);
      })}</div>
      {fit.length > shown.length && <p className="soft">{say.many(number(fit.length - shown.length))}</p>}
      {found && found.broken > 0 && <p className="soft">{say.broken(number(found.broken))}</p>}
    </Dialog>
  );
}

function Group({ list, projectId }: { list: Skill[]; projectId: string | null }) {
  const text = useText();
  const [most, setMost] = useState(SHOWN);
  return <><ul>{list.slice(0, most).map((one) => <Row key={one.id} one={one} projectId={projectId} />)}</ul>{list.length > most && <button type="button" className="text" onClick={() => setMost(most + 200)}>{text.skillWindow.many(number(list.length - most))}</button>}</>;
}

/** Which skills one person may look up without being told. */
export function SkillChoice({ value, onChange }: { value: 'all' | string[] | undefined; onChange: (value: 'all' | string[]) => void }) {
  const text = useText();
  const say = text.skillWindow;
  const { found } = useSkills();
  const [query, setQuery] = useState('');
  const [these, setThese] = useState(Array.isArray(value) && value.length > 0);
  const chosen = Array.isArray(value) ? value : [];
  const mode = value === 'all' ? 'all' : these ? 'these' : 'chosen';
  const all = (found?.skills ?? []).filter((one) => one.on);
  const list = [...all.filter((one) => chosen.includes(one.id)), ...fitting(all.filter((one) => !chosen.includes(one.id)), query)].slice(0, SHOWN);
  return (
    <fieldset className="choices skill-choice"><legend>{say.may}</legend>
      {(['chosen', 'these', 'all'] as const).map((one) => <label key={one} className="tick"><input type="radio" name="skills" checked={mode === one} onChange={() => { setThese(one === 'these'); onChange(one === 'all' ? 'all' : []); }} />{say[one]}</label>)}
      {mode === 'these' && <div className="fields">
        <input type="search" dir="auto" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={say.search} aria-label={say.search} />
        <div className="picks">{list.map((one) => <label key={one.id} className="tick" title={one.description}><input type="checkbox" checked={chosen.includes(one.id)} onChange={(event) => onChange(event.target.checked ? [...chosen, one.id] : chosen.filter((id) => id !== one.id))} /><bdi>{one.name}</bdi></label>)}</div>
        <small>{say.count(number(chosen.length))}</small>
      </div>}
      {mode !== 'chosen' && <p className="soft">{say.mayNote}</p>}
    </fieldset>
  );
}
