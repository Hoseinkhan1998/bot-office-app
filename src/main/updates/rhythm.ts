// When the app looks for a newer version by itself, and when the bar about one is shown. Only the clock on the wall counts, because
// time in which the computer sleeps is time too.
const MINUTE = 60_000;

export interface Beat {
  /** After the start, so that the start itself is not slower for it. */
  first: number;
  every: number;
  /** After looks that failed, one after another; then as usual. */
  again: number[];
  /** Never twice in less than this. */
  least: number;
}
export const BEAT: Beat = { first: 5000, every: 30 * MINUTE, again: [1, 2, 5, 10].map((one) => one * MINUTE), least: MINUTE };

export class Rhythm {
  private next: number;
  private last = -Infinity;
  private failed = 0;

  constructor(now: number, private readonly beat: Beat = BEAT) { this.next = now + beat.first; }

  due(now: number): boolean {
    // the clock was set back
    if (this.last > now) { this.last = -Infinity; this.next = now; }
    return now >= this.next && now - this.last >= this.beat.least;
  }
  /** Also for a look the user asked for. */
  began(now: number): void { this.last = now; this.next = now + this.beat.every; }
  ended(now: number, good: boolean): void {
    this.next = now + (good ? this.beat.every : this.beat.again[this.failed] ?? this.beat.every);
    this.failed = good ? 0 : this.failed + 1;
  }
  /** The network needs a moment after sleep; when it is not there yet, the looks after a failed one begin anew. */
  woke(now: number): void { this.failed = 0; this.next = Math.min(this.next, now + this.beat.first); }
  /** The window came to the front. At the start it does so too, and then the first look is near anyway. */
  front(now: number): void { if (this.last > 0 && now - this.last > this.beat.every) this.next = Math.min(this.next, now); }
}

/** A day of work begins at five: whoever says "later" shortly before midnight is not asked again shortly after. */
const dayOf = (now: number): string => new Date(now - 5 * 60 * MINUTE).toDateString();

/** "Later": the bar becomes a small sign until the next day, the next start or a still newer version. It is not written down. */
export class Later {
  private said: { version: string; day: string } | null = null;
  say(version: string, now: number): void { this.said = { version, day: dayOf(now) }; }
  holds(version: string | undefined, now: number): boolean { return this.said !== null && this.said.version === version && this.said.day === dayOf(now); }
  forget(): void { this.said = null; }
}
