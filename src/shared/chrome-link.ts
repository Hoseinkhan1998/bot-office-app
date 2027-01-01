// What the app and its extension for Chrome say to each other, and how each knows that the other is the real one. Both sides
// use this file, so it needs nothing but what a browser and Node both have.

/** The number of the language between the two. An extension with another one is asked to load itself again. */
export const TALK = 1;
/** The extension looks for the app at these ports. One is enough; the others are for a computer where it is taken. */
export const PORTS = [47631, 47632, 47633];
export const PATH = '/bot-office';
/** It follows from the `key` in the manifest, whose private half was never kept. */
export const EXTENSION_ID = 'hdcniahacdbhjpijmkemibgmipcbianc';
export const ORIGIN = `chrome-extension://${EXTENSION_ID}`;
/** One message. A picture of a page is the largest thing that comes. */
export const MOST_BYTES = 24 * 1024 * 1024;
/** Before both have proved who they are, nothing long is said. */
export const MOST_BEFORE = 4096;
/** The clocks are those of one computer. */
export const FRESH = 60_000;

/** Orders of the DevTools protocol a hold uses. The extension passes on these and nothing else. */
export const ORDERS = [
  'Page.enable', 'DOM.enable', 'Overlay.enable', 'Emulation.setFocusEmulationEnabled', 'Page.addScriptToEvaluateOnNewDocument', 'Page.removeScriptToEvaluateOnNewDocument', 'Page.setInterceptFileChooserDialog',
  'Page.getFrameTree', 'Page.createIsolatedWorld', 'Runtime.evaluate', 'Page.handleJavaScriptDialog', 'Emulation.setDeviceMetricsOverride', 'Emulation.clearDeviceMetricsOverride', 'DOM.getFrameOwner', 'DOM.getContentQuads',
  'Page.startScreencast', 'Page.stopScreencast', 'Page.captureScreenshot', 'Input.dispatchMouseEvent', 'Input.dispatchKeyEvent', 'Input.insertText', 'Overlay.highlightRect', 'Overlay.hideHighlight',
] as const;
/** What the app may ask of the extension. `n` is the number of the question; each is done once or not at all. */
export type Ask = { n: number; tab: string } & (
  | { do: 'new'; group: string; colour: string } | { do: 'take'; group: string; colour: string }
  | { do: 'go'; url: string } | { do: 'back' } | { do: 'end'; keep: boolean } | { do: 'turn'; user: boolean } | { do: 'kill' } | { do: 'front' } | /** To the front of its window, when that disturbs nobody. */ { do: 'come' } | { do: 'mute'; on: boolean }
  | { do: 'order'; method: string; params: object });
export type FromApp = Ask | { may: string; yes: boolean } | { tell: 'people'; language: string; people: { tab: string; name: string; state: string; doing: string }[] } | { tell: 'reload' } | { tell: 'bye' } | { tell: 'alive' };
/** What the extension says by itself. */
export type FromChrome =
  | { n: number; fine?: unknown; no?: string }
  | { may: string; tab: string; url: string; main: boolean; frame: boolean; method: string }
  | { tab: string; news: 'page'; url: string; title: string; loading: boolean; shown: boolean; /** Its window is minimised. Older extensions do not say so. */ low?: boolean; fault: string }
  | { tab: string; news: 'moved' } | { tab: string; news: 'answered'; status: number } | { tab: string; news: 'popup'; url: string } | { tab: string; news: 'refused'; what: string }
  | { tab: string; news: 'touched'; x?: number; y?: number; key?: string } | { tab: string; news: 'heard'; method: string; params: unknown } | { tab: string; news: 'gone' }
  | { offer: string; url: string; title: string } | { stop: true } | { hold: 'pause' | 'give' | 'take'; tab: string } | { tell: 'alive' } | { tell: 'bye' };

// ------------------------------------------------------------- who is who

const text = new TextEncoder();
export const toText = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
export const toBytes = (value: unknown, most = 200): Uint8Array<ArrayBuffer> => {
  if (typeof value !== 'string' || value.length > most) throw new Error('no bytes');
  return Uint8Array.from(atob(value), (one) => one.charCodeAt(0));
};
export const fresh = (): string => toText(crypto.getRandomValues(new Uint8Array(32)));
const join = (parts: string[]): Uint8Array<ArrayBuffer> => text.encode(JSON.stringify(parts)) as Uint8Array<ArrayBuffer>;

/** Shows that somebody has the secret, for exactly these words. */
export async function proof(secret: string, ...parts: string[]): Promise<string> {
  const key = await crypto.subtle.importKey('raw', toBytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toText(new Uint8Array(await crypto.subtle.sign('HMAC', key, join(parts))));
}
/** Takes the same time whether the first or the last letter is wrong. */
export function equal(a: unknown, b: string): boolean {
  if (typeof a !== 'string' || a.length !== b.length) return false;
  let other = 0;
  for (let i = 0; i < b.length; i++) other |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return other === 0;
}

export interface Half { keys: CryptoKeyPair; open: string; salt: string }
export async function half(): Promise<Half> {
  const keys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']) as CryptoKeyPair;
  return { keys, open: toText(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))), salt: fresh() };
}
/** Given before the other side shows its half, so that nobody can choose a half to get a wanted number. */
export const promise = async (open: string, salt: string): Promise<string> => toText(new Uint8Array(await crypto.subtle.digest('SHA-256', join(['promise', open, salt]))));
/** The secret both have afterwards, and the short number a person compares. */
export async function meet(mine: Half, theirs: { open: string; salt: string }, app: boolean): Promise<{ secret: string; number: string }> {
  const other = await crypto.subtle.importKey('raw', toBytes(theirs.open), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: other }, mine.keys.privateKey, 256);
  const [a, c] = app ? [mine, theirs] : [theirs, mine];
  const all = join([a.open, c.open, a.salt, c.salt]);
  const key = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const secret = toText(new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: all, info: text.encode('bot-office chrome') }, key, 256)));
  const seen = new Uint8Array(await crypto.subtle.digest('SHA-256', all));
  return { secret, number: String(new DataView(seen.buffer).getUint32(0) % 1_000_000).padStart(6, '0') };
}
