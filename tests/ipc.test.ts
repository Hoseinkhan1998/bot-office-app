import { describe, expect, it, vi } from 'vitest';
import { METHODS } from '../src/shared/ipc';

vi.mock('electron', () => ({ app: {}, Notification: {}, shell: {}, BrowserWindow: {}, dialog: {}, ipcMain: {} }));
const { INPUTS, inputProblem } = await import('../src/main/engine');

const person = { name: 'Sara', title: 'Developer', job: '', provider: 'codex', model: 'm', effort: 'low', level: 'ask', approver: 'ceo', extra: '' };

describe('what the window may send', () => {
  it('has a rule for every call', () => {
    expect(Object.keys(INPUTS).sort()).toEqual([...METHODS].sort());
  });
  it('lets correct input through', () => {
    expect(inputProblem('saveEmployee', [person])).toBeNull();
    expect(inputProblem('saveEmployee', [{ ...person, effort: null }])).toBeNull();
    expect(inputProblem('setRoutes', [[{ from: 'pm', to: 'a' }]])).toBeNull();
    expect(inputProblem('state', [])).toBeNull();
    expect(inputProblem('sendToPm', ['C1', 'hi'])).toBeNull();
    expect(inputProblem('saveEmployee', [{ ...person, desk: null, projects: null, role: 'writer' }])).toBeNull();
  });
  it('refuses wrong types, extra fields, extra values and the scripted tool', () => {
    expect(inputProblem('saveEmployee', [{ ...person, command: 'calc' }])).toMatch(/not a known field/);
    expect(inputProblem('saveEmployee', [{ ...person, provider: 'fake' }])).toMatch(/one of/);
    expect(inputProblem('saveEmployee', [null])).toMatch(/object/);
    expect(inputProblem('addProject', ['C:/'])).toMatch(/needs 0/);
    expect(inputProblem('answerApproval', ['A1', 'always'])).toMatch(/one of/);
    expect(inputProblem('events', [{ limit: Number.NaN }])).toMatch(/finite/);
    expect(inputProblem('answerQuestion', ['Q1', '   '])).toMatch(/empty/);
    expect(inputProblem('sendToPm', ['C1', 'x', [{ name: 'a', mime: 'text/html', data: '' }]])).toMatch(/one of/);
    expect(inputProblem('saveEmployee', [{ ...person, look: { color: 'red' } }])).not.toBeNull();
  });
});
