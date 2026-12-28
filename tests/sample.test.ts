import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/engine';
import { furnish, openShop, sampleTeam } from '../src/main/sample-story';
import { SAMPLE_MESSAGE, type Language } from '../src/shared/sample';
import type { EngineEvent } from '../src/shared/engine-types';
import { asked, root, until } from './office';

const PERSIAN = /[\u0600-\u06ff]/;
const open: Engine[] = [];
afterEach(async () => { for (const engine of open.splice(0)) await engine.close(); });

async function day(language: Language, patience = 5): Promise<{ engine: Engine; log: EngineEvent[]; shop: string; chat: string }> {
  const shop = join(root, 'sample', 'tea-shop');
  openShop(shop, language);
  const engine = await Engine.start({ file: join(root, 'sample', 'sample.sqlite'), places: join(root, 'sample', 'places'), stage: shop, adapters: { fake: sampleTeam(language, 0.004) }, tick: 20 });
  open.push(engine);
  const log: EngineEvent[] = [];
  engine.subscribe((event) => log.push(event));
  furnish(engine, shop, language, patience);
  return { engine, log, shop, chat: engine.state().conversations[0]!.id };
}
const over = (engine: Engine): boolean => {
  const { employees } = Object.values(engine.state().teams)[0]!;
  const tasks = engine.tasks();
  return tasks.length === 3 && tasks.every((task) => ['accepted', 'stopped', 'blocked', 'failed'].includes(task.status)) && employees.every((one) => !one.taskId && one.activity !== 'thinking');
};
const said = (log: EngineEvent[]): string[] => log.filter((event) => event.type === 'message' && event.data['from'] === 'pm').map((event) => String(event.data['text']));

describe('the sample day', () => {
  for (const language of ['en', 'fa'] as const) {
    it(`goes from the message to the accepted report by itself (${language})`, async () => {
      const { engine, log, shop, chat } = await day(language);
      engine.sendToPm(chat, SAMPLE_MESSAGE[language]);
      await until(() => over(engine), 120_000);
      const { employees } = Object.values(engine.state().teams)[0]!;
      const approvals = asked(join(root, 'sample', 'sample.sqlite'));
      const tasks = engine.tasks();
      expect(tasks.map((task) => task.status)).toEqual(['accepted', 'accepted', 'accepted']);
      expect(tasks.filter((task) => task.returns === 1)).toHaveLength(1);
      expect(approvals).toHaveLength(1);
      expect(approvals[0]!.status).toBe('allowed');
      // two people beside each other, then the question, the return and the end
      const states = log.filter((event) => event.type === 'task').map((event) => `${event.taskId} ${event.data['status']}`);
      const at = (what: string): number => { const found = states.indexOf(what); expect(found, what).toBeGreaterThanOrEqual(0); return found; };
      expect(at('T2 running')).toBeLessThan(at('T1 reported'));
      expect(at('T1 returned')).toBeLessThan(at('T1 accepted'));
      const report = tasks.find((task) => task.id === 'T1')!;
      expect(report.evidence!.unproven).toEqual([]);
      expect(report.evidence!.files.map((file) => file.path).sort()).toEqual(['index.html', 'shop.js', 'shop.test.js']);
      expect(readFileSync(join(shop, 'shop.js'), 'utf8')).toContain('a.price === null');
      // everybody speaks the language of the visitor, and everything is played
      const words = [...said(log), ...tasks.flatMap((task) => [task.title, task.brief, task.report!.summary]), ...employees.filter((one) => one.id !== 'pm').map((one) => one.name)];
      expect(words.length).toBeGreaterThan(10);
      for (const text of words) expect(PERSIAN.test(text), text).toBe(language === 'fa');
      expect(employees.every((one) => one.provider === 'fake')).toBe(true);
    });
  }

  it('goes on honestly when the visitor refuses, and answers free messages as a sample', async () => {
    const { engine, log, chat } = await day('en', 60_000);
    engine.sendToPm(chat, SAMPLE_MESSAGE.en);
    await until(() => engine.state().approvals.length > 0, 120_000);
    engine.answerApproval(engine.state().approvals[0]!.id, 'refuse');
    await until(() => over(engine), 120_000);
    expect(JSON.stringify(engine.tasks())).not.toContain('"approved":"allowed","result":"passed"');
    engine.sendToPm(chat, 'Build me a website');
    await until(() => said(log).at(-1)!.includes('sample office'), 120_000);
    engine.sendToPm(chat, SAMPLE_MESSAGE.en);
    await new Promise((done) => setTimeout(done, 300));
    expect(engine.tasks()).toHaveLength(3);
  });

  it('touches nothing outside its own folder and takes no other project', async () => {
    const { engine, shop, chat } = await day('en');
    expect(engine.addProject('C:\\Windows').folder).toBe(engine.state().projects[0]!.folder);
    expect(engine.state().projects).toHaveLength(1);
    expect(await engine.apart(engine.state().projects[0]!.id)).toBe('no-repo');
    engine.sendToPm(chat, SAMPLE_MESSAGE.en);
    await until(() => over(engine), 120_000);
    expect(readdirSync(join(root, 'project'))).toEqual([]);
    expect(existsSync(join(shop, '.git'))).toBe(false);
  });
});
