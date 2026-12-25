// Looks before a release becomes the latest whether every app will take it: our signature, the installer, and latest.yml, which the
// library in the app follows. Needs no packages. Usage: node scripts/check-update.mjs <version> <update.json> <installer> <latest.yml>
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { measured, opened } from '../src/main/updates/update-file.mjs';
import { UPDATE_KEYS } from '../src/main/updates/update-keys.mjs';

export async function checkUpdate(version, json, installer, yml, keys = UPDATE_KEYS) {
  const update = opened(readFileSync(json, 'utf8'), keys);
  if (update.version !== version) throw new Error(`The signature is for ${update.version}, not for ${version}.`);
  if (update.file !== basename(installer)) throw new Error(`The signature is for ${update.file}, not for ${basename(installer)}.`);
  const { sha512, size } = await measured(installer);
  if (sha512 !== update.sha512 || size !== update.size) throw new Error('The installer is not the one that was signed.');
  // electron-builder always writes this shape; anything more or less is not read as YAML here, but refused
  const wanted = `version: ${version}\nfiles:\n  - url: ${update.file}\n    sha512: ${sha512}\n    size: ${size}\npath: ${update.file}\nsha512: ${sha512}\n`;
  const lines = readFileSync(yml, 'utf8').replaceAll('\r\n', '\n');
  if (!lines.startsWith(wanted) || !/^releaseDate: '[\dT:.Z-]+'\n?$/.test(lines.slice(wanted.length))) throw new Error('latest.yml does not name exactly the signed installer.');
  return update;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [version, json, installer, yml] = process.argv.slice(2);
  try { console.log(`${(await checkUpdate(version, json, installer, yml)).file} is signed, and latest.yml names it.`); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
