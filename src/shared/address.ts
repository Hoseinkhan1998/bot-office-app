/** Names that always mean this computer. */
export const isLocal = (host: string): boolean => /^(localhost|127(\.\d{1,3}){3}|\[::1\]|.+\.localhost)$/i.test(host);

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
