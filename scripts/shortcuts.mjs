// The shortcuts of whoever runs a check must stay as they are. This looks at them when a check begins and again when it ends,
// and a changed one makes the check fail, whatever else it found. Scripts that start an app only have to import this file.
import { execFileSync } from 'node:child_process';

/** Shortcuts of these names on the desktop, in the Start menu and in the task bar, as Windows reads them. */
export function shortcuts(...names) {
  const list = names.map((name) => `'${name}.lnk'`).join(',');
  const text = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8;$s=New-Object -ComObject WScript.Shell;$d=@([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Programs'),(Join-Path $env:APPDATA 'Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar'));ConvertTo-Json -Compress @(foreach($x in $d){foreach($n in ${list}){$f=Join-Path $x $n;if(Test-Path $f){$l=$s.CreateShortcut($f);@{file=$f;target=$l.TargetPath;folder=$l.WorkingDirectory;line=$l.Arguments}}}})`], { encoding: 'utf8', windowsHide: true }).trim();
  return JSON.parse(text || '[]').map(({ file, target, folder, line }) => ({ file, target, folder, line }));
}

if (process.platform === 'win32') {
  const mine = () => JSON.stringify(shortcuts('Bot Office', 'Electron'));
  const before = mine();
  process.on('exit', () => {
    const after = mine();
    if (after === before) return;
    console.error(`BAD  THIS CHECK CHANGED YOUR OWN SHORTCUTS\n  before: ${before}\n  after:  ${after}`);
    process.exitCode = 1;
  });
}
