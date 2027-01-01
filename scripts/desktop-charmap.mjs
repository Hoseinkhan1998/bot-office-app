// A program that is not ours and holds nothing of the user: the character map of Windows, started by an employee, written into
// and closed here by its own process id. "Copy" is not pressed, because the clipboard is the user's. Usage: node scripts/desktop-charmap.mjs
import { execFileSync } from 'node:child_process';
import { act, look, run, team } from './desktop-check.mjs';
import { start } from './shell.mjs';

let bad = 0;
const check = (what, fine, seen = '') => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : seen); };
const open = () => execFileSync('powershell.exe', ['-NoProfile', '-Command', '(Get-Process charmap -ErrorAction SilentlyContinue).Id'], { encoding: 'utf8', windowsHide: true }).split(/\s+/).filter(Boolean).map(Number);
const before = open();
if (before.length) { console.log('The user has one open, so nothing is tried.'); process.exit(1); }
const { app, page } = await start({ data: 'out/desktop-charmap', size: [1100, 700], scale: null, env: { BOT_OFFICE_ONLY_PROGRAM: 'charmap.exe' } });
try {
  await team(page);
  let { said } = await run(page, [['desktop_act', { action: 'launch', text: 'charmap' }]]);
  console.log(said[0]);
  const id = /w-\d+/.exec(said[0])?.[0];
  check('it is started and its window is named', said[0].startsWith('ok') && Boolean(id), said[0]);
  ({ said } = await run(page, [look(id, { picture: true })]));
  console.log(said[0]);
  const number = (pattern) => Number(pattern.exec(said[0])?.[1]), field = number(/(\d+) (?:textfield|document|textarea)[^\n]*(?:copy|کپی)/i), select = number(/(\d+) button "Select"/);
  check('its field and its button are seen', field > 0 && select > 0, [field, select]);
  ({ said } = await run(page, [look(id), act('write', field, 'دفتر Office'), act('press', select), look(id)]));
  console.log(said.slice(1).join('\n---\n'));
  check('the field is written', said[1].startsWith('ok') && said[1].includes('دفتر Office'));
  check('"Select" is pressed', said[2].startsWith('ok'));
} catch (error) { bad++; console.log('BAD  stopped', error); } finally {
  for (const pid of open()) if (!before.includes(pid)) process.kill(pid);
  await app.close();
}
check('it is closed again', open().length === 0);
process.exit(bad ? 1 : 0);
