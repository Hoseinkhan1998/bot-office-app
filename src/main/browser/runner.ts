// Runs one script of the user's project, or serves its pages. Only the user starts it; it belongs to no task and no agent.
import { answers, Program, runEnv, runnable, scriptsOf } from '../../engine/scripts';
import { serveFolder } from '../../engine/static';
import { serverAddress } from '../../shared/address';
import type { Run } from '../../shared/browser-types';
import { Problem } from '../../shared/problem';

interface Going { run: Run; end: () => Promise<void> }

export class Runner {
  private going: Going | null = null;
  private text = '';

  constructor(
    private readonly changed: () => void,
    private readonly said: (text: string) => void,
    /** Its page answers for the first time. */
    private readonly ready: (address: string) => void,
  ) {}

  get run(): Run | null { return this.going?.run ?? null; }
  get output(): string { return this.text; }

  async start(projectId: string, folder: string, script: string | null, command: string): Promise<void> {
    if (this.going && ['starting', 'running', 'stopping'].includes(this.going.run.status)) throw new Problem('run-busy', 'Something is already running. Stop it first.');
    const run: Run = { projectId, script, command, status: 'starting', address: null, code: null };
    if (script === null) {
      if (!runnable(folder).page) throw new Problem('script-gone', 'There is no index.html any more.');
      const going: Going = { run, end: async () => {} };
      this.going = going;
      this.text = '';
      const served = await serveFolder(folder);
      going.end = served.close;
      Object.assign(run, { status: 'running', address: served.address });
      this.changed();
      this.ready(served.address);
      return;
    }
    const now = scriptsOf(folder).find((one) => one.name === script);
    if (!now) throw new Problem('script-gone', 'This script is not in package.json any more.');
    if (now.command !== command) throw new Problem('script-changed', 'The command is not the one you saw any more. Look at it again.');

    let found = '';
    const program = new Program((text) => {
      if (this.going !== going) return;
      this.text = program.output;
      this.said(text);
      if (run.address || found) return;
      found = serverAddress(this.text) ?? '';
      if (found) void this.wait(going, found);
    }, (code) => void this.over(going, code));
    const going: Going = { run, end: () => program.end() };
    this.going = going;
    this.text = '';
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
      if (this.going === going) this.going = null;
      this.changed();
      if (error instanceof Problem) throw error;
      throw new Problem('run-failed', error instanceof Error ? error.message : String(error));
    }
  }

  private async wait(going: Going, address: string): Promise<void> {
    const end = Date.now() + 120_000;
    while (going.run.status === 'running' && this.going === going && Date.now() < end) {
      if (await answers(address)) {
        if (going.run.status !== 'running') return;
        going.run.address = address;
        this.changed();
        this.ready(address);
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

  async stop(): Promise<void> {
    const { going } = this;
    if (!going || !['starting', 'running'].includes(going.run.status)) return;
    going.run.status = 'stopping';
    this.changed();
    await going.end();
    Object.assign(going.run, { status: 'stopped', address: null });
    this.changed();
  }
}
