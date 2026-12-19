import { afterEach, describe, expect, it, vi } from 'vitest';
import { caretCompleteMixin, caretTrigger, type CaretCompleteInstance, type CaretCompleteOptions } from '../caret-complete';
import { topLayer } from '../../utils/layers';

const wait = (ms = 0) => new Promise(r => setTimeout(r, ms));
let instance: CaretCompleteInstance | null = null;

function mount(triggers: CaretCompleteOptions['triggers']): HTMLTextAreaElement {
  const ta = document.createElement('textarea');
  document.body.append(ta);
  ta.focus();
  instance = caretCompleteMixin(ta, { triggers });
  return ta;
}
const type = (ta: HTMLTextAreaElement, value: string, caret = value.length) => {
  ta.value = value;
  ta.setSelectionRange(caret, caret);
  ta.dispatchEvent(new InputEvent('input', { bubbles: true }));
};
const key = (ta: Element, k: string) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  ta.dispatchEvent(e);
  return e;
};
const options = () => Array.from(document.querySelectorAll('.ar-caret-complete [role=option]')).map(o => o.textContent);
const people = { trigger: '@', source: ['velvet', 'vera', 'bob'] };

interface Smiley { name: string; emoji: string }
const smileys = caretTrigger<Smiley>({ trigger: ':', pattern: /:([a-z]{2,})$/, source: [{ name: 'blush', emoji: '😊' }, { name: 'sob', emoji: '😭' }], insert: s => s.emoji });

describe('caret-complete', () => {
  afterEach(() => {
    instance?.destroy();
    instance = null;
  });

  it('suggests, moves and inserts', () => {
    const ta = mount([people, smileys]);
    type(ta, 'hi @ve');
    expect(options()).toEqual(['vera', 'velvet']);
    expect(ta.getAttribute('aria-activedescendant')).toBe(document.querySelector('[role=option]')!.id);
    expect(ta.getAttribute('aria-controls')).toBe(document.querySelector('[role=listbox]')!.id);
    expect(key(ta, 'ArrowDown').defaultPrevented).toBe(true);
    expect(document.querySelector('[aria-selected=true]')!.textContent).toBe('velvet');
    const picked = vi.fn();
    ta.addEventListener('caret-complete:select', e => picked(e.detail));
    expect(key(ta, 'Enter').defaultPrevented).toBe(true);
    expect(ta.value).toBe('hi @velvet ');
    expect(ta.selectionStart).toBe(11);
    expect(picked).toHaveBeenCalledWith({ item: 'velvet', trigger: '@' });
    expect(instance!.isOpen()).toBe(false);
    expect(key(ta, 'Enter').defaultPrevented).toBe(false);
    type(ta, ':bl tail', 3);
    key(ta, 'Tab');
    expect(ta.value).toBe('😊 tail');
  });

  it('only triggers at the start of a word', () => {
    const ta = mount([people, smileys]);
    type(ta, 'me@ve');
    expect(instance!.isOpen()).toBe(false);
    type(ta, 'a:bl');
    expect(instance!.isOpen()).toBe(false);
    type(ta, '(@ve');
    expect(instance!.isOpen()).toBe(true);
    type(ta, '@nobody-at-all');
    expect(instance!.isOpen()).toBe(false);
  });

  it('Escape closes it, as a layer, until the next trigger', () => {
    const ta = mount([people]);
    type(ta, '@v');
    expect(topLayer()?.kind).toBe('popup');
    expect(key(ta, 'Escape').defaultPrevented).toBe(true);
    expect(topLayer()).toBeNull();
    type(ta, '@ve');
    expect(instance!.isOpen()).toBe(false);
    type(ta, '@ve @ve');
    expect(instance!.isOpen()).toBe(true);
  });

  it('searches after a pause, drops stale answers and reports errors', async () => {
    const calls: Array<{ q: string; signal: AbortSignal; answer: (v: string[]) => void; fail: (e: unknown) => void }> = [];
    const ta = mount([{ trigger: '@', debounce: 5, source: (q, signal) => new Promise<string[]>((answer, fail) => void calls.push({ q, signal, answer, fail })) }]);
    type(ta, '@v');
    type(ta, '@ve');
    await wait(15);
    expect(calls.map(c => c.q)).toEqual(['ve']);
    expect(ta.getAttribute('aria-busy')).toBe('true');
    type(ta, '@vel');
    expect(calls[0].signal.aborted).toBe(true);
    calls[0].answer(['stale']);
    await wait(15);
    expect(options()).toEqual([]);
    calls[1].answer(['velvet', 'velma']);
    await wait();
    expect(options()).toEqual(['velvet', 'velma']);
    expect(ta.hasAttribute('aria-busy')).toBe(false);
    // Narrowed down at once, before the next answer.
    type(ta, '@velm');
    expect(options()).toEqual(['velma']);
    const error = vi.fn();
    ta.addEventListener('caret-complete:error', e => error(e.detail.error.message));
    await wait(15);
    calls[2].fail('offline');
    await wait();
    expect(error).toHaveBeenCalledWith('offline');
    expect(instance!.isOpen()).toBe(false);
  });

  it('picks with the mouse, closes on blur, and cleans up', () => {
    const ta = mount([people]);
    type(ta, '@bo');
    document.querySelector<HTMLElement>('[role=option]')!.click();
    expect(ta.value).toBe('@bob ');
    type(ta, '@bo');
    ta.dispatchEvent(new FocusEvent('blur'));
    expect(instance!.isOpen()).toBe(false);
    instance!.destroy();
    expect(ta.hasAttribute('aria-autocomplete')).toBe(false);
    type(ta, '@bo');
    expect(options()).toEqual([]);
    expect(() => caretCompleteMixin(document.createElement('div'), { triggers: [] })).toThrow('textarea');
  });
});
