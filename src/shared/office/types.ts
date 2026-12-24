/** The small interface the office is driven through. The real engine will replace the demo behind it. */

export const WORK = ['thinking', 'coding', 'researching', 'designing', 'data', 'writing', 'reviewing', 'waiting', 'done', 'error'] as const;
export const ACTIVITIES = ['idle', ...WORK] as const;
export type Activity = (typeof ACTIVITIES)[number];

export const ROLES = ['developer', 'researcher', 'designer', 'analyst', 'writer', 'reviewer', 'pm', 'ceo'] as const;
export type Role = (typeof ROLES)[number];

export const USUAL: Record<Role, Activity> = {
  developer: 'coding',
  researcher: 'researching',
  designer: 'designing',
  analyst: 'data',
  writer: 'writing',
  reviewer: 'reviewing',
  pm: 'writing',
  ceo: 'thinking',
};

export const FACES = ['happy', 'smile', 'wink', 'laugh'] as const;
export type FaceStyle = (typeof FACES)[number];

export interface Look {
  color: string;
  antenna: 'ball' | 'sprout';
  headphones: 'cups' | 'band';
  face: FaceStyle;
  glasses: boolean;
  star: boolean;
  bowtie: boolean;
  /** Colour of the robot's own mug; unset keeps the one already on the desk. */
  mug?: string;
}

export interface RobotRecord {
  id: string;
  role: Role;
  look: Look;
  activity: Activity;
  /** The desk it would like; any free desk otherwise. */
  desk?: string;
}

export interface OfficeSource {
  list(): readonly RobotRecord[];
  setActivity(id: string, activity: Activity): void;
  /** Refused with a reason when every desk is taken. */
  add(role: Role): { ok: true; id: string } | { ok: false; reason: 'full' };
  /** The PM and the CEO cannot be removed. */
  remove(id: string): { ok: true } | { ok: false; reason: 'permanent' | 'unknown' };
}
