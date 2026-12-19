/**
 * Text diff: what was added and removed between two versions, by word, line
 * or character. Used by `<a-diff>`.
 *
 * @module utils/diff
 */

/** What a {@link diffText} compares: whole words, lines, or characters. */
export type DiffGranularity = 'word' | 'line' | 'character';

/** A run of text that both versions have, or only one does. */
export interface DiffPart {
  /** `equal`: in both. `insert`: only in the new text. `delete`: only in the old one. */
  type: 'equal' | 'insert' | 'delete';
  /** The text. */
  text: string;
}

/** Options for {@link diffText}. */
export interface DiffOptions {
  /** What to compare. @default 'word' */
  granularity?: DiffGranularity;
  /** For word boundaries (`Intl.Segmenter`). @default the runtime's locale */
  locale?: string;
}

/**
 * The most edits searched for. The search takes time and memory in proportion
 * to the square of this, so texts with little in common fall back to
 * comparing lines, and then to "all of this was replaced".
 */
const MAX_EDITS = 1500;

function segment(text: string, granularity: 'word' | 'grapheme', locale?: string): string[] {
  const Segmenter = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (Segmenter) return Array.from(new Segmenter(locale, { granularity }).segment(text), s => s.segment);
  return granularity === 'grapheme' ? [...text] : text.match(/[\p{L}\p{N}\p{M}]+(?:['’][\p{L}\p{N}\p{M}]+)*|\s+|[^\p{L}\p{N}\p{M}\s]/gu) ?? [];
}

const lines = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

/** Add text to the list, merged with the last part if it's of the same type. */
function push(parts: DiffPart[], type: DiffPart['type'], text: string): void {
  if (!text) return;
  const last = parts[parts.length - 1];
  if (last?.type === type) last.text += text;
  else parts.push({ type, text });
}

/**
 * Myers' O(ND) shortest edit script over tokens, or null if it needs more
 * than `limit` edits.
 */
function myers(a: string[], b: string[], limit: number): DiffPart[] | null {
  const n = a.length;
  const m = b.length;
  const max = Math.min(n + m, limit);
  const v = new Int32Array(2 * max + 3);
  const at = max + 1;
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= max && found < 0; d++) {
    // Only diagonals -d…d matter at this step: keep just those.
    trace.push(v.slice(at - d - 1, at + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[at + k - 1] < v[at + k + 1]) ? v[at + k + 1] : v[at + k - 1] + 1;
      while (x < n && x - k < m && a[x] === b[x - k]) x++;
      v[at + k] = x;
      if (x >= n && x - k >= m) {
        found = d;
        break;
      }
    }
  }
  if (found < 0) return null;
  // Walk back from the end to find which edits got there.
  const steps: Array<[DiffPart['type'], string]> = [];
  let x = n;
  let y = m;
  for (let d = found; d >= 0; d--) {
    const row = trace[d];
    const get = (k: number): number => row[k + d + 1];
    const k = x - y;
    const down = k === -d || (k !== d && get(k - 1) < get(k + 1));
    const fromK = down ? k + 1 : k - 1;
    const fromX = d === 0 ? 0 : get(fromK);
    const fromY = d === 0 ? 0 : fromX - fromK;
    while (x > fromX && y > fromY) {
      steps.push(['equal', a[--x]]);
      y--;
    }
    if (d === 0) break;
    if (down) steps.push(['insert', b[--y]]);
    else steps.push(['delete', a[--x]]);
  }
  const parts: DiffPart[] = [];
  for (const [type, text] of steps.reverse()) push(parts, type, text);
  return parts;
}

/** Diff token lists, after setting aside what they share at either end. */
function diffTokens(a: string[], b: string[], limit: number): DiffPart[] | null {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const middle = myers(a.slice(start, endA), b.slice(start, endB), limit);
  if (!middle) return null;
  const parts: DiffPart[] = [];
  push(parts, 'equal', a.slice(0, start).join(''));
  for (const p of middle) push(parts, p.type, p.text);
  push(parts, 'equal', a.slice(endA).join(''));
  return parts;
}

/**
 * Put each change's deletions before its insertions, and join changes that
 * only a space separates: "~~red fox~~ blue cat" reads better than
 * "~~red~~ blue ~~fox~~ cat".
 */
function tidy(parts: DiffPart[], joinSpaces: boolean): DiffPart[] {
  const out: DiffPart[] = [];
  let removed = '';
  let added = '';
  const flush = (): void => {
    push(out, 'delete', removed);
    push(out, 'insert', added);
    removed = added = '';
  };
  parts.forEach((part, i) => {
    if (part.type === 'delete') removed += part.text;
    else if (part.type === 'insert') added += part.text;
    else if (joinSpaces && removed && added && i < parts.length - 1 && /^[^\S\n]+$/.test(part.text)) {
      removed += part.text;
      added += part.text;
    } else {
      flush();
      push(out, 'equal', part.text);
    }
  });
  flush();
  return out;
}

/**
 * Compare two texts. Joining the `equal` and `delete` parts gives `before`,
 * and the `equal` and `insert` parts give `after`.
 */
export function diffText(before: string, after: string, options: DiffOptions = {}): DiffPart[] {
  const { granularity = 'word', locale } = options;
  if (before === after) return before ? [{ type: 'equal', text: before }] : [];
  const replaced = (a: string, b: string): DiffPart[] => [{ type: 'delete', text: a }, { type: 'insert', text: b }];
  const byLine = (): DiffPart[] => tidy(diffTokens(lines(before), lines(after), MAX_EDITS) ?? replaced(before, after), false);
  if (granularity === 'line') return byLine();
  const split = (text: string): string[] => segment(text, granularity === 'word' ? 'word' : 'grapheme', locale);
  let parts = diffTokens(split(before), split(after), MAX_EDITS);
  if (!parts) {
    // Too different to compare in one go: find the lines that changed, then compare within them.
    const coarse = byLine();
    parts = [];
    for (let i = 0; i < coarse.length; i++) {
      const [part, next] = [coarse[i], coarse[i + 1]];
      if (part.type === 'delete' && next?.type === 'insert') {
        for (const p of diffTokens(split(part.text), split(next.text), MAX_EDITS / 3) ?? replaced(part.text, next.text)) push(parts, p.type, p.text);
        i++;
      } else push(parts, part.type, part.text);
    }
  }
  return tidy(parts, granularity === 'word');
}

/** How many units of `granularity` a text has. Words leave out spaces and punctuation; characters are as people count them. */
export function countUnits(text: string, granularity: DiffGranularity, locale?: string): number {
  if (granularity === 'line') return lines(text).length;
  const units = segment(text, granularity === 'word' ? 'word' : 'grapheme', locale);
  return granularity === 'word' ? units.filter(u => /[\p{L}\p{N}]/u.test(u)).length : units.length;
}
