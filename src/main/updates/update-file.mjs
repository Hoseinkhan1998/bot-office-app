// update.json: what a new version is, signed by us. The app and the release scripts read it with the same few lines.
// The signature covers the exact text in "update", so nothing depends on how somebody writes JSON.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { createReadStream } from 'node:fs';

/** A finished version, or one for tries such as 1.2.0-beta.1. */
const VERSION = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})(?:-beta\.(\d{1,5}))?$/;
const FILE = /^Bot-Office(?:-Check)?-Setup-[\w.-]+\.exe$/;
const parts = (version) => { const found = VERSION.exec(version); if (!found) throw new Error(`${version} is no version.`); return found.slice(1).map((one) => (one === undefined ? Infinity : Number(one))); };

/** Whether `one` is later than `other`. A beta comes before its finished version. */
export function isLater(one, other) {
  const a = parts(one), b = parts(other), at = a.findIndex((value, i) => value !== b[i]);
  return at >= 0 && a[at] > b[at];
}

const words = (list) => Array.isArray(list) && list.length > 0 && list.length <= 12 && list.every((one) => typeof one === 'string' && one.length > 0 && one.length <= 300 && !/[\r\n]/.test(one));

/** Throws unless every value is what it should be. */
export function checked(update) {
  const { version, file, size, sha512, date, news } = update ?? {};
  const good = typeof version === 'string' && VERSION.test(version) && typeof file === 'string' && FILE.test(file) && file.endsWith(`-${version}.exe`)
    && Number.isSafeInteger(size) && size > 0 && typeof sha512 === 'string' && /^[A-Za-z0-9+/]{86}==$/.test(sha512)
    && typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) && words(news?.en) && (news.fa === undefined || words(news.fa));
  if (!good) throw new Error('The description of the update is not complete.');
  return { version, file, size, sha512, date, news: { en: news.en, ...(news.fa && { fa: news.fa }) } };
}

export function signed(update, privateKey) {
  const text = JSON.stringify(checked(update));
  return `${JSON.stringify({ update: text, signature: sign(null, Buffer.from(text), createPrivateKey(privateKey)).toString('base64') }, null, 2)}\n`;
}

/** Reads update.json. Throws unless one of the keys signed it. */
export function opened(json, keys) {
  const { update, signature } = JSON.parse(json);
  if (typeof update !== 'string' || typeof signature !== 'string') throw new Error('This is no signed update.');
  const good = keys.some((key) => verify(null, Buffer.from(update), createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }), Buffer.from(signature, 'base64')));
  if (!good) throw new Error('The update is not signed with our key.');
  return checked(JSON.parse(update));
}

export const publicOf = (privateKey) => createPublicKey(createPrivateKey(privateKey)).export({ format: 'der', type: 'spki' }).toString('base64');

/** SHA-512 and size of a file, read from the disk now. */
export async function measured(path) {
  const hash = createHash('sha512');
  let size = 0;
  for await (const part of createReadStream(path)) { hash.update(part); size += part.length; }
  return { sha512: hash.digest('base64'), size };
}
