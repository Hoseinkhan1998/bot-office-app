// The drawing of who hands work to whom. It opens over the office, which rises and fades behind it.
import '@xyflow/react/dist/base.css';
import { BaseEdge, ConnectionMode, EdgeLabelRenderer, Handle, Position, ReactFlow, ReactFlowProvider, useConnection, useInternalNode, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { create } from 'zustand';
import type { NoPlaces, Route } from '../../../shared/engine-types';
import { draw, DRAWINGS, lineId, lineOf, odditiesOf, type Drawing, type Oddity } from '../../../shared/flow';
import { LIMITS } from '../../../shared/camera';
import { act, engine, openProject, useOffice, type Passing } from '../store';
import { number, useText, type Words } from '../text';
import { FOLLOW, useView } from '../view';
import { atWork } from './Chat';
import { apartWords, Face, Icon, IconButton, nameOf, usePerson, type Person } from './parts';

type Place = { id: string; x: number; y: number };
interface Drawn { routes: Route[]; places: Place[] }
interface History { past: Drawn[]; future: Drawn[] }
const BLANK: History = { past: [], future: [] };
/** What can be undone, of each project. Kept while the app is open, so that leaving the view loses nothing. */
const useHistory = create<Record<string, History>>()(() => ({}));
/** Another team works there now, and the steps of the old one lead nowhere. */
export const forgetSteps = (home: string): void => useHistory.setState({ [home]: BLANK });
const homeNow = (): string => useOffice.getState().state.home;

const now = (): Drawn => { const { routes, cards } = useOffice.getState().state; return { routes, places: cards }; };
/** Draws the new state at once and saves it; what the engine refuses is taken back. */
async function save(next: Drawn): Promise<boolean> {
  const before = now(), home = homeNow();
  const here = new Set(useOffice.getState().state.employees.map((one) => one.id));
  // somebody may have left since a step was made
  const routes = next.routes.filter((one) => here.has(one.from) && here.has(one.to));
  const put = ({ routes: lines, places }: Drawn): void => useOffice.setState(({ state }) => {
    const team = state.teams[home];
    const teams = team ? { ...state.teams, [home]: { ...team, routes: lines, cards: places } } : state.teams;
    // another project may have come to the front meanwhile
    return { state: { ...state, teams, ...(state.home === home && { routes: lines, cards: places }) } };
  });
  put({ routes, places: next.places });
  const done = await act(async () => {
    if (routes !== before.routes) await engine.setRoutes(home, routes);
    if (next.places !== before.places) await engine.setCards(home, next.places.filter((one) => here.has(one.id)));
    return true;
  });
  if (!done) put(before);
  return done === true;
}
async function change(next: Partial<Drawn>): Promise<void> {
  const before = now(), home = homeNow();
  if (await save({ ...before, ...next })) useHistory.setState((all) => ({ [home]: { past: [...(all[home]?.past ?? []), before].slice(-60), future: [] } }));
}
async function step(back: boolean): Promise<void> {
  const home = homeNow();
  const { past, future } = useHistory.getState()[home] ?? BLANK;
  const to = (back ? past : future).at(-1);
  if (!to) return;
  const from = now();
  useHistory.setState({ [home]: back ? { past: past.slice(0, -1), future: [...future, from] } : { past: [...past, from], future: future.slice(0, -1) } });
  await save(to);
}

let before: ReturnType<typeof useView.getState>['goal'] | null = null;
/** The camera goes up as far as it may, and comes back to where it was. */
export function openFlow(open: boolean): void {
  const { change: move, goal } = useView.getState();
  if (open === useOffice.getState().flow) return;
  if (open) { before = goal; move(() => ({ azimuth: 0, elevation: LIMITS.elevationMax, zoom: 1, u: 0, v: 0 }), FOLLOW.rise); }
  else if (before) { const back = before; move(() => back, FOLLOW.rise); }
  useOffice.setState({ flow: open, card: null });
}

// ------------------------------------------------------------- where the cards stand

const CARD = { width: 188, height: 62 };
const GAP = { x: 372, y: 118 };
/** Columns by how many steps someone is away from the PM. Whoever nobody reaches stands below. */
function layout(people: Person[], routes: Route[]): Map<string, { x: number; y: number }> {
  const depth = new Map([['pm', 0]]);
  for (let step = 0; [...depth.values()].includes(step); step++) {
    for (const line of routes) if (depth.get(line.from) === step && !depth.has(line.to)) depth.set(line.to, step + 1);
  }
  const lost = people.filter((one) => !depth.has(one.id));
  const columns = new Map<number, Person[]>();
  for (const one of people) if (depth.has(one.id)) columns.set(depth.get(one.id)!, [...(columns.get(depth.get(one.id)!) ?? []), one]);
  const places = new Map<string, { x: number; y: number }>();
  const most = Math.max(...[...columns.values()].map((one) => one.length));
  for (const [column, those] of [...columns].sort(([a], [b]) => a - b)) {
    // beside whoever sends work to them, so that a chain is a straight row; never on top of each other
    const wished = those.map((one, i) => {
      const above = routes.find((line) => line.to === one.id && depth.get(line.from) === column - 1);
      return { one, y: column > 1 && above ? places.get(above.from)!.y : (i - (those.length - 1) / 2) * GAP.y };
    }).sort((a, b) => a.y - b.y);
    let last = -Infinity;
    for (const { one, y } of wished) { last = Math.max(y, last + GAP.y); places.set(one.id, { x: column * GAP.x, y: last }); }
  }
  lost.forEach((one, i) => places.set(one.id, { x: (i + 1) * (CARD.width + 40), y: ((most - 1) / 2) * GAP.y + 150 }));
  return places;
}

// ------------------------------------------------------------- cards and lines

type PersonNode = Node<{ person: Person; lost: boolean }, 'person'>;
type LineEdge = Edge<{ line: Route | null; both: boolean; passing: Passing[]; odd: boolean; apart?: string }, 'line'>;

function Card({ id, data, selected }: NodeProps<PersonNode>) {
  const text = useText();
  const { person, lost } = data;
  const task = useOffice((office) => office.state.tasks.find((one) => one.id === person.taskId));
  const drawing = useConnection((one) => one.inProgress);
  const pm = id === 'pm';
  return (
    <div className="node" data-selected={selected} data-lost={lost} data-drawing={drawing} style={{ '--own': person.look.color, width: CARD.width, height: CARD.height } as CSSProperties}>
      <Face look={person.look} size={38} />
      <div className="grow"><b><bdi>{pm ? text.pm : person.name}</bdi></b><small>{atWork(person) ? <><i className="pulse" data-waiting={person.activity === 'waiting'} /> <bdi>{task?.title ?? text.activities[person.activity]}</bdi></> : pm ? text.activities[person.activity] : person.title}</small></div>
      {/* the whole card takes a line; only the round button starts one */}
      <Handle type="target" position={Position.Top} className="take" isConnectable={!pm} isConnectableStart={false} />
      <Handle type="source" position={text.right ? Position.Left : Position.Right} className="pull" title={text.pull} aria-label={text.pull}><Icon name="arrow" /></Handle>
    </div>
  );
}

interface Spot { x: number; y: number }
/** Where the way from the middle of a card to a point leaves the card. */
function edgeOf(middle: Spot, towards: Spot, room: number): Spot {
  const dx = towards.x - middle.x;
  const dy = towards.y - middle.y;
  const most = Math.max(Math.abs(dx) / (CARD.width / 2 + room), Math.abs(dy) / (CARD.height / 2 + room)) || 1;
  return { x: middle.x + dx / most, y: middle.y + dy / most };
}
/** Lines there and back between two people bend to different sides, so that both can be seen and chosen. */
function bend(a: Spot, b: Spot, by: number): { path: string; middle: Spot } {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const control = { x: (a.x + b.x) / 2 - ((b.y - a.y) / length) * by, y: (a.y + b.y) / 2 + ((b.x - a.x) / length) * by };
  const from = edgeOf(a, control, 4);
  const to = edgeOf(b, control, 9);
  return { path: `M${from.x} ${from.y}Q${control.x} ${control.y} ${to.x} ${to.y}`, middle: { x: from.x / 4 + control.x / 2 + to.x / 4, y: from.y / 4 + control.y / 2 + to.y / 4 } };
}
const middleOf = (id: string): Spot | null => {
  const node = useInternalNode(id);
  if (!node) return null;
  const { x, y } = node.internals.positionAbsolute;
  return { x: x + CARD.width / 2, y: y + CARD.height / 2 };
};

function Line({ id, source, target, data, selected }: EdgeProps<LineEdge>) {
  const text = useText();
  const a = middleOf(source);
  const b = middleOf(target);
  if (!a || !b || !data) return null;
  const { line, both, passing, odd } = data;
  // a line past others in the same column goes round them
  const past = Math.abs(a.x - b.x) < CARD.width / 2 && Math.abs(a.y - b.y) > GAP.y * 1.5;
  const { path, middle } = bend(a, b, past ? 300 : both ? 78 : line ? 0 : -60);
  const tone = !line ? 'back' : line.kind === 'assign' ? 'assign' : line.when;
  const words = line ? [...(data.apart ? [data.apart] : []), ...shortOf(line, text)] : [];
  return (
    <g className="wire" data-tone={tone} data-selected={selected} data-odd={odd} data-busy={passing.length > 0}>
      <BaseEdge id={id} path={path} interactionWidth={line ? 26 : 0} markerEnd={`url(#tip-${tone})`} />
      {passing.length > 0 && <EdgeLabelRenderer><svg className="passing">{passing.map((one) => <g key={one.key} className="folder" style={{ offsetPath: `path("${path}")` }}><rect x="-13" y="-9" width="26" height="19" rx="3" /><path d="M-13-5v-6a2 2 0 0 1 2-2h7l3 4h12a2 2 0 0 1 2 2v2z" /></g>)}</svg></EdgeLabelRenderer>}
      {words.length > 0 && <EdgeLabelRenderer><button type="button" className="tag nopan" data-tone={tone} data-selected={selected} style={{ translate: `calc(${middle.x}px - 50%) calc(${middle.y}px - 50%)` }} onClick={() => useChosen.setState({ line: id, person: null })}>{words.map((word) => <span key={word}>{word}</span>)}</button></EdgeLabelRenderer>}
    </g>
  );
}

/** The few words that stand on a line. A line that only allows work needs none. */
function shortOf(line: Route, text: Words): string[] {
  return [
    ...(line.kind === 'pass' ? [text.when[line.when]] : []),
    ...(line.approval ? [text.asksYou] : []),
    ...(line.retry !== null ? [text.atMost(number(line.retry))] : []),
    ...(line.together ? [text.beside] : []),
  ];
}

const NODES = { person: Card };
const EDGES = { line: Line };
const useChosen = create<{ line: string | null; person: string | null }>()(() => ({ line: null, person: null }));

// ------------------------------------------------------------- what it means

const join = (names: string[], text: Words): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(text.comma)} ${text.and} ${names.at(-1)}`);

/** The whole drawing as sentences, in the order work moves. */
export function meaningOf(routes: Route[], name: (id: string) => string, text: Words): string[] {
  const said: string[] = [];
  const mine = routes.filter((one) => one.from === 'pm');
  const names = (some: Route[]): string => join(some.map((one) => name(one.to)), text);
  const together = mine.filter((one) => one.together);
  const single = mine.filter((one) => !one.together || together.length < 2);
  if (together.length > 1) said.push(text.meansTogether(names(together)));
  if (single.length) said.push(text.meansGives(names(single), single.length > 1));
  const asked = mine.filter((one) => one.approval);
  if (asked.length) said.push(text.meansAsked(names(asked)));
  for (const line of routes.filter((one) => one.from !== 'pm').sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'pass' ? -1 : 1))) {
    const [from, to] = [name(line.from), name(line.to)];
    said.push([line.kind === 'assign' ? text.meansHelps(from, to) : text.meansPasses[line.when](from, to), line.approval && text.meansYes, line.retry !== null && text.meansLimit(number(line.retry))].filter(Boolean).join(' '));
  }
  if (routes.some((one) => one.kind === 'pass')) said.push(text.meansEnd);
  return said;
}

function Warning({ odd, name }: { odd: Oddity; name: (id: string) => string }) {
  const text = useText();
  if (odd.kind === 'alone') return <li><p>{text.oddAlone(name(odd.who))}</p><button type="button" className="text" onClick={() => void change({ routes: [...now().routes, lineOf({ from: 'pm', to: odd.who })] })}>{text.fixAlone}</button></li>;
  if (odd.kind === 'circle') return <li><p>{text.oddCircle(join(odd.who.map(name), text), number(useOffice.getState().state.settings.retryLimit))}</p><button type="button" className="text" onClick={() => {
    const { routes } = now();
    // the line that sends faults back is the one to limit
    const back = routes.find((one) => odd.lines.includes(lineId(one)) && one.when === 'failure') ?? routes.find((one) => odd.lines.at(-1) === lineId(one))!;
    void change({ routes: routes.map((one) => (one === back ? { ...one, retry: 3 } : one)) });
  }}>{text.fixCircle(number(3))}</button></li>;
  return <li><p>{text.oddAsks(name(odd.who))}</p><button type="button" className="text" onClick={() => useOffice.setState({ window: { kind: 'person', id: odd.who } })}>{text.fixAsks}</button></li>;
}

/** Each ready-made drawing as a small picture. */
function Sketch({ which }: { which: Drawing }) {
  const dots: Record<Drawing, [number, number][]> = { everyone: [[7, 17], [49, 6], [49, 17], [49, 28]], review: [[7, 17], [29, 17], [51, 17]], write: [[5, 17], [21, 17], [37, 17], [53, 17]], beside: [[7, 17], [29, 6], [29, 28], [51, 17]] };
  const ways: Record<Drawing, string> = { everyone: 'M11 17 45 6M11 17h34M11 17l34 11', review: 'M11 17h14M33 14q7-7 14 0M47 20q-7 7-14 0', write: 'M9 17h8M25 17h8M41 14q4-6 8 0M49 20q-4 6-8 0', beside: 'M11 17 25 6M11 17l14 11M33 6l14 11M33 28l14-11' };
  return <svg className="sketch" viewBox="0 0 58 34" aria-hidden="true"><path d={ways[which]} />{dots[which].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={4.2} data-pm={i === 0 || (which === 'beside' && i === 3)} />)}</svg>;
}

function LinePanel({ line }: { line: Route }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const name = (id: string): string => nameOf(state, id, text);
  const set = (some: Partial<Route>): void => void change({ routes: state.routes.map((one) => (one === line ? lineOf({ ...one, ...some }) : one)) });
  const remove = (): void => { useChosen.setState({ line: null }); void change({ routes: state.routes.filter((one) => one !== line) }); };
  const pm = line.from === 'pm';
  return (
    <>
      <header><h2><bdi>{name(line.from)}</bdi> {text.right ? '←' : '→'} <bdi>{name(line.to)}</bdi></h2><IconButton icon="close" label={text.close} onClick={() => useChosen.setState({ line: null })} /></header>
      {!pm && <fieldset className="kinds"><legend>{text.lineKind}</legend>
        <button type="button" aria-pressed={line.kind === 'assign'} onClick={() => set({ kind: 'assign' })}><b>{text.kindAssign}</b><small>{text.kindAssignNote(name(line.from))}</small></button>
        <button type="button" aria-pressed={line.kind === 'pass'} onClick={() => set({ kind: 'pass' })}><b>{text.kindPass}</b><small>{text.kindPassNote(name(line.to))}</small></button>
      </fieldset>}
      <ul className="meaning">{meaningOf([line], name, text).filter((one) => one !== text.meansEnd).map((one) => <li key={one}>{one}</li>)}</ul>
      <details className="fields" key={lineId(line)}>
        <summary>{text.lineSettings}</summary>
        {line.kind === 'pass' && <label>{text.whenLabel}<select value={line.when} onChange={(event) => set({ when: event.target.value as Route['when'] })}>{(['always', 'success', 'failure'] as const).map((one) => <option key={one} value={one}>{text.whenLong[one]}</option>)}</select></label>}
        <label className="tick"><input type="checkbox" checked={line.approval} onChange={(event) => set({ approval: event.target.checked })} />{text.needsYes}</label>
        {pm && <label className="tick"><input type="checkbox" checked={line.together} onChange={(event) => set({ together: event.target.checked })} />{text.togetherLabel}</label>}
        {pm && line.together && <Turns />}
        <label>{text.retryLabel}<select value={line.retry ?? ''} onChange={(event) => set({ retry: event.target.value ? Number(event.target.value) : null })}><option value="">{text.retryGeneral(number(state.settings.retryLimit))}</option>{[1, 2, 3, 4, 5, 6, 8, 10].map((one) => <option key={one} value={one}>{text.times(number(one))}</option>)}</select></label>
      </details>
      <button type="button" className="remove" onClick={remove}><Icon name="bin" />{text.removeLine}</button>
    </>
  );
}

/** Says so when people cannot change files at the same time in the open project. */
function Turns() {
  const text = useText();
  const project = useOffice((office) => office.projectId);
  const [why, setWhy] = useState<NoPlaces | null>(null);
  useEffect(() => {
    let here = true;
    setWhy(null);
    if (project) void engine.apart(project).then((found) => { if (here) setWhy(found); }, () => {});
    return () => { here = false; };
  }, [project]);
  return why && <p className="soft">{text.oneByOne} {text.noPlaces[why]}</p>;
}

function PersonPanel({ person }: { person: Person }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const name = (id: string): string => nameOf(state, id, text);
  const own = state.routes.filter((one) => one.from === person.id);
  const others = state.employees.filter((one) => one.id !== 'pm' && one.id !== person.id && !own.some((line) => line.to === one.id));
  return (
    <>
      <header><h2><bdi>{name(person.id)}</bdi></h2><IconButton icon="close" label={text.close} onClick={() => useChosen.setState({ person: null })} /></header>
      {own.length > 0 && <div className="lines">{own.map((one) => <button key={lineId(one)} type="button" className="line" onClick={() => useChosen.setState({ line: lineId(one), person: null })}><span className="grow"><bdi>{name(one.to)}</bdi></span><small>{shortOf(one, text).join(' · ')}</small></button>)}</div>}
      {others.length > 0 && <label className="fields">{text.drawTo}<select value="" onChange={(event) => connect(person.id, event.target.value)}><option value="" disabled>{text.choose}</option>{others.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}</select></label>}
      <button type="button" onClick={() => useOffice.setState({ window: { kind: 'person', id: person.id } })}>{text.edit}</button>
    </>
  );
}

function connect(from: string, to: string): void {
  const line = lineOf({ from, to });
  const { routes } = now();
  if (from !== to && to !== 'pm' && !routes.some((one) => lineId(one) === lineId(line))) void change({ routes: [...routes, line] });
  useChosen.setState({ line: lineId(line), person: null });
}

function Side({ odd }: { odd: Oddity[] }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const { line, person } = useChosen();
  const chosen = state.routes.find((one) => lineId(one) === line);
  const who = usePerson(person);
  const name = (id: string): string => nameOf(state, id, text);
  const team = state.employees;
  const busy = state.tasks.some((one) => one.status === 'running');
  const missing: Record<Drawing, string> = { everyone: '', review: text.needReview, write: text.needWrite, beside: text.needBeside };
  const [asking, setAsking] = useState<Drawing | null>(null);
  const use = (which: Drawing): void => { setAsking(null); void change({ routes: draw(which, team)!, places: [] }); };
  return (
    <aside className="meansbox" aria-label={text.flow}>
      {chosen ? <LinePanel line={chosen} /> : who ? <PersonPanel person={who} /> : <>
        {odd.length > 0 && <section className="odd"><h3>{text.oddTitle}</h3><ul>{odd.map((one) => <Warning key={`${one.kind}${one.who}`} odd={one} name={name} />)}</ul></section>}
        <section><h3>{text.meansTitle}</h3>{state.routes.length ? <ul className="meaning">{meaningOf(state.routes, name, text).map((one) => <li key={one}>{one}</li>)}</ul> : <p className="soft">{text.meansNothing}</p>}{state.routes.some((one) => one.together) && <Turns />}</section>
        <section><h3>{text.ready}</h3><div className="drawings">{DRAWINGS.map((which) => {
          const can = draw(which, team) !== null;
          return <button key={which} type="button" disabled={!can} onClick={() => (state.routes.some((one) => one.kind === 'pass' || one.from !== 'pm' || one.approval || one.retry !== null) ? setAsking(which) : use(which))}><Sketch which={which} /><span><b>{text.drawings[which]}</b>{!can && <small>{missing[which] || text.needAnyone}</small>}</span></button>;
        })}</div>
        {asking && <div className="card ask"><p>{text.replaceSure(text.drawings[asking])}</p><div className="buttons"><button type="button" className="main" onClick={() => use(asking)}>{text.replace}</button><button type="button" onClick={() => setAsking(null)}>{text.cancel}</button></div></div>}</section>
        {busy && <p className="soft">{text.oldRules}</p>}
      </>}
    </aside>
  );
}

// ------------------------------------------------------------- the view

function Board() {
  const text = useText();
  const state = useOffice((office) => office.state);
  const passing = useOffice((office) => office.passing);
  const { past, future } = useHistory((all) => all[state.home]) ?? BLANK;
  const { line, person } = useChosen();
  const { employees, routes, cards: places, home, projects } = state;
  const flow = useReactFlow();
  const [moving, setMoving] = useState<Record<string, Spot>>({});
  const box = useRef<HTMLDivElement>(null);
  const side = text.right ? -1 : 1;
  const odd = useMemo(() => odditiesOf(employees, routes), [employees, routes]);

  const nodes = useMemo((): PersonNode[] => {
    const own = layout(employees, routes);
    return employees.map((one) => {
      const kept = places.find((place) => place.id === one.id) ?? own.get(one.id)!;
      // the drawing runs in reading direction; what is kept is the same for both
      return { id: one.id, type: 'person', position: moving[one.id] ?? { x: kept.x * side, y: kept.y }, selected: person === one.id, data: { person: one, lost: odd.some((found) => found.kind === 'alone' && found.who === one.id) }, ariaLabel: one.id === 'pm' ? text.pm : `${one.name}, ${one.title}`, width: CARD.width, height: CARD.height };
    });
  }, [employees, routes, places, moving, person, odd, side]);

  const joined = useOffice((office) => office.joined);
  const edges = useMemo((): LineEdge[] => {
    /** Where the work is that went out along this line. */
    const apartOn = (one: Route): string | undefined => {
      const task = state.tasks.findLast((task) => !task.via && task.from === one.from && task.to === one.to && task.apart && (['separate', 'joining', 'clash'].includes(task.apart.state) || joined.includes(task.id)));
      return task && apartWords(task.apart!, state, text);
    };
    const drawn = routes.map((one): LineEdge => {
      const id = lineId(one);
      return { id, type: 'line', source: one.from, target: one.to, selected: line === id, ariaLabel: meaningOf([one], (who) => nameOf(state, who, text), text)[0]!, data: { line: one, both: routes.some((other) => other.from === one.to && other.to === one.from), passing: passing.filter((move) => lineId(move) === id), odd: odd.some((found) => found.kind === 'circle' && found.lines.includes(id)), apart: apartOn(one) } };
    });
    // a report on its way back to whoever gave the work, where no line of its own is drawn
    const back = [...new Map(passing.filter((move) => !routes.some((one) => lineId(one) === lineId(move)) && employees.some((one) => one.id === move.from) && employees.some((one) => one.id === move.to)).map((move) => [lineId(move), move])).values()];
    return [...drawn, ...back.map((move): LineEdge => ({ id: `back>${lineId(move)}`, type: 'line', source: move.from, target: move.to, selectable: false, focusable: false, data: { line: null, both: false, passing: passing.filter((one) => lineId(one) === lineId(move)), odd: false } }))];
  }, [routes, line, passing, odd, employees, text, joined, state.tasks]);

  // everything stays in sight when people come, go or are drawn anew, and when the window changes
  const shape = `${home}|${employees.map((one) => one.id).join()}|${places.length ? 'own' : routes.map(lineId).join()}|${side}`;
  useEffect(() => {
    const fit = (): void => void flow.fitView({ padding: { x: '6%', top: '4%', bottom: '76px' }, maxZoom: 1.15, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260 });
    const timer = setTimeout(fit, 30);
    const watch = new ResizeObserver(fit);
    watch.observe(box.current!);
    return () => { clearTimeout(timer); watch.disconnect(); };
  }, [shape, flow]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.target instanceof Element && event.target.closest('input, textarea, select, dialog, .chat, .chats, .browser, .edge')) return;
      const { line: chosen } = useChosen.getState();
      // by the place of the key, so that it works on a Persian keyboard too
      if (event.ctrlKey && event.code === 'KeyZ') { event.preventDefault(); void step(!event.shiftKey); }
      else if (event.ctrlKey && event.code === 'KeyY') { event.preventDefault(); void step(false); }
      else if ((event.key === 'Delete' || event.key === 'Backspace') && chosen) { useChosen.setState({ line: null }); void change({ routes: now().routes.filter((one) => lineId(one) !== chosen) }); }
      else if (event.key === 'Escape') { if (chosen || useChosen.getState().person) useChosen.setState({ line: null, person: null }); else openFlow(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => () => { useChosen.setState({ line: null, person: null }); setMoving({}); }, [home]);

  const settle = useCallback((id: string, at: Spot): void => {
    // the first card moved by hand fixes the others where they are
    const all = flow.getNodes().map((one) => ({ id: one.id, x: Math.round((one.id === id ? at.x : one.position.x) * side), y: Math.round(one.id === id ? at.y : one.position.y) }));
    void change({ places: all });
    setMoving({});
  }, [flow, side]);

  return (
    <div className="flowview">
      <div className="board" ref={box} dir="ltr">
        <svg className="tips" aria-hidden="true"><defs>{['assign', 'always', 'success', 'failure', 'back'].map((tone) => <marker key={tone} id={`tip-${tone}`} data-tone={tone} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="15" markerHeight="15" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 9 5 1 9z" /></marker>)}</defs></svg>
        <ReactFlow
          className="light" nodes={nodes} edges={edges} nodeTypes={NODES} edgeTypes={EDGES} connectionMode={ConnectionMode.Loose} connectionRadius={70} connectionDragThreshold={3}
          minZoom={0.35} maxZoom={1.6} zoomOnDoubleClick={false} deleteKeyCode={null} selectionKeyCode={null} multiSelectionKeyCode={null} proOptions={{ hideAttribution: false }} attributionPosition="bottom-left"
          isValidConnection={({ source, target }) => source !== target && target !== 'pm'}
          onConnect={({ source, target }) => connect(source, target)}
          onNodeDrag={(_event, node) => setMoving({ [node.id]: node.position })}
          onNodeDragStop={(_event, node) => settle(node.id, node.position)}
          onNodeClick={(_event, node) => useChosen.setState({ person: node.id, line: null })}
          onEdgeClick={(_event, edge) => { if (!edge.id.startsWith('back>')) useChosen.setState({ line: edge.id, person: null }); }}
          onPaneClick={() => useChosen.setState({ line: null, person: null })}
          onNodesChange={(changes) => { for (const one of changes) if (one.type === 'select' && one.selected) useChosen.setState({ person: one.id, line: null }); }}
          onEdgesChange={(changes) => { for (const one of changes) if (one.type === 'select' && one.selected && !one.id.startsWith('back>')) useChosen.setState({ line: one.id, person: null }); }}
        />
        <header className="drawnfor" dir={text.right ? 'rtl' : 'ltr'}>
          <h2>{text.flow}</h2>
          {projects.length > 1 ? <select aria-label={text.project} value={home} onChange={(event) => openProject(event.target.value)}>{projects.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}</select> : projects[0] && <b><bdi>{projects[0].name}</bdi></b>}
          {projects.length > 1 && <button type="button" className="text" data-do="take" onClick={() => useOffice.setState({ who: { take: home } })}>{text.team.take}</button>}
        </header>
        <div className="tools" dir={text.right ? 'rtl' : 'ltr'}>
          <IconButton icon="undo" label={`${text.undo} (Ctrl+Z)`} disabled={!past.length} onClick={() => void step(true)} />
          <IconButton icon="redo" label={`${text.redo} (Ctrl+Y)`} disabled={!future.length} onClick={() => void step(false)} />
          {places.length > 0 && <button type="button" className="text" onClick={() => void change({ places: [] })}>{text.tidy}</button>}
          <span className="soft">{text.howTo}</span>
        </div>
        {employees.length < 2 && <div className="empty"><p>{employees.find((one) => one.id === 'pm')?.level === 'read' ? text.noHands : text.noTeam}</p><button type="button" onClick={() => useOffice.setState({ window: { kind: 'person' } })}>{text.hire}</button></div>}
      </div>
      <Side odd={odd} />
    </div>
  );
}

export const Flow = () => <ReactFlowProvider><Board /></ReactFlowProvider>;
