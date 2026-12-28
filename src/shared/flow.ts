// The drawing of how the team works: what its lines mean, what is odd about it, and ready-made ones. Shared by the engine and the screens.
import { PM, type Card, type Employee, type Route, type TaskKind } from './engine-types';

export type RouteInput = Pick<Route, 'from' | 'to'> & Partial<Route>;
export const lineId = ({ from, to }: Pick<Route, 'from' | 'to'>): string => `${from}>${to}`;
export const lineOf = ({ from, to, kind = 'assign', when = 'always', approval = false, retry = null, together = false }: RouteInput): Route =>
  ({ from, to, kind, when: kind === 'pass' ? when : 'always', approval, retry, together: kind === 'assign' && from === PM && together });

/** The lines along which finished work comes back to where this line starts. Only finished work moves by itself, so only those can run in a circle. */
export function circleOf(line: Route, lines: Route[]): Route[] {
  if (line.kind !== 'pass') return [];
  const pass = lines.filter((one) => one.kind === 'pass');
  const reach = (start: string, next: (one: Route) => [string, string]): Set<string> => {
    const seen = new Set([start]);
    for (let size = 0; size !== seen.size;) {
      size = seen.size;
      for (const one of pass) { const [a, b] = next(one); if (seen.has(a)) seen.add(b); }
    }
    return seen;
  };
  const after = reach(line.to, (one) => [one.from, one.to]);
  if (!after.has(line.from)) return [];
  const before = reach(line.from, (one) => [one.to, one.from]);
  return pass.filter((one) => after.has(one.from) && before.has(one.to));
}

/** How often this line may send work to someone who already had it. A circle without any limit of its own gets the general one. */
export function limitOf(line: Route, lines: Route[], general: number): number {
  if (line.retry !== null) return line.retry;
  return circleOf(line, lines).some((one) => one.retry !== null) ? Infinity : general;
}

const WORK: Partial<Record<Employee['role'], TaskKind>> = { developer: 'code', designer: 'design', analyst: 'data', writer: 'writing', researcher: 'research', reviewer: 'review' };
/** The kind of work someone does with a result that comes to them by itself. */
export function workOf(who: Pick<Employee, 'role' | 'level'>): TaskKind {
  const kind = WORK[who.role] ?? 'review';
  return who.level === 'read' && kind !== 'research' ? 'review' : kind;
}

type Person = Pick<Employee, 'id' | 'role' | 'level' | 'approver'>;
export type Oddity = { kind: 'alone'; who: string } | { kind: 'circle'; who: string[]; lines: string[] } | { kind: 'asks'; who: string };

export function odditiesOf(people: Person[], lines: Route[]): Oddity[] {
  const found: Oddity[] = [];
  const reached = new Set([PM]);
  for (let size = 0; size !== reached.size;) {
    size = reached.size;
    for (const one of lines) if (reached.has(one.from)) reached.add(one.to);
  }
  for (const one of people) if (one.id !== PM && !reached.has(one.id)) found.push({ kind: 'alone', who: one.id });
  const told = new Set<string>();
  for (const line of lines) {
    const circle = circleOf(line, lines);
    if (!circle.length || told.has(lineId(line)) || circle.some((one) => one.retry !== null)) continue;
    for (const one of circle) told.add(lineId(one));
    found.push({ kind: 'circle', who: [...new Set(circle.flatMap((one) => [one.from, one.to]))], lines: circle.map(lineId) });
  }
  for (const one of people) {
    if (one.role === 'reviewer' && reached.has(one.id) && one.approver === 'ceo' && (one.level === 'read' || one.level === 'ask')) found.push({ kind: 'asks', who: one.id });
  }
  return found;
}

export type Drawing = 'everyone' | 'review' | 'write' | 'beside';
export const DRAWINGS: Drawing[] = ['everyone', 'review', 'write', 'beside'];
/** Null when the team has nobody for a part of it. Whoever has no part in it still gets work from the PM directly. */
export function draw(which: Drawing, team: Person[]): Route[] | null {
  const people = team.filter((one) => one.id !== PM);
  const first = (role: Employee['role']): string | undefined => people.find((one) => one.role === role)?.id;
  const back = { kind: 'pass', when: 'failure', retry: 3 } as const;
  const on = { kind: 'pass', when: 'success' } as const;
  let chain: string[] = [];
  let lines: RouteInput[] = [];
  if (which === 'everyone' || which === 'beside') {
    if (people.length < (which === 'beside' ? 2 : 1)) return null;
  } else {
    const steps = which === 'review' ? [first('developer'), first('reviewer')] : [first('researcher'), first('writer'), first('reviewer')];
    if (steps.some((one) => !one)) return null;
    chain = steps as string[];
    lines = [...chain.slice(1).map((to, i) => ({ from: chain[i]!, to, ...on })), { from: chain.at(-1)!, to: chain.at(-2)!, ...back }];
  }
  const direct = people.filter((one) => !chain.includes(one.id) || one.id === chain[0]);
  return [...direct.map((one) => ({ from: PM, to: one.id, together: which === 'beside' })), ...lines].map(lineOf);
}

// ------------------------------------------------------------- where the cards of the drawing stand

export const CARD = { width: 188, height: 62 };
export const GAP = { x: 372, y: 118 };
/** Columns by how many steps someone is away from the PM. Whoever nobody reaches stands below. */
export function layout(people: { id: string }[], routes: Pick<Route, 'from' | 'to'>[]): Map<string, { x: number; y: number }> {
  const depth = new Map([[PM, 0]]);
  for (let step = 0; [...depth.values()].includes(step); step++) {
    for (const line of routes) if (depth.get(line.from) === step && !depth.has(line.to)) depth.set(line.to, step + 1);
  }
  const lost = people.filter((one) => !depth.has(one.id));
  const columns = new Map<number, { id: string }[]>();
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

/** Places for people who are new in a drawing the user has arranged: near where they belong, and on nobody else's card. */
export function placesFor(fresh: string[], people: { id: string }[], routes: Route[], cards: Card[]): Card[] {
  const own = layout(people, routes);
  const there: Card[] = people.filter((one) => !fresh.includes(one.id)).map(({ id }) => cards.find((one) => one.id === id) ?? { id, ...own.get(id)! });
  const made: Card[] = [];
  for (const id of fresh) {
    const { x, y } = own.get(id)!;
    const spot = { id, x, y };
    while ([...there, ...made].some((one) => Math.abs(one.x - spot.x) < CARD.width + 24 && Math.abs(one.y - spot.y) < CARD.height + 24)) spot.y += 20;
    made.push(spot);
  }
  return made;
}
