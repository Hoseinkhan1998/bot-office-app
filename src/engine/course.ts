// The course of one piece of work: the steps somebody set, what they thought and said on the way, and what they did.
// It is only for the CEO to look at. No agent, reviewer or later session ever gets it.
import { MOST_STEPS, type Act, type ActKind, type Course, type CourseEnd, type CourseHead, type CoursePatch, type Part, type Step } from '../shared/engine-types';
import { clean, withoutSecrets } from './memory';

/** So many letters of thoughts and remarks are kept of one course, and so many actions; the oldest go first. */
export const MOST_LETTERS = 200_000;
export const MOST_ACTS = 2000;
/** A long thought is cut at a paragraph, so that only its end is sent again while it grows. */
const PIECE = 1200;
const LONGEST = 4000;

/** The list as it is shown, whoever wrote it: plain short words, and never two steps at once. */
export function listed(steps: Step[]): Step[] {
  let now = false;
  return steps.slice(0, MOST_STEPS).flatMap(({ text, state }): Step[] => {
    const words = withoutSecrets(clean(text)).slice(0, 200);
    if (!words) return [];
    const second = state === 'now' && now;
    now ||= state === 'now';
    return [{ text: words, state: second ? 'open' : state }];
  });
}

/** What the office saw is counted from what really happened, never from what was said. */
const counts = (parts: Part[]): Pick<CourseHead, 'files' | 'commands'> => {
  const of = (kind: ActKind): Act[] => parts.flatMap((part) => (part.what === 'act' && part.kind === kind ? part.acts : [])).filter((act) => act.state === 'ok' || act.state === 'bad');
  return { files: new Set(of('edit').filter((act) => act.state === 'ok').map((act) => act.name)).size, commands: of('command').length };
};

type Said = Extract<Part, { what: 'thought' | 'remark' }>;
type Done = Extract<Part, { what: 'act' }>;
type Where = Pick<Course, 'id' | 'key' | 'conversationId' | 'employeeId' | 'taskId' | 'simulated'>;

export class Recorder {
  private steps: Step[] = [];
  private parts: Part[] = [];
  private left = 0;
  private version = 0;
  private next = 0;
  private letters = 0;
  private acts = 0;
  /** What was said of the thought that still grows, as it came. */
  private raw = '';
  private growing: Said | null = null;
  private readonly running = new Map<string, { part: Part; act: Act }>();
  private readonly changed = new Set<Part>();
  private dirty = false;
  /** Something is worth keeping at once: a list, or the end of an action. */
  urgent = false;
  private ended: CourseEnd | null = null;
  private endedAt: number | null = null;

  constructor(private readonly where: Where, readonly startedAt: number, steps: Step[] = []) {
    if (steps.length) { this.steps = steps; this.dirty = this.urgent = true; }
  }

  get id(): string { return this.where.id; }
  /** Nothing to show: also when work was only handed out, for the tasks stand in the talk themselves. */
  get empty(): boolean { return !this.steps.length && this.parts.every((part) => part.what === 'act' && part.kind === 'hand'); }
  get changes(): boolean { return this.dirty; }

  setTask(taskId: string | null): void { this.where.taskId = taskId; }

  list(steps: Step[]): void {
    const next = listed(steps);
    if (!next.length) return;
    this.steps = next;
    this.dirty = this.urgent = true;
  }

  think(text: string): void {
    if (!text || (!this.growing && !text.trim())) return;
    if (!this.growing) {
      this.growing = this.add<Said>({ n: this.next++, what: 'thought', text: '' });
      this.raw = '';
    }
    this.raw += text;
    while (this.raw.length > PIECE) {
      const end = this.raw.indexOf('\n\n', PIECE / 2);
      const at = end >= 0 ? end + 2 : this.raw.length > LONGEST ? this.raw.lastIndexOf(' ', LONGEST) + 1 || LONGEST : 0;
      if (!at) break;
      const rest = this.raw.slice(at);
      this.write(this.raw.slice(0, at));
      this.growing = null;
      this.raw = '';
      if (!rest.trim()) return;
      this.growing = this.add<Said>({ n: this.next++, what: 'thought', text: '' });
      this.raw = rest;
    }
    this.dirty = true;
  }

  remark(text: string): void {
    const words = withoutSecrets(text.trim());
    if (!words) return;
    this.rest();
    this.letters += words.length;
    this.touch(this.add({ n: this.next++, what: 'remark', text: words }));
    this.trim();
  }

  /** What stands in the talk as the answer does not stand here too. */
  answer(text: string): void {
    this.rest();
    const last = this.parts.at(-1);
    if (last?.what !== 'remark' || last.text !== withoutSecrets(text.trim())) return;
    this.parts.pop();
    this.letters -= last.text.length;
    this.changed.delete(last);
    // the window hears of it as an empty one
    this.changed.add({ ...last, text: '' });
    this.dirty = true;
  }

  begin(id: string, kind: ActKind, names: string[]): void {
    if (this.running.has(id)) return;
    this.rest();
    const last = this.parts.at(-1);
    const part = last?.what === 'act' && last.kind === kind ? last : this.add<Done>({ n: this.next++, what: 'act', kind, acts: [] });
    names = [...new Set(names)];
    for (const name of names.length ? names : ['']) {
      const act: Act = { name: withoutSecrets(name).slice(0, 2000), state: 'on' };
      part.acts.push(act);
      this.acts++;
      this.running.set(names.length > 1 ? `${id} ${name}` : id, { part, act });
    }
    if (names.length > 1) this.running.set(id, { part, act: part.acts.at(-1)! });
    this.touch(part);
    this.trim();
  }

  /** What it was about, when only its answer tells. */
  call(id: string, name: string): void {
    const one = this.running.get(id);
    if (!one || one.act.name || !name) return;
    one.act.name = withoutSecrets(name).slice(0, 2000);
    this.touch(one.part);
  }

  end(id: string, state: 'ok' | 'bad' | 'not', exitCode: number | null = null): void {
    for (const [key, { part, act }] of this.running) {
      if (key !== id && !key.startsWith(`${id} `)) continue;
      this.running.delete(key);
      act.state = state;
      if (exitCode !== null) act.exitCode = exitCode;
      this.touch(part);
    }
    this.urgent = true;
  }

  close(how: CourseEnd, now: number): void {
    this.rest();
    // nobody saw how these ended
    for (const { part, act } of this.running.values()) { act.state = 'not'; this.touch(part); }
    this.running.clear();
    this.ended = how;
    this.endedAt = now;
    this.dirty = this.urgent = true;
  }

  /** What the window does not know yet. Its words are only made fit here, so that many small pieces cost one pass. */
  take(): CoursePatch | null {
    if (!this.dirty) return null;
    this.fresh();
    this.version++;
    const parts = [...this.changed].sort((a, b) => a.n - b.n);
    this.changed.clear();
    this.dirty = false;
    return { head: this.head(), parts, from: this.parts[0]?.n ?? this.next };
  }

  whole(): Course {
    this.fresh();
    return { ...this.head(), key: this.where.key, simulated: this.where.simulated, parts: this.parts };
  }

  private head(): CourseHead {
    const { id, conversationId, employeeId, taskId } = this.where;
    return { id, conversationId, employeeId, taskId, version: this.version, startedAt: this.startedAt, endedAt: this.endedAt, ended: this.ended, steps: this.steps, left: this.left, ...counts(this.parts) };
  }

  private add<T extends Part>(part: T): T { this.parts.push(part); return part; }
  private touch(part: Part): void { this.changed.add(part); this.dirty = true; }

  /** The thought is over; the next one begins anew. */
  private rest(): void {
    if (!this.growing) return;
    this.write(this.raw);
    this.growing = null;
    this.raw = '';
  }

  private write(raw: string): void {
    const part = this.growing!;
    const text = withoutSecrets(raw.trim());
    this.letters += text.length - part.text.length;
    part.text = text;
    this.touch(part);
    this.trim();
  }

  /** The last word may still be half of something that must not be seen, so it waits for the next one. */
  private fresh(): void {
    if (this.growing) this.write(this.raw.slice(0, Math.max(this.raw.lastIndexOf(' '), this.raw.lastIndexOf('\n')) + 1));
  }

  private trim(): void {
    while (this.parts.length > 1 && (this.letters > MOST_LETTERS || this.acts > MOST_ACTS)) {
      const first = this.parts.shift()!;
      if (first.what === 'act') { this.acts -= first.acts.length; this.left += first.acts.length; } else { this.letters -= first.text.length; this.left++; }
      this.changed.delete(first);
      this.dirty = true;
    }
  }
}
