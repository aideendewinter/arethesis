/**
 * `caret-complete`: suggestions at the caret of a textarea, for `@mentions`,
 * `:smileys:` and the like.
 *
 * ```ts
 * caretCompleteMixin(textarea, {
 *   triggers: [
 *     caretTrigger<Member>({
 *       trigger: '@',
 *       source: (q, signal) => searchMembers(q, signal),
 *       render: m => m.handle,
 *       insert: m => `@${m.handle} `,
 *     }),
 *     caretTrigger<Smiley>({ trigger: ':', pattern: /:([a-z0-9_+-]{2,})$/, source: smileys, insert: s => s.emoji }),
 *   ],
 * });
 * ```
 *
 * - A trigger counts at the start of a word, so `me@example.com` and `10:30`
 *   don't open the list.
 * - Lists are filtered with fuzzy matching. Functions are called after a
 *   pause in typing, and their signal aborts when a newer search starts.
 * - Keys, while the list is open: Down and Up move, Enter and Tab pick, and
 *   Escape closes it until the next trigger. Focus never leaves the textarea.
 *   With nothing to suggest the list closes, and the keys are the textarea's.
 *
 * It works on any `<textarea>` or text `<input>`, including the one inside
 * `<a-markdown-editor>`.
 *
 * Events (on the element): `caret-complete:select` (`{ item, trigger }`) and
 * `caret-complete:error` (`{ error, trigger }`).
 *
 * @module mixins/caret-complete
 */

import type { MixinInstance } from './types';
import { announce, emit } from './utils';
import { attachPopup, popupHost } from './popup';
import { caretCoordinates } from '../realtime/collab/cursor-overlay';
import { uniqueId } from '../utils/dom';
import { toError } from '../utils/errors';
import { fuzzyFilter, highlightMatch } from '../utils/fuzzy';
import { getPath } from '../utils/path';

/** Something to suggest: a string, or an object of yours. */
export type CaretItem = string | object;

/** What opens the list, where its suggestions come from, and what picking one inserts. */
export interface CaretTrigger<T extends CaretItem = CaretItem> {
  /** The character that starts it, such as `'@'`. */
  trigger: string;
  /**
   * Matched against the line up to the caret, so end it with `$`. The first
   * group is the query. @default the trigger, then 1 to 32 letters, digits, `_`, `.`, `+` or `-`
   */
  pattern?: RegExp;
  /** The suggestions: a list, or a function of the query. Its signal aborts when a newer search starts. */
  source: readonly T[] | ((query: string, signal: AbortSignal) => readonly T[] | Promise<readonly T[]>);
  /** What an option shows: text, or a node. @default the item's text */
  render?(item: T): string | Node;
  /** The text to match, best first, for lists. @default what `render` shows, then the item itself or its `label`, `name` or `title` */
  match?(item: T): string | string[];
  /** The text that replaces the trigger and query. @default the trigger, the item's text and a space */
  insert?(item: T): string;
  /** Wait this long after typing before calling a `source` function, in ms. @default 150 */
  debounce?: number;
  /** Most options shown. @default 8 */
  limit?: number;
}

/** Options for the `caret-complete` mixin. */
export interface CaretCompleteOptions {
  /** What to complete. Required. Wrap each in {@link caretTrigger} to type its callbacks. */
  triggers: readonly CaretTrigger[];
  /** The list's accessible name. @default 'Suggestions' */
  label?: string;
}

/** The instance returned by {@link caretCompleteMixin}. */
export interface CaretCompleteInstance extends MixinInstance<CaretCompleteOptions> {
  /** Whether the list is showing. */
  isOpen(): boolean;
  /** Close the list and drop a running search. */
  close(): void;
}

/** Returns the trigger as it is, with `T` typing its callbacks: `caretTrigger<Member>({ … })`. */
export function caretTrigger<T extends CaretItem>(trigger: CaretTrigger<T>): CaretTrigger {
  return trigger as CaretTrigger;
}

/** A trigger and query at the caret. */
interface Match {
  trigger: CaretTrigger;
  /** Where the trigger starts. */
  start: number;
  /** The caret. */
  end: number;
  query: string;
}

type Shown = { item: CaretItem; indices?: number[] };

function defaultPattern(trigger: string): RegExp {
  return new RegExp(`${trigger.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([\\p{L}\\p{N}_.+-]{1,32})$`, 'u');
}

/**
 * Suggest completions at the caret of a textarea or text input.
 *
 * @param element - The `<textarea>` or `<input>`.
 * @param options - See {@link CaretCompleteOptions}.
 */
export function caretCompleteMixin(element: HTMLElement, options: CaretCompleteOptions): CaretCompleteInstance {
  if (!(element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement)) throw new Error('caret-complete mixin needs a <textarea> or <input>');
  if (!Array.isArray(options?.triggers)) throw new Error('caret-complete mixin needs a `triggers` array');
  const field = element;
  const triggers = (options.triggers as readonly CaretTrigger[]).map(t => ({ config: t, pattern: t.pattern ?? defaultPattern(t.trigger) }));
  const controller = new AbortController();
  const { signal } = controller;

  const list = document.createElement('ul');
  list.id = uniqueId('ar-caret-complete');
  list.className = 'ar-combobox__list ar-caret-complete';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', options.label ?? 'Suggestions');

  let match: Match | null = null;
  let shown: Shown[] = [];
  let active = -1;
  /** What the last search found, to narrow down while the next one runs. */
  let found: { trigger: CaretTrigger; start: number; items: readonly CaretItem[] } | null = null;
  /** Where a list was closed with Escape, or a pick made: it stays closed there. */
  let dismissed = -1;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let search: AbortController | null = null;

  const popup = attachPopup(list, {
    // Under the trigger character. (Popups center on their anchor: one as wide as the list lines up its start.)
    anchor: () => {
      const box = field.getBoundingClientRect();
      const at = caretCoordinates(field, match?.start ?? 0);
      return new DOMRect(box.left + at.left - field.scrollLeft, box.top + at.top - field.scrollTop, list.offsetWidth, at.height);
    },
    placement: 'bottom',
    gap: 4,
  });

  const before = field.getAttribute('aria-autocomplete');
  field.setAttribute('aria-autocomplete', 'list');

  function textOf(item: CaretItem): string {
    if (typeof item === 'string') return item;
    const text = getPath(item, 'label') ?? getPath(item, 'name') ?? getPath(item, 'title');
    return text === undefined || text === null ? '' : String(text);
  }

  const labelOf = (trigger: CaretTrigger, item: CaretItem): string | Node => trigger.render?.(item) ?? (textOf(item) || insertOf(trigger, item));
  const insertOf = (trigger: CaretTrigger, item: CaretItem): string => trigger.insert?.(item) ?? `${trigger.trigger}${textOf(item)} `;

  /** The trigger and query the caret is at the end of. */
  function find(): Match | null {
    const end = field.selectionStart;
    if (end === null || end !== field.selectionEnd || field.readOnly || field.disabled) return null;
    const lineStart = field.value.lastIndexOf('\n', end - 1) + 1;
    const line = field.value.slice(lineStart, end);
    for (const { config, pattern } of triggers) {
      pattern.lastIndex = 0;
      const m = pattern.exec(line);
      if (!m || m.index + m[0].length !== line.length) continue;
      if (/[\p{L}\p{N}_]$/u.test(line.slice(0, m.index))) continue;
      return { trigger: config, start: lineStart + m.index, end, query: m[1] ?? m[0] };
    }
    return null;
  }

  /** The text an item is matched by. */
  function matchText(trigger: CaretTrigger, item: CaretItem): string | string[] {
    if (trigger.match) return trigger.match(item);
    const label = trigger.render?.(item);
    const texts = [typeof label === 'string' ? label : '', textOf(item)].filter(Boolean);
    return texts.length ? texts : insertOf(trigger, item);
  }

  const filter = (m: Match, items: readonly CaretItem[]): Shown[] =>
    fuzzyFilter(m.query, [...items], item => matchText(m.trigger, item)).map(r => ({ item: r.item, indices: r.field === 0 ? r.match.indices : undefined }));

  function cancelSearch(): void {
    if (timer) clearTimeout(timer);
    timer = null;
    search?.abort();
    search = null;
    field.removeAttribute('aria-busy');
  }

  function hide(): void {
    popup.hide();
    list.remove();
    shown = [];
    active = -1;
    field.removeAttribute('aria-controls');
    field.removeAttribute('aria-activedescendant');
  }

  function close(): void {
    cancelSearch();
    hide();
    match = null;
    found = null;
  }

  function setActive(index: number): void {
    active = index;
    Array.from(list.children).forEach((li, i) => {
      li.classList.toggle('is-active', i === index);
      li.setAttribute('aria-selected', String(i === index));
    });
    const li = list.children[index];
    if (!li) return;
    field.setAttribute('aria-activedescendant', li.id);
    li.scrollIntoView?.({ block: 'nearest' });
  }

  function show(results: Shown[], settled: boolean): void {
    const { trigger } = match!;
    shown = results.slice(0, trigger.limit ?? 8);
    if (!shown.length) {
      hide();
      return;
    }
    list.replaceChildren(...shown.map(({ item, indices }, i) => {
      const li = document.createElement('li');
      li.id = `${list.id}-${i}`;
      li.className = 'ar-combobox__option';
      li.setAttribute('role', 'option');
      const label = labelOf(trigger, item);
      // The letters that matched, if what's shown is what was matched.
      const matched = matchText(trigger, item);
      if (typeof label === 'string') li.append(...highlightMatch(label, label === (Array.isArray(matched) ? matched[0] : matched) ? indices : undefined));
      else li.append(label);
      return li;
    }));
    const host = popupHost(field);
    if (list.parentElement !== host) host.append(list);
    popup.show();
    field.setAttribute('aria-controls', list.id);
    setActive(0);
    if (settled) announce(`${shown.length} ${shown.length === 1 ? 'suggestion' : 'suggestions'}`);
  }

  async function run(m: Match, source: (query: string, signal: AbortSignal) => readonly CaretItem[] | Promise<readonly CaretItem[]>): Promise<void> {
    const current = new AbortController();
    search = current;
    field.setAttribute('aria-busy', 'true');
    try {
      const items = await source(m.query, current.signal);
      if (search !== current) return;
      found = { trigger: m.trigger, start: m.start, items };
      // In the source's order: it knows best. Fuzzy matching only finds the letters to highlight.
      show(items.map(item => ({ item, indices: filter(m, [item])[0]?.indices })), true);
    } catch (error) {
      if (search !== current) return;
      hide();
      emit(field, 'caret-complete:error', { error: toError(error), trigger: m.trigger.trigger });
    } finally {
      if (search === current) {
        search = null;
        field.removeAttribute('aria-busy');
      }
    }
  }

  function update(): void {
    const next = find();
    if (!next || next.start !== dismissed) dismissed = -1;
    if (!next || dismissed >= 0) {
      close();
      return;
    }
    cancelSearch();
    match = next;
    const { source } = next.trigger;
    if (typeof source !== 'function') {
      show(filter(next, source), true);
      return;
    }
    // Until the search comes back, narrow down what the last one found.
    const known = found?.trigger === next.trigger && found.start === next.start ? filter(next, found.items) : [];
    show(known, false);
    timer = setTimeout(() => {
      timer = null;
      void run(next, source);
    }, next.trigger.debounce ?? 150);
  }

  function pick(index: number): void {
    const entry = shown[index];
    // Where the caret is now: the query may have grown since the list was drawn.
    const at = find();
    if (!entry || !match || !at || at.start !== match.start) {
      close();
      return;
    }
    const { trigger } = match;
    const text = insertOf(trigger, entry.item);
    close();
    dismissed = at.start;
    field.focus();
    field.setSelectionRange(at.start, at.end);
    // execCommand is the only way to keep the browser's own undo working. It fires `input` itself.
    if (!text || !document.execCommand?.('insertText', false, text)) {
      field.setRangeText(text, at.start, at.end, 'end');
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: text }));
    }
    emit(field, 'caret-complete:select', { item: entry.item, trigger: trigger.trigger });
  }

  field.addEventListener('input', e => {
    if (!(e as InputEvent).isComposing) update();
  }, { signal });
  field.addEventListener('compositionend', update, { signal });
  // Capturing, to come before the element's own keys (Enter continuing a list, Escape closing a find bar).
  field.addEventListener('keydown', (e: Event) => {
    const { key, isComposing, ctrlKey, metaKey, altKey, shiftKey } = e as KeyboardEvent;
    if (!popup.isOpen() || isComposing || ctrlKey || metaKey || altKey) return;
    if (key === 'ArrowDown') setActive((active + 1) % shown.length);
    else if (key === 'ArrowUp') setActive((active - 1 + shown.length) % shown.length);
    else if ((key === 'Enter' || key === 'Tab') && !shiftKey) pick(active);
    else if (key === 'Escape') {
      dismissed = match!.start;
      close();
    } else return;
    e.preventDefault();
  }, { signal, capture: true });
  field.addEventListener('blur', close, { signal });
  // The caret moved out of the word.
  document.addEventListener('selectionchange', () => {
    if (match && document.activeElement === field && find()?.start !== match.start) close();
  }, { signal });
  // Keep focus in the field while picking with the mouse.
  list.addEventListener('pointerdown', e => e.preventDefault(), { signal });
  list.addEventListener('mousedown', e => e.preventDefault(), { signal });
  list.addEventListener('click', e => {
    const li = (e.target as Element).closest('[role="option"]');
    if (li) pick(Array.from(list.children).indexOf(li));
  }, { signal });

  return {
    name: 'caret-complete',
    element: field,
    options,
    isOpen: () => popup.isOpen(),
    close,
    destroy: () => {
      close();
      controller.abort();
      popup.destroy();
      if (before === null) field.removeAttribute('aria-autocomplete');
      else field.setAttribute('aria-autocomplete', before);
    },
  };
}
