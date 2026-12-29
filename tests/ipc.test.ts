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
    expect(inputProblem('saveEmployee', ['P1', person])).toBeNull();
    expect(inputProblem('saveEmployee', ['P1', { ...person, effort: null }])).toBeNull();
    expect(inputProblem('setRoutes', ['P1', [{ from: 'pm', to: 'a' }]])).toBeNull();
    // a plain no to proposed people, and a wish instead of it
    expect(inputProblem('declineProposed', ['H1', null])).toBeNull();
    expect(inputProblem('declineProposed', ['H1', 'smaller'])).toBeNull();
    expect(inputProblem('declineProposed', ['H1', ''])).not.toBeNull();
    expect(inputProblem('hireProposed', ['H1'])).not.toBeNull();
    expect(inputProblem('stopEmployee', [{ projectId: 'P1', id: 'E1' }])).toBeNull();
    expect(inputProblem('settleProject', ['D:/x', { from: null, alone: true, free: false }])).toBeNull();
    expect(inputProblem('state', [])).toBeNull();
    expect(inputProblem('sendToPm', ['C1', 'hi'])).toBeNull();
    expect(inputProblem('saveEmployee', ['P1', { ...person, desk: null, role: 'writer' }])).toBeNull();
  });
  it('takes only names of chats to delete, pin and save', () => {
    expect(inputProblem('deleteConversations', [['C1', 'C2'], false])).toBeNull();
    expect(inputProblem('deleteConversations', [['C1'], true, ['F1']])).toBeNull();
    for (const wrong of [['C1', false], [['C1']], [[1], false], [['C1'], 'yes'], [['C1'], true, [{}]]]) expect(inputProblem('deleteConversations', wrong)).not.toBeNull();
    expect(inputProblem('beforeDelete', [['C1']])).toBeNull();
    expect(inputProblem('changeConversation', ['C1', { pinned: true, unread: false, out: true }])).toBeNull();
    expect(inputProblem('changeConversation', ['C1', { pinned: 5 }])).not.toBeNull();
    // no place on the disk comes from the window
    expect(inputProblem('saveConversation', ['C1', 'C:/x.md'])).not.toBeNull();
    expect(inputProblem('showFolder', ['P1'])).toBeNull();
  });
  it('takes no person, line or site without the project', () => {
    expect(inputProblem('saveEmployee', [person])).not.toBeNull();
    expect(inputProblem('setRoutes', [[{ from: 'pm', to: 'a' }]])).not.toBeNull();
    expect(inputProblem('setCards', [[{ id: 'a', x: 1, y: 1 }]])).not.toBeNull();
    expect(inputProblem('forgetSite', ['shop.example'])).not.toBeNull();
    for (const method of ['stopEmployee', 'removeEmployee'] as const) for (const one of ['E1', { id: 'E1' }, { projectId: 'P1' }]) expect(inputProblem(method, [one])).not.toBeNull();
  });
  it('refuses wrong types, extra fields, extra values and the scripted tool', () => {
    expect(inputProblem('saveEmployee', ['P1', { ...person, command: 'calc' }])).toMatch(/not a known field/);
    expect(inputProblem('saveEmployee', ['P1', { ...person, provider: 'fake' }])).toMatch(/one of/);
    expect(inputProblem('saveEmployee', ['P1', null])).toMatch(/object/);
    expect(inputProblem('addProject', ['C:/'])).toMatch(/needs 0/);
    expect(inputProblem('answerApproval', ['A1', 'always'])).toMatch(/one of/);
    expect(inputProblem('events', [{ limit: Number.NaN }])).toMatch(/finite/);
    expect(inputProblem('answerQuestion', ['Q1', '   '])).toMatch(/empty/);
    expect(inputProblem('sendToPm', ['C1', 'x', [{ name: 'a', mime: 'text/html', data: '' }]])).toMatch(/one of/);
    expect(inputProblem('saveEmployee', ['P1', { ...person, look: { color: 'red' } }])).not.toBeNull();
  });
});
