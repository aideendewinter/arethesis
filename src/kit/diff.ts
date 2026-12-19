/**
 * `<a-diff>`: what changed between two texts.
 *
 * ```html
 * <a-diff before="The quick fox" after="The slow fox"></a-diff>
 * ```
 *
 * ```ts
 * diff.compare(revisions[1].body, revisions[0].body); // for long texts
 * ```
 *
 * Additions are `<ins>` and removals `<del>`, compared by word (or by `line`
 * or `character`, with `granularity`). `layout="split"` puts the two versions
 * side by side. A summary ("12 words added, 3 removed") comes first for
 * screen readers.
 *
 * @module components/diff
 */

import { Component } from '../components/component';
import { defineComponent } from '../components/decorators';
import { countUnits, diffText, type DiffGranularity, type DiffPart } from '../utils/diff';

const UNITS: Record<DiffGranularity, [one: string, many: string]> = {
  word: ['word', 'words'],
  line: ['line', 'lines'],
  character: ['character', 'characters'],
};

/** `<a-diff>`: what changed between two texts. */
export class Diff extends Component {
  /** The texts given to `compare()`, which count until an attribute changes. (`before` and `after` are DOM methods, so they can't be properties.) */
  #texts: [before: string, after: string] | null = null;
  #parts: DiffPart[] = [];
  #summary = '';
  #ready = false;
  #queued = false;

  /** All of them can change at any time. */
  static get observedAttributes(): string[] {
    return ['before', 'after', 'granularity', 'layout', 'locale'];
  }

  /** Compares again. */
  attributeChangedCallback(name: string): void {
    if (name === 'before' || name === 'after') this.#texts = null;
    this.#queue();
  }

  /** Compare two texts, instead of those in the `before` and `after` attributes. */
  compare(before: string, after: string): void {
    this.#texts = [before, after];
    if (this.#ready) this.#render();
  }

  /** The `granularity` attribute: anything other than `line` or `character` is `word`. */
  get granularity(): DiffGranularity {
    const g = this.getAttribute('granularity');
    return g === 'line' || g === 'character' ? g : 'word';
  }

  /** What was compared last: the equal, inserted and deleted runs, in order. */
  get parts(): DiffPart[] {
    return this.#parts;
  }

  /** The summary screen readers get, such as "12 words added, 3 removed". */
  get summary(): string {
    return this.#summary;
  }

  protected override onConnected(): void {
    this.#ready = true;
    this.#render();
  }

  /** Changing several attributes compares once. */
  #queue(): void {
    if (!this.#ready || this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#render();
    });
  }

  #render(): void {
    const { granularity } = this;
    const [before, after] = this.#texts ?? [this.getAttribute('before') ?? '', this.getAttribute('after') ?? ''];
    const locale = this.#locale();
    this.#parts = diffText(before, after, { granularity, locale });
    const count = (type: DiffPart['type']): number => this.#parts.reduce((n, p) => (p.type === type ? n + countUnits(p.text, granularity, locale) : n), 0);
    this.#summary = summarize(count('insert'), count('delete'), this.#parts.some(p => p.type !== 'equal'), UNITS[granularity]);

    const summary = document.createElement('p');
    summary.className = 'ar-diff__summary ar-visually-hidden';
    summary.textContent = this.#summary;
    const split = this.getAttribute('layout') === 'split';
    const body = document.createElement('div');
    body.className = `ar-diff ar-diff--${split ? 'split' : 'inline'}`;
    if (split) body.append(side('Before', this.#parts.filter(p => p.type !== 'insert')), side('After', this.#parts.filter(p => p.type !== 'delete')));
    else body.append(textOf(this.#parts));
    this.replaceChildren(summary, body);
  }

  #locale(): string | undefined {
    const locale = this.getAttribute('locale') || this.closest('[lang]')?.getAttribute('lang') || undefined;
    try {
      return locale && Intl.getCanonicalLocales(locale)[0];
    } catch {
      return undefined;
    }
  }
}

function summarize(added: number, removed: number, changed: boolean, [one, many]: [string, string]): string {
  if (!changed) return 'No changes';
  if (!added && !removed) return 'Only spacing or punctuation changed';
  const n = added || removed;
  const first = `${n.toLocaleString()} ${n === 1 ? one : many} ${added ? 'added' : 'removed'}`;
  return added && removed ? `${first}, ${removed.toLocaleString()} removed` : first;
}

function textOf(parts: DiffPart[]): HTMLElement {
  const el = document.createElement('div');
  el.className = 'ar-diff__text';
  for (const { type, text } of parts) {
    if (type === 'equal') el.append(text);
    else el.append(Object.assign(document.createElement(type === 'insert' ? 'ins' : 'del'), { textContent: text }));
  }
  return el;
}

function side(name: string, parts: DiffPart[]): HTMLElement {
  const section = document.createElement('div');
  section.className = 'ar-diff__side';
  section.setAttribute('role', 'group');
  section.setAttribute('aria-label', name);
  const heading = Object.assign(document.createElement('div'), { className: 'ar-diff__heading', textContent: name });
  heading.setAttribute('aria-hidden', 'true');
  section.append(heading, textOf(parts));
  return section;
}

/** Define `<a-diff>` (idempotent). `import 'arethesis/components/diff'` calls this. */
export function defineDiff(): void {
  defineComponent({ tag: 'a-diff' })(Diff);
}
