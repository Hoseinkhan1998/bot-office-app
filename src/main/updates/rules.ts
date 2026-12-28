// The decisions about an update that need no app to be tested.
import type { EngineState } from '../../shared/engine-types';
import type { Run } from '../../shared/browser-types';
import type { Hold, UpdateFault } from '../../shared/update-types';
import type { Update } from './update-file.mjs';

export const RELEASES = 'https://github.com/Hoseinkhan1998/bot-office-app/releases/';

/** Why the app may not restart now; null when it may. */
export function holdOf({ works, queue, approvals, questions, proposals }: Pick<EngineState, 'works' | 'queue' | 'approvals' | 'questions' | 'proposals'>, runs: Pick<Run, 'status'>[], sample: boolean): Hold | null {
  if (works.length || queue.length) return 'work';
  if (approvals.length || questions.some((one) => one.answer === null) || proposals.some((one) => one.status === 'open')) return 'question';
  if (runs.some((one) => one.status === 'starting' || one.status === 'running' || one.status === 'stopping')) return 'project';
  return sample ? 'sample' : null;
}

/** Where the updater may send anything at all: our releases, and the store GitHub leads to for their files. `loopback` is for the check build only. */
export function mayAsk(address: string, loopback: boolean): boolean {
  let url: URL;
  try { url = new URL(address); } catch { return false; }
  if (url.username || url.password) return false;
  if (loopback && url.protocol === 'http:' && url.hostname === '127.0.0.1') return true;
  if (url.protocol !== 'https:' || url.port) return false;
  return url.hostname === 'github.com' ? url.href.startsWith(RELEASES) : url.hostname.endsWith('.githubusercontent.com');
}

const SENT = ['accept', 'accept-encoding', 'cache-control', 'range', 'user-agent'];
/** Only what a download needs. The library would also send an id of this installation. */
export const headersToSend = (headers: Record<string, string>): Record<string, string> => ({
  ...Object.fromEntries(Object.entries(headers).filter(([name]) => SENT.includes(name.toLowerCase()) && name.toLowerCase() !== 'user-agent')), 'User-Agent': 'Bot-Office',
});

interface Listed { version?: unknown; path?: unknown; sha512?: unknown; packages?: unknown; files?: { url?: unknown; sha512?: unknown; size?: unknown; isAdminRightsRequired?: unknown }[] }
/** latest.yml, which the library follows, must say exactly what we signed. */
export function sameFile(listed: unknown, update: Update): boolean {
  const { version, path, sha512, packages, files } = (listed ?? {}) as Listed;
  const [file] = Array.isArray(files) ? files : [];
  return version === update.version && Array.isArray(files) && files.length === 1 && file?.url === update.file && file.sha512 === update.sha512 && file.size === update.size && !file.isAdminRightsRequired
    && packages == null && (path === undefined || path === update.file) && (sha512 === undefined || sha512 === update.sha512);
}

export class Refused extends Error {}

/** One plain reason for whatever went wrong. */
export function faultOf(error: unknown, loading: boolean): UpdateFault {
  if (error instanceof Refused) return 'refused';
  const { code = '', message = '', name = '' } = (error ?? {}) as { code?: string; message?: string; name?: string };
  const said = `${code} ${message}`;
  if (/ERR_CHECKSUM_MISMATCH/.test(said)) return 'refused';
  if (/ENOSPC|ERR_FILE_NO_SPACE/.test(said)) return 'space';
  if (/HttpError|HTTP \d|ERR_UPDATER/.test(`${name} ${said}`)) return 'server';
  if (loading) return 'stopped';
  return /net::|TimeoutError|ECONN|ENOTFOUND|fetch failed/.test(`${name} ${said}`) ? 'offline' : 'server';
}
