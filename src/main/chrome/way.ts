// Windows lets only the program in front put another one there. After a press of the user that is the office, and Chrome is the
// one that should come. Electron has no word for that, so a small helper the office starts says it, and Chrome does the rest.
import { execFile } from 'node:child_process';
import { join } from 'node:path';

const SAYS = `Add-Type -Namespace Office -Name Way -MemberDefinition '[DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int id);'; [Office.Way]::AllowSetForegroundWindow(-1)`;

/** Holds until the next click or key. Whatever goes wrong, Chrome is asked all the same: then its button on the task bar lights up. */
export const giveWay = (): Promise<void> => new Promise((done) => {
  if (process.platform !== 'win32') return done();
  execFile(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', SAYS], { windowsHide: true, timeout: 4000 }, () => done());
});
