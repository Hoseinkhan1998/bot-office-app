// Whose a program is, as Windows says it. Asked once for each file, because Windows takes some seconds.
import { execFile } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { Tool } from './adapters/find';

/** The names in the certificates of the makers, exactly. */
const MAKERS: Record<Tool, string[]> = { codex: ['OpenAI OpCo, LLC'], antigravity: ['Google LLC'], claude: ['Anthropic, PBC'] };
const known = new Map<string, Promise<string | null>>();

function ask(path: string): Promise<string | null> {
  const script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8;$s=Get-AuthenticodeSignature -LiteralPath $env:OFFICE_FILE;if($s.Status -eq 'Valid'){[Console]::Out.Write($s.SignerCertificate.GetNameInfo('SimpleName',$false))}";
  // the modules of a newer PowerShell would get in the way of this one
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PSMODULEPATH')), OFFICE_FILE: path };
  return new Promise((done) => execFile(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', script], { env, windowsHide: true, timeout: 60_000 }, (error, out) => done(error ? null : out.trim() || null)));
}
/** Null when Windows does not call the signature valid. */
export function signerOf(path: string): Promise<string | null> {
  let mark: string;
  try { const { size, mtimeMs } = statSync(path); mark = `${path}|${size}|${mtimeMs}`; } catch { return Promise.resolve(null); }
  let answer = known.get(mark);
  if (!answer) { answer = ask(path); known.set(mark, answer); }
  return answer;
}
export const madeBy = async (tool: Tool, path: string): Promise<boolean> => MAKERS[tool].includes((await signerOf(path)) ?? '');
