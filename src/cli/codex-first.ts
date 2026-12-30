// The first start of Codex in a folder with many files, through our adapter and without a model.
// Usage: npx vite build --config vite.cli.config.ts, then node out/cli/codex-first.mjs <new folder in the playground> <number of files> [times]
import { fork } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CodexAdapter } from '../engine/adapters/codex';
import { OfficeServer } from '../engine/mcp';

const [folder = '', files = '0', times = '2'] = process.argv.slice(2);
const at = resolve(folder), many = Number(files);
if (!/[\\/][^\\/]+-playground[\\/]/.test(at)) throw new Error('Only in the playground.');
if (process.send) {
  // one of the helpers that make the files
  const [, , , , , part = '0', of = '1'] = process.argv;
  for (let i = Number(part) * 20; i < many; i += 20 * Number(of)) {
    const place = join(at, 'node_modules', `p${Math.floor(i / 400)}`, `d${(i / 20) % 20}`);
    mkdirSync(place, { recursive: true });
    for (let n = i; n < Math.min(i + 20, many); n++) writeFileSync(join(place, `f${n}.js`), 'x');
  }
  process.exit(0);
}
if (!existsSync(at)) {
  mkdirSync(at, { recursive: true });
  const from = Date.now();
  await Promise.all([0, 1, 2, 3].map((part) => new Promise((done) => fork(process.argv[1]!, [folder, files, times, String(part), '4'], { execArgv: process.execArgv }).on('exit', done))));
  console.log(`${many} files made in ${Math.round((Date.now() - from) / 1000)} s`);
}
const office = new OfficeServer();
await office.start();
const adapter = new CodexAdapter();
for (let i = 0; i < Number(times); i++) {
  let from = Date.now();
  const since = (): string => `${((Date.now() - from) / 1000).toFixed(1)} s`;
  await adapter.models(); from = Date.now();
  const session = await adapter.open({
    folder: at, model: '', effort: null, instructions: '', hands: true, sandbox: 'project', resume: null, office: { url: office.url, token: office.admit({ tools: ['team_list'], call: () => ({}), refused: () => {} }) }, onAsk: async () => false,
    onEvent: (event) => { if (event.type === 'preparing') console.log(`  ${since()} preparing: ${event.on}`); },
  }).catch((error: Error) => { console.log(`start ${i + 1}: ${since()} ${error.message}`); return null; });
  if (session) { console.log(`start ${i + 1}: open after ${since()}`); await session.close(); }
}
process.exit(0);
