// Every project is a floor of the building: the first one added is floor 1. No three.js and no window here.
import { CEO, type EngineState } from '../engine-types';

export interface Floor { id: string; name: string; number: number; /** Work is under way there. */ works: boolean; /** Something there needs the CEO. */ waits: boolean }

/** From the lowest floor to the highest. */
export function floorsOf({ projects, conversations, works, approvals, questions, proposals }: Pick<EngineState, 'projects' | 'conversations' | 'works' | 'approvals' | 'questions' | 'proposals'>): Floor[] {
  const home = new Map(conversations.map((one) => [one.id, one.projectId]));
  const waiting = new Set([...approvals.filter((one) => one.status === 'pending' && one.approver === CEO), ...questions.filter((one) => one.answer === null), ...proposals.filter((one) => one.status === 'open')].map((one) => home.get(one.conversationId ?? '')));
  // everything under way, as the list of chats counts it: also work that waits for a place, or lies between two turns
  const busy = new Set(works.map((one) => one.projectId));
  return projects.map(({ id, name }, i) => ({ id, name, number: i + 1, works: busy.has(id), waits: waiting.has(id) }));
}

/** 1 up, -1 down. `old` is where one stood; when that floor is gone, those above it have moved down into its place. */
export function wayTo(old: { id: string; index: number }, to: string, projects: { id: string }[]): 1 | -1 {
  const from = projects.findIndex((one) => one.id === old.id), next = projects.findIndex((one) => one.id === to);
  return next >= (from < 0 ? old.index : from) ? 1 : -1;
}

/** Seconds of a ride, however many floors lie between. */
export const RIDE = 0.7;
/**
 * One ride: where the still picture of the old floor stands, from 0 (in front) to 1 (gone below, the ride goes up) or -1
 * (gone above). It can be turned at any moment and goes on from where it is, as fast as it was, so nothing ever jumps.
 */
export class Ride {
  place = 0;
  to: -1 | 0 | 1 = 0;
  private from = 0;
  private speed = 0;
  private start = 0;
  private age = 0;
  constructor(way: 1 | -1) { this.to = way; }

  /** Another floor was chosen on the way; 0 is back to the old one. */
  turn(to: -1 | 0 | 1): void {
    if (to === this.to) return;
    this.start = this.speed;
    this.from = this.place;
    this.to = to;
    this.age = 0;
  }

  /** True while it goes on. */
  step(seconds: number): boolean {
    this.age = Math.min(RIDE, this.age + seconds);
    const t = this.age / RIDE, rest = 1 - t;
    const pull = this.start * RIDE, way = this.to - this.from;
    this.place = Math.max(-1, Math.min(1, this.from + pull * t * rest * rest + way * t * t * (3 - 2 * t)));
    this.speed = (pull * rest * (1 - 3 * t) + way * 6 * t * rest) / RIDE;
    return this.age < RIDE;
  }
}
