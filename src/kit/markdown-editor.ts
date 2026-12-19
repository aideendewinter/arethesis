/**
 * `<a-markdown-editor>`: a Markdown editor around a plain `<textarea>`.
 *
 * ```html
 * <label for="doc">Notes</label>
 * <a-markdown-editor layout="split">
 *   <textarea id="doc" name="notes"></textarea>
 * </a-markdown-editor>
 * ```
 *
 * The textarea stays the real editing surface (forms, `CollabSession`,
 * spellcheck, IME and assistive technology all keep working); the editor
 * draws around and behind it:
 *
 * - **Syntax highlighting**, in a layer behind the textarea's transparent
 *   text. Only changed lines are re-highlighted.
 * - **Line numbers** that follow soft-wrapped lines, and the current line.
 * - **A toolbar** (a WAI-ARIA toolbar: arrow keys move between buttons) for
 *   bold, italic, strikethrough, code, headings, quotes, lists, checklists,
 *   links and code blocks. Ctrl/Cmd+B, I and K work too.
 * - **A live preview**, sanitized, beside or instead of the source
 *   (`layout="split" | "write" | "preview"`), scrolled in step with it.
 * - **Find and replace** (Ctrl/Cmd+F). Replace all is a single edit.
 * - **Undo and redo** of your own edits. Under `CollabSession`, other
 *   people's edits are never undone: the editor follows them through the
 *   textarea's `collab:apply` event.
 * - **Marks**: highlight ranges, such as comments (`annotations`).
 * - **Your own commands** in the toolbar (`addCommand()`), your own preview
 *   (`previewRenderer`), and uploads of pasted and dropped files (`onFiles`).
 * - **A character counter**, when the textarea has a `maxlength`.
 *
 * Events: `markdown:selection` `{ from, to }`, `markdown:outline`
 * (`OutlineEntry[]`), `markdown:layout` `{ layout }`, `editor:error` `{ error }`.
 *
 * @module kit/markdown-editor
 */

import { Component } from '../components/component';
import { defineComponent } from '../components/decorators';
import { TextOperation } from '../realtime/ot/text-operation';
import { caretAfter, UndoManager } from '../realtime/collab/undo-manager';
import { transformRange, type TextRange } from '../realtime/collab/anchors';
import type { CollabApplyDetail } from '../realtime/collab/textarea-adapter';
import { highlightLine, START_STATE, type LineState } from './markdown/highlight';
import { markdownOutline, renderMarkdown, type OutlineEntry } from './markdown/render';
import { uniqueId } from '../utils/dom';
import { toError } from '../utils/errors';
import { sanitizeHtml, type SanitizeOptions } from '../utils/sanitize';
import { formatShortcut, shortcuts } from '../utils/shortcuts';

/** Source and preview side by side (`split`), the source only (`write`), or the preview only (`preview`). */
export type MarkdownLayout = 'split' | 'write' | 'preview';

/** A highlighted range, e.g. a comment. */
export interface MarkdownMark {
  /** Your id for the mark. */
  id: string;
  /** Start offset in the source (UTF-16 code units). */
  from: number;
  /** End offset (exclusive). Marks with `to < from` are dropped. */
  to: number;
  /** CSS color (hex, rgb() or hsl()). */
  color?: string;
  /** Drawn more strongly, e.g. the comment being read. */
  active?: boolean;
}

/** A formatting command for `MarkdownEditor.format()`: one of the toolbar's buttons. */
export type MarkdownCommand = 'bold' | 'italic' | 'strike' | 'code' | 'heading' | 'quote' | 'bullet' | 'numbered' | 'task' | 'link' | 'codeblock';

/** A toolbar button of your own, for `MarkdownEditor.addCommand()`. */
export interface MarkdownCustomCommand {
  /** Its id. Adding a command with the id of another one, built in or not, replaces it. */
  id: string;
  /** Its accessible name and tooltip, also shown in shortcut help. */
  label: string;
  /** What the button shows: trusted markup (an `<svg>`), or a text glyph. Never build it from user input. @default the label */
  icon?: string;
  /** A shortcut that works while focus is in the editor, such as `'Mod+Shift+S'`. Registered with `shortcuts()`, so it's in shortcut help. */
  shortcut?: string;
  /** The id of the command to put it right after. @default the end of the commands */
  after?: string;
  /** Called when the button or shortcut is pressed. */
  run(editor: MarkdownEditor): void | Promise<void>;
}

/**
 * Turns the source into the preview's HTML, for `MarkdownEditor.previewRenderer`.
 * `signal` aborts when a newer edit makes the result useless.
 */
export type MarkdownPreviewRenderer = (source: string, context: { signal: AbortSignal }) => string | Promise<string>;

/** Text standing in for something that's on its way, such as an upload. It's followed as the document is edited around (or inside) it. */
export interface MarkdownPlaceholder {
  /** Put the real text in its place. Returns false, and changes nothing, if its text was deleted meanwhile. */
  replace(text: string): boolean;
  /** Take it out. */
  remove(): void;
}

/** What `MarkdownEditor.onFiles` gets besides the files. */
export interface MarkdownFilesContext {
  /** Insert a placeholder at the caret, or on the line after the previous one from the same call. */
  insertPlaceholder(text: string): MarkdownPlaceholder;
}

/** Handles pasted and dropped files, for `MarkdownEditor.onFiles`. What it throws is reported as `editor:error`. */
export type MarkdownFilesHandler = (files: File[], context: MarkdownFilesContext) => void | Promise<void>;

/** A placeholder's place in the text. */
interface Tracked {
  range: TextRange;
  /** Whether it was inserted with a newline before it, to take out with it. */
  newline: boolean;
  /** Replaced or removed. It's still followed while its `onFiles` call runs, since the next one goes after it. */
  done: boolean;
  batch: { over: boolean };
}

type Command = { id: string; label: string; icon?: string; shortcut?: string; custom?: MarkdownCustomCommand };

/** The share of `maxlength` at which the counter turns into a warning. */
const NEAR_LIMIT = 0.9;

const COMMANDS: Array<Command | '|'> = [
  { id: 'bold', label: 'Bold', icon: '<b>B</b>', shortcut: 'Mod+B' },
  { id: 'italic', label: 'Italic', icon: '<i>I</i>', shortcut: 'Mod+I' },
  { id: 'strike', label: 'Strikethrough', icon: '<s>S</s>' },
  { id: 'code', label: 'Inline code', icon: '<svg viewBox="0 0 20 20"><path d="M7 6l-4 4 4 4M13 6l4 4-4 4"/></svg>' },
  '|',
  { id: 'heading', label: 'Heading (repeat for smaller)', icon: '<b>H</b>' },
  { id: 'quote', label: 'Quote', icon: '<svg viewBox="0 0 20 20"><path d="M4 5v10M8 7h8M8 10h8M8 13h5"/></svg>' },
  { id: 'bullet', label: 'Bulleted list', icon: '<svg viewBox="0 0 20 20"><path d="M8 6h9M8 10h9M8 14h9"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="10" r="1"/><circle cx="4" cy="14" r="1"/></svg>' },
  { id: 'numbered', label: 'Numbered list', icon: '<svg viewBox="0 0 20 20"><path d="M8 6h9M8 10h9M8 14h9M3 4.5l1.2-.7V7.5M2.8 12.2c.4-.6 1.8-.6 1.8.4 0 .8-1.8 1.2-1.8 2.1h1.9"/></svg>' },
  { id: 'task', label: 'Checklist', icon: '<svg viewBox="0 0 20 20"><rect x="3" y="4" width="5" height="5" rx="1"/><path d="M4.2 13.6l1.2 1.2 2.2-2.6M11 6.5h6M11 13.5h6"/></svg>' },
  '|',
  { id: 'link', label: 'Link', icon: '<svg viewBox="0 0 20 20"><path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-1 1M11.5 8.5a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2l1-1"/></svg>', shortcut: 'Mod+K' },
  { id: 'codeblock', label: 'Code block', icon: '<svg viewBox="0 0 20 20"><rect x="2.5" y="3.5" width="15" height="13" rx="2"/><path d="M8 8l-2 2 2 2M12 8l2 2-2 2"/></svg>' },
];

const SAFE_COLOR = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%/-]+\))$/i;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The events `<a-markdown-editor>` fires, by name, with their `detail`. */
export interface MarkdownEditorEvents {
  /** The selection or caret moved. */
  'markdown:selection': { from: number; to: number };
  /** The headings changed (and once on connect). */
  'markdown:outline': OutlineEntry[];
  /** The layout was applied, on connect and on every change. */
  'markdown:layout': { layout: MarkdownLayout };
  /** `onFiles` failed. */
  'editor:error': { error: Error };
}

/** `<a-markdown-editor>`: a Markdown editor around a plain `<textarea>`. */
export class MarkdownEditor extends Component {
  #textarea: HTMLTextAreaElement | null = null;
  #source!: HTMLElement;
  #stack!: HTMLElement;
  #highlight!: HTMLElement;
  #marksLayer!: HTMLElement;
  #gutter!: HTMLElement;
  #preview!: HTMLElement;
  #body!: HTMLElement;
  #toolbar!: HTMLElement;
  #find!: HTMLElement;
  #findStatus!: HTMLElement;
  #lines: string[] = [];
  #states: LineState[] = [];
  #lineEls: HTMLElement[] = [];
  #previous = '';
  #history = new UndoManager();
  #applyingHistory = false;
  #marks: MarkdownMark[] = [];
  #matches: Array<{ from: number; to: number }> = [];
  #current = -1;
  #frame = 0;
  #previewTimer: ReturnType<typeof setTimeout> | undefined;
  #outlineKey = '';
  #built = false;
  #commands: Array<Command | '|'> = [...COMMANDS];
  /** Remove a custom command's shortcut, by command id. */
  #shortcuts = new Map<string, () => void>();
  #previewRenderer: MarkdownPreviewRenderer | null = null;
  #previewRun: AbortController | null = null;
  /** The source the custom renderer's preview shows, so switching views doesn't render it again. */
  #previewed: string | null = null;
  #placeholders = new Set<Tracked>();
  #counter: HTMLElement | null = null;
  #counterTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Called with the files pasted or dropped into the source (and those given
   * to `addFiles()`), to upload them. Without it, the browser handles them.
   */
  onFiles: MarkdownFilesHandler | null = null;
  /** How long after an edit the preview is updated, in ms. @default 120 */
  previewDebounce = 120;
  /** What's kept of the HTML `previewRenderer` returns. @default the `sanitizeHtml` defaults */
  previewSanitize: SanitizeOptions | undefined;

  /** Changing `layout` switches the view; `maxlength` is passed on to the textarea. */
  static get observedAttributes(): string[] {
    return ['layout', 'maxlength'];
  }

  /** Applies a new `layout` or `maxlength`. */
  attributeChangedCallback(name: string): void {
    if (!this.#built) return;
    if (name === 'layout') this.#applyLayout();
    if (name === 'maxlength') this.#applyMaxLength();
  }

  /** Renders the preview instead of the built-in `renderMarkdown()`, for syntax only your server knows. Null for the built-in one. */
  get previewRenderer(): MarkdownPreviewRenderer | null {
    return this.#previewRenderer;
  }

  /** Change the renderer; the preview is rendered again. */
  set previewRenderer(renderer: MarkdownPreviewRenderer | null) {
    this.#previewRenderer = renderer;
    this.#previewed = null;
    if (this.#built) this.#queuePreview();
  }

  /** The textarea being edited. */
  get textarea(): HTMLTextAreaElement | null {
    return this.#textarea;
  }

  /** The textarea's text (`''` without one). */
  get value(): string {
    return this.#textarea?.value ?? '';
  }

  /** The `layout` attribute: anything other than `write` or `preview` is `split`. */
  get layout(): MarkdownLayout {
    const l = this.getAttribute('layout');
    return l === 'write' || l === 'preview' ? l : 'split';
  }

  /** Switch the view (sets the `layout` attribute). */
  set layout(layout: MarkdownLayout) {
    this.setAttribute('layout', layout);
  }

  /** The document's headings. */
  get outline(): OutlineEntry[] {
    return markdownOutline(this.value);
  }

  /** Ranges to highlight (comments and the like), in document positions. */
  get annotations(): MarkdownMark[] {
    return this.#marks;
  }

  /** Replace the marks; they're redrawn on the next frame. */
  set annotations(marks: MarkdownMark[]) {
    this.#marks = marks.filter(m => m.to >= m.from);
    this.#schedule();
  }

  protected override onConnected(): void {
    if (!this.#built) this.#build();
    const ta = this.#textarea;
    if (!ta) return;
    this.#wireToolbar();
    this.#wireFind();
    this.#wireFiles();
    for (const c of this.#commands) if (c !== '|') this.#bindShortcut(c);
    this.listen(ta, 'input', () => this.#onInput());
    this.listen(ta, 'collab:apply', (e: Event) => this.#onApply((e as CustomEvent<CollabApplyDetail>).detail));
    this.listen(ta, 'keydown', (e: Event) => this.#onKeydown(e as KeyboardEvent));
    this.listen(ta, 'beforeinput', (e: Event) => {
      const type = (e as InputEvent).inputType;
      if (type !== 'historyUndo' && type !== 'historyRedo') return;
      e.preventDefault();
      if (type === 'historyUndo') this.undo();
      else this.redo();
    });
    for (const type of ['keyup', 'pointerup', 'focus', 'select']) this.listen(ta, type, () => this.#onSelection());
    this.listen(document, 'selectionchange', () => {
      if (document.activeElement === ta) this.#onSelection();
    });
    this.listen(this.#source, 'scroll', () => this.#syncPreviewScroll(), { passive: true });
    this.listen(window, 'resize', () => this.#schedule());
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => this.#schedule());
      ro.observe(this.#stack);
      this.signal.addEventListener('abort', () => ro.disconnect());
    }
    this.refresh();
  }

  protected override onDisconnected(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    clearTimeout(this.#previewTimer);
    clearTimeout(this.#counterTimer);
    this.#previewRun?.abort();
    this.#previewRun = this.#previewed = null;
  }

  #build(): void {
    const ta = this.querySelector('textarea');
    if (!ta) {
      console.error('<a-markdown-editor> needs a <textarea> child.');
      return;
    }
    this.#built = true;
    this.#textarea = ta;
    ta.classList.add('ar-md__input');
    ta.spellcheck = ta.hasAttribute('spellcheck') ? ta.spellcheck : true;
    ta.setAttribute('wrap', 'soft');
    const id = uniqueId('ar-md');

    this.#toolbar = document.createElement('div');
    this.#toolbar.className = 'ar-md__toolbar';
    this.#toolbar.setAttribute('role', 'toolbar');
    this.#toolbar.setAttribute('aria-label', 'Formatting');
    this.#toolbar.setAttribute('aria-controls', ta.id || (ta.id = `${id}-input`));
    this.#toolbar.innerHTML = `<span class="ar-md__spacer"></span>
      <button type="button" class="ar-md__button" data-find aria-label="Find and replace" title="Find and replace (${formatShortcut('Mod+F')})" tabindex="-1"><svg viewBox="0 0 20 20"><circle cx="8.5" cy="8.5" r="5"/><path d="M12.2 12.2L17 17"/></svg></button>
      <span class="ar-md__sep" role="separator"></span>
      <span class="ar-md__layout" role="group" aria-label="View">
        <button type="button" class="ar-md__button ar-md__button--text" data-layout="write" tabindex="-1">Write</button>
        <button type="button" class="ar-md__button ar-md__button--text" data-layout="split" tabindex="-1">Split</button>
        <button type="button" class="ar-md__button ar-md__button--text" data-layout="preview" tabindex="-1">Preview</button>
      </span>`;
    this.#renderCommands();

    this.#find = document.createElement('div');
    this.#find.className = 'ar-md__find';
    this.#find.hidden = true;
    this.#find.setAttribute('role', 'search');
    this.#find.innerHTML = `
      <input type="search" class="ar-md__find-input" data-find-input aria-label="Find" placeholder="Find" autocomplete="off">
      <input type="text" class="ar-md__find-input" data-replace-input aria-label="Replace with" placeholder="Replace with" autocomplete="off">
      <label class="ar-md__check"><input type="checkbox" data-case> Match case</label>
      <span class="ar-md__find-status" aria-live="polite"></span>
      <span class="ar-md__find-actions">
        <button type="button" class="ar-md__button" data-find-prev aria-label="Previous match" title="Previous match (Shift+Enter)"><svg viewBox="0 0 20 20"><path d="M5 12l5-5 5 5"/></svg></button>
        <button type="button" class="ar-md__button" data-find-next aria-label="Next match" title="Next match (Enter)"><svg viewBox="0 0 20 20"><path d="M5 8l5 5 5-5"/></svg></button>
        <button type="button" class="ar-md__button ar-md__button--text" data-replace>Replace</button>
        <button type="button" class="ar-md__button ar-md__button--text" data-replace-all>Replace all</button>
        <button type="button" class="ar-md__button" data-find-close aria-label="Close find" title="Close (Escape)"><svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15"/></svg></button>
      </span>`;
    this.#findStatus = this.#find.querySelector('.ar-md__find-status')!;

    this.#body = document.createElement('div');
    this.#body.className = 'ar-md__body';
    this.#source = document.createElement('div');
    this.#source.className = 'ar-md__source';
    this.#gutter = document.createElement('div');
    this.#gutter.className = 'ar-md__gutter';
    this.#gutter.setAttribute('aria-hidden', 'true');
    this.#stack = document.createElement('div');
    this.#stack.className = 'ar-md__stack';
    this.#marksLayer = document.createElement('div');
    this.#marksLayer.className = 'ar-md__layer ar-md__marks';
    this.#marksLayer.setAttribute('aria-hidden', 'true');
    this.#highlight = document.createElement('div');
    this.#highlight.className = 'ar-md__layer ar-md__highlight';
    this.#highlight.setAttribute('aria-hidden', 'true');
    this.#preview = document.createElement('div');
    this.#preview.className = 'ar-md__preview ar-prose';
    this.#preview.setAttribute('role', 'region');
    this.#preview.setAttribute('aria-label', 'Preview');
    this.#preview.tabIndex = 0;

    this.#stack.append(this.#marksLayer, this.#highlight, ta);
    this.#source.append(this.#gutter, this.#stack);
    this.#body.append(this.#source, this.#preview);
    this.replaceChildren(this.#toolbar, this.#find, this.#body);
    this.classList.add('ar-md');

    if (this.hasAttribute('maxlength')) this.#applyMaxLength();
    this.#applyLayout();
  }

  // ── Rendering ──────────────────────────────────────────────────────────

  /** Re-read the textarea (call after changing its value from code without an `input` event). */
  refresh(): void {
    this.#track(this.value);
    this.#previous = this.value;
    this.#renderLines();
    this.#schedule();
    this.#queuePreview();
    this.#emitOutline();
    this.#updateCounter(false);
  }

  /** Re-highlight only the lines that changed. */
  #renderLines(): void {
    const next = this.value.split('\n');
    const prev = this.#lines;
    let start = 0;
    while (start < prev.length && start < next.length && prev[start] === next[start]) start++;
    let endPrev = prev.length;
    let endNext = next.length;
    while (endPrev > start && endNext > start && prev[endPrev - 1] === next[endNext - 1]) {
      endPrev--;
      endNext--;
    }
    // The state that used to flow into the first unchanged line after the edit.
    const oldFlow = endPrev > 0 ? this.#states[endPrev - 1] : START_STATE;
    const created: HTMLElement[] = [];
    const states: LineState[] = [];
    let state = start > 0 ? this.#states[start - 1] : START_STATE;
    for (let i = start; i < endNext; i++) {
      const el = document.createElement('div');
      el.className = 'ar-md__line';
      const result = highlightLine(next[i], state);
      el.innerHTML = result.html || '<br>';
      state = result.state;
      created.push(el);
      states.push(state);
    }
    const removed = this.#lineEls.splice(start, endPrev - start, ...created);
    this.#states.splice(start, endPrev - start, ...states);
    for (const el of removed) el.remove();
    const anchor = this.#lineEls[start + created.length] ?? null;
    for (const el of created) this.#highlight.insertBefore(el, anchor);
    this.#lines = next;
    // If the edit opened or closed a code block, the change ripples down until the state matches again.
    if (state.fence === oldFlow.fence) return;
    for (let i = start + created.length; i < next.length; i++) {
      const result = highlightLine(next[i], state);
      const old = this.#states[i];
      this.#lineEls[i].innerHTML = result.html || '<br>';
      this.#states[i] = result.state;
      state = result.state;
      if (result.state.fence === old.fence) break;
    }
  }

  #schedule(): void {
    if (this.#frame || !this.#built) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      this.#layout();
    });
  }

  /** Size the textarea to its content, place line numbers, draw marks. */
  #layout(): void {
    const ta = this.#textarea;
    if (!ta) return;
    ta.style.height = `${Math.max(this.#highlight.offsetHeight, 0)}px`;
    const caretLine = this.value.slice(0, ta.selectionStart ?? 0).split('\n').length - 1;
    const numbers: string[] = [];
    this.#lineEls.forEach((el, i) => {
      el.classList.toggle('is-current', i === caretLine && document.activeElement === ta);
      numbers.push(`<span style="top:${el.offsetTop}px"${i === caretLine ? ' class="is-current"' : ''}>${i + 1}</span>`);
    });
    this.#gutter.innerHTML = numbers.join('');
    this.#gutter.style.height = `${this.#highlight.offsetHeight}px`;
    this.#renderMarks();
  }

  #renderMarks(): void {
    type Range = { from: number; to: number; cls: string; color?: string };
    const ranges: Range[] = [
      ...this.#marks.map(m => ({ from: m.from, to: m.to, cls: `ar-md__mark${m.active ? ' is-active' : ''}`, color: m.color && SAFE_COLOR.test(m.color) ? m.color : undefined })),
      ...this.#matches.map((m, i) => ({ ...m, cls: `ar-md__match${i === this.#current ? ' is-current' : ''}` })),
    ].filter(r => r.to > r.from);
    if (!ranges.length) {
      this.#marksLayer.textContent = '';
      return;
    }
    // Split the text at every boundary and wrap each piece in the ranges covering it.
    const text = this.value;
    const points = [...new Set([0, text.length, ...ranges.flatMap(r => [r.from, r.to])])].filter(p => p >= 0 && p <= text.length).sort((a, b) => a - b);
    let html = '';
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      let piece = esc(text.slice(a, b));
      for (const r of ranges) {
        if (r.from <= a && r.to >= b) piece = `<span class="${r.cls}"${r.color ? ` style="--mark: ${r.color}"` : ''}>${piece}</span>`;
      }
      html += piece;
    }
    this.#marksLayer.innerHTML = html;
  }

  #queuePreview(): void {
    clearTimeout(this.#previewTimer);
    if (this.#previewRun && this.value === this.#previewed) return; // already on its way
    if (this.#previewRun) {
      this.#previewRun.abort();
      this.#previewRun = this.#previewed = null;
      this.#preview.removeAttribute('aria-busy');
    }
    if (this.layout === 'write' || !this.isConnected) return;
    if (this.#previewRenderer && this.value === this.#previewed) return;
    this.#previewTimer = setTimeout(() => void this.#renderPreview(), this.previewDebounce);
  }

  async #renderPreview(): Promise<void> {
    const renderer = this.#previewRenderer;
    const source = this.value;
    if (!renderer) {
      this.#preview.innerHTML = renderMarkdown(source);
      this.#syncPreviewScroll();
      return;
    }
    const run = new AbortController();
    this.#previewRun = run;
    this.#previewed = source;
    this.#preview.setAttribute('aria-busy', 'true');
    try {
      const html = sanitizeHtml(await renderer(source, { signal: run.signal }), this.previewSanitize);
      if (this.#previewRun !== run) return;
      this.#preview.innerHTML = html;
      this.#syncPreviewScroll();
    } catch (error) {
      if (this.#previewRun !== run) return;
      // Keep the last good preview, and say so quietly. The next edit, or opening the preview again, retries.
      this.#previewed = null;
      console.warn('<a-markdown-editor>: the preview failed to render.', error);
      if (!this.#preview.querySelector(':scope > .ar-md__preview-error')) {
        this.#preview.prepend(Object.assign(document.createElement('p'), { className: 'ar-md__preview-error', textContent: 'Preview unavailable' }));
      }
    } finally {
      if (this.#previewRun === run) {
        this.#previewRun = null;
        this.#preview.removeAttribute('aria-busy');
      }
    }
  }

  // ── The character counter ──────────────────────────────────────────────

  #applyMaxLength(): void {
    const max = this.getAttribute('maxlength');
    if (max === null) this.#textarea!.removeAttribute('maxlength');
    else this.#textarea!.setAttribute('maxlength', max);
    this.#updateCounter(false);
  }

  /** Show "1,204 / 60,000" if the textarea has a `maxlength`. Near the limit, screen readers are told once typing pauses. */
  #updateCounter(say = true): void {
    const ta = this.#textarea!;
    clearTimeout(this.#counterTimer);
    const max = ta.maxLength;
    if (!ta.hasAttribute('maxlength') || max < 0) {
      if (this.#counter) describe(ta, this.#counter.firstElementChild!.id, false);
      this.#counter?.remove();
      this.#counter = null;
      return;
    }
    if (!this.#counter) {
      this.#counter = document.createElement('div');
      this.#counter.className = 'ar-md__counter';
      this.#counter.innerHTML = '<span></span><span class="ar-visually-hidden" aria-live="polite"></span>';
      this.#counter.firstElementChild!.id = `${ta.id}-count`;
      this.append(this.#counter);
      describe(ta, `${ta.id}-count`, true);
    }
    const length = this.value.length;
    const [used, limit] = [length.toLocaleString(), max.toLocaleString()];
    const [shown, spoken] = this.#counter.children;
    shown.textContent = `${used} / ${limit}`;
    this.#counter.classList.toggle('is-near', length >= max * NEAR_LIMIT && length <= max);
    this.#counter.classList.toggle('is-over', length > max);
    if (length < max * NEAR_LIMIT) spoken.textContent = '';
    else if (say) this.#counterTimer = setTimeout(() => (spoken.textContent = `${used} of ${limit} characters`), 1000);
  }

  #emitOutline(): void {
    const outline = this.outline;
    const key = JSON.stringify(outline.map(o => [o.level, o.text, o.line]));
    if (key === this.#outlineKey) return;
    this.#outlineKey = key;
    this.emit<MarkdownEditorEvents['markdown:outline']>('markdown:outline', outline);
  }

  #applyLayout(): void {
    const layout = this.layout;
    this.#body.dataset.layout = layout;
    for (const b of this.#toolbar.querySelectorAll<HTMLElement>('[data-layout]')) b.setAttribute('aria-pressed', String(b.dataset.layout === layout));
    // The source is still there in preview mode (collaboration keeps working), just not shown.
    this.#source.hidden = layout === 'preview';
    this.#preview.hidden = layout === 'write';
    if (layout !== 'write') this.#queuePreview();
    this.#schedule();
    this.emit<MarkdownEditorEvents['markdown:layout']>('markdown:layout', { layout });
  }

  /** Keep the preview at the heading or paragraph that is at the top of the source. */
  #syncPreviewScroll(): void {
    if (this.layout !== 'split') return;
    const top = this.#source.scrollTop;
    let line = 0;
    for (let i = 0; i < this.#lineEls.length; i++) {
      if (this.#lineEls[i].offsetTop > top) break;
      line = i;
    }
    let target: HTMLElement | null = null;
    for (const el of this.#preview.querySelectorAll<HTMLElement>('[data-line]')) {
      if (Number(el.dataset.line) > line) break;
      target = el;
    }
    this.#preview.scrollTop = target ? target.offsetTop - this.#preview.offsetTop - 8 : 0;
  }

  // ── Editing ────────────────────────────────────────────────────────────

  #onInput(): void {
    const value = this.value;
    this.#track(value);
    if (!this.#applyingHistory && value !== this.#previous) this.#history.record(TextOperation.fromDiff(this.#previous, value), this.#previous);
    this.#previous = value;
    this.#afterChange();
  }

  #onApply(detail: CollabApplyDetail): void {
    if (detail.op && detail.remote) this.#history.transform(detail.op);
    else if (!detail.op) this.#history.clear();
    this.#track(this.value, detail.op);
    this.#previous = this.value;
    this.#afterChange();
  }

  #afterChange(): void {
    this.#renderLines();
    if (this.#find.hidden === false) this.#search(false);
    this.#schedule();
    this.#queuePreview();
    this.#emitOutline();
    this.#updateCounter();
  }

  #onSelection(): void {
    const ta = this.#textarea!;
    this.#schedule();
    this.emit<MarkdownEditorEvents['markdown:selection']>('markdown:selection', { from: Math.min(ta.selectionStart, ta.selectionEnd), to: Math.max(ta.selectionStart, ta.selectionEnd) });
  }

  /** Replace `from`–`to` with `text` as a user edit (it fires `input`), then select `select`. */
  replaceRange(from: number, to: number, text: string, select?: [number, number]): void {
    const ta = this.#textarea;
    if (!ta || ta.readOnly) return;
    ta.focus();
    // A step of its own, even right after typing.
    this.#history.break();
    ta.setRangeText(text, from, to, 'end');
    if (select) ta.setSelectionRange(select[0], select[1]);
    ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: text }));
    this.#history.break();
  }

  /**
   * Put `before` and `after` (by default the same as `before`) around the
   * selection, as one undo step. If they're already there, take them away.
   * With `block`, wrap the whole selected lines instead, as for a fenced
   * block: `wrapSelection(':::spoiler\n', '\n:::', { block: true })`.
   *
   * @param options - `placeholder` is inserted, and selected, when nothing is selected. Default `'text'`, or nothing with `block`.
   */
  wrapSelection(before: string, after = before, options: { block?: boolean; placeholder?: string } = {}): void {
    const ta = this.#textarea;
    if (!ta || ta.readOnly) return;
    const value = this.value;
    const lines = options.block ? this.#selectedLines() : null;
    const from = lines ? lines.start : ta.selectionStart;
    const to = lines ? lines.end : ta.selectionEnd;
    const selected = value.slice(from, to);
    if (from >= before.length && value.slice(from - before.length, from) === before && value.slice(to, to + after.length) === after) {
      this.replaceRange(from - before.length, to + after.length, selected, [from - before.length, to - before.length]);
      return;
    }
    const inner = selected || (options.placeholder ?? (options.block ? '' : 'text'));
    this.replaceRange(from, to, `${before}${inner}${after}`, [from + before.length, from + before.length + inner.length]);
  }

  /**
   * Insert text at the caret, replacing the selection, as one undo step.
   *
   * @param options - `select`: select the inserted text (`true`), or a part of it, as offsets into it. By default the caret goes after it.
   */
  insertText(text: string, options: { select?: boolean | [from: number, to: number] } = {}): void {
    const ta = this.#textarea;
    if (!ta) return;
    const from = ta.selectionStart;
    const { select } = options;
    const [a, b] = Array.isArray(select) ? select : [0, text.length];
    this.replaceRange(from, ta.selectionEnd, text, select ? [from + a, from + b] : undefined);
  }

  // ── Files and placeholders ─────────────────────────────────────────────

  /**
   * Hand files to `onFiles`, as if they were pasted: for a file dialog opened
   * by a toolbar command. Resolves when `onFiles` is done; failures are
   * reported as `editor:error`.
   */
  async addFiles(files: Iterable<File>): Promise<void> {
    const list = [...files];
    if (!list.length || !this.onFiles || !this.#textarea || this.#textarea.readOnly) return;
    let last: Tracked | null = null;
    const batch = { over: false };
    try {
      await this.onFiles(list, {
        insertPlaceholder: text => {
          last = this.#insertPlaceholder(text, last, batch);
          return this.#placeholder(last);
        },
      });
    } catch (error) {
      this.emit<MarkdownEditorEvents['editor:error']>('editor:error', { error: toError(error) });
    } finally {
      batch.over = true;
      for (const t of this.#placeholders) if (t.done && t.batch === batch) this.#placeholders.delete(t);
    }
  }

  #wireFiles(): void {
    const ta = this.#textarea!;
    const accepts = (): boolean => !!this.onFiles && !ta.readOnly && !ta.disabled;
    this.listen(ta, 'paste', (e: Event) => {
      const data = (e as ClipboardEvent).clipboardData;
      // Office apps put a picture of the text beside the text: then the text is what's wanted.
      if (!accepts() || !data?.files.length || data.getData('text/plain')) return;
      e.preventDefault();
      void this.addFiles(data.files);
    });
    const dragging = (on: boolean): void => void this.#source.classList.toggle('is-dropping', on);
    this.listen(this.#source, 'dragover', (e: Event) => {
      const data = (e as DragEvent).dataTransfer;
      if (!accepts() || !data || !Array.from(data.types).includes('Files')) return;
      e.preventDefault();
      data.dropEffect = 'copy';
      dragging(true);
    });
    this.listen(this.#source, 'dragleave', (e: Event) => {
      if (!this.#source.contains((e as DragEvent).relatedTarget as Node | null)) dragging(false);
    });
    this.listen(this.#source, 'drop', (e: Event) => {
      dragging(false);
      const { dataTransfer, clientX, clientY } = e as DragEvent;
      if (!accepts() || !dataTransfer?.files.length) return;
      e.preventDefault();
      // Where it was dropped, if the browser can tell; else where the caret was.
      const at = (document as { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null }).caretPositionFromPoint?.(clientX, clientY);
      if (at?.offsetNode === ta) ta.setSelectionRange(at.offset, at.offset);
      void this.addFiles(dataTransfer.files);
    });
  }

  /** Insert a placeholder at the caret, or on the line after `last`. */
  #insertPlaceholder(text: string, last: Tracked | null, batch: Tracked['batch']): Tracked {
    const ta = this.#textarea!;
    if (!last) ta.focus();
    if (!last && ta.selectionStart !== ta.selectionEnd) this.replaceRange(ta.selectionStart, ta.selectionEnd, '');
    const at = last ? last.range.to : ta.selectionStart;
    const before = last ? '\n' : '';
    this.#edit(at, at, before + text, false);
    // The first one was put in by whoever pasted: the caret goes after it. Later ones leave it alone.
    if (!last) ta.setSelectionRange(at + text.length, at + text.length);
    const from = at + before.length;
    const tracked: Tracked = { range: { from, to: from + text.length }, newline: !!last, done: false, batch };
    this.#placeholders.add(tracked);
    return tracked;
  }

  #placeholder(tracked: Tracked): MarkdownPlaceholder {
    /** Where it is now; null once it's been replaced, removed or deleted. */
    const take = (): TextRange | null => {
      const { range, done, batch } = tracked;
      tracked.done = true;
      if (batch.over) this.#placeholders.delete(tracked);
      return !done && range.to > range.from ? range : null;
    };
    return {
      replace: text => {
        const range = take();
        if (!range) return false;
        this.#edit(range.from, range.to, text, true);
        // Kept up to date for the next one, which goes on the line after.
        tracked.range = { from: range.from, to: range.from + text.length };
        return true;
      },
      remove: () => {
        const range = take();
        if (!range) return;
        const from = tracked.newline && this.value[range.from - 1] === '\n' ? range.from - 1 : range.from;
        this.#edit(from, range.to, '', false);
      },
    };
  }

  /**
   * Change the text without touching the caret, the focus or the undo
   * history: undo never brings a placeholder back. With `undoable`, the
   * inserted text (but not what it replaced) is a step of its own.
   */
  #edit(from: number, to: number, text: string, undoable: boolean): void {
    const ta = this.#textarea!;
    const before = this.value;
    this.#track(before);
    // Changed behind our back (no `input` event): the history no longer fits.
    if (before !== this.#previous) this.#history.clear();
    const without = before.slice(0, from) + before.slice(to);
    const removal = new TextOperation().retain(from).delete(to - from).retain(before.length - to);
    const insertion = new TextOperation().retain(from).insert(text).retain(without.length - from);
    if (to > from) this.#history.transform(removal);
    this.#history.break();
    if (undoable) this.#history.record(insertion, without);
    else if (text) this.#history.transform(insertion);
    this.#history.break();
    for (const t of this.#placeholders) t.range = transformRange(transformRange(t.range, removal), insertion);
    ta.setRangeText(text, from, to, 'preserve');
    this.#previous = this.value;
    this.#applyingHistory = true;
    try {
      ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: text }));
    } finally {
      this.#applyingHistory = false;
    }
  }

  /** Move the placeholders along with an edit that turned `#previous` into `value`. */
  #track(value: string, op?: TextOperation | null): void {
    if (!this.#placeholders.size || value === this.#previous) return;
    const change = op ?? diffAtCaret(this.#previous, value, this.#textarea!.selectionStart);
    for (const t of this.#placeholders) t.range = transformRange(t.range, change);
  }

  /** Undo your last edit. */
  undo(): boolean {
    return this.#applyHistory(this.#history.undo(this.value), 'historyUndo');
  }

  /** Redo your last undone edit. */
  redo(): boolean {
    return this.#applyHistory(this.#history.redo(this.value), 'historyRedo');
  }

  #applyHistory(op: TextOperation | null, inputType: 'historyUndo' | 'historyRedo'): boolean {
    const ta = this.#textarea;
    if (!op || !ta || ta.readOnly) return false;
    const before = this.value;
    const after = op.apply(before);
    // Replace just the changed region, so the textarea's own diff is small.
    let start = 0;
    while (start < before.length && start < after.length && before[start] === after[start]) start++;
    let endB = before.length;
    let endA = after.length;
    while (endB > start && endA > start && before[endB - 1] === after[endA - 1]) {
      endB--;
      endA--;
    }
    this.#applyingHistory = true;
    try {
      ta.setRangeText(after.slice(start, endA), start, endB, 'end');
      const caret = caretAfter(op);
      ta.setSelectionRange(caret, caret);
      ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
    } finally {
      this.#applyingHistory = false;
    }
    this.#revealCaret();
    return true;
  }

  #onKeydown(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.isComposing) return;
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      if (key === 'z' && !e.shiftKey) this.undo();
      else if ((key === 'z' && e.shiftKey) || key === 'y') this.redo();
      else if (key === 'f') this.openFind();
      else if (e.shiftKey || !this.#runBuiltIn(key)) return;
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      if (this.#continueList()) e.preventDefault();
    } else if (e.key === 'Tab' && this.#indentList(e.shiftKey)) {
      e.preventDefault();
    } else if (e.key === 'Escape' && !this.#find.hidden) {
      this.closeFind();
    }
    requestAnimationFrame(() => this.#revealCaret());
  }

  /** Enter in a list item continues the list; on an empty item it ends the list. */
  #continueList(): boolean {
    const ta = this.#textarea!;
    if (ta.selectionStart !== ta.selectionEnd) return false;
    const pos = ta.selectionStart;
    const lineStart = this.value.lastIndexOf('\n', pos - 1) + 1;
    const line = this.value.slice(lineStart, pos);
    const m = /^(\s*)([-*+]|(\d+)([.)]))(\s+)(\[[ xX]\]\s+)?/.exec(line);
    const quote = /^(\s*>\s?)+/.exec(line);
    if (!m && !quote) return false;
    const prefix = m ? m[0] : quote![0];
    if (line.length === prefix.length) {
      // An empty item: remove the marker and stop the list.
      this.replaceRange(lineStart, pos, '');
      return true;
    }
    let next = prefix;
    if (m?.[3]) next = `${m[1]}${Number(m[3]) + 1}${m[4]}${m[5]}${m[6] ? '[ ] ' : ''}`;
    else if (m?.[6]) next = `${m[1]}${m[2]}${m[5]}[ ] `;
    this.replaceRange(pos, pos, `\n${next}`);
    return true;
  }

  /** Tab / Shift+Tab indents or outdents list items. */
  #indentList(outdent: boolean): boolean {
    const ta = this.#textarea!;
    const { start, end, text } = this.#selectedLines();
    if (!text.split('\n').every(l => /^\s*([-*+]|\d+[.)])\s/.test(l) || !l.trim())) return false;
    const changed = text.split('\n').map(l => (outdent ? l.replace(/^ {1,2}/, '') : l.trim() ? `  ${l}` : l)).join('\n');
    const caret = ta.selectionStart + (changed.length - text.length) * (ta.selectionStart === ta.selectionEnd ? 1 : 0);
    this.replaceRange(start, end, changed, ta.selectionStart === ta.selectionEnd ? [Math.max(start, caret), Math.max(start, caret)] : [start, start + changed.length]);
    return true;
  }

  #selectedLines(): { start: number; end: number; text: string } {
    const ta = this.#textarea!;
    const value = this.value;
    const start = value.lastIndexOf('\n', ta.selectionStart - 1) + 1;
    let end = value.indexOf('\n', Math.max(ta.selectionEnd - (ta.selectionEnd > ta.selectionStart && value[ta.selectionEnd - 1] === '\n' ? 1 : 0), start));
    if (end === -1) end = value.length;
    return { start, end, text: value.slice(start, end) };
  }

  /**
   * Apply a toolbar command to the selection: `bold`, `italic`, `strike`,
   * `code`, `heading`, `quote`, `bullet`, `numbered`, `task`, `link` or
   * `codeblock`. Inline commands toggle off if the selection is already wrapped.
   */
  format(command: MarkdownCommand): void {
    const ta = this.#textarea;
    if (!ta || ta.readOnly) return;
    const from = ta.selectionStart;
    const to = ta.selectionEnd;
    const selected = this.value.slice(from, to);
    const prefixLines = (make: (line: string, index: number) => string) => {
      const { start, end, text } = this.#selectedLines();
      const changed = text.split('\n').map(make).join('\n');
      this.replaceRange(start, end, changed, [start, start + changed.length]);
    };
    const toggle = (pattern: RegExp, prefix: (i: number) => string) => {
      const { text } = this.#selectedLines();
      const all = text.split('\n').every(l => pattern.test(l) || !l.trim());
      prefixLines((l, i) => (all ? l.replace(pattern, '') : l.trim() ? prefix(i) + l.replace(/^(\s*)([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, '$1') : l));
    };
    switch (command) {
      case 'bold': return this.wrapSelection('**');
      case 'italic': return this.wrapSelection('_');
      case 'strike': return this.wrapSelection('~~');
      case 'code': return this.wrapSelection('`', '`', { placeholder: 'code' });
      case 'link': {
        const label = selected || 'link text';
        const url = 'https://';
        const text = `[${label}](${url})`;
        const at = from + label.length + 3;
        this.replaceRange(from, to, text, selected ? [at, at + url.length] : [from + 1, from + 1 + label.length]);
        return;
      }
      case 'codeblock': {
        const { start, end, text } = this.#selectedLines();
        const body = text || '';
        this.replaceRange(start, end, `\`\`\`\n${body}\n\`\`\``, [start + 4, start + 4 + body.length]);
        return;
      }
      case 'heading':
        return prefixLines(l => {
          const m = /^(#{1,6})\s+/.exec(l);
          if (!m) return `# ${l}`;
          return m[1].length >= 3 ? l.slice(m[0].length) : `${m[1]}# ${l.slice(m[0].length)}`;
        });
      case 'quote': return toggle(/^>\s?/, () => '> ');
      case 'bullet': return toggle(/^\s*[-*+]\s+(?!\[[ xX]\])/, () => '- ');
      case 'numbered': return toggle(/^\s*\d+[.)]\s+/, i => `${i + 1}. `);
      case 'task': return toggle(/^\s*[-*+]\s+\[[ xX]\]\s+/, () => '- [ ] ');
    }
  }

  // ── Commands ───────────────────────────────────────────────────────────

  /**
   * Add a button to the toolbar, with the same keyboard support as the
   * built-in ones. A command with an existing id replaces it, where it is.
   * Can be called before or after the element is connected.
   *
   * @throws If `shortcut` has an unknown modifier.
   */
  addCommand(command: MarkdownCustomCommand): void {
    const { id, label, icon, shortcut, after } = command;
    if (shortcut) formatShortcut(shortcut); // throws before anything changes
    const added: Command = { id, label, icon, shortcut, custom: command };
    const same = this.#commands.findIndex(c => c !== '|' && c.id === id);
    if (same >= 0 && (after === undefined || after === id)) this.#commands[same] = added;
    else {
      if (same >= 0) this.#commands.splice(same, 1);
      const index = after === undefined ? -1 : this.#commands.findIndex(c => c !== '|' && c.id === after);
      if (after !== undefined && index < 0) console.warn(`<a-markdown-editor>: no command "${after}" to put "${id}" after.`);
      this.#commands.splice(index < 0 ? this.#commands.length : index + 1, 0, added);
    }
    this.#shortcuts.get(id)?.();
    this.#shortcuts.delete(id);
    if (!this.#built) return;
    if (this.isConnected) this.#bindShortcut(added);
    this.#renderCommands();
  }

  /** Take a command, built in or your own, off the toolbar, with its shortcut. Returns whether it was there. `format()` still works. */
  removeCommand(id: string): boolean {
    const index = this.#commands.findIndex(c => c !== '|' && c.id === id);
    if (index < 0) return false;
    this.#commands.splice(index, 1);
    this.#shortcuts.get(id)?.();
    this.#shortcuts.delete(id);
    if (this.#built) this.#renderCommands();
    return true;
  }

  /** (Re)draw the command buttons, at the start of the toolbar. */
  #renderCommands(): void {
    const bar = this.#toolbar;
    const focused = bar.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    const current = bar.querySelector<HTMLElement>('button[tabindex="0"]');
    const spacer = bar.querySelector('.ar-md__spacer')!;
    while (bar.firstChild !== spacer) bar.firstChild!.remove();
    let separate = false;
    for (const c of this.#commands) {
      // No separator at the start, at the end or beside another, whatever was removed.
      if (c === '|') {
        separate = spacer.previousSibling !== null;
        continue;
      }
      if (separate) {
        const sep = Object.assign(document.createElement('span'), { className: 'ar-md__sep' });
        sep.setAttribute('role', 'separator');
        spacer.before(sep);
        separate = false;
      }
      const button = Object.assign(document.createElement('button'), {
        type: 'button', className: 'ar-md__button', tabIndex: -1, title: c.shortcut ? `${c.label} (${formatShortcut(c.shortcut)})` : c.label,
      });
      button.dataset.command = c.id;
      button.setAttribute('aria-label', c.label);
      if (c.icon?.includes('<')) button.innerHTML = c.icon;
      else button.textContent = c.icon ?? c.label;
      if (!c.icon) button.classList.add('ar-md__button--text');
      spacer.before(button);
    }
    // Still one tab stop: the button that was it, or the first.
    const buttons = Array.from(bar.querySelectorAll<HTMLButtonElement>('button'));
    const stop = buttons.find(b => b === current || (current?.dataset.command && b.dataset.command === current.dataset.command)) ?? buttons[0];
    for (const b of buttons) b.tabIndex = b === stop ? 0 : -1;
    if (focused && !focused.isConnected) stop.focus();
  }

  #bindShortcut(command: Command): void {
    const { custom, shortcut, label, id } = command;
    if (!custom || !shortcut) return;
    const stop = shortcuts(
      { [shortcut]: { label, group: 'Editor', when: () => !this.#textarea?.readOnly, run: () => void custom.run(this) } },
      { scope: this, signal: this.signal },
    );
    this.#shortcuts.set(id, stop);
  }

  /** Ctrl/Cmd and a letter: run the built-in command it belongs to, unless that was removed or replaced, or the keys are another command's. */
  #runBuiltIn(key: string): boolean {
    const keys = `mod+${key}`;
    const matches = this.#commands.filter((c): c is Command => c !== '|' && c.shortcut?.toLowerCase() === keys);
    if (matches.length !== 1 || matches[0].custom) return false;
    this.format(matches[0].id as MarkdownCommand);
    return true;
  }

  #wireToolbar(): void {
    this.listen(this.#toolbar, 'click', (e: Event) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!button) return;
      const id = button.dataset.command;
      if (id) {
        const command = this.#commands.find((c): c is Command => c !== '|' && c.id === id);
        if (!command?.custom) this.format(id as MarkdownCommand);
        else if (!this.#textarea?.readOnly) void command.custom.run(this);
      }
      else if (button.dataset.layout) this.layout = button.dataset.layout as MarkdownLayout;
      else if (button.hasAttribute('data-find')) this.openFind();
    });
    // Roving tabindex: one tab stop, arrow keys move.
    this.listen(this.#toolbar, 'keydown', (e: Event) => {
      const ke = e as KeyboardEvent;
      const buttons = Array.from(this.#toolbar.querySelectorAll<HTMLButtonElement>('button'));
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (index === -1) return;
      let next = -1;
      if (ke.key === 'ArrowRight') next = (index + 1) % buttons.length;
      else if (ke.key === 'ArrowLeft') next = (index - 1 + buttons.length) % buttons.length;
      else if (ke.key === 'Home') next = 0;
      else if (ke.key === 'End') next = buttons.length - 1;
      if (next === -1) return;
      ke.preventDefault();
      buttons[index].tabIndex = -1;
      buttons[next].tabIndex = 0;
      buttons[next].focus();
    });
    // Keep the textarea's selection when a toolbar button is clicked with the mouse.
    this.listen(this.#toolbar, 'mousedown', (e: Event) => {
      if ((e.target as HTMLElement).closest('[data-command]')) e.preventDefault();
    });
  }

  // ── Find and replace ───────────────────────────────────────────────────

  #wireFind(): void {
    const input = this.#find.querySelector<HTMLInputElement>('[data-find-input]')!;
    const replace = this.#find.querySelector<HTMLInputElement>('[data-replace-input]')!;
    this.listen(input, 'input', () => this.#search(true));
    this.listen(this.#find.querySelector('[data-case]')!, 'change', () => this.#search(true));
    this.listen(this.#find, 'keydown', (e: Event) => {
      const ke = e as KeyboardEvent;
      if (ke.key === 'Escape') {
        ke.preventDefault();
        this.closeFind();
      } else if (ke.key === 'Enter' && ke.target === input) {
        ke.preventDefault();
        this.findNext(ke.shiftKey ? -1 : 1);
      } else if (ke.key === 'Enter' && ke.target === replace) {
        ke.preventDefault();
        this.replaceCurrent();
      }
    });
    this.listen(this.#find, 'click', (e: Event) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      if (b.hasAttribute('data-find-next')) this.findNext(1);
      else if (b.hasAttribute('data-find-prev')) this.findNext(-1);
      else if (b.hasAttribute('data-replace')) this.replaceCurrent();
      else if (b.hasAttribute('data-replace-all')) this.replaceAll();
      else if (b.hasAttribute('data-find-close')) this.closeFind();
    });
  }

  /** Show the find bar, filled with the selected text if it's on one line, and focus it. */
  openFind(): void {
    const ta = this.#textarea;
    this.#find.hidden = false;
    const input = this.#find.querySelector<HTMLInputElement>('[data-find-input]')!;
    const selected = ta ? this.value.slice(ta.selectionStart, ta.selectionEnd) : '';
    if (selected && !selected.includes('\n')) input.value = selected;
    input.focus();
    input.select();
    this.#search(true);
  }

  /** Hide the find bar and return focus to the textarea. */
  closeFind(): void {
    this.#find.hidden = true;
    this.#matches = [];
    this.#current = -1;
    this.#schedule();
    this.#textarea?.focus();
  }

  #search(jump: boolean): void {
    const needle = this.#find.querySelector<HTMLInputElement>('[data-find-input]')!.value;
    const matchCase = this.#find.querySelector<HTMLInputElement>('[data-case]')!.checked;
    this.#matches = [];
    if (needle) {
      const hay = matchCase ? this.value : this.value.toLowerCase();
      const n = matchCase ? needle : needle.toLowerCase();
      for (let i = hay.indexOf(n); i !== -1 && this.#matches.length < 10000; i = hay.indexOf(n, i + n.length)) this.#matches.push({ from: i, to: i + n.length });
    }
    const caret = this.#textarea?.selectionStart ?? 0;
    if (jump || this.#current >= this.#matches.length) {
      const after = this.#matches.findIndex(m => m.from >= caret);
      this.#current = this.#matches.length ? (after === -1 ? 0 : after) : -1;
    }
    this.#updateFindStatus();
    this.#schedule();
    if (jump) this.#revealMatch();
  }

  #updateFindStatus(): void {
    const needle = this.#find.querySelector<HTMLInputElement>('[data-find-input]')!.value;
    this.#findStatus.textContent = !needle ? '' : this.#matches.length ? `${this.#current + 1} of ${this.#matches.length}` : 'No results';
  }

  /** Move to the next (1) or previous (-1) match. */
  findNext(direction: 1 | -1 = 1): void {
    if (!this.#matches.length) return;
    this.#current = (this.#current + direction + this.#matches.length) % this.#matches.length;
    this.#updateFindStatus();
    this.#schedule();
    this.#revealMatch();
  }

  #revealMatch(): void {
    const m = this.#matches[this.#current];
    const ta = this.#textarea;
    if (!m || !ta) return;
    ta.setSelectionRange(m.from, m.to);
    this.revealOffset(m.from, false);
  }

  /** Replace the current match with the replacement text, and move to the next match. */
  replaceCurrent(): void {
    const m = this.#matches[this.#current];
    if (!m) return;
    const text = this.#find.querySelector<HTMLInputElement>('[data-replace-input]')!.value;
    this.replaceRange(m.from, m.to, text);
    this.#search(false);
    if (this.#matches.length) {
      this.#current = Math.max(0, this.#matches.findIndex(x => x.from >= m.from + text.length));
      this.#updateFindStatus();
      this.#revealMatch();
    }
    this.#find.querySelector<HTMLInputElement>('[data-replace-input]')!.focus();
  }

  /** Replace every match, as one edit (one undo step). */
  replaceAll(): void {
    if (!this.#matches.length) return;
    const text = this.#find.querySelector<HTMLInputElement>('[data-replace-input]')!.value;
    const count = this.#matches.length;
    const first = this.#matches[0].from;
    const last = this.#matches[count - 1].to;
    let out = '';
    let at = first;
    for (const m of this.#matches) {
      out += this.value.slice(at, m.from) + text;
      at = m.to;
    }
    this.replaceRange(first, last, out);
    this.#search(false);
    this.#findStatus.textContent = `Replaced ${count}`;
    this.#find.querySelector<HTMLInputElement>('[data-find-input]')!.focus();
  }

  // ── Scrolling ──────────────────────────────────────────────────────────

  /** Scroll the source so that a position is visible (optionally moving the caret there). */
  revealOffset(offset: number, moveCaret = true): void {
    const ta = this.#textarea;
    if (!ta) return;
    if (moveCaret) {
      ta.focus();
      ta.setSelectionRange(offset, offset);
    }
    const line = this.value.slice(0, offset).split('\n').length - 1;
    const el = this.#lineEls[line];
    if (!el) return;
    const top = el.offsetTop;
    const view = this.#source;
    if (top < view.scrollTop || top + el.offsetHeight > view.scrollTop + view.clientHeight) view.scrollTop = Math.max(0, top - view.clientHeight / 3);
  }

  /** Keep the caret's line in view while typing. */
  #revealCaret(): void {
    const ta = this.#textarea;
    if (!ta || document.activeElement !== ta) return;
    const line = this.value.slice(0, ta.selectionEnd).split('\n').length - 1;
    const el = this.#lineEls[line];
    if (!el) return;
    const view = this.#source;
    const margin = 24;
    if (el.offsetTop - margin < view.scrollTop) view.scrollTop = el.offsetTop - margin;
    else if (el.offsetTop + el.offsetHeight + margin > view.scrollTop + view.clientHeight) view.scrollTop = el.offsetTop + el.offsetHeight + margin - view.clientHeight;
  }
}

/**
 * The edit that turned `before` into `after`, using where the caret ended up.
 * A plain diff can't tell which "!" was typed in "!!"; the caret can.
 */
function diffAtCaret(before: string, after: string, caret: number): TextOperation {
  const grown = after.length - before.length;
  const start = grown > 0 ? caret - grown : caret;
  const inserted = grown > 0 ? after.slice(start, caret) : '';
  const removed = Math.max(0, -grown);
  if (start >= 0 && before.slice(0, start) + inserted + before.slice(start + removed) === after) {
    return new TextOperation().retain(start).delete(removed).insert(inserted).retain(before.length - start - removed);
  }
  return TextOperation.fromDiff(before, after);
}

/** Add or remove an id in an element's `aria-describedby`. */
function describe(element: Element, id: string, on: boolean): void {
  const ids = (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(x => x && x !== id);
  if (on) ids.push(id);
  if (ids.length) element.setAttribute('aria-describedby', ids.join(' '));
  else element.removeAttribute('aria-describedby');
}

/** Define `<a-markdown-editor>` (idempotent). `import 'arethesis/components/markdown-editor'` calls this. */
export function defineMarkdownEditor(): void {
  defineComponent({ tag: 'a-markdown-editor' })(MarkdownEditor);
}
