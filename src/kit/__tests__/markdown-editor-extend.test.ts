import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getArethesis } from '../../core/arethesis';
import '../elements/markdown-editor';
import type { MarkdownEditor, MarkdownFilesContext, MarkdownPlaceholder } from '../markdown-editor';
import { shortcutList } from '../../utils/shortcuts';

const wait = (ms = 0) => new Promise(r => setTimeout(r, ms));

async function mount(value = '', setup: (ed: MarkdownEditor, ta: HTMLTextAreaElement) => void = () => {}): Promise<{ ed: MarkdownEditor; ta: HTMLTextAreaElement }> {
  const ed = document.createElement('a-markdown-editor') as MarkdownEditor;
  const ta = document.createElement('textarea');
  ta.value = value;
  ed.append(ta);
  setup(ed, ta);
  document.body.append(ed);
  await ed.ready;
  await wait();
  ta.focus();
  return { ed, ta };
}
const type = (ta: HTMLTextAreaElement, value: string, caret = value.length) => {
  ta.value = value;
  ta.setSelectionRange(caret, caret);
  ta.dispatchEvent(new InputEvent('input', { bubbles: true }));
};
const key = (el: Element, k: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(e);
  return e;
};
const ids = (ed: Element) => Array.from(ed.querySelectorAll<HTMLElement>('[data-command]')).map(b => b.dataset.command);
const stops = (ed: Element) => Array.from(ed.querySelectorAll<HTMLElement>('[role=toolbar] button')).filter(b => b.tabIndex === 0);
const file = (name: string) => new File(['x'], name, { type: 'image/png' });

describe('editor commands', () => {
  beforeEach(() => void getArethesis());

  it('adds, places, replaces and removes toolbar commands', async () => {
    const run = vi.fn();
    const { ed } = await mount('', e => e.addCommand({ id: 'spoiler', label: 'Spoiler', icon: '<svg></svg>', shortcut: 'Mod+Shift+S', after: 'quote', run }));
    expect(ids(ed).slice(4, 8)).toEqual(['heading', 'quote', 'spoiler', 'bullet']);
    const button = ed.querySelector<HTMLButtonElement>('[data-command=spoiler]')!;
    expect(button.title).toBe('Spoiler (Ctrl+Shift+S)');
    expect(button.querySelector('svg')).not.toBeNull();
    button.click();
    expect(run).toHaveBeenCalledWith(ed);
    ed.addCommand({ id: 'smiley', label: 'Smiley', icon: '☺', run });
    expect(ids(ed).at(-1)).toBe('smiley');
    expect(ed.removeCommand('task')).toBe(true);
    expect(ed.removeCommand('task')).toBe(false);
    expect(ids(ed)).not.toContain('task');
    for (const id of ['bold', 'italic', 'strike', 'code']) ed.removeCommand(id);
    // No separator left dangling at the start, and one tab stop.
    expect(ed.querySelector('[role=toolbar]')!.firstElementChild!.tagName).toBe('BUTTON');
    expect(stops(ed)).toHaveLength(1);
    ed.addCommand({ id: 'quote', label: '<b>Quote</b>', run });
    expect(ids(ed).filter(i => i === 'quote')).toHaveLength(1);
    expect(ed.querySelector('[data-command=quote]')!.innerHTML).toBe('&lt;b&gt;Quote&lt;/b&gt;');
  });

  it('runs shortcuts in the editor only, and lists them in help', async () => {
    const run = vi.fn();
    const { ed, ta } = await mount('');
    ed.addCommand({ id: 'spoiler', label: 'Spoiler', shortcut: 'Mod+Shift+S', run });
    const listed = () => shortcutList().flatMap(g => g.shortcuts).some(s => s.label === 'Spoiler');
    expect(listed()).toBe(true);
    expect(key(ta, 'S', { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(true);
    key(document.body, 'S', { ctrlKey: true, shiftKey: true });
    expect(run).toHaveBeenCalledTimes(1);
    ed.removeCommand('spoiler');
    expect(listed()).toBe(false);
    expect(() => ed.addCommand({ id: 'x', label: 'X', shortcut: 'Nope+X', run })).toThrow('modifier');
    expect(ids(ed)).not.toContain('x');
    // Replacing or removing a built-in command takes its keys with it.
    ed.addCommand({ id: 'bold', label: 'Bold', shortcut: 'Mod+B', run });
    key(ta, 'b', { ctrlKey: true });
    expect(run).toHaveBeenCalledTimes(2);
    expect(ta.value).toBe('');
    ed.removeCommand('italic');
    expect(key(ta, 'i', { ctrlKey: true }).defaultPrevented).toBe(false);
  });

  it('still works after being moved in the page', async () => {
    const run = vi.fn();
    const { ed, ta } = await mount('x', e => e.addCommand({ id: 'c', label: 'C', shortcut: 'Mod+Shift+C', run }));
    const box = document.createElement('div');
    document.body.append(box);
    box.append(ed);
    await wait();
    ed.querySelector<HTMLElement>('[data-command=c]')!.click();
    key(ta, 'C', { ctrlKey: true, shiftKey: true });
    expect(run).toHaveBeenCalledTimes(2);
    ta.setSelectionRange(0, 1);
    ed.querySelector<HTMLElement>('[data-command=bold]')!.click();
    expect(ta.value).toBe('**x**');
  });

  it('wrapSelection and insertText are one undo step each, even while typing', async () => {
    const { ed, ta } = await mount('');
    type(ta, 'one\ntwo');
    ta.setSelectionRange(5, 6);
    ed.wrapSelection(':::spoiler\n', '\n:::', { block: true });
    expect(ta.value).toBe('one\n:::spoiler\ntwo\n:::');
    expect(ta.value.slice(ta.selectionStart, ta.selectionEnd)).toBe('two');
    ed.wrapSelection(':::spoiler\n', '\n:::', { block: true });
    expect(ta.value).toBe('one\ntwo');
    ta.setSelectionRange(7, 7);
    ed.insertText(' :)', { select: [1, 3] });
    expect(ta.value.slice(ta.selectionStart, ta.selectionEnd)).toBe(':)');
    ed.undo();
    expect(ta.value).toBe('one\ntwo');
    ta.setSelectionRange(0, 0);
    ed.wrapSelection('||');
    expect(ta.value).toBe('||text||one\ntwo');
  });
});

describe('editor preview renderer', () => {
  beforeEach(() => void getArethesis());
  const preview = (ed: Element) => ed.querySelector<HTMLElement>('.ar-md__preview')!;

  it('aborts stale renders and sanitizes the result', async () => {
    const calls: Array<{ source: string; signal: AbortSignal; answer: (html: string) => void }> = [];
    const { ed, ta } = await mount('a', e => {
      e.previewDebounce = 1;
      e.previewSanitize = { preset: 'ugc' };
      e.previewRenderer = (source, { signal }) => new Promise(answer => void calls.push({ source, signal, answer }));
    });
    await wait(10);
    expect(preview(ed).getAttribute('aria-busy')).toBe('true');
    type(ta, 'ab');
    expect(calls[0].signal.aborted).toBe(true);
    await wait(10);
    calls[0].answer('stale');
    calls[1].answer('<details><summary>S</summary>x</details><script>1</script><img src="x">');
    await wait();
    expect(preview(ed).innerHTML).toBe('<details><summary>S</summary>x</details>');
    expect(preview(ed).hasAttribute('aria-busy')).toBe(false);
    // Switching views doesn't ask again for the same text.
    ed.layout = 'write';
    ed.layout = 'preview';
    await wait(10);
    expect(calls).toHaveLength(2);
    // Text that was cut off half way is rendered again.
    type(ta, 'abc');
    await wait(10);
    type(ta, 'abcd');
    type(ta, 'abc');
    await wait(10);
    expect(calls.map(c => c.source)).toEqual(['a', 'ab', 'abc', 'abc']);
  });

  it('keeps the last good preview on error', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let fail = false;
    const { ed, ta } = await mount('good', e => {
      e.previewDebounce = 1;
      e.previewRenderer = source => {
        if (fail) throw new Error('down');
        return `<p>${source}</p>`;
      };
    });
    await wait(10);
    fail = true;
    type(ta, 'better');
    await wait(10);
    expect(preview(ed).textContent).toBe('Preview unavailablegood');
    expect(warn).toHaveBeenCalled();
    fail = false;
    type(ta, 'best');
    await wait(10);
    expect(preview(ed).textContent).toBe('best');
    ed.previewRenderer = null;
    await wait(10);
    expect(preview(ed).querySelector('[data-line]')).not.toBeNull();
  });
});

describe('editor files', () => {
  beforeEach(() => void getArethesis());

  async function withPlaceholders(value: string, caret: number) {
    const { ed, ta } = await mount(value);
    let ctx!: MarkdownFilesContext;
    let done!: () => void;
    let fail!: (e: unknown) => void;
    ed.onFiles = (_files, context) => ((ctx = context), new Promise<void>((a, b) => ([done, fail] = [a, b])));
    ta.setSelectionRange(caret, caret);
    const finished = ed.addFiles([file('a.png')]);
    return { ed, ta, finished, insert: (t: string): MarkdownPlaceholder => ctx.insertPlaceholder(t), done: () => done(), fail: (e: unknown) => fail(e) };
  }

  it('follows the placeholder through edits before, after, at its edges and inside', async () => {
    const { ta, insert } = await withPlaceholders('say ', 4);
    const ph = insert('![Up]()');
    expect(ta.value).toBe('say ![Up]()');
    expect(ta.selectionStart).toBe(11);
    type(ta, 'I say ![Up]()', 2);
    type(ta, 'I say ![Up]()!', 14);
    type(ta, 'I say !![Up]()!', 7); // the same character as the placeholder's first
    type(ta, 'I say !![Upx]()!', 12); // inside it
    expect(ph.replace('![a](attachment:1)')).toBe(true);
    expect(ta.value).toBe('I say !![a](attachment:1)!');
    expect(ph.replace('again')).toBe(false);
  });

  it('keeps the caret, and undo takes out the image, not the placeholder', async () => {
    const { ed, ta, insert } = await withPlaceholders('', 0);
    type(ta, 'x ');
    const ph = insert('![Up]()');
    type(ta, 'x ![Up]() more');
    ta.setSelectionRange(14, 14);
    ph.replace('![a](attachment:123)');
    expect(ta.value).toBe('x ![a](attachment:123) more');
    expect(ta.selectionStart).toBe(ta.value.length);
    ed.undo();
    expect(ta.value).toBe('x  more');
    ed.undo();
    expect(ta.value).toBe('x ');
    ed.undo();
    expect(ta.value).toBe('');
    ed.redo();
    ed.redo();
    ed.redo();
    expect(ta.value).toBe('x ![a](attachment:123) more');
  });

  it('undo during an upload leaves the placeholder alone', async () => {
    const { ed, ta, insert } = await withPlaceholders('', 0);
    type(ta, 'x ');
    const ph = insert('[up]');
    ed.undo();
    expect(ta.value).toBe('[up]');
    ph.replace('done');
    expect(ta.value).toBe('done');
  });

  it('puts later files on the next line, and removes failed ones cleanly', async () => {
    const { ed, ta, insert, fail, finished } = await withPlaceholders('ab', 1);
    const errors: string[] = [];
    ed.on<{ error: Error }>('editor:error', ({ error }) => void errors.push(error.message));
    insert('[1]').replace('one');
    ta.setSelectionRange(0, 0); // the caret has moved on
    const second = insert('[2]');
    expect(ta.value).toBe('aone\n[2]b');
    expect(ta.selectionStart).toBe(0);
    second.remove();
    expect(ta.value).toBe('aoneb');
    fail(new Error("Couldn't upload"));
    await finished;
    expect(errors).toEqual(["Couldn't upload"]);
  });

  it('does not bring back a placeholder someone deleted', async () => {
    const { ta, insert } = await withPlaceholders('a', 1);
    const ph = insert('[up]');
    type(ta, 'a');
    expect(ph.replace('img')).toBe(false);
    expect(ta.value).toBe('a');
  });

  it('takes pasted files, but not the picture Office puts beside text', async () => {
    const { ed, ta } = await mount('');
    const got: string[] = [];
    const paste = (files: File[], text = '') => {
      const e = new Event('paste', { bubbles: true, cancelable: true });
      Object.assign(e, { clipboardData: { files, getData: () => text } });
      ta.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(paste([file('a.png')])).toBe(false); // nobody to take them
    ed.onFiles = files => void got.push(...files.map(f => f.name));
    expect(paste([file('b.png')])).toBe(true);
    expect(paste([file('c.png')], 'cells')).toBe(false);
    ta.readOnly = true;
    expect(paste([file('d.png')])).toBe(false);
    expect(got).toEqual(['b.png']);
  });

  it('takes dropped files', async () => {
    const { ed, ta } = await mount('');
    const got: string[] = [];
    ed.onFiles = files => void got.push(...files.map(f => f.name));
    const fire = (name: string) => {
      const e = new Event(name, { bubbles: true, cancelable: true });
      Object.assign(e, { dataTransfer: { files: [file('a.png')], types: ['Files'], dropEffect: 'none' }, clientX: 0, clientY: 0, relatedTarget: null });
      ta.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(fire('dragover')).toBe(true);
    expect(ed.querySelector('.is-dropping')).not.toBeNull();
    expect(fire('drop')).toBe(true);
    expect(ed.querySelector('.is-dropping')).toBeNull();
    expect(got).toEqual(['a.png']);
  });
});

describe('editor counter', () => {
  beforeEach(() => void getArethesis());

  it('mirrors maxlength, and warns near the limit', async () => {
    const { ed, ta } = await mount('12345', (_e, t) => t.setAttribute('maxlength', '10'));
    const counter = () => ed.querySelector('.ar-md__counter');
    expect(counter()!.textContent).toBe('5 / 10');
    expect(ta.getAttribute('aria-describedby')).toBe(counter()!.firstElementChild!.id);
    expect(counter()!.className).toBe('ar-md__counter');
    type(ta, '123456789');
    expect(counter()!.classList.contains('is-near')).toBe(true);
    expect(counter()!.querySelector('[aria-live=polite]')!.textContent).toBe('');
    await wait(1050);
    expect(counter()!.querySelector('[aria-live=polite]')!.textContent).toBe('9 of 10 characters');
    type(ta, '12345678901');
    expect(counter()!.classList.contains('is-over')).toBe(true);
    ed.setAttribute('maxlength', '60000');
    expect(ta.maxLength).toBe(60000);
    expect(counter()!.firstElementChild!.textContent).toBe('11 / 60,000');
    ed.removeAttribute('maxlength');
    expect(counter()).toBeNull();
    expect(ta.hasAttribute('aria-describedby')).toBe(false);
  });
});
