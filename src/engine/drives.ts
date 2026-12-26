// Looks through the whole computer for the three tools, when they are in no usual place.
import { execFile } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Tool } from './adapters/find';

const NAMES: [RegExp, Tool][] = [[/^claude\.exe$/i, 'claude'], [/^codex(?:-(?:x86_64|aarch64)-pc-windows-msvc)?\.exe$/i, 'codex'], [/^agy\.exe$/i, 'antigravity']];
const LEFT_OUT = /^(?:\$.*|System Volume Information|Recovery|WinSxS)$/i;
const READERS = 24;

/** Copies that belong to something else: used only when there is nothing better. */
export const isAside = (path: string): boolean => /[\\/](?:\.bun[\\/]install[\\/]cache|_cacache|\.cache|Cache|Temp|\.sandbox-bin|plugins|extensions\.old)[\\/]/i.test(path) || /[\\/]node_modules[\\/]/i.test(path) && !/[\\/](?:npm|nodejs|global|installation|bin)[\\/]node_modules[\\/]/i.test(path);

/** Drives that are built in: no stick, no network. */
export function fixedDrives(): Promise<string[]> {
  const script = "[IO.DriveInfo]::GetDrives()|?{$_.DriveType -eq 'Fixed' -and $_.IsReady}|%{$_.Name}";
  return new Promise((done) => execFile(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 20_000 }, (_error, out) => {
    const found = (out ?? '').split(/\s+/).filter((one) => /^[A-Z]:\\$/i.test(one));
    done(found.length ? found : [`${process.env['SystemDrive'] ?? 'C:'}\\`]);
  }));
}

/** Goes breadth first, so what lies near is found early. Tells every find at once; true when it saw everything. */
export async function walk(roots: string[], found: (tool: Tool, path: string) => void, signal: AbortSignal, ms = 120_000): Promise<boolean> {
  const windows = (process.env['SystemRoot'] ?? 'C:\\Windows').toLowerCase();
  const end = Date.now() + ms;
  let level = [...roots];
  while (level.length) {
    const next: string[] = [];
    let at = 0;
    const reader = async (): Promise<void> => {
      while (at < level.length && !signal.aborted && Date.now() < end) {
        const folder = level[at++]!;
        // no right to look is no fault
        const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
          // links and junctions lead somewhere that is seen anyway, or out of this computer
          if (entry.isSymbolicLink()) continue;
          if (entry.isDirectory()) { const path = join(folder, entry.name); if (!LEFT_OUT.test(entry.name) && path.toLowerCase() !== windows) next.push(path); continue; }
          const tool = NAMES.find(([name]) => name.test(entry.name))?.[1] ?? (entry.name === 'cli.js' && /[\\/]@anthropic-ai[\\/]claude-code$/i.test(folder) ? 'claude' : null);
          if (tool) found(tool, join(folder, entry.name));
        }
      }
    };
    await Promise.all(Array.from({ length: READERS }, reader));
    if (signal.aborted || Date.now() >= end) return false;
    level = next;
  }
  return true;
}
