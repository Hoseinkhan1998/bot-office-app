// Makes the pair of keys that new versions are signed with. The private one is written into a folder outside of every repository that
// only this Windows user can read, and is never shown. The public one is printed; it belongs into src/main/updates/update-keys.mjs.
// Usage: node scripts/update-key.mjs      BOT_OFFICE_RELEASE_FOLDER names another folder.
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { publicOf } from '../src/main/updates/update-file.mjs';

export const KEY_FOLDER = resolve(process.env.BOT_OFFICE_RELEASE_FOLDER || join(homedir(), '.bot-office-release'));
export const KEY_FILE = join(KEY_FOLDER, 'update-key.pem');

function make() {
  for (let folder = KEY_FOLDER; ; folder = dirname(folder)) {
    if (existsSync(join(folder, '.git'))) throw new Error(`${KEY_FOLDER} lies in the repository ${folder}. A private key must never be in one.`);
    if (folder === dirname(folder)) break;
  }
  if (existsSync(KEY_FILE)) throw new Error(`${KEY_FILE} exists already. It is never overwritten: without it no installed app takes a new version any more.`);
  mkdirSync(KEY_FOLDER, { recursive: true });
  if (process.platform === 'win32') {
    // nothing is inherited, and only this user is let in; done before there is a key in it
    const { username } = userInfo();
    execFileSync('icacls', [KEY_FOLDER, '/inheritance:r', '/grant:r', `${process.env.USERDOMAIN ? `${process.env.USERDOMAIN}\\` : ''}${username}:(OI)(CI)F`], { stdio: 'ignore', windowsHide: true });
  }
  const pem = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
  writeFileSync(KEY_FILE, pem, { flag: 'wx', mode: 0o600 });
  console.log(`The private key is in ${KEY_FILE}\nKeep a copy of it in a safe place, such as a password manager. Whoever has it can sign versions of the app; if it is lost, everybody must install by hand once.\n\nThe line for src/main/updates/update-keys.mjs:\n  '${publicOf(pem)}',`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try { make(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
