// Writes the licences of everything that is shipped into one file, and refuses what is not clearly allowed.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Licences that allow selling an app with the package inside, when their text travels along. Read one before adding it. */
const ALLOWED = ['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'Apache-2.0', 'Zlib', 'CC0-1.0', 'OFL-1.1', 'BlueOak-1.0.0'];
/** Packages that do not name their licence in package.json, read by hand. See docs/ASSETS.md. */
const BY_HAND = { 'webgl-constants': 'MIT' };

export function notices(target) {
  const folders = [...new Set(['main', 'preload', 'renderer'].flatMap((part) => JSON.parse(readFileSync(`out/shipped/${part}.json`, 'utf8')))), 'node_modules/agent-desktop'];
  const problems = [];
  const all = folders.map((folder) => {
    const { name, version, license, author, homepage } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
    const licence = license ?? BY_HAND[name];
    if (!licence) problems.push(`${name} ${version} names no licence`);
    else if (!ALLOWED.includes(licence)) problems.push(`${name} ${version} has the licence ${licence}, which is not on the list`);
    const files = readdirSync(folder).filter((file) => /^(?:licen[cs]e|copying|notice)/i.test(file)).map((file) => join(folder, file));
    const own = `build/licences/${name}.txt`;
    if (!files.length && existsSync(own)) files.push(own);
    const text = files.map((file) => readFileSync(file, 'utf8').trim()).join('\n\n');
    if (text.length < 200) problems.push(`${name} ${version} brings no licence text; put it into ${own}`);
    return { name, version, licence, by: typeof author === 'string' ? author : author?.name, homepage, text };
  }).sort((a, b) => a.name.localeCompare(b.name));
  if (!all.some((one) => one.licence === 'OFL-1.1' && /SIL OPEN FONT LICENSE Version 1\.1/i.test(one.text))) problems.push('the full licence of the font is missing');
  if (problems.length) throw new Error(`The app may not be shipped like this:\n- ${problems.join('\n- ')}`);
  const line = '='.repeat(100);
  writeFileSync(target, `\ufeff${[
    `Bot Office itself is open source: ${JSON.parse(readFileSync('package.json', 'utf8')).homepage.replace('#readme', '')}\n\n${readFileSync('LICENSE', 'utf8').trim()}`,
    `${line}\nBot Office contains the work of other people. Their licences follow.`,
    'Bot Office is an independent product. It is not made or endorsed by the makers of the tools it starts.',
    'Electron and Chromium: see LICENSE.electron.txt and LICENSES.chromium.html in this folder\'s parent folder.',
    ...(all.some((one) => one.name === 'tldts') ? ['The list of public suffixes inside tldts is the Public Suffix List of Mozilla, unchanged in content, under the Mozilla Public License 2.0 (https://mozilla.org/MPL/2.0/). Its source is at https://publicsuffix.org/list/public_suffix_list.dat'] : []),
    `Packages (${all.length}):\n${all.map((one) => `  ${one.name} ${one.version}: ${one.licence}`).join('\n')}`,
    ...all.map((one) => `${line}\n${one.name} ${one.version}\nLicence: ${one.licence}${one.by ? `\nBy: ${one.by}` : ''}${one.homepage ? `\n${one.homepage}` : ''}\n\n${one.text}`),
  ].join('\n\n')}\n`.replaceAll('\r\n', '\n').replaceAll('\n', '\r\n'));
  return all;
}
