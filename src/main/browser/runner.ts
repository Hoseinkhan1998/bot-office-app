// Runs one script of each of the user's projects, or serves its pages. Only the user starts it; it belongs to no task and no agent.
import { answers, Program, runEnv, runnable, scriptsOf } from '../../engine/scripts';
import { serveFolder } from '../../engine/static';
import { serverAddress } from '../../shared/address';
import type { Run } from '../../shared/browser-types';
import { Problem } from '../../shared/problem';

interface Going { run: Run; text: string; end: () => Promise<void> }

export class Runner {
  private readonly going = new Map<string, Going>();

  constructor(
    private readonly changed: () => void,
    private readonly said: (projectId: string, text: string) => void,
    /** Its page answers for the first time. */
    private readonly ready: (projectId: string, address: string) => void,
  ) {}

  get runs(): Run[] { return [...this.going.values()].map((one) => one.run); }
  get output(): Record<string, string> { return Object.fromEntries([...this.going].map(([id, one]) => [id, one.text])); }

  async start(projectId: string, folder: string, script: string | null, command: string): Promise<void> {
    const old = this.going.get(projectId);
    if (old && ['starting', 'running', 'stopping'].includes(old.run.status)) throw new Problem('run-busy', 'Something of this project is already running. Stop it first.');
    const run: Run = { projectId, script, command, status: 'starting', address: null, code: null };
    if (script === null) {
      if (!runnable(folder).page) throw new Problem('script-gone', 'There is no index.html any more.');
      const going: Going = { run, text: '', end: async () => {} };
      this.going.set(projectId, going);
      const served = await serveFolder(folder);
      going.end = served.close;
      Object.assign(run, { status: 'running', address: served.address });
      this.changed();
      this.ready(projectId, served.address);
      return;
    }
    const now = scriptsOf(folder).find((one) => one.name === script);
    if (!now) throw new Problem('script-gone', 'This script is not in package.json any more.');
    if (now.command !== command) throw new Problem('script-changed', 'The command is not the one you saw any more. Look at it again.');

    let found = '';
    const program = new Program((text) => {
      if (this.going.get(projectId) !== going) return;
      going.text = program.output;
      this.said(projectId, text);
      if (run.address || found) return;
      found = serverAddress(going.text) ?? '';
      if (found) void this.wait(going, found);
    }, (code) => void this.over(going, code));
    const going: Going = { run, text: '', end: () => program.end() };
    this.going.set(projectId, going);
    this.changed();
    try {
      const wanted = (): boolean => run.status === 'starting';
      if (!(await program.start(folder, command, runEnv(folder, script), wanted))) return;
      if (run.status !== 'starting') return;
      run.status = 'running';
      this.changed();
    } catch (error) {
      await program.end();
      // stopped by the user in the meantime
      if (run.status !== 'starting') return;
      if (this.going.get(projectId) === going) this.going.delete(projectId);
      this.changed();
      if (error instanceof Problem) throw error;
      throw new Problem('run-failed', error instanceof Error ? error.message : String(error));
    }
  }

  private async wait(going: Going, address: string): Promise<void> {
    const end = Date.now() + 120_000;
    while (going.run.status === 'running' && this.going.get(going.run.projectId) === going && Date.now() < end) {
      if (await answers(address)) {
        if (going.run.status !== 'running') return;
        going.run.address = address;
        this.changed();
        this.ready(going.run.projectId, address);
        return;
      }
      await new Promise((done) => setTimeout(done, 300));
    }
  }

  /** The command ended by itself; what it left behind ends too. */
  private async over(going: Going, code: number | null): Promise<void> {
    if (going.run.status === 'stopping' || going.run.status === 'stopped') return;
    Object.assign(going.run, { status: 'ended', code, address: null });
    this.changed();
    await going.end();
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.going.keys()].map((id) => this.stop(id)));
  }

  async stop(projectId: string): Promise<void> {
    const going = this.going.get(projectId);
    if (!going || !['starting', 'running'].includes(going.run.status)) return;
    going.run.status = 'stopping';
    this.changed();
    await going.end();
    Object.assign(going.run, { status: 'stopped', address: null });
    this.changed();
  }
}
