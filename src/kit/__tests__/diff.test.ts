import { beforeEach, describe, expect, it } from 'vitest';
import { getArethesis } from '../../core/arethesis';
import '../elements/diff';
import type { Diff } from '../diff';
import { flush } from '../../../test/helpers';

async function mount(attrs: string): Promise<Diff> {
  document.body.innerHTML = `<a-diff ${attrs}></a-diff>`;
  await flush();
  return document.querySelector<Diff>('a-diff')!;
}

describe('<a-diff>', () => {
  beforeEach(() => void getArethesis());

  it('marks changes and sums them up', async () => {
    const el = await mount('before="The quick fox ran" after="The very slow fox ran"');
    expect(el.querySelector('.ar-diff__text')!.innerHTML).toBe('The <del>quick</del><ins>very slow</ins> fox ran');
    expect(el.summary).toBe('2 words added, 1 removed');
    expect(el.firstElementChild!.textContent).toBe(el.summary);
    expect(el.firstElementChild!.classList.contains('ar-visually-hidden')).toBe(true);
  });

  it('words its summary for every case', async () => {
    const el = await mount('');
    const summary = (a: string, b: string) => (el.compare(a, b), el.summary);
    expect(summary('a', 'a')).toBe('No changes');
    expect(summary('a', 'a b')).toBe('1 word added');
    expect(summary('a b c', 'a')).toBe('2 words removed');
    expect(summary('a b', 'a, b')).toBe('Only spacing or punctuation changed');
  });

  it('shows both versions side by side, and never parses the text as HTML', async () => {
    const el = await mount('layout="split"');
    el.compare('<b>old</b>', '<img src=x> new');
    const [before, after] = el.querySelectorAll('[role=group]');
    expect(before.getAttribute('aria-label')).toBe('Before');
    expect(before.querySelector('.ar-diff__text')!.textContent).toBe('<b>old</b>');
    expect(after.querySelector('.ar-diff__text')!.textContent).toBe('<img src=x> new');
    expect(el.querySelector('img, b')).toBeNull();
    expect(before.querySelector('ins')).toBeNull();
  });

  it('follows its attributes', async () => {
    const el = await mount('before="a" after="b"');
    el.compare('x', 'x');
    el.setAttribute('after', 'a');
    el.setAttribute('granularity', 'line');
    await flush();
    expect(el.parts).toEqual([{ type: 'equal', text: 'a' }]);
  });
});
