// What a tool said, fit to be shown and copied: no address, link, code, token or name of the user in it.
import { homedir, userInfo } from 'node:os';

export type FaultKind = 'network' | 'proxy' | 'certificate' | 'time' | 'rights' | 'inuse' | 'space' | 'other';

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Paths keep their shape and lose the name of the user. */
export function withoutName(text: string, home = homedir(), user = userInfo().username): string {
  const inPath = new RegExp(escape(home).replace(/\\\\|\//g, '[\\\\/]+'), 'gi');
  const short = text.replace(inPath, '%USERPROFILE%').replace(/\b([a-z]:[\\/]+Users[\\/]+)[^\\/\s"'<>|]+/gi, '%USERPROFILE%');
  // a name of two letters would only take pieces out of other words
  return user.length > 2 ? short.replace(new RegExp(`(?<![\\p{L}\\d])${escape(user)}(?![\\p{L}\\d])`, 'giu'), '%USERNAME%') : short;
}

/** The last lines of a tool, short. Whatever could belong to an account is taken out, rather too much than too little. */
export function cleaned(out: string, most = 300): string {
  const text = withoutName(out
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|\u001b\[[0-9;?]*[ -/]*[@-~]|[\u0000-\u0008\u000b-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, (sign) => (sign === '\r' ? '\n' : ''))
    .replace(/\b[a-z][a-z\d+.-]*:\/\/[^\s"'<>]+/gi, '…')
    .replace(/[^\s"'<>:=(]+@[^\s"'<>)]+/g, '…')
    .replace(/\b(bearer|token|code|secret|password|key|state|verifier|challenge)(["']?\s*[:=]\s*["']?)[^\s"',;]+/gi, '$1$2…'))
    // codes for another device, and anything long made of letters and digits
    .replace(/\b[A-Z\d]{4,}-[A-Z\d]{4,}\b/g, '…')
    .replace(/[\w+/=~.-]{16,}/g, (word) => (/\d/.test(word) && /[a-z]/i.test(word) && !/^[\d.]+$/.test(word) ? '…' : word));
  const lines = text.split('\n').map((line) => line.trim()).filter((line) => line && !/^…$/.test(line) && !/paste (?:the |your )?(?:authorization )?code|^(?:if|or)[ ,].*(?:browser|paste|visit)/i.test(line));
  const last = [...new Set(lines)].slice(-4).join('\n');
  return last.length > most ? `${last.slice(0, most - 1)}…` : last;
}

/** Why an updater could not put the new program in its place, or not even get it. */
export function updateFaultIn(text: string): FaultKind | null {
  if (/no space left|not enough (?:disk )?space|disk (?:is )?full|ENOSPC/i.test(text)) return 'space';
  if (/used by another process|sharing violation|EBUSY|ETXTBSY|(?:file|program|executable|resource) (?:is )?(?:busy|in use)/i.test(text)) return 'inuse';
  if (/EACCES|EPERM|access is denied|permission denied|(?:as|an) administrator|elevat(?:ed|ion)|read-only file/i.test(text)) return 'rights';
  return faultIn(text);
}
/** Why something could not be reached, or null when the words speak of something else. */
export function faultIn(text: string): FaultKind | null {
  if (/certificate|x509|self.signed|unable to (?:verify|get local issuer)|CERT_|SSL|tls: /i.test(text)) return 'certificate';
  if (/proxyconnect|proxy (?:authentication|connect|error)|\b407\b|tunnel(?:ing)? (?:socket|failed)|(?:tcp|to) (?:127\.0\.0\.1|\[::1\]):\d+(?:->[\d.:]+)?: |ECONNREFUSED (?:127\.0\.0\.1|::1)/i.test(text)) return 'proxy';
  if (/time[d ]?.?out|deadline exceeded|ETIMEDOUT|did not answer/i.test(text)) return 'time';
  if (/network|ENOTFOUND|ECONN|EAI_AGAIN|\bdns\b|unreachable|no such host|dial tcp|wsarecv|wsasend|connectex|error sending request|socket hang up|fetch failed|offline|connection (?:refused|reset|closed)|stream disconnected|\bEOF\b/i.test(text)) return 'network';
  return null;
}
