// The demo that stands in for real agents until they are connected. It is always
// labelled as simulated on screen.
import layout from '../../../assets/layout.json';
import type { Passed } from './flight';
import { between, pick, random, type Random } from './random';
import { USUAL, WORK, type Activity, type FaceStyle, type Look, type OfficeSource, type RobotRecord, type Role } from './types';

const ROLES: Record<string, Role> = {
  green: 'analyst', blue: 'developer', pink: 'designer', purple: 'writer', orange: 'researcher', red: 'reviewer',
  pm: 'pm', ceo: 'ceo',
};
/** Mugs that were plain white take their owner's colour. */
const MUGS: Record<string, string> = { pink: '#f45c95', purple: '#8b52d9' };

const NEW_COLORS = ['#19b3a3', '#d156c9', '#f2c230', '#5566e0', '#ff7a59', '#7fa23a', '#2fb4e8', '#b23a5a'];
const HIRES: Role[] = ['developer', 'researcher', 'designer', 'analyst', 'writer', 'reviewer'];
export const EMPLOYEES = 6;

const employee = (r: RobotRecord) => r.role !== 'pm' && r.role !== 'ceo';

export function founders(): RobotRecord[] {
  return layout.stations.map((s) => ({
    id: s.id,
    desk: s.id,
    role: ROLES[s.id]!,
    activity: 'idle' as Activity,
    look: {
      color: s.color,
      antenna: s.antenna === 'sprout' ? 'sprout' : 'ball',
      headphones: s.headphones === 'band' ? 'band' : 'cups',
      face: s.face as FaceStyle,
      glasses: 'glasses' in s,
      star: 'star' in s,
      bowtie: 'bowtie' in s,
      mug: MUGS[s.id],
    } satisfies Look,
  }));
}

export class DemoSource implements OfficeSource {
  enabled = true;
  /** Told about everything that would pass between two people. */
  onPassed: (passed: Passed) => void = () => {};
  private records: RobotRecord[] = founders();
  private timers = new Map<string, number>();
  private queued = new Map<string, Activity[]>();
  private listeners = new Set<() => void>();
  private rnd: Random;
  private hired = 0;

  constructor(seed = 7) {
    this.rnd = random(seed);
    // half of the team starts busy
    for (const r of this.records) {
      const busy = ['blue', 'pink', 'green', 'pm'].includes(r.id);
      r.activity = busy ? USUAL[r.role] : 'idle';
      this.timers.set(r.id, busy ? between(this.rnd, 12, 70) : between(this.rnd, 20, 90));
    }
  }

  list(): readonly RobotRecord[] {
    return this.records;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed() {
    for (const listener of this.listeners) listener();
  }

  private set(id: string, activity: Activity) {
    this.records = this.records.map((r) => (r.id === id ? { ...r, activity } : r));
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.queued.clear();
    for (const r of this.records) {
      if (!enabled) this.set(r.id, 'idle');
      else this.timers.set(r.id, between(this.rnd, 1, 30));
    }
    this.changed();
  }

  /** A hand-picked activity stays for a while before the demo moves on. */
  setActivity(id: string, activity: Activity): void {
    this.set(id, activity);
    this.queued.delete(id);
    this.timers.set(id, 90);
    this.changed();
  }

  add(role: Role = pick(this.rnd, HIRES)): { ok: true; id: string } | { ok: false; reason: 'full' } {
    const staff = this.records.filter(employee);
    if (staff.length >= EMPLOYEES) return { ok: false, reason: 'full' };
    const used = new Set(this.records.map((r) => r.look.color));
    const colors = NEW_COLORS.filter((c) => !used.has(c));
    const color = pick(this.rnd, colors.length ? colors : NEW_COLORS);
    const id = `hire-${++this.hired}`;
    const look: Look = {
      color,
      mug: color,
      antenna: this.rnd() < 0.25 ? 'sprout' : 'ball',
      headphones: this.rnd() < 0.5 ? 'band' : 'cups',
      face: pick(this.rnd, ['happy', 'smile', 'wink', 'laugh'] as const),
      glasses: this.rnd() < 0.15,
      star: false,
      bowtie: false,
    };
    this.records = [...this.records, { id, role, look, activity: 'idle' }];
    this.timers.set(id, between(this.rnd, 25, 60));
    this.changed();
    return { ok: true, id };
  }

  remove(id: string): { ok: true } | { ok: false; reason: 'permanent' | 'unknown' } {
    const record = this.records.find((r) => r.id === id);
    if (!record) return { ok: false, reason: 'unknown' };
    if (!employee(record)) return { ok: false, reason: 'permanent' };
    this.records = this.records.filter((r) => r !== record);
    this.timers.delete(id);
    this.queued.delete(id);
    this.changed();
    return { ok: true };
  }

  /** The pretended work of this office goes the same ways as real work: from the CEO to the PM, from the PM to the others. */
  private pass({ id, activity: before }: RobotRecord, next: Activity): void {
    const boss = id === 'pm' ? 'ceo' : 'pm';
    if (before === 'idle') this.onPassed({ kind: id === 'pm' ? 'message' : 'task', from: boss, to: id });
    else if (next === 'done') this.onPassed({ kind: id === 'pm' ? 'answer' : 'report', from: id, to: boss });
    else if (id === 'pm') return;
    else if (next === 'error') this.onPassed({ kind: 'failed', from: id, to: boss });
    else if (before === 'error') this.onPassed({ kind: 'return', from: boss, to: id });
  }

  /** Moves the demo on: about half the office busy, the mix changing all the time. */
  tick(dt: number): void {
    if (!this.enabled) return;
    let changed = false;
    for (const r of this.records) {
      if (r.role === 'ceo') continue;
      const left = (this.timers.get(r.id) ?? 0) - dt;
      this.timers.set(r.id, left);
      if (left > 0) continue;
      const next = this.queued.get(r.id)?.shift();
      const busy = this.records.filter((o) => employee(o) && o.activity !== 'idle').length;
      let activity: Activity;
      let time: number;
      if (next) {
        activity = next;
        time = next === 'idle' ? between(this.rnd, 30, 90) : next === 'done' ? 4 : between(this.rnd, 8, 25);
      } else if (r.activity === 'idle') {
        if (employee(r) && busy >= 4) {
          this.timers.set(r.id, between(this.rnd, 5, 20));
          continue;
        }
        const job = this.rnd() < 0.8 || !employee(r) ? USUAL[r.role] : pick(this.rnd, WORK.slice(1, 7));
        activity = 'thinking';
        time = between(this.rnd, 2, 5);
        const steps: Activity[] = [job];
        if (this.rnd() < 0.18) steps.push('waiting', job);
        if (this.rnd() < 0.12) steps.push('error', job);
        steps.push('done', 'idle');
        this.queued.set(r.id, steps);
      } else {
        activity = 'idle';
        time = busy <= 2 ? between(this.rnd, 5, 20) : between(this.rnd, 30, 90);
      }
      this.timers.set(r.id, time);
      if (activity !== r.activity) {
        this.pass(r, activity);
        this.set(r.id, activity);
        changed = true;
      }
    }
    if (changed) this.changed();
  }
}
