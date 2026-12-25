// The one place where checks may install, start and let real agents work: a folder beside the project, or BOT_OFFICE_PLAYGROUND.
// Nothing else is accepted, so a wrong argument never reaches a real project.
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PLAYGROUND = resolve(process.env.BOT_OFFICE_PLAYGROUND || resolve(project, '..', `${basename(project)}-playground`));

/** A folder in the playground. A bare name is taken as one there. */
export function playground(folder) {
  if (!folder) throw new Error(`Name a folder in ${PLAYGROUND}.`);
  const full = resolve(PLAYGROUND, folder), inside = relative(PLAYGROUND, full);
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) throw new Error(`Only below ${PLAYGROUND}, not ${full}.`);
  return full;
}
