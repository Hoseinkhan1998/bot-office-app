import { execFile, spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { join } from 'node:path';
import { Problem } from '../shared/problem';

/** Where somebody keeps the settings and the sign-in of a tool, or their Git. Without these the tool would look in the wrong place. */
const THEIRS = /^(?:CODEX_HOME|CLAUDE_CONFIG_DIR|CLAUDE_CODE_GIT_BASH_PATH)$/i;
/** A child must never use another tool's session, so its variables are removed. */
export function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  // Windows knows no difference between `no_proxy` and `NO_PROXY`, so what is added takes the place of either
  const added = new Set(Object.keys(extra).map((key) => key.toUpperCase()));
  const kept = Object.entries(process.env).filter(([key]) => (THEIRS.test(key) || !/^(CLAUDE|ANTHROPIC|CODEX_|BOT_OFFICE|ELECTRON_)/i.test(key)) && !added.has(key.toUpperCase()));
  return { ...Object.fromEntries(kept), ...extra };
}

/** Runs a short official command such as `--version`. `late`: it was ended because it did not answer in time. `refused`: Windows did not even start it. */
export function runOnce(exe: string, args: string[], ms = 20_000, env: Record<string, string> = {}): Promise<{ code: number; out: string; late: boolean; refused?: string }> {
  return new Promise((done) => {
    const began = Date.now();
    try {
      execFile(exe, args, { env: cleanEnv(env), windowsHide: true, timeout: ms, maxBuffer: 4_000_000 }, (error, stdout, stderr) => {
        const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
        done({ code, out: `${stdout}\n${stderr}`.trim(), late: Boolean(error?.killed) && Date.now() - began >= ms, ...(typeof error?.code === 'string' && /^(?:E[A-Z]+|UNKNOWN)$/.test(error.code) && { refused: error.code }) });
      });
    } catch (error) { done({ code: 1, out: '', late: false, refused: (error as NodeJS.ErrnoException).code ?? 'UNKNOWN' }); }
  });
}

const windows = process.platform === 'win32';
const system = (file: string): string => join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', file);

/** Ends a process with all its children. */
export async function endTree(pid: number): Promise<void> {
  if (!windows) {
    try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
    return;
  }
  await new Promise<void>((done) => execFile(system('taskkill.exe'), ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => done()));
}

/** Children keep the number of a dead parent, so what a crashed tool left behind can still be found. */
async function killOrphans(parent: number, since: number): Promise<void> {
  if (!windows) return;
  const script =
    `$t=[DateTimeOffset]::FromUnixTimeMilliseconds(${since}).LocalDateTime;` +
    `Get-CimInstance Win32_Process -Filter 'ParentProcessId=${parent}' | Where-Object { $_.CreationDate -ge $t } | ForEach-Object { $_.ProcessId }`;
  const found = await new Promise<string>((done) =>
    execFile(system('WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true }, (_, out) => done(out ?? '')));
  await Promise.all(found.split(/\s+/).filter(Boolean).map((pid) => endTree(Number(pid))));
}

/**
 * Holds a Windows job that ends everything inside it when its last handle closes. The helper owns the only handle and
 * ends when our end of its input closes, so even if the app itself is killed, no agent or command of an agent goes on.
 */
const GUARD = `
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Job {
  [StructLayout(LayoutKind.Sequential)] struct Basic { public long A, B; public uint Flags; public UIntPtr C, D; public uint E; public UIntPtr F; public uint G, H; }
  [StructLayout(LayoutKind.Sequential)] struct Io { public ulong A, B, C, D, E, F; }
  [StructLayout(LayoutKind.Sequential)] struct Extended { public Basic Basic; public Io Io; public UIntPtr A, B, C, D; }
  [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr a, string name);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Extended info, uint size);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll")] static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool inside);
  [DllImport("iphlpapi.dll")] static extern uint GetExtendedTcpTable(IntPtr table, ref int size, bool sort, int family, int kind, uint zero);
  static IntPtr job = CreateJobObject(IntPtr.Zero, null);
  static bool Mine(int pid) { var p = OpenProcess(0x1000, false, pid); if (p == IntPtr.Zero) return false; bool inside; var ok = IsProcessInJob(p, job, out inside); CloseHandle(p); return ok && inside; }
  public static string Ports() {
    var all = new System.Text.StringBuilder("ports");
    foreach (var family in new int[] { 2, 23 }) {
      int size = 0; GetExtendedTcpTable(IntPtr.Zero, ref size, false, family, 3, 0); size += 4096;
      var table = Marshal.AllocHGlobal(size);
      try {
        if (GetExtendedTcpTable(table, ref size, false, family, 3, 0) != 0) return "failed";
        int count = Marshal.ReadInt32(table), row = family == 2 ? 24 : 56, name = family == 2 ? 4 : 16, start = family == 2 ? 4 : 0, port = family == 2 ? 8 : 20, pid = family == 2 ? 20 : 52;
        for (int i = 0; i < count; i++) {
          int at = 4 + i * row; var bytes = new byte[name]; Marshal.Copy(IntPtr.Add(table, at + start), bytes, 0, name);
          all.Append(" ").Append(new System.Net.IPAddress(bytes)).Append("|").Append(Marshal.ReadByte(table, at + port) * 256 + Marshal.ReadByte(table, at + port + 1)).Append("|").Append(Mine(Marshal.ReadInt32(table, at + pid)) ? 1 : 0);
        }
      } finally { Marshal.FreeHGlobal(table); }
    }
    return all.ToString();
  }
  public static bool Start() { var info = new Extended(); info.Basic.Flags = 0x2000; return SetInformationJobObject(job, 9, ref info, (uint)Marshal.SizeOf(info)); }
  public static bool Add(int pid) { var p = OpenProcess(0x0101, false, pid); if (p == IntPtr.Zero) return false; var ok = AssignProcessToJobObject(job, p); CloseHandle(p); return ok; }
}
'@
if (-not [Job]::Start()) { exit 1 }
[Console]::Out.WriteLine('ready')
while ($null -ne ($line = [Console]::In.ReadLine())) { if ($line -eq 'ports') { [Console]::Out.WriteLine([Job]::Ports()) } else { [Console]::Out.WriteLine([string][Job]::Add([int]$line)) } }
`;
const startGuard = (): ChildProcessWithoutNullStreams =>
  spawn(system('WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(GUARD, 'utf16le').toString('base64')], { env: cleanEnv(), stdio: 'pipe', windowsHide: true });

/** A program that waits for connections on this computer. */
export interface Listener { address: string; port: number; /** It runs in the job that was asked. */ mine: boolean }

/** A job of its own for one program of the user: everything it starts ends with the cage, and the cage ends with the app. */
export class Cage {
  private readonly helper = startGuard();
  private readonly gone = new Promise<void>((done) => { this.helper.on('exit', () => done()); this.helper.on('error', () => { this.failed = true; done(); }); });
  private failed = false;
  private heard = '';
  private wake: (() => void) | null = null;

  constructor() {
    this.helper.stdin.on('error', () => {});
    this.helper.stderr.resume();
    this.helper.stdout.setEncoding('utf8').on('data', (text: string) => { this.heard += text; this.wake?.(); });
  }

  private async line(): Promise<string> {
    const end = Date.now() + 20_000;
    for (;;) {
      const at = this.heard.indexOf('\n');
      if (at >= 0) { const line = this.heard.slice(0, at).trim(); this.heard = this.heard.slice(at + 1); return line; }
      if (this.failed || this.helper.exitCode !== null || Date.now() > end) throw new Problem('no-powershell', 'Windows did not let the app start its helper (Windows PowerShell), so nothing would end this program together with the app.');
      await Promise.race([this.gone, new Promise<void>((done) => { this.wake = done; setTimeout(done, 500); })]);
    }
  }

  async ready(): Promise<void> { await this.line(); }
  async hold(pid: number): Promise<void> {
    this.helper.stdin.write(`${pid}\n`);
    if ((await this.line()) !== 'True') throw new Error('The program could not be put in its job.');
  }
  private asking: Promise<unknown> = Promise.resolve();
  /** Who listens on this computer now, as Windows says it and not as a program prints it. One question at a time. */
  ports(): Promise<Listener[]> {
    const next = this.asking.then(async () => {
      this.helper.stdin.write('ports\n');
      const [word, ...all] = (await this.line()).split(' ');
      if (word !== 'ports') throw new Error('Windows did not say who listens on this computer.');
      return all.map((one) => { const [address, port, mine] = one.split('|'); return { address: address!, port: Number(port), mine: mine === '1' }; });
    });
    this.asking = next.catch(() => {});
    return next;
  }
  /** Ends everything inside. */
  async end(): Promise<void> {
    this.helper.stdin.end();
    const timer = setTimeout(() => this.helper.kill(), 3000);
    await this.gone;
    clearTimeout(timer);
  }
}

let guard: ChildProcessWithoutNullStreams | null = null;
let refused = false;
/** Windows did not let the helper start, so tools would go on after a crash of the app. A normal end still ends them. */
export const unguarded = (): boolean => refused;

function guarded(pid: number): void {
  if (!windows) return;
  if (!guard) {
    const helper = startGuard();
    const lost = (): void => { if (guard === helper) guard = null; };
    let ready = false;
    helper.stdout.on('data', () => { ready = true; refused = false; });
    helper.on('error', () => { refused = true; lost(); });
    helper.on('exit', () => { if (!ready) refused = true; lost(); });
    helper.stdin.on('error', lost);
    helper.stderr.resume();
    // it must never keep the app open
    helper.unref();
    for (const pipe of [helper.stdin, helper.stdout, helper.stderr]) (pipe as unknown as { unref?: () => void }).unref?.();
    guard = helper;
  }
  guard.stdin.write(`${pid}\n`);
}

/** A program that runs until it is done or ended, with everything it starts. */
export interface Running { readonly ended: Promise<number>; end(): Promise<void> }
function follow(child: ChildProcess, free = false): Running {
  if (child.pid && !free) guarded(child.pid);
  let gone = false;
  const ended = new Promise<number>((done) => {
    child.on('error', () => { gone = true; done(-1); });
    child.on('close', (code) => { gone = true; done(code ?? 1); });
  });
  return { ended, end: async () => { if (!gone && !free && child.pid) { await endTree(child.pid); await Promise.race([ended, new Promise((done) => setTimeout(done, 3000))]); } } };
}

/** Nobody sees it; what it says comes back piece by piece. */
export function runHidden(exe: string, args: string[], env: Record<string, string>, said: (text: string) => void): Running {
  const child = spawn(exe, args, { env: cleanEnv(env), stdio: 'pipe', windowsHide: true });
  child.stdin.on('error', () => {});
  for (const pipe of [child.stdout, child.stderr]) pipe.setEncoding('utf8').on('data', said);
  return follow(child);
}

/**
 * Runs an official program in a window of its own, where the user reads and answers. We see nothing of it, only its end.
 * The window stays when the program failed, until a key is pressed. `free`: it goes on without us, and is never ended from here.
 */
export function runInWindow(title: string, exe: string, args: string[], env: Record<string, string>, { free = false } = {}): Running {
  if (![title, ...args].every((one) => /^[\w .:@/=-]+$/.test(one))) throw new Error('Only plain words can be passed on.');
  // the path travels in a variable that is put in after the line was read, so no sign in it can mean anything
  const line = `start "${title}" /wait cmd.exe /d /v:on /s /c ""!OFFICE_PROGRAM!" ${args.join(' ')} || pause"`;
  const child = spawn(process.env['ComSpec'] ?? system('cmd.exe'), ['/d', '/s', '/c', `"${line}"`], { env: cleanEnv({ ...env, OFFICE_PROGRAM: exe }), stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true });
  return follow(child, free);
}

/** A long-lived tool that speaks one JSON value per line. */
export class LineProcess {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly startedAt = Date.now();
  private closing: Promise<void> | null = null;
  private errors = '';
  private gone = false;

  constructor(
    exe: string,
    args: string[],
    folder: string,
    env: Record<string, string>,
    private readonly onLine: (value: Record<string, unknown>) => void,
    /** Called once, and only when the tool ended by itself. */
    private readonly onCrash: (message: string) => void,
  ) {
    this.child = spawn(exe, args, { cwd: folder, env: cleanEnv(env), stdio: 'pipe', windowsHide: true });
    if (this.child.pid) guarded(this.child.pid);
    let buffer = '';
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      let end: number;
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, end).trim();
        buffer = buffer.slice(end + 1);
        if (!line.startsWith('{')) continue;
        let value: Record<string, unknown>;
        try { value = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
        this.onLine(value);
      }
    });
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', (chunk: string) => { this.errors = (this.errors + chunk).slice(-2000); });
    this.child.stdin.on('error', () => {});
    this.child.on('error', (error) => this.ended(error.message));
    this.child.on('close', (code) => this.ended(`The tool ended by itself (code ${code}). ${this.errors.trim().split('\n').at(-1) ?? ''}`.trim()));
  }

  private ended(message: string): void {
    if (this.gone) return;
    this.gone = true;
    if (this.closing) return;
    if (this.child.pid) void killOrphans(this.child.pid, this.startedAt);
    this.onCrash(message);
  }

  write(value: unknown): void {
    if (!this.gone && this.child.stdin.writable) this.child.stdin.write(`${JSON.stringify(value)}\n`);
  }

  close(): Promise<void> {
    this.closing ??= (async () => {
      if (this.gone || !this.child.pid) return;
      const closed = new Promise<void>((done) => this.child.once('close', () => done()));
      await endTree(this.child.pid);
      await Promise.race([closed, new Promise((done) => setTimeout(done, 3000))]);
    })();
    return this.closing;
  }
}

/** JSON-RPC over a line process, both directions. */
export class RpcProcess {
  private next = 0;
  private readonly waiting = new Map<unknown, { done: (value: never) => void; fail: (error: Error) => void }>();
  private readonly lines: LineProcess;

  constructor(
    exe: string,
    args: string[],
    folder: string,
    /** Answers the tool's questions. Throw to refuse with an error. */
    onRequest: (method: string, params: Record<string, unknown>) => Promise<unknown>,
    onNote: (method: string, params: Record<string, unknown>) => void,
    onCrash: (message: string) => void,
    env: Record<string, string> = {},
  ) {
    this.lines = new LineProcess(exe, args, folder, env, (message) => {
      const method = message['method'] as string | undefined;
      const params = (message['params'] ?? {}) as Record<string, unknown>;
      const id = message['id'];
      if (method && id !== undefined) {
        onRequest(method, params).then(
          (result) => this.lines.write({ jsonrpc: '2.0', id, result }),
          (error: Error) => this.lines.write({ jsonrpc: '2.0', id, error: { code: -32601, message: error.message } }),
        );
      } else if (method) onNote(method, params);
      else {
        const caller = this.waiting.get(id);
        this.waiting.delete(id);
        const error = message['error'] as { message?: string; data?: unknown } | undefined;
        if (error) caller?.fail(new Error(`${error.message ?? 'error'}${error.data ? ` ${JSON.stringify(error.data).slice(0, 300)}` : ''}`));
        else caller?.done(message['result'] as never);
      }
    }, (message) => {
      for (const caller of this.waiting.values()) caller.fail(new Error(message));
      this.waiting.clear();
      onCrash(message);
    });
  }

  /** `ms` is for calls that must answer quickly; leave it out for a whole turn. */
  call<T>(method: string, params: unknown, ms?: number): Promise<T> {
    const id = ++this.next;
    return new Promise<T>((done, fail) => {
      const timer = ms ? setTimeout(() => { this.waiting.delete(id); fail(new Error(`${method} did not answer in ${ms / 1000} s`)); }, ms) : undefined;
      this.waiting.set(id, {
        done: (value) => { clearTimeout(timer); done(value); },
        fail: (error) => { clearTimeout(timer); fail(error); },
      });
      this.lines.write({ jsonrpc: '2.0', id, method, params });
    });
  }

  note(method: string, params: unknown): void {
    this.lines.write({ jsonrpc: '2.0', method, params });
  }

  async close(): Promise<void> {
    await this.lines.close();
    for (const caller of this.waiting.values()) caller.fail(new Error('closed'));
    this.waiting.clear();
  }
}
