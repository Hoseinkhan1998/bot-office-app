// What is being written survives a page that starts again, but never reaches the disk.
import { readFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';
import { readKept, resume, writeKept } from '../src/renderer/src/kept';

let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) });
  vi.stubGlobal('window', { name: '' });
});
it('gives back the draft without storing it', () => {
  expect(readKept()).toEqual({});
  writeKept({ chat: 'beside', draft: 'half a thought', conversationId: 'C1' });
  expect(readKept()).toEqual({ chat: 'beside', draft: 'half a thought', conversationId: 'C1' });
  expect(JSON.stringify([...stored])).not.toContain('thought');
  writeKept({ chat: 'full', draft: '', conversationId: null });
  expect(readKept()).toEqual({ chat: 'full', conversationId: null });
});
it('carries it over an update, also from a version that stored it', () => {
  writeKept({ chat: 'beside', draft: 'half a thought', conversationId: 'C1' });
  // the words the updater asks the page with
  const asked = /executeJavaScript\(`([^`]+)`\)/.exec(readFileSync('src/main/updates/updater.ts', 'utf8'))![1]!;
  const before = (0, eval)(asked) as string;
  for (const one of [before, JSON.stringify({ chat: 'beside', draft: 'half a thought', conversationId: 'C1' })]) {
    stored.clear(); window.name = '';
    resume(one);
    expect(readKept()).toEqual({ chat: 'beside', draft: 'half a thought', conversationId: 'C1' });
    expect(JSON.stringify([...stored])).not.toContain('thought');
  }
  // a page that only starts again keeps its own
  writeKept({ chat: 'full', draft: 'newer', conversationId: 'C2' });
  resume(before);
  expect(readKept().draft).toBe('newer');
});
