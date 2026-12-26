import { describe, expect, it } from 'vitest';
import { claudeAsk, ClaudeReader } from '../src/engine/adapters/claude';
import { reasonOf } from '../src/engine/adapters/common';
import type { AgentEvent } from '../src/engine/adapters/types';
import { pathsIn, unwrapShell } from '../src/engine/rules';
import { proofOf } from '../src/engine/watch';

const init = { type: 'system', subtype: 'init', model: 'claude-haiku-5-5', effort: 'low', tools: ['Read', 'mcp__office__submit_report'], mcp_servers: [{ name: 'office', status: 'connected' }], skills: [], plugins: [{ name: 'a', path: 'builtin' }] };
function read(...messages: Record<string, unknown>[]): AgentEvent[] {
  const events: AgentEvent[] = [];
  const reader = new ClaudeReader((event) => events.push(event), []);
  for (const message of messages) reader.read(message);
  return events;
}
const last = (events: AgentEvent[]) => events.at(-1) as Extract<AgentEvent, { type: 'ended' }>;

describe('Claude messages', () => {
  it('does not take "success" for success', () => {
    const signedOut = read(init, { type: 'assistant', error: 'authentication_failed', message: { content: [] } }, { type: 'result', subtype: 'success', is_error: true, result: 'Failed to authenticate: OAuth session expired' });
    expect(last(signedOut)).toMatchObject({ type: 'ended', reason: 'signed-out' });
    expect(last(read(init, { type: 'result', subtype: 'success', is_error: false, result: 'ok' })).reason).toBe('completed');
  });

  it('refuses to work beside a personal server, tool, skill or plugin', () => {
    for (const extra of [{ mcp_servers: [{ name: 'office' }, { name: 'mail' }] }, { tools: ['mcp__office__x', 'mcp__mail__send'] }, { skills: ['mine'], slash_commands: ['mine'] }, { plugins: [{ name: 'p', path: 'C:/p' }] }, { tools: ['Read'] }]) {
      expect(last(read({ ...init, ...extra })).reason).toBe('failed');
    }
    // older versions name what they bring along, though nothing can call it
    expect(read({ ...init, skills: ['update-config'] }).some((event) => event.type === 'ended')).toBe(false);
  });

  it('reads commands, exit codes and refusals', () => {
    const use = (id: string, name: string, input: object) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
    const result = (id: string, content: string, is_error = false) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } });
    const ends = read(init, use('1', 'Bash', { command: 'node a' }), result('1', 'fine'), use('2', 'Bash', { command: 'node b' }), result('2', 'Exit code 3\nbad', true), use('3', 'Bash', { command: 'node c' }), result('3', 'The office refused this.', true))
      .filter((event) => event.type === 'tool' && event.phase === 'end');
    expect(ends).toMatchObject([{ exitCode: 0, ran: true }, { exitCode: 3, ran: true }, { exitCode: null, ran: false }]);
  });

  it('names what is asked exactly', () => {
    expect(claudeAsk({ tool_name: 'Write', input: { file_path: 'D:\\x\\a.txt' } }, 'D:\\x')).toMatchObject({ kind: 'edit', paths: ['D:\\x\\a.txt'] });
    expect(claudeAsk({ tool_name: 'Bash', input: { command: 'npm test' } }, 'D:\\x')).toMatchObject({ kind: 'command', what: 'npm test' });
  });
});

describe('commands', () => {
  it('unwraps shells', () => {
    expect(unwrapShell(`"C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command 'node test.mjs'`)).toBe('node test.mjs');
    expect(unwrapShell('"C:\\Program Files\\PowerShell\\7\\pwsh.exe" -Command "node test.mjs"')).toBe('node test.mjs');
    expect(unwrapShell('node test.mjs')).toBe('node test.mjs');
  });

  it('finds paths that could leave the project', () => {
    expect(pathsIn('node test.mjs --out=dist/a')).toEqual([]);
    expect(pathsIn('node -e "console.log(1/2)"')).toEqual([]);
    expect(pathsIn('"C:\\Program Files\\nodejs\\node.exe" test.mjs')).toEqual([]);
    expect(pathsIn('type ..\\a.txt')).toEqual(['..\\a.txt']);
    expect(pathsIn('cp a.txt "C:\\My Files\\a.txt"')).toEqual(['C:\\My Files\\a.txt']);
    expect(pathsIn('cd ..')).toEqual(['..']);
    expect(pathsIn('cat ~/.ssh/id')).toHaveLength(1);
    expect(pathsIn('echo x > $env:TEMP\\a')).toHaveLength(1);
    expect(pathsIn('git diff HEAD~1..HEAD')).toEqual([]);
  });

  it('finds the run behind a claimed check', () => {
    const seen = [{ command: `"C:\\x\\powershell.exe" -Command 'node test.mjs'`, exitCode: 0, approved: 'allowed' as const }];
    expect(proofOf('node test.mjs', seen)).toBeDefined();
    expect(proofOf('node other.mjs', seen)).toBeUndefined();
    expect(proofOf('node test', seen)).toBeUndefined();
    const quoted = [{ command: `"C:\\x\\powershell.exe" -Command "cat a; node -e \\"import a from 'a'; run();\\""`, exitCode: 0, approved: 'allowed' as const }];
    expect(proofOf(`node -e "import a from 'a'; run();"`, quoted)).toBeDefined();
    expect(proofOf('node test.mjs', [{ ...seen[0]!, exitCode: null }])).toBeUndefined();
  });

  it('sorts errors into reasons', () => {
    // a service that refuses the version of the tool, and words that only look like it
    expect(["The 'gpt-7' model requires a newer version of Codex. Please upgrade to the latest app or CLI and try again.", 'It looks like your version of Claude Code (2.1.41) needs an update. A newer version (2.1.80 or higher) is required to continue.', 'This version of Antigravity is no longer supported.'].map(reasonOf)).toEqual(['too-old', 'too-old', 'too-old']);
    expect(['Usage limit reached. Please upgrade to continue in the app.', 'npm requires a newer version of Node.js', 'Please update your payment method'].map(reasonOf)).toEqual(['limit', 'failed', 'failed']);
    expect(['Resource exhausted (429)', 'please sign in', 'getaddrinfo ENOTFOUND x', 'sandbox setup failed', 'odd'].map(reasonOf)).toEqual(['limit', 'signed-out', 'network', 'sandbox', 'failed']);
  });
});
