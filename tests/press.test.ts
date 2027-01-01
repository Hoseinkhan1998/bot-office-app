// What may change under the mouse while it is pressed, and what may not.
import { describe, expect, it } from 'vitest';
import { still, type Pressed } from '../src/engine/press';

const thing = (more: Partial<Pressed> = {}): Pressed => ({ tag: 'a', type: '', role: '', text: 'Jobs', names: '', href: '', download: false, form: null, ...more });
const form = (more: Partial<NonNullable<Pressed['form']>> = {}): NonNullable<Pressed['form']> => ({ action: 'https://a.example/send', method: 'post', role: '', button: 'Send', fields: [{ name: 'Mail', type: 'text', value: 'x' }, { name: 'News', type: 'checkbox', value: '' }, { name: 'Red', type: 'radio', value: 'red' }, { name: 'Blue', type: 'radio', value: '' }], ...more });
const filled = (...values: string[]): NonNullable<Pressed['form']> => form({ fields: form().fields.map((one, i) => ({ ...one, value: values[i]! })) });
const box = (its: Pressed['form']): Pressed => thing({ tag: 'input', type: 'checkbox', text: '', names: 'News', form: its });

describe('a thing that is being pressed', () => {
  it('may turn: one box, or the radio buttons of its group, also through a label', () => {
    expect(still(box(form()), box(filled('x', 'yes', 'red', '')), [1])).toBe(true);
    expect(still(box(form()), box(filled('x', '', '', 'blue')), [2, 3])).toBe(true);
    expect(still(box(null), box(null), [])).toBe(true);
  });
  it('may not change another field on the way', () => {
    expect(still(box(form()), box(filled('y', 'yes', 'red', '')), [1])).toBe(false);
    expect(still(box(form()), box(filled('x', 'yes', '', 'blue')), [1])).toBe(false);
    expect(still(box(form()), box(form({ fields: form().fields.slice(1) })), [1])).toBe(false);
    expect(still(box(form()), box(filled('x', 'yes', 'red', '')), [])).toBe(false);
  });
  it('may get a mark at the end of its address, and no other place', () => {
    const at = (href: string): Pressed => thing({ href });
    expect(still(at('https://a.example/jobs'), at('https://a.example/jobs?lipi=1'), [])).toBe(true);
    expect(still(at('https://a.example/jobs?x=1'), at('https://a.example/jobs#there'), [])).toBe(true);
    for (const href of ['https://a.example/leave', 'https://b.example/jobs', 'http://a.example/jobs', 'https://a.example:8443/jobs', '']) expect(still(at('https://a.example/jobs'), at(href), [])).toBe(false);
    expect(still(at(''), at('https://a.example/jobs'), [])).toBe(false);
  });
  it('keeps its words, its kind and its role', () => {
    for (const more of [{ text: 'Leave' }, { names: 'Leave' }, { tag: 'button' }, { type: 'submit' }, { role: 'tab' }, { download: true }]) expect(still(thing(), thing(more), [])).toBe(false);
  });
  it('sends what it would have sent', () => {
    const button = (its: Pressed['form']): Pressed => thing({ tag: 'button', type: 'submit', form: its });
    for (const more of [{ action: 'https://a.example/pay' }, { action: 'https://a.example/send?to=b' }, { method: 'get' }, { button: 'Pay' }, { role: 'search' }]) expect(still(button(form()), button(form(more)), [])).toBe(false);
    expect(still(button(form()), button(null), [])).toBe(false);
  });
});
