// The way to the internet for the tools. A browser uses the proxy that is set in Windows, and the tools mostly listen only to
// variables; so each start of a tool gets the variables that say the same. Nothing of Windows is changed.
import type { Tool } from './adapters/find';

/** Which service each tool has to reach first. */
export const SERVICES: Record<Tool, string> = { codex: 'https://chatgpt.com/', antigravity: 'https://oauth2.googleapis.com/', claude: 'https://api.anthropic.com/' };
/** Tools that were seen to take a SOCKS proxy from the variables. */
const SOCKS = new Set<Tool>(['antigravity']);
/** What never leaves this computer: the tools of the office and the running project. */
const HERE = ['localhost', '127.0.0.1', '::1'];

/** `windows`: from the settings of Windows. `field`: written into the app by the user. `own`: the user set a variable. `unfit`: Windows names one the tool cannot use. */
export type Through = 'windows' | 'field' | 'own' | 'unfit' | null;
export interface Way { env: Record<string, string>; through: Through; proxy: string | null }

/** Asks what Windows would do for an address, in the words of Chromium: `PROXY host:port; DIRECT`. */
type Ask = (url: string) => Promise<string>;
let ask: Ask | null = null;
export function askWindows(next: Ask | null): void { ask = next; }

/** What the user wrote into the app; it wins over everything. */
let field: string | null = null;
export function useProxy(address: string | null): void { field = address; }
/** `host:port` or a whole address, without a name or a password. Null when it is neither. */
export function proxyOf(words: string): string | null {
  const said = words.trim();
  if (!/^(?:(?:https?|socks5h?):\/\/)?(?:[\w.-]+|\[[\da-f:]+\]):\d{1,5}\/?$/i.test(said)) return null;
  try { const { protocol, host, port } = new URL(/:\/\//.test(said) ? said : `http://${said}`); return port || /^https?:$/.test(protocol) ? `${protocol}//${host}` : null; } catch { return null; }
}

const read = (env: NodeJS.ProcessEnv, name: string): string => Object.entries(env).find(([key, value]) => key.toUpperCase() === name && value)?.[1] ?? '';

export function wayFrom(tool: Tool, said: string, env: NodeJS.ProcessEnv, written: string | null = null): Way {
  const own = read(env, 'HTTPS_PROXY') || read(env, 'HTTP_PROXY') || read(env, 'ALL_PROXY');
  const past = [...new Set([...read(env, 'NO_PROXY').split(','), ...HERE].map((one) => one.trim()).filter(Boolean))].join(',');
  if (written) return /^socks/i.test(written) && !SOCKS.has(tool) ? { env: {}, through: 'unfit', proxy: written } : { env: { HTTPS_PROXY: written, HTTP_PROXY: written, NO_PROXY: past }, through: 'field', proxy: written };
  if (own) return { env: { NO_PROXY: past }, through: 'own', proxy: own };
  const [, kind, place] = /^\s*(PROXY|HTTPS|SOCKS5?|SOCKS4)\s+([^\s;]+)/i.exec(said) ?? [];
  if (!kind || !place) return { env: {}, through: null, proxy: null };
  const socks = /^SOCKS/i.test(kind);
  const proxy = `${socks ? 'socks5' : /^HTTPS$/i.test(kind) ? 'https' : 'http'}://${place}`;
  if (socks && (!SOCKS.has(tool) || /^SOCKS4$/i.test(kind))) return { env: {}, through: 'unfit', proxy };
  return { env: { HTTPS_PROXY: proxy, HTTP_PROXY: proxy, NO_PROXY: past }, through: 'windows', proxy };
}

/** Asked anew for each start, because a VPN may be switched on at any time. */
export async function wayFor(tool: Tool): Promise<Way> {
  const said = ask ? await Promise.race([ask(SERVICES[tool]).catch(() => ''), new Promise<string>((done) => setTimeout(() => done(''), 5000))]) : '';
  return wayFrom(tool, said, process.env, field);
}
