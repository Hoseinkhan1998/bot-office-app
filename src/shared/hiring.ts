// A team the PM proposes and only the CEO can hire: what stands in it, how its people look, and what becomes of its lines. Shared by the engine and the screens.
import { CEO, LEVELS, PM, type Employee, type Level, type Provider, type Route } from './engine-types';
import { lineOf } from './flow';
import type { Look, Role } from './office/types';

export type Job = Exclude<Role, 'pm' | 'ceo'>;
export const JOBS: Job[] = ['developer', 'reviewer', 'researcher', 'designer', 'analyst', 'writer'];
/** What can be proposed. Full access is given by the CEO alone, to somebody who is there. */
export const PROPOSED_LEVELS = LEVELS.filter((one): one is Exclude<Level, 'full'> => one !== 'full');
export const MOST = { name: 40, title: 80, job: 4000, why: 400, sum: 600 };
/** A longer job is named on the card, so that nobody says yes without having looked at it. */
export const LONG_JOB = 600;

/** `id` names this person only inside the proposal; `approver` and the lines use it, or the id of somebody who works here. */
export interface Proposed {
  id: string; name: string; title: string; job: string; role: Role; look: Look;
  provider: Provider; model: string; effort: string | null; level: Level; approver: string;
  /** Why this person, in the words of the PM. */
  why: string;
  extra: string;
  skills?: 'all' | string[];
  /** The CEO left them out, and can take them in again. */
  out?: true;
  /** The CEO changed something. */
  edited?: true;
}
export type UnfitCode = 'name-taken' | 'signed-out' | 'no-models' | 'model-gone' | 'effort-gone' | 'approver-gone' | 'line-gone' | 'desks-full';
/** What no longer fits since it was proposed; without `who` it is about all of them. */
export interface Unfit { who: string | null; code: UnfitCode; free?: number }
export type ProposalEnd = 'hired' | 'refused' | 'another' | 'replaced';
export interface Proposal {
  id: string; conversationId: string;
  /** Grows with every change, so that a yes is always to what was seen. */
  version: number;
  /** One sentence for the whole. */
  why: string;
  people: Proposed[];
  lines: Route[];
  status: 'open' | ProposalEnd;
  unfit: Unfit[];
  /** After the yes: who they are now, by the id in the proposal. */
  hired?: Record<string, string>;
  at: number;
}

const COLORS = ['#19b3a3', '#2f7fe0', '#8fd12b', '#f5871f', '#f45c95', '#8b52d9', '#e6402f', '#f2c230', '#5566e0', '#d156c9'];
export { COLORS as ROBOT_COLORS };
const FACE: Record<Job, Partial<Look>> = { developer: { headphones: 'band', star: true, face: 'smile' }, reviewer: { glasses: true, face: 'smile' }, researcher: { antenna: 'sprout', face: 'wink' }, designer: { headphones: 'cups' }, analyst: { antenna: 'sprout', headphones: 'band' }, writer: { face: 'laugh', headphones: 'band' } };
/** The robot of a new person, in a colour nobody has yet. */
export const lookFor = (role: Job, taken: (string | undefined)[]): Look => ({
  color: COLORS.find((one) => !taken.includes(one)) ?? COLORS[0]!, antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false, ...FACE[role],
});

export const staying = (proposal: Pick<Proposal, 'people'>): Proposed[] => proposal.people.filter((one) => !one.out);

/** Who answers for this person: the CEO as soon as the one who was meant is left out or has no higher level. */
export function approverOf(person: Pick<Proposed, 'approver' | 'level'>, others: Pick<Employee, 'id' | 'level'>[]): string {
  const above = others.find((one) => one.id === person.approver && one.id !== PM);
  return above && LEVELS.indexOf(above.level) > LEVELS.indexOf(person.level) ? above.id : CEO;
}

/** The lines as they would be drawn now: without whoever is left out or gone, and nobody stays without work. */
export function linesNow(proposal: Pick<Proposal, 'people' | 'lines'>, here: { employees: Pick<Employee, 'id'>[]; routes: Route[] }): Route[] {
  const fresh = staying(proposal).map((one) => one.id);
  const all = new Set([PM, ...here.employees.map((one) => one.id), ...fresh]);
  const lines = proposal.lines.filter((one) => all.has(one.from) && all.has(one.to));
  const reached = new Set([PM]);
  const walk = (): void => { for (let size = 0; size !== reached.size;) { size = reached.size; for (const one of [...here.routes, ...lines]) if (reached.has(one.from)) reached.add(one.to); } };
  walk();
  for (const id of fresh) if (!reached.has(id)) { lines.push(lineOf({ from: PM, to: id })); walk(); }
  return lines;
}

/** Whether one can come back to where a line starts by going along the lines. */
export function inCircle(line: Pick<Route, 'from' | 'to'>, lines: Pick<Route, 'from' | 'to'>[]): boolean {
  const seen = new Set([line.to]);
  for (let size = 0; size !== seen.size;) { size = seen.size; for (const one of lines) if (seen.has(one.from)) seen.add(one.to); }
  return seen.has(line.from);
}
