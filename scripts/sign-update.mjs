// Signs the installer of a new version and writes docs/releases/<version>.update.json. Load the installer from the pre-release, try it, and
// sign exactly that file. What is new comes from docs/releases/<version>.news.json: { "en": ["..."], "fa": ["..."] }, plain lines.
// Usage: node scripts/sign-update.mjs <version> <installer> [other target]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { measured, opened, publicOf, signed } from '../src/main/updates/update-file.mjs';
import { UPDATE_KEYS } from '../src/main/updates/update-keys.mjs';
import { KEY_FILE } from './update-key.mjs';

const [version, installer, other] = process.argv.slice(2);
try {
  if (!installer) throw new Error('Usage: node scripts/sign-update.mjs <version> <installer>');
  if (!existsSync(KEY_FILE)) throw new Error(`There is no key in ${KEY_FILE}. node scripts/update-key.mjs makes one.`);
  const key = readFileSync(KEY_FILE, 'utf8'), mine = publicOf(key);
  // a check build knows only its own key, and never one of ours
  const known = process.env.BOT_OFFICE_CHECK_KEY ? [process.env.BOT_OFFICE_CHECK_KEY] : UPDATE_KEYS;
  if (!known.includes(mine)) throw new Error('No app would take this: the public half of this key is not in src/main/updates/update-keys.mjs.');
  const news = JSON.parse(readFileSync(process.env.BOT_OFFICE_CHECK_KEY && process.env.BOT_OFFICE_CHECK_NEWS || `docs/releases/${version}.news.json`, 'utf8'));
  const target = resolve(other ?? join('docs/releases', `${version}.update.json`));
  const text = signed({ version, file: basename(installer), ...(await measured(installer)), date: new Date().toISOString().slice(0, 10), news }, key);
  const update = opened(text, known);
  writeFileSync(target, text);
  console.log(`Signed ${update.file}, ${update.size} bytes, SHA-512 ${update.sha512}\n${target}`);
} catch (error) { console.error(error.message); process.exitCode = 1; }
