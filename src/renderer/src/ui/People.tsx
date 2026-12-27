// The employee card, and the form that hires and edits.
import { useEffect, useState } from 'react';
import { isFree, LEVELS, MOST_EMPLOYEES, type EmployeeInput, type Level, type Provider, type Tried } from '../../../shared/engine-types';
import { EMPLOYEE_DESKS } from '../../../shared/office/spots';
import { FACES, type Look } from '../../../shared/office/types';
import { unpack } from '../../../shared/problem';
import { act, engine, mates, openConversation, useOffice, useTasks, workKey, writeTo } from '../store';
import { duration, TEXT, TOOLS, useText, type Template } from '../text';
import { atWork } from './Chat';
import { onLeft } from './Labels';
import { SkillChoice } from './Skills';
import { FullSure } from './Full';
import { Chip, Dialog, dirOf, Face, IconButton, Trouble, useModels, usePerson } from './parts';

const COLORS = ['#19b3a3', '#2f7fe0', '#8fd12b', '#f5871f', '#f45c95', '#8b52d9', '#e6402f', '#f2c230', '#5566e0', '#d156c9'];
export const TEMPLATES: Template[] = ['developer', 'reviewer', 'researcher', 'designer', 'analyst', 'writer'];
/** What a new person of each role may do. Only those who must change files may. */
const LEVEL: Record<Template, Level> = { developer: 'ask', reviewer: 'read', researcher: 'read', designer: 'ask', analyst: 'ask', writer: 'ask' };
const FACE: Record<Template, Partial<Look>> = { developer: { headphones: 'band', star: true, face: 'smile' }, reviewer: { glasses: true, face: 'smile' }, researcher: { antenna: 'sprout', face: 'wink' }, designer: { headphones: 'cups' }, analyst: { antenna: 'sprout', headphones: 'band' }, writer: { face: 'laugh', headphones: 'band' } };

/** Tools that can work now; before the answers are there, all of them. */
export function usableTools(): Provider[] {
  const { accounts, state } = useOffice.getState();
  return state.providers.filter((provider) => accounts[provider]?.signedIn);
}

/** A person ready to be hired, with a name, colour and desk nobody has yet. */
export function draftOf(role: Template, provider: Provider, others: EmployeeInput[] = [], desk?: string): EmployeeInput {
  const { state } = useOffice.getState();
  const text = TEXT[state.settings.language];
  const here = [...state.employees, ...others];
  const free = <T,>(all: T[], taken: (one: T) => boolean): T => all.find((one) => !taken(one)) ?? all[0]!;
  return {
    name: free(text.names, (name) => here.some((one) => one.name === name)), title: text.roles[role], job: text.jobs[role], provider, model: '', effort: null, level: LEVEL[role], approver: 'ceo', extra: '', role,
    look: { color: free(COLORS, (color) => here.some((one) => one.look?.color === color)), antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false, ...FACE[role] },
    desk: desk ?? free(EMPLOYEE_DESKS.map((one) => one.id), (id) => here.some((one) => one.desk === id)), projects: null,
  };
}

/** Hires one or more people and lets the PM give them work. */
export async function hire(people: EmployeeInput[]): Promise<boolean> {
  return (await act(async () => {
    for (const person of people) {
      const { id } = await engine.saveEmployee(person);
      const { routes } = await engine.state();
      await engine.setRoutes([...routes, { from: 'pm', to: id }]);
    }
    return true;
  })) ?? false;
}

export function ModelFields({ provider, model, effort, onChange }: { provider: Provider; model: string; effort: string | null; onChange: (model: string, effort: string | null) => void }) {
  const text = useText();
  const { models, problem, again } = useModels(provider);
  const chosen = models?.find((one) => one.id === model);
  useEffect(() => {
    // a new person starts with what the tool itself would choose
    if (!models?.length || model) return;
    const first = models.find((one) => one.isDefault) ?? models[0]!;
    onChange(first.id, first.defaultEffort ?? null);
  }, [models, model]);
  if (problem) return <div className="warn"><Trouble told={problem} say={text.noModels} /><button type="button" className="text" onClick={again}>{text.retry}</button></div>;
  return (
    <>
      <label>{text.model}
        <select disabled={!models} value={model} onChange={(event) => { const next = models!.find((one) => one.id === event.target.value)!; onChange(next.id, next.efforts.includes(effort ?? '') ? effort : next.defaultEffort); }}>
          {!models && <option value={model}>{text.loading}</option>}
          {models && !chosen && <option value={model}>{model}</option>}
          {models?.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
        </select>
      </label>
      {(!models || (chosen && chosen.efforts.length > 0)) && <label>{text.effort}
        <select disabled={!models} value={effort ?? ''} onChange={(event) => onChange(model, event.target.value || null)}>
          {!models && <option value={effort ?? ''}>{text.loading}</option>}
          {models && !chosen?.defaultEffort && <option value="">{text.effortDefault}</option>}
          {chosen?.efforts.map((one) => <option key={one} value={one}>{one}</option>)}
        </select>
      </label>}
    </>
  );
}

export function PersonForm({ id, desk, onClose }: { id?: string; desk?: string; onClose: () => void }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const accounts = useOffice((office) => office.accounts);
  const old = usePerson(id);
  const pm = id === 'pm';
  const [person, setPerson] = useState<EmployeeInput>(() => {
    if (!old) return draftOf('developer', usableTools()[0] ?? state.providers[0]!, [], desk);
    const { activity: _a, taskId: _t, removed: _r, ...rest } = old;
    return pm ? { ...rest, name: text.pm, title: text.pm } : rest;
  });
  const [route, setRoute] = useState(old ? state.routes.some((one) => one.from === 'pm' && one.to === id) : true);
  const [saving, setSaving] = useState(false);
  const [sure, setSure] = useState(false);
  const [trying, setTrying] = useState(false);
  const [tried, setTried] = useState<Tried | null>(null);
  const change = (some: Partial<EmployeeInput>): void => { setTried(null); setPerson((one) => ({ ...one, ...some })); };
  const look = person.look!;
  const looks = (some: Partial<Look>): void => change({ look: { ...look, ...some } });
  const full = !old && state.employees.length > MOST_EMPLOYEES;
  const ready = person.name.trim() && person.title.trim() && person.model;

  // only someone with a higher level may answer for another, so there can be no circle
  const above = state.employees.filter((one) => one.id !== 'pm' && one.id !== id && LEVELS.indexOf(one.level) > LEVELS.indexOf(person.level));
  const approver = above.some((one) => one.id === person.approver) ? person.approver : 'ceo';

  const template = (role: Template): void => {
    const next = draftOf(role, person.provider, [], person.desk ?? undefined);
    change({ title: next.title, job: next.job, role, level: next.level, look: { ...next.look!, color: look.color } });
  };
  const save = async (): Promise<void> => {
    setSaving(true);
    const done = old
      ? await act(async () => {
        await engine.saveEmployee({ ...person, approver });
        const { routes } = await engine.state();
        const mine = routes.some((one) => one.from === 'pm' && one.to === old.id);
        // a line that stays keeps its settings
        if (!pm && mine !== route) await engine.setRoutes(route ? [...routes, { from: 'pm', to: old.id }] : routes.filter((one) => !(one.from === 'pm' && one.to === old.id)));
        return true;
      })
      : await hire([{ ...person, approver }]);
    setSaving(false);
    if (done) onClose();
  };
  const tryIt = async (): Promise<void> => {
    setTrying(true);
    setTried(null);
    try { setTried(await engine.tryEmployee(person)); } catch (error) { setTried({ ok: false, code: 'failed', message: unpack(error).text }); }
    setTrying(false);
  };

  if (full) return <Dialog title={text.hireTitle} onClose={onClose}><p>{text.deskFull}</p></Dialog>;
  return (
    <Dialog title={old ? `${text.editTitle}: ${pm ? text.pm : old.name}` : text.hireTitle} onClose={onClose} footer={<>
      <button type="button" disabled={trying || !ready} onClick={() => void tryIt()}>{text.tryIt}</button>
      {old && <span className="soft">{text.appliesNext}</span>}
      <span className="grow" />
      <button type="button" onClick={onClose}>{text.cancel}</button>
      <button type="submit" form="person" className="main" disabled={saving || !ready}>{old ? text.save : text.hireButton}</button>
    </>}>
      <form id="person" className="fields" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        {!old && <fieldset className="choices"><legend>{text.pickRole}</legend>
          {TEMPLATES.map((role) => <button key={role} type="button" aria-pressed={person.role === role && person.title === text.roles[role]} onClick={() => template(role)}>{text.roles[role]}</button>)}
          <button type="button" aria-pressed={person.title === '' } onClick={() => change({ title: '', job: '' })}>{text.own}</button>
        </fieldset>}
        <div className="identity">
          <Face look={look} size={84} />
          {!pm && <div className="fields">
            <label>{text.name}<input required dir="auto" maxLength={200} value={person.name} onChange={(event) => change({ name: event.target.value })} /></label>
            <label>{text.title}<input required dir="auto" maxLength={200} value={person.title} onChange={(event) => change({ title: event.target.value })} /></label>
          </div>}
          <div className="swatches" role="group" aria-label={text.color}>
            {[...new Set([...COLORS, look.color])].map((color) => <button key={color} type="button" aria-pressed={color === look.color} aria-label={`${text.color} ${color}`} style={{ background: color }} onClick={() => looks({ color })} />)}
          </div>
        </div>
        {!pm && <label>{text.job}<textarea rows={3} dir="auto" value={person.job} onChange={(event) => change({ job: event.target.value })} /></label>}
        <div className="three">
          <label>{text.tool}
            <select value={person.provider} onChange={(event) => change({ provider: event.target.value as Provider, model: '', effort: null })}>
              {state.providers.map((one) => <option key={one} value={one}>{TOOLS[one]}{accounts[one] && !accounts[one].signedIn ? ` — ${text.signedOut}` : ''}</option>)}
            </select>
          </label>
          <ModelFields key={person.provider} provider={person.provider} model={person.model} effort={person.effort} onChange={(model, effort) => change({ model, effort })} />
        </div>
        {accounts[person.provider]?.signedIn === false && <p className="warn">{text.causes['signed-out']} <button type="button" className="text" onClick={() => useOffice.setState({ window: { kind: 'accounts' } })}>{text.openAccounts}</button></p>}
        {!pm && <>
          <label>{text.permission}
            <select value={person.level} onChange={(event) => { const level = event.target.value as Level; if (level === 'full' && !person.agreed) setSure(true); else change({ level }); }}>{LEVELS.map((level) => <option key={level} value={level}>{text.levels[level]}</option>)}</select>
          </label>
          <label>{text.approver}
            <select value={approver} onChange={(event) => change({ approver: event.target.value })}>
              <option value="ceo">{text.approverYou}</option>
              {above.map((one) => <option key={one.id} value={one.id}>{one.name} · {one.title}</option>)}
            </select>
          </label>
          <p className="soft">{approver === 'ceo' ? (above.length ? '' : text.approverNobody) : text.approverNote} {isFree(person) ? text.full.only : text.alwaysYou}</p>
          <p className="soft">{text.levelNotes[person.level]} {person.level === 'full' ? !person.agreed && text.full.until : text.webNote}{person.provider !== 'codex' && person.level !== 'full' && <> {text.noSandboxNote}</>}</p>
        </>}
        <details>
          <summary>{text.look}</summary>
          <div className="choices">
            {FACES.map((face) => <button key={face} type="button" aria-label={`${text.face} ${face}`} aria-pressed={look.face === face} onClick={() => looks({ face })}><Face look={{ ...look, face }} size={34} /></button>)}
            <label className="tick"><input type="checkbox" checked={look.antenna === 'sprout'} onChange={(event) => looks({ antenna: event.target.checked ? 'sprout' : 'ball' })} />{text.antenna}</label>
            <label className="tick"><input type="checkbox" checked={look.headphones === 'band'} onChange={(event) => looks({ headphones: event.target.checked ? 'band' : 'cups' })} />{text.headphones}</label>
            <label className="tick"><input type="checkbox" checked={look.glasses} onChange={(event) => looks({ glasses: event.target.checked })} />{text.glasses}</label>
            <label className="tick"><input type="checkbox" checked={look.star} onChange={(event) => looks({ star: event.target.checked })} />{text.star}</label>
            <label className="tick"><input type="checkbox" checked={look.bowtie} onChange={(event) => looks({ bowtie: event.target.checked })} />{text.bowtie}</label>
          </div>
        </details>
        <details>
          <summary>{text.advanced}</summary>
          <div className="fields">
            {!pm && <>
              <label className="tick"><input type="checkbox" checked={route} onChange={(event) => setRoute(event.target.checked)} />{text.fromPm}</label>
              <fieldset className="choices"><legend>{text.projects}</legend>
                <label className="tick"><input type="checkbox" checked={person.projects === null} onChange={(event) => change({ projects: event.target.checked ? null : state.projects.map((one) => one.id) })} />{text.allProjects}</label>
                {person.projects && state.projects.map((project) => <label key={project.id} className="tick"><input type="checkbox" checked={person.projects!.includes(project.id)} onChange={(event) => change({ projects: event.target.checked ? [...person.projects!, project.id] : person.projects!.filter((one) => one !== project.id) })} /><bdi>{project.name}</bdi></label>)}
              </fieldset>
            </>}
            <SkillChoice value={person.skills} onChange={(skills) => change({ skills })} />
            <label>{text.extra}<textarea rows={3} dir="auto" value={person.extra} onChange={(event) => change({ extra: event.target.value })} /></label>
          </div>
        </details>
        {trying && <p className="soft" role="status"><i className="pulse" /> {text.trying}</p>}
        {tried && (tried.ok
          ? <div className="card" role="status"><p dir={dirOf(tried.answer)}>{tried.answer}</p><small>{text.triedIn(duration(tried.ms))}</small></div>
          : <div className="card trouble" role="alert"><Trouble told={{ code: tried.code, values: {}, text: tried.message }} /></div>)}
      </form>
      {sure && <FullSure name={person.name.trim() || text.levels.full} onClose={() => setSure(false)} onYes={() => { setSure(false); change({ level: 'full', agreed: true }); }} />}
    </Dialog>
  );
}

/** `brief` shows only the works, one click away from each conversation. */
export function PersonCard({ id, brief = false }: { id: string; brief?: boolean }) {
  const text = useText();
  const person = usePerson(id);
  const tasks = useTasks();
  const state = useOffice((office) => office.state);
  const barred = useOffice((office) => !mates(office.state, office.projectId).some((one) => one.id === id));
  const works = state.works.filter((one) => one.employeeId === id);
  const approver = useOffice((office) => (person && person.approver !== 'ceo' ? office.state.employees.find((one) => one.id === person.approver)?.name : undefined));
  const [sure, setSure] = useState(false);
  // opens on the other side of the office, so that it does not cover the person
  const [side] = useState(() => (onLeft(id) ? 'right' : 'left'));
  const close = (): void => useOffice.setState({ card: null });
  if (!person) return null;
  const pm = id === 'pm';
  const mine = tasks.filter((task) => task.to === id).toReversed();
  const now = tasks.find((task) => task.id === person.taskId);
  const name = pm ? text.pm : person.name;
  return (
    <section className="person" data-side={side} aria-label={name} onKeyDown={(event) => { if (event.key === 'Escape') close(); }}>
      <header>
        <Face look={person.look} size={52} />
        <div className="grow"><h2><bdi>{name}</bdi></h2>{!pm && <p>{person.title}</p>}</div>
        <IconButton icon="close" label={text.close} autoFocus onClick={close} />
      </header>
      <p className="now"><i className="pulse" data-still={!atWork(person)} data-waiting={person.activity === 'waiting'} />{text.activities[person.activity]}{now && <> · <bdi>{now.title}</bdi></>}</p>
      {works.length > 1 && works.map((work) => <button key={workKey(work)} type="button" className="line" onClick={() => { useOffice.setState({ card: null, chat: 'beside' }); void openConversation(work.conversationId); }}><span className="grow"><span><bdi>{state.projects.find((one) => one.id === work.projectId)?.name}</bdi></span><small><bdi>{work.title ?? state.conversations.find((one) => one.id === work.conversationId)?.title}</bdi> · {work.waits ? text.waitsFor[work.waits] : text.activities[work.activity]}</small></span></button>)}
      {!(brief && works.length > 1) && <>
      {person.job && !pm && <p dir={dirOf(person.job)}>{person.job}</p>}
      <dl>
        <dt>{text.tool}</dt><dd><bdi>{TOOLS[person.provider]}</bdi></dd>
        {person.model && <><dt>{text.model}</dt><dd><bdi>{person.model}</bdi></dd></>}
        {person.effort && <><dt>{text.effort}</dt><dd><bdi>{person.effort}</bdi></dd></>}
        {!pm && <><dt>{text.permission}</dt><dd>{text.levels[person.level]}</dd></>}
        {approver && <><dt>{text.approver}</dt><dd><bdi>{approver}</bdi></dd></>}
      </dl>
      {mine.slice(0, 3).map((task) => <button key={task.id} type="button" className="line" onClick={() => useOffice.setState({ window: { kind: 'reports', task: task.id } })}><span className="grow"><bdi>{task.title}</bdi></span><Chip status={task.status} /></button>)}
      {sure ? <div className="card trouble"><p>{text.removeSure(name)}</p><div className="buttons"><button type="button" className="danger" onClick={() => { close(); void act(() => engine.removeEmployee(id)); }}>{text.remove}</button><button type="button" autoFocus onClick={() => setSure(false)}>{text.cancel}</button></div></div>
        : <div className="buttons">
          {!pm && <button type="button" className="main" disabled={barred} title={barred ? text.notInProject : undefined} onClick={() => { writeTo(id); useOffice.setState((old) => ({ card: null, chat: old.chat === 'closed' ? 'beside' : old.chat })); setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 50); }}>{text.message}</button>}
          {works.length > 0 && <button type="button" onClick={() => void act(() => engine.stopEmployee(id))}>{text.stop}</button>}
          {pm && <button type="button" className="main" onClick={() => { writeTo('pm'); useOffice.setState({ card: null, chat: 'beside' }); }}>{text.chatWithPm}</button>}
          {!pm && <button type="button" onClick={() => useOffice.setState({ window: { kind: 'reports', person: id } })}>{text.reports}</button>}
          <button type="button" onClick={() => useOffice.setState({ window: { kind: 'person', id } })}>{text.edit}</button>
          {!pm && <button type="button" className="text" onClick={() => setSure(true)}>{text.remove}</button>}
        </div>}
      </>}
    </section>
  );
}
