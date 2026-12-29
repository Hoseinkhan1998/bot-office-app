/**
 * npm run team -- --project <folder> --team <file.json> "request" ["next request" ...]
 *   --data <folder>   keep the office there and go on with it next time (default: beside the project)
 *   --new             start a new conversation instead of going on with the last one
 *   --yes | --no      answer every approval the same way instead of asking here
 *   --log <file>      write the event log of this run as readable JSON lines
 *   --probe           only show the tools, their models and efforts
 * It runs the same engine as the app.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { AntigravityAdapter } from '../engine/adapters/antigravity';
import { ClaudeAdapter } from '../engine/adapters/claude';
import { CodexAdapter } from '../engine/adapters/codex';
import { Engine } from '../engine/engine';
import type { EmployeeInput, EngineEvent, Provider } from '../shared/engine-types';
import { firstName } from '../shared/naming';

interface TeamFile { pm: Partial<EmployeeInput>; employees: (Partial<EmployeeInput> & { name: string; title: string; provider: Provider })[]; routes?: [string, string][] }

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { project: { type: 'string' }, team: { type: 'string' }, data: { type: 'string' }, log: { type: 'string' }, new: { type: 'boolean' }, yes: { type: 'boolean' }, no: { type: 'boolean' }, probe: { type: 'boolean' } },
});
const data = resolve(values.data ?? (values.project ? `${values.project}-office` : 'out/office'));
const adapters = { codex: new CodexAdapter(), antigravity: new AntigravityAdapter(join(data, 'antigravity')), claude: new ClaudeAdapter() };

if (values.probe) {
  await Promise.all(Object.values(adapters).map(async (adapter) => {
    const probe = await adapter.probe();
    const models = await adapter.models().catch((error: Error) => error.message);
    console.log(JSON.stringify({ ...probe, models }, null, 1));
  }));
  process.exit(0);
}
if (!values.project || !values.team || !positionals.length) {
  console.error('npm run team -- --project <folder> --team <file.json> "request"');
  process.exit(2);
}

mkdirSync(data, { recursive: true });
const engine = await Engine.start({ file: join(data, 'office.sqlite'), adapters });
const team = JSON.parse(readFileSync(values.team, 'utf8')) as TeamFile;
const blank = { job: '', model: '', effort: null, level: 'ask' as const, approver: 'ceo', extra: '' };
const project = engine.addProject(resolve(values.project));
const office = () => engine.state().teams[project.id]!;
const known = office().employees;
const idOf = (name: string): string => (name === 'PM' ? 'pm' : office().employees.find((employee) => employee.name === name)!.id);
engine.saveEmployee(project.id, { ...blank, name: 'PM', title: 'Project manager', provider: 'codex', ...team.pm, id: 'pm' });
for (const employee of team.employees) {
  const id = known.find((old) => old.name === employee.name)?.id;
  engine.saveEmployee(project.id, { ...blank, ...employee, approver: 'ceo', ...(id && { id }) });
}
for (const employee of team.employees) if (employee.approver && employee.approver !== 'ceo') engine.saveEmployee(project.id, { ...blank, ...employee, approver: idOf(employee.approver), id: idOf(employee.name) });
engine.setRoutes(project.id, (team.routes ?? team.employees.map((employee): [string, string] => ['PM', employee.name])).map(([from, to]) => ({ from: idOf(from), to: idOf(to) })));

const before = engine.events({ limit: 1 }).at(-1)?.seq ?? 0;
const names = new Map(office().employees.map((employee) => [employee.id, employee.name]));
const started = Date.now();
const input = createInterface({ input: process.stdin, output: process.stdout });
const print = (event: EngineEvent): void => {
  const who = event.employeeId ? names.get(event.employeeId) ?? event.employeeId : 'CEO';
  if (event.seq === null) return;
  console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)} ${who.padEnd(8)} ${(event.taskId ?? '').padEnd(3)} ${event.type.padEnd(16)} ${JSON.stringify(event.data).slice(0, 700)}`);
};
engine.subscribe((event) => {
  print(event);
  if (event.type === 'approval' && event.data['approver'] === 'ceo') {
    const id = String(event.data['id']);
    void (async () => {
      const said = values.yes ? 'y' : values.no ? 'n' : await input.question(`\n${names.get(event.employeeId ?? '')} asks: ${String(event.data['what'])}\nin ${String(event.data['folder'])}\nallow? [y]es once, [t]his task, [n]o: `);
      engine.answerApproval(id, said.startsWith('y') ? 'once' : said.startsWith('t') ? 'task' : 'refuse');
    })().catch((error: Error) => console.log(error.message));
  }
});

let quitting = false;
async function quit(code: number): Promise<never> {
  if (!quitting) {
    quitting = true;
    const events = engine.events({ after: before, limit: 5000 });
    await engine.close();
    if (values.log) writeFileSync(values.log, events.map((event) => hidePersonal(JSON.stringify(event))).join('\n') + '\n');
  }
  input.close();
  process.exit(code);
}
/** The log may be shared, so names of accounts and the home folder are taken out. */
const hidePersonal = (line: string): string => line.replaceAll(JSON.stringify(homedir()).slice(1, -1), '~').replaceAll(homedir().replaceAll('\\', '/'), '~').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>');
process.on('SIGINT', () => void quit(130));
process.on('SIGTERM', () => void quit(143));

const old = engine.state().conversations.filter((conversation) => conversation.projectId === project.id).at(-1);
const conversation = old && !values.new ? old : engine.newConversation(project.id, firstName(positionals[0]!));
/** Everyone is still, and stays so for a moment. */
const settled = (): Promise<void> => new Promise((done) => {
  let calm = 0;
  const timer = setInterval(() => {
    const { tasks } = engine.state(), { employees } = office();
    const pm = engine.busy({ projectId: project.id, id: 'pm' });
    calm = !pm && !employees.some((employee) => employee.taskId) && !tasks.some((task) => ['waiting', 'running', 'returned'].includes(task.status)) ? calm + 1 : 0;
    if (calm < 4) return;
    clearInterval(timer);
    done();
  }, 250);
});
for (const request of positionals) {
  engine.sendToPm(conversation.id, request);
  await settled();
}
for (const task of engine.state().tasks) console.log(`${task.id} ${names.get(task.to)} ${task.status} returns ${task.returns} ${((task.evidence?.ms ?? 0) / 1000).toFixed(0)} s ${task.evidence?.tokens ?? 0} tokens ${task.title}`);
await quit(0);
