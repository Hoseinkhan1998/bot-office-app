// Runs the official sign-in of a tool and says at every moment how it stands. What is typed there is never seen here.
import type { Program, Status } from './adapters/program';
import { runHidden, runInWindow, type Running } from './process';
import { cleaned, faultIn, type FaultKind } from './words';

export type Step = 'opening' | 'waiting' | 'window' | 'checking' | 'failed' | 'late' | 'cancelled' | 'done';
export interface Outcome { step: Extract<Step, 'done' | 'failed' | 'late' | 'cancelled'>; words: string; fault: FaultKind | null; /** Of the sign-in itself. */ code: number | null }
export interface Watch {
  /** In a window of the tool's own, where codes can be typed. */
  own: boolean;
  signal: AbortSignal;
  step(step: Step): void;
}

/** So long a hidden sign-in waits for the user in the browser. */
let patience = 10 * 60_000;
/** For checks. */
export function waitOnly(ms: number): void { patience = ms; }
/** A tool may write the sign-in down a moment after it ended. */
const PAUSES = [0, 700, 1500, 2500];

/** Waits for a program, or ends it when the user or the clock says so. */
export async function until(running: Running, signal: AbortSignal, ms: number | null): Promise<'ended' | 'cancelled' | 'late'> {
  let timer: NodeJS.Timeout | undefined;
  let heard = (): void => {};
  const cancelled = new Promise<'cancelled'>((done) => { heard = () => done('cancelled'); if (signal.aborted) heard(); else signal.addEventListener('abort', heard); });
  const late = new Promise<'late'>((done) => { if (ms !== null) timer = setTimeout(() => done('late'), ms); });
  const how = await Promise.race([running.ended.then(() => 'ended' as const), cancelled, late]);
  clearTimeout(timer);
  signal.removeEventListener('abort', heard);
  if (how !== 'ended') await running.end();
  return how;
}

export async function signIn(program: Program, title: string, args: string[] | null, status: () => Promise<Status>, watch: Watch): Promise<Outcome> {
  // one without a sign-in of its own asks by itself in its window
  const own = watch.own || !args;
  const line = await program.line(args ?? []);
  const over = (step: Outcome['step'], words = '', fault: FaultKind | null = null): Outcome => ({ step, words, fault, code });
  let said = '';
  let code: number | null = null;
  if (watch.signal.aborted) return over('cancelled');
  watch.step(own ? 'window' : 'opening');
  const running = own ? runInWindow(title, line.exe, line.args, line.env) : runHidden(line.exe, line.args, line.env, (text) => { said = (said + text).slice(-20_000); if (/browser|https?:/i.test(said)) waiting(); });
  let waits = own;
  const waiting = (): void => { if (!waits) { waits = true; watch.step('waiting'); } };
  // not every tool says that it opened the browser
  const timer = setTimeout(waiting, 3000);
  void running.ended.then((one) => { code = one; });
  let inside = false;
  // it stays open after the sign-in, so it is asked now and then
  const seen = args ? null : (async () => { while (code === null && !watch.signal.aborted) { await new Promise((done) => setTimeout(done, 5000)); if (code === null && !watch.signal.aborted && (await status()).state === 'in') { inside = true; return; } } })();
  const how = await until(seen ? { ...running, ended: Promise.race([running.ended, seen.then(() => (inside ? 0 : running.ended))]) } : running, watch.signal, own ? null : patience);
  if (inside) return over('done');
  clearTimeout(timer);
  waits = true;
  if (how !== 'ended') return over(how);
  watch.step('checking');
  let last: Status = { state: 'unknown', fault: null, words: '' };
  for (const pause of PAUSES) {
    await new Promise((done) => setTimeout(done, pause));
    if (watch.signal.aborted) return over('cancelled');
    last = await status();
    if (last.state === 'in') return over('done');
    // it said itself that it failed, so nothing will come later
    if (!own && code !== 0) break;
  }
  const words = cleaned(said);
  return over('failed', last.state === 'unknown' ? last.words : code !== 0 ? words : '', last.state === 'unknown' ? last.fault : code !== 0 ? faultIn(said) : null);
}
