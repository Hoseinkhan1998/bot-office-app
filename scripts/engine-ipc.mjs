// Checks the preload API in the built app with one real PM turn, then quits in the middle of another
// and looks for processes left behind. Usage: npm run build, then node scripts/engine-ipc.mjs <project folder>
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { playground } from './playground.mjs';

const folder = playground(process.argv[2]);
const app = await electron.launch({ args: ['.'], env: { ...process.env, BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DATA: `${folder}-app-data` } });
const page = await app.firstWindow();
// Playwright's own process is only a starter; the app itself is another one
const main = await app.evaluate(() => process.pid);
const tree = () => {
  const all = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress'], { encoding: 'utf8', windowsHide: true, maxBuffer: 1e8 }));
  const ids = new Set([main]);
  for (let size = 0; size !== ids.size;) { size = ids.size; for (const p of all) if (ids.has(p.ParentProcessId)) ids.add(p.ProcessId); }
  return all.filter((p) => ids.has(p.ProcessId));
};

console.log('window.engine:', (await page.evaluate(() => Object.keys(window.engine))).join(' '));
console.log('node in page:', await page.evaluate(() => [typeof window.require, typeof window.process]));
console.log('bad inputs:', await page.evaluate(async () => {
  const say = (call) => call.then(() => 'ACCEPTED', (error) => error.message.replace(/^.*Error: /, ''));
  return Promise.all([
    say(window.engine.probe('powershell')), say(window.engine.answerQuestion('x', '')), say(window.engine.stopEmployee({ id: 1 })),
    say(window.engine.saveEmployee('none', { name: 'x', command: 'calc' })), say(window.engine.setSettings({ maxAgents: 0 })), say(window.engine.stopEmployee({ projectId: 'a', id: 'b' }, 'c')),
  ]);
}));
console.log('probe:', await page.evaluate(() => Promise.all(['codex', 'antigravity', 'claude'].map(async (p) => { const { account, ...rest } = await window.engine.probe(p); return rest; }))));
// the picker is a system dialog, so the script answers it in the main process
await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, folder);
const chat = await page.evaluate(async () => {
  const { project } = await window.engine.addProject();
  await window.engine.saveEmployee(project.id, { id: 'pm', name: 'PM', title: 'Project manager', job: '', provider: 'codex', model: 'gpt-6-luna', effort: 'low', level: 'read', approver: 'ceo', extra: '' });
  const conversation = await window.engine.newConversation(project.id, 'check');
  const reply = new Promise((done) => {
    const off = window.engine.subscribe((event) => { if (event.type === 'message' && event.data.from === 'pm') { off(); done(event.data.text); } });
  });
  await window.engine.sendToPm(conversation.id, 'Reply with only: office ready');
  return { id: conversation.id, reply: await reply };
});
console.log('PM said:', chat.reply);
await page.evaluate((id) => window.engine.sendToPm(id, 'Count from 1 to 500, one number per line.'), chat.id);
await page.waitForTimeout(1500);
const before = tree();
console.log('before quit:', before.map((p) => p.Name).join(', '));
await app.close();
await new Promise((done) => setTimeout(done, 1500));
const left = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', `ConvertTo-Json -Compress @(Get-Process -Id ${before.map((p) => p.ProcessId).join(',')} -ErrorAction SilentlyContinue | ForEach-Object { $_.ProcessName })`], { encoding: 'utf8', windowsHide: true }) || '[]');
console.log('left after quit:', JSON.stringify(left));
