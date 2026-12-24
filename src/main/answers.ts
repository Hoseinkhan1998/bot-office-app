import { ipcMain } from 'electron';
import { pack } from '../shared/problem';

/** Answers the named calls of our own page, and only of it, after looking at every value. Calls that come early wait for the start. */
export function answer<M extends string>(
  methods: readonly M[],
  channel: (method: M) => string,
  problemOf: (method: M, args: unknown[]) => string | null,
  trusted: (url: string) => boolean,
  answers: Promise<Record<M, (...args: never[]) => unknown>>,
): void {
  // who waits for it hears of a failed start
  answers.catch(() => {});
  for (const method of methods) {
    ipcMain.handle(channel(method), async (event, ...args: unknown[]) => {
      if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || !trusted(event.senderFrame.url)) throw new Error('This page may not use the office.');
      const problem = problemOf(method, args);
      if (problem) throw new Error(problem);
      try {
        return await (await answers)[method](...(args as never[]));
      } catch (error) {
        throw new Error(pack(error));
      }
    });
  }
}
