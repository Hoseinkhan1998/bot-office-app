// "Bot Office Check": the build that checks install, update and remove beside the real app. It alone reads a file in its data folder
// with an address on this computer to look for updates, a scripted team, and a way in for a debugger. In every other build
// `__CHECK_KEY__` is null, so all of this is left out of the program; `npm run dist` looks whether it really is.
import { app } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

declare const __CHECK_KEY__: string | null | undefined;

interface Wishes { feed?: string; simulated?: boolean; watched?: boolean; /** Milliseconds until it looks, and between two looks. */ first?: number; every?: number; /** After looks that failed. */ again?: number[] }

export const CHECK: (Wishes & { key: string }) | null = typeof __CHECK_KEY__ === 'string' ? (() => {
  let wishes: Wishes = {};
  try { wishes = JSON.parse(readFileSync(join(app.getPath('userData'), 'check-wishes.json'), 'utf8')) as Wishes; } catch { /* an ordinary one */ }
  // Chromium chooses a free port and writes it into DevToolsActivePort in the data folder
  if (wishes.watched) app.commandLine.appendSwitch('remote-debugging-port', '0');
  return { ...wishes, key: __CHECK_KEY__ };
})() : null;
