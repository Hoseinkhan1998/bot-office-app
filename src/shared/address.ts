/** Names that always mean this computer. */
export const isLocal = (host: string): boolean => /^(localhost|127(\.\d{1,3}){3}|\[::1\]|.+\.localhost)$/i.test(host);

/** A number that leads to this computer or into the network around it, and never to the public web. */
export function isNear(address: string): boolean {
  const bare = address.replace(/^\[|\]$/g, '').replace(/%.*$/, '').toLowerCase();
  const four = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(bare);
  if (four) {
    const [a, b] = [Number(four[1]), Number(four[2])];
    return [0, 10, 127].includes(a) || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168);
  }
  if (!bare.includes(':')) return false;
  // the older kind of number inside the newer one: written plainly, or as its last two groups
  const inner = /^(?:::ffff:|::ffff:0:|64:ff9b::|::)(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/.exec(bare);
  if (inner) {
    const [high, low] = [parseInt(inner[2] ?? '0', 16), parseInt(inner[3] ?? '0', 16)];
    return isNear(inner[1] ?? `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
  }
  return /^(::1?$|f[cd]|fe[89a-f]|ff)/.test(bare);
}

/** Endings of files that are also endings of web addresses, or could be. */
const FILES = /\.(?:html?|md|m?[jt]sx?|cjs|css|json|py|rs|sh|txt|ya?ml|toml|lock|zip|mov|pl|cc|vue|java|php|rb|go|cs|cpp|h|svg|png|jpe?g|gif|pdf|csv|xml|ini|env|log|sql|exe|dll)$/i;
/** The site a link's own words name, when the link leads to another one; null when nothing is wrong. */
export function otherSite(words: string, target: string): string | null {
  const said = /(https?:\/\/)?(?:[^\s/@]+@)?((?:[\p{L}\p{N}_-]+\.)+[\p{L}\p{N}-]{2,}|localhost)(?=$|[\s/:?#,;!)\]}'"»”.])/iu.exec(words.trim());
  if (!said || (!said[1] && !/^www\./i.test(said[2]!) && (FILES.test(said[2]!) || /^[\d.]+$/.test(said[2]!) && !/^\d+(\.\d+){3}$/.test(said[2]!)))) return null;
  const site = (host: string): string => new URL(`http://${host}`).hostname.replace(/^www\./, '').replace(/\.$/, '');
  try {
    const [named, real] = [site(said[2]!), site(new URL(target).hostname)];
    return real === named || real.endsWith(`.${named}`) ? null : named;
  } catch { return null; }
}

/** What the address bar opens, or null for something that is no web address. Never anything but http and https. */
export function addressOf(typed: string): string | null {
  const text = typed.trim().replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660));
  if (!text || /[\s\u0000-\u001f\\]/.test(text)) return null;
  const port = /^:?(\d{2,5})((?:[/?#].*)?)$/.exec(text);
  if (port) return Number(port[1]) <= 65535 ? tidy(`http://localhost:${port[1]}${port[2]}`) : null;
  if (/^https?:\/\//i.test(text)) return tidy(text);
  // "localhost:3000" has a colon too, but behind it only a number
  if (/^[a-z][a-z0-9+.-]*:(?!\d{1,5}(?:[/?#]|$))/i.test(text) || text.startsWith('/')) return null;
  const host = /^(\[[^\]]+\]|[^/?#:]+)/.exec(text)?.[1] ?? '';
  if (isLocal(host) || /^\d+(\.\d+){3}$/.test(host)) return tidy(`http://${text}`);
  return host.includes('.') ? tidy(`https://${text}`) : null;
}

function tidy(address: string): string | null {
  try {
    const url = new URL(address);
    // a name before the host only makes an address look like another one
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

/** The first address on this computer that a starting server names in its output. */
export function serverAddress(output: string): string | null {
  const named = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(?::\d{2,5})?(?![\w:-]|\.\w)(?:\/[\w./-]*)?/i.exec(output);
  if (named) return addressOf(named[0].replace(/0\.0\.0\.0|\[::\]/, 'localhost'));
  const port = /\b(?:port|listening|running|started|serving|on)\b[^\d\n]{0,20}\b(\d{4,5})\b(?![.\d])/i.exec(output);
  return port ? addressOf(port[1]!) : null;
}
