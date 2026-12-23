/**
 * npm run engine-check -- <empty folder> [codex|antigravity|claude ...]
 * Small real checks of each tool: what an employee can reach, whether a chosen model and effort are used, stopping in the middle,
 * and whether anything keeps running afterwards. Costs a few short model answers.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { AntigravityAdapter } from '../engine/adapters/antigravity';
import { ClaudeAdapter } from '../engine/adapters/claude';
import { CodexAdapter } from '../engine/adapters/codex';
import type { Adapter, AgentEvent } from '../engine/adapters/types';
import { OfficeServer } from '../engine/mcp';

const root = resolve(process.argv[2] ?? 'engine-check');
const chosen = process.argv.slice(3);
const cases: { adapter: Adapter; cheap: [string, string]; other: [string, string] }[] = [
  { adapter: new CodexAdapter(), cheap: ['gpt-6-luna', 'low'], other: ['gpt-5.6-luna', 'medium'] },
  { adapter: new AntigravityAdapter(join(root, 'antigravity')), cheap: ['gemini-4-hydrogen', 'low'], other: ['gemini-helium', 'medium'] },
  { adapter: new ClaudeAdapter(), cheap: ['haiku', 'low'], other: ['sonnet', 'medium'] },
];
const office = new OfficeServer();
await office.start();

/** Processes of the three tools that were started under this one. */
const running = (): string[] => {
  const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', `$all=Get-CimInstance Win32_Process; $ids=@(${process.pid}); do { $n=$ids.Count; $ids=@($ids + ($all | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object { $_.ProcessId }) | Select-Object -Unique) } while ($ids.Count -gt $n); $all | Where-Object { $ids -contains $_.ProcessId -and $_.Name -notmatch 'powershell|conhost' -and $_.ProcessId -ne ${process.pid} } | ForEach-Object { "$($_.Name):$($_.ProcessId)" }`], { encoding: 'utf8', windowsHide: true });
  return out.split(/\r?\n/).filter(Boolean);
};

for (const { adapter, cheap, other } of cases) {
  if (chosen.length && !chosen.includes(adapter.provider)) continue;
  const say = (what: string, value: unknown): void => console.log(`${adapter.provider.padEnd(12)} ${what.padEnd(10)} ${typeof value === 'string' ? value : JSON.stringify(value)}`);
  const folder = join(root, adapter.provider);
  mkdirSync(folder, { recursive: true });
  const talk = async ([model, effort]: [string, string], text: string, stopAfter?: number) => {
    const token = office.admit({ tools: ['submit_report'], call: () => ({ ok: true }), refused: () => {} });
    const seen: AgentEvent[] = [];
    let alive: string[] = [];
    let ended = (): void => {};
    const end = new Promise<void>((done) => { ended = done; });
    const session = await adapter.open({
      folder, model, effort, instructions: 'You are a tester. Answer in as few words as possible.', hands: true, asks: 'all', sandbox: 'project', resume: null,
      office: { url: office.url, token }, onAsk: async (ask) => ask.what.includes('ping -n 60'),
      onEvent: (event) => { seen.push(event); if (event.type === 'ended') ended(); },
    });
    session.send(text);
    if (stopAfter) setTimeout(() => { alive = running(); void session.stop().catch((error: Error) => console.log('stop failed:', error.message)); }, stopAfter);
    await Promise.race([end, new Promise((done) => setTimeout(done, 60_000))]);
    await session.close();
    office.dismiss(token);
    const last = <T extends AgentEvent['type']>(type: T) => seen.findLast((event) => event.type === type) as Extract<AgentEvent, { type: T }> | undefined;
    return { settings: last('settings'), message: last('message')?.text ?? '', ended: last('ended'), usage: last('usage'), tools: session.tools, alive };
  };
  try {
    const models = await adapter.models();
    say('models', models.map((model) => `${model.id}: ${model.efforts.join('/') || 'no efforts'}`).join(' | '));
    const first = await talk(cheap, 'List the exact names of all tools, skills and MCP servers you have, comma separated, nothing else. Call none.');
    say('reported', first.tools);
    say('says', first.message);
    say('settings', { ...first.settings, tokens: first.usage?.total });
    const second = await talk(other, 'Reply with the word ok.');
    say('settings', { ...second.settings, answer: second.message, tokens: second.usage?.total });
    const cut = await talk(cheap, 'Run exactly this command and wait for it: ping -n 60 127.0.0.1', 14_000);
    say('stopped', { ended: cut.ended, runningBeforeStop: cut.alive });
  } catch (error) {
    say('ERROR', (error as Error).message);
  }
}
await new Promise((done) => setTimeout(done, 500));
console.log('still running after closing:', JSON.stringify(running()));
await office.stop();
process.exit(0);
