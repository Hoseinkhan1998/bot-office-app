// What a fork of a conversation takes along: everything that was finished up to one answer, as it was then, and nothing later.
import type { EngineEvent, Task, TaskStatus } from '../shared/engine-types';
import { CEO, PM } from '../shared/engine-types';

/** What the chat shows of a conversation. */
export const VISIBLE = ['direct-ended', 'course', 'message', 'task', 'question', 'proposal', 'problem', 'needs-ceo', 'slept', 'unguarded', 'turn-ended', 'note', 'taken-back', 'compacted'];
/** Read with it to know what was over by then. */
export const FOR_FORK = [...VISIBLE, 'turn-started', 'question-answered', 'proposal-decided', 'apart', 'forked'];
const OVER: TaskStatus[] = ['reported', 'accepted', 'stopped', 'interrupted', 'failed', 'blocked'];

export interface Shared {
  /** The answer it ends with. */
  end: EngineEvent;
  /** With `shared` in their data: their place in the conversation they come from. */
  events: EngineEvent[];
  tasks: string[];
  /** Handed out and not over by then: they stay with the source. */
  left: string[];
  /** What was done since the PM last heard something: talks with others, and what was taken back. */
  unheard: EngineEvent[];
  /** Up to there people were proposed, and it was not decided. */
  asked: boolean;
}

/** A turn of this person in their talk with the CEO, not one on a task. */
export const turnOf = (event: EngineEvent, who: string): boolean => event.employeeId === who && (event.data['direct'] === true || (who === PM && event.taskId === null));
const isAnswer = (event: EngineEvent): boolean => event.type === 'message' && event.taskId === null && event.data['from'] !== CEO;

/** What belongs to an answer and is written down behind it: the end of its turn, and the line with what was done. */
export function tailOf(all: EngineEvent[], answer: EngineEvent): EngineEvent[] {
  const who = String(answer.data['from']);
  const after = all.filter((one) => one.seq! > answer.seq!);
  const next = after.find((one) => one.type === 'forked' || (one.type === 'turn-started' && turnOf(one, who)) || (one.type === 'message' && one.taskId === null && [one.data['from'], one.data['to'] ?? PM].includes(who)));
  return after.filter((one) => (!next || one.seq! < next.seq!) && one.employeeId === who
    && ((one.type === 'turn-ended' && turnOf(one, who)) || one.type === 'course' || (one.type === 'direct-ended' && (who === PM || one.data['task'] === answer.data['task']))));
}

/** `point` is an answer of this conversation; without it the last finished one. `task` gives what never changes about a task. */
export function sharedPart(all: EngineEvent[], point: number | undefined, task: (id: string) => Task | undefined): Shared | null {
  const answers = all.filter(isAnswer);
  // an answer whose turn has not ended yet may still go on
  const end = point !== undefined ? answers.find((one) => one.seq === point) : answers.findLast((one) => one.data['shared'] !== undefined || tailOf(all, one).length > 0) ?? answers.at(-1);
  if (!end) return null;
  const tail = tailOf(all, end);
  const seen = [...all.filter((one) => one.seq! <= end.seq!), ...tail];
  const overBy = (who: string, from: number): boolean => seen.some((one) => one.seq! > from
    && ((one.type === 'message' && one.taskId === null && one.data['from'] === who) || (['turn-ended', 'problem'].includes(one.type) && turnOf(one, who))));

  const made = new Map(seen.filter((one) => one.type === 'task' && one.data['title'] !== undefined).map((one) => [one.taskId!, one]));
  const was = new Map<string, EngineEvent>();
  for (const [id, event] of made) {
    if (event.data['was']) { was.set(id, event); continue; }
    const steps = seen.filter((one) => one.type === 'task' && one.taskId === id);
    const last = steps.at(-1)!;
    const status = last.data['status'] as TaskStatus;
    const known = task(id);
    if (!known || !OVER.includes(status)) continue;
    const { apart: _now, ...fixed } = known;
    const told = steps.findLast((one) => one.data['report'] || one.data['evidence'])?.data;
    const apart = seen.findLast((one) => one.type === 'apart' && one.taskId === id)?.data as Task['apart'];
    was.set(id, { ...event, data: { ...event.data, ...(known.via && { viaTo: task(known.via)?.to }), was: {
      ...fixed, status, reason: (last.data['reason'] ?? null) as Task['reason'], cause: (last.data['cause'] ?? null) as Task['cause'] & object | null, returns: Number(last.data['returns'] ?? 0),
      report: (told?.['report'] ?? null) as Task['report'], evidence: (told?.['evidence'] ?? null) as Task['evidence'], updatedAt: last.at,
      // what still lies in a copy belongs to the source alone
      ...(apart && ['joined', 'lost'].includes(apart.state) && { apart }),
    } satisfies Task } });
  }

  const events = seen.flatMap((event): EngineEvent[] => {
    const { type, data, taskId } = event;
    if (!VISIBLE.includes(type) || (taskId && made.has(taskId) && !was.has(taskId))) return [];
    let kept = event;
    if (data['shared'] !== undefined) { /* it was over when that part was shared */ }
    else if (type === 'message') {
      if (taskId !== null) return [];
      const to = String(data['to'] ?? PM);
      // said into the middle of a task, it was heard at once
      if (data['from'] === CEO && !(data['now'] && to !== PM && !data['task']) && !overBy(to, event.seq!)) return [];
    } else if (type === 'task') {
      if (data['title'] === undefined) return [];
      kept = was.get(taskId!)!;
    } else if (type === 'question') {
      const answer = seen.find((one) => one.type === 'question-answered' && one.data['id'] === data['id'])?.data['answer'];
      if (answer === undefined) return [];
      kept = { ...event, data: { ...data, answer } };
    } else if (type === 'proposal') {
      // an open one stays with the source alone
      const was = seen.find((one) => one.type === 'proposal-decided' && one.data['id'] === data['id'])?.data['was'];
      if (!was) return [];
      kept = { ...event, data: { ...data, was } };
    } else if (type === 'turn-ended' && data['reason'] !== 'stopped') return [];
    return [{ ...kept, data: { ...kept.data, shared: event.seq } }];
  });
  const heard = (seen.findLast((one) => one.type === 'turn-started' && turnOf(one, PM)) ?? seen.findLast((one) => isAnswer(one) && one.data['from'] === PM))?.seq ?? 0;
  // direct work has no card of its own, only its end
  const direct = events.filter((one) => one.type === 'direct-ended').map((one) => String(one.data['task']));
  const decided = new Set(seen.filter((one) => one.type === 'proposal-decided').map((one) => one.data['id']));
  const asked = seen.some((one) => one.type === 'proposal' && !one.data['was'] && !decided.has(one.data['id']));
  return { end, asked, events, tasks: [...new Set([...was.keys(), ...direct])], left: [...made.keys()].filter((id) => !was.has(id)), unheard: seen.filter((one) => one.seq! > heard && ((one.type === 'direct-ended' && one.employeeId !== PM) || one.type === 'taken-back')) };
}
