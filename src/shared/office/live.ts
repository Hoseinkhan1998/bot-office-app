// The office as it really is: robots follow the people and events of the engine.
import type { EngineState } from '../engine-types';
import { founders } from './demo';
import type { OfficeSource, RobotRecord } from './types';

/** How long a robot shows how its work ended before it goes back to its own life. */
const SHOWN: Partial<Record<RobotRecord['activity'], number>> = { done: 6_000, error: 120_000 };

export class LiveSource implements OfficeSource {
  private records: RobotRecord[] = [];
  private readonly ends = new Map<string, { activity: string; at: number }>();
  private projectId = '';
  private readonly ceo = founders().find((one) => one.id === 'ceo')!;

  constructor(private readonly now: () => number = Date.now) {
    this.records = [this.ceo];
  }

  /** The people of one project are seen; how long ago an end was is known of all. */
  follow(state: EngineState, projectId: string): void {
    for (const team of Object.values(state.teams)) for (const one of team.employees) {
      const key = `${one.projectId} ${one.id}`;
      if (this.ends.get(key)?.activity !== one.activity) this.ends.set(key, { activity: one.activity, at: this.now() });
    }
    this.projectId = projectId;
    const old = new Map(this.records.map((record) => [record.id, record]));
    this.records = [
      this.ceo,
      ...(state.teams[projectId]?.employees ?? []).map((employee): RobotRecord => {
        const before = old.get(employee.id);
        // the same object as long as nothing changed, so that the robot is not built again
        const look = before && JSON.stringify(before.look) === JSON.stringify(employee.look) ? before.look : employee.look;
        return { id: employee.id, role: employee.role, look, activity: this.fresh(employee.id, employee.activity) ? employee.activity : 'idle', ...(employee.desk && { desk: employee.desk }), ...(employee.id === 'pm' && { desk: 'pm' }) };
      }),
    ];
  }

  list(): readonly RobotRecord[] {
    return this.records;
  }

  private fresh(id: string, activity: RobotRecord['activity']): boolean {
    const time = SHOWN[activity];
    return !time || this.now() - (this.ends.get(`${this.projectId} ${id}`)?.at ?? 0) <= time;
  }

  /** Lets an ending fade after a while. Nothing else is ever made up here. */
  tick(_seconds?: number): void {
    for (const record of this.records) {
      if (!this.fresh(record.id, record.activity)) record.activity = 'idle';
    }
  }

  // people are hired, set to work and removed through the engine only
  setActivity(): void {}
  add(): { ok: false; reason: 'full' } { return { ok: false, reason: 'full' }; }
  remove(): { ok: false; reason: 'permanent' } { return { ok: false, reason: 'permanent' }; }
}
