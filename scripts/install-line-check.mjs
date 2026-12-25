// Tries install.ps1, the script behind the line in the README, against a server on this computer with the check build: a wrong hash,
// no list, no server, an installer Windows does not start, and then a real installation. Start it in a Windows PowerShell of its own.
// Usage: npm run dist -- --check, then node scripts/install-line-check.mjs
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { EXE, installer, links, processesOf, registered, uninstall, wait } from './packaged.mjs';

const file = installer(), name = basename(file), version = /Setup-(.+)\.exe$/.exec(name)[1];
const data = join(process.env.APPDATA, 'Bot Office Check');
if (existsSync(data) || registered().length) throw new Error('A check build is installed or has data. Remove it first.');
const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
let failed = 0;
const check = (what, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', what, good ? '' : JSON.stringify(more)); if (!good) failed++; };
let list = '', body = null;
const server = createServer((request, response) => {
  if (request.url === '/releases/latest/download/SHA256SUMS.txt' && list) return response.end(list);
  if (request.url !== `/releases/download/v${version}/${name}`) { response.statusCode = 404; return response.end(); }
  if (body) return response.end(body);
  response.setHeader('content-length', statSync(file).size);
  createReadStream(file).pipe(response);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const left = () => readdirSync(tmpdir()).filter((one) => /^bot-office-[0-9a-f]{32}$/.test(one));
const before = left();
/** As `irm ... | iex` does it: the text of the script, not the file. */
const run = (address) => new Promise((done) => {
  execFile('powershell.exe', ['-NoProfile', '-Command', `$t = [Net.ServicePointManager]::SecurityProtocol; & ([scriptblock]::Create((Get-Content -Raw install.ps1))) -TestServer ${address}; if ($t -ne [Net.ServicePointManager]::SecurityProtocol) { 'CHANGED' }`], { encoding: 'utf8' }, (error, out, bad) => done({ code: error?.code ?? 0, out: out.trim(), bad: bad.trim() }));
});
const here = `http://127.0.0.1:${server.address().port}`;
const refuses = async (what, address, words) => {
  const { code, out, bad } = await run(address);
  check(`${what}: "${out.split('\n').at(-1).trim()}"`, code === 0 && !bad && words.test(out) && !/CHANGED/.test(out) && registered().length === 0 && left().length === before.length, { code, out, bad, left: left() });
};
let home;
try {
  await refuses('an address on the web is no test server', 'https://evil.example', /must be on this computer/);
  await refuses('nobody answers', 'http://127.0.0.1:1', /could not be reached/);
  await refuses('a release without a list', here, /no list of hashes/);
  list = '<html>nothing</html>';
  await refuses('a list nobody can read', here, /could not be read/);
  list = `${'0'.repeat(64)}  ${name}\n`;
  await refuses('a wrong hash', here, /not the one of the release/);
  list = `${hash}  ..\\${name}\n`;
  await refuses('a name with a path', here, /could not be read/);
  body = Buffer.from('this is no program');
  list = `${createHash('sha256').update(body).digest('hex')}  ${name}\n`;
  await refuses('a file Windows does not start', here, /did not let the installer start/);
  body = null;
  list = `${hash} *${name}\n`;
  const { out, bad } = await run(here);
  const [entry] = registered();
  home = entry && dirname(/"([^"]+)"/.exec(entry.UninstallString)[1]);
  check('it installs for real', !bad && out.includes(`Bot Office ${version} is installed.`) && entry?.DisplayVersion === version && existsSync(join(home, EXE)), { out, bad, entry });
  console.log(out.replace(/^/gm, '      '));
  check('and removes its folder', left().length === before.length, left());
  for (let i = 0; i < 40 && !processesOf(home).some((one) => one.name === EXE); i++) await wait(500);
  check('the app opens', processesOf(home).some((one) => one.name === EXE));
  check('with its shortcuts', links().length === 2, links());
} finally {
  server.close();
  if (home) {
    await wait(5000);
    // removing it closes it as well
    await uninstall(home, true);
    await wait(1500);
    rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}
check('nothing is left of the check build', registered().length === 0 && links().length === 0 && !existsSync(data), registered());
console.log(failed ? `${failed} faults` : 'the line installs the app');
process.exit(failed ? 1 : 0);
