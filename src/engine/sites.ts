// What counts as one site. The list of public suffixes comes along with `tldts`, so "a.github.io" and "b.github.io" are two sites.
import { getDomain } from 'tldts';
import { isLocal, isNear } from '../shared/address';

/** The name permissions are given for. Addresses of this computer keep their port: each program there is another one. */
export function siteOf(url: string): string {
  try {
    const { hostname, host, protocol } = new URL(url);
    if (!/^(https?|wss?):$/.test(protocol)) return '';
    const bare = hostname.replace(/\.$/, '').toLowerCase();
    if (isLocal(bare) || isNear(bare)) return host.toLowerCase();
    return getDomain(bare, { allowPrivateDomains: true }) ?? bare;
  } catch { return ''; }
}
