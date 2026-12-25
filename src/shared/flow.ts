// The drawing of how the team works: what its lines mean, what is odd about it, and ready-made ones. Shared by the engine and the screens.
import { PM, type Employee, type Route, type TaskKind } from './engine-types';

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
