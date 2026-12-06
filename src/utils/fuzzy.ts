/**
 * Fuzzy matching for search-as-you-type: the query's characters must appear
 * in order; matches score higher at word starts, in runs, and near the
 * beginning. Returns the matched character positions for highlighting.
 *
 * @module utils/fuzzy
 */

/** How a query matched a text, from {@link fuzzyMatch}. */
export interface FuzzyMatch {
  /** Higher is better. Only meaningful compared with other scores. */
  score: number;
  /** Indices of the matched characters in the text. */
  indices: number[];
}

const foldChar = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Fold `text` for matching, with the index in `text` of each folded unit:
 * folding can change the length (decomposed accents, `İ`), and the indices
 * returned must point into the original text.
 */
function foldWithMap(text: string): { folded: string; map: number[] } {
  // ASCII folds one to one (the common case, kept fast).
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7f]*$/.test(text)) return { folded: text.toLowerCase(), map: Array.from(text, (_, i) => i) };
  let folded = '';
  const map: number[] = [];
  // Fold a base character together with the combining marks that follow it.
  for (const m of text.matchAll(/\P{M}\p{M}*|\p{M}+/gsu)) {
    const part = foldChar(m[0]);
    for (let k = 0; k < part.length; k++) map.push(m.index + Math.min(k, m[0].length - 1));
    folded += part;
  }
  return { folded, map };
}

const isBoundary = (text: string, i: number): boolean => i === 0 || /[\s\-_/.:,()]/.test(text[i - 1]) || (/[a-z]/.test(text[i - 1]) && /[A-Z]/.test(text[i]));

/** Match `query` against `text`; null if it doesn't match. Accents and case are ignored. */
export function fuzzyMatch(query: string, text: string): FuzzyMatch | null {
  const q = foldChar(query.trim());
  if (!q) return { score: 0, indices: [] };
  const { folded: t, map } = foldWithMap(text);
  // Folded positions → positions in `text`, without duplicates.
  const original = (positions: number[]): number[] => [...new Set(positions.map(i => map[i]))];
  const boundary = (i: number): boolean => isBoundary(text, map[i]);
  // A plain substring is the best kind of match: prefer it when there is one.
  const sub = t.indexOf(q);
  if (sub !== -1) {
    const indices = original(Array.from({ length: q.length }, (_, k) => sub + k));
    return { score: 100 + q.length * 10 - sub + (boundary(sub) ? 30 : 0) - t.length * 0.1, indices };
  }
  const indices: number[] = [];
  let score = 0;
  let from = 0;
  let run = 0;
  for (const ch of q) {
    if (ch === ' ') continue;
    // Prefer the next occurrence at a word boundary, otherwise the next one.
    let at = -1;
    for (let i = t.indexOf(ch, from); i !== -1; i = t.indexOf(ch, i + 1)) {
      if (at === -1) at = i;
      if (boundary(i)) {
        at = i;
        break;
      }
      if (i === from) break; // adjacent: keep the run going
    }
    if (at === -1) return null;
    run = indices.length && at === indices[indices.length - 1] + 1 ? run + 1 : 0;
    score += 10 + run * 8 + (boundary(at) ? 15 : 0) - Math.min(at - from, 10);
    indices.push(at);
    from = at + 1;
  }
  return { score: score - t.length * 0.1, indices: original(indices) };
}

/** Sort items by how well they match, dropping those that don't. */
export function fuzzyFilter<T>(query: string, items: T[], text: (item: T) => string | string[]): Array<{
  /** The item. */
  item: T;
  /** Its best match. */
  match: FuzzyMatch;
  /** Which of the item's texts matched best (0 for the first). */
  field: number;
}> {
  const out: Array<{ item: T; match: FuzzyMatch; field: number }> = [];
  for (const item of items) {
    const fields = [text(item)].flat();
    let best: { match: FuzzyMatch; field: number } | null = null;
    fields.forEach((f, field) => {
      const m = fuzzyMatch(query, f);
      // Matches in secondary fields (keywords) count for less.
      if (m && (!best || m.score - field * 20 > best.match.score - best.field * 20)) best = { match: m, field };
    });
    if (best) out.push({ item, ...(best as { match: FuzzyMatch; field: number }) });
  }
  return out.sort((a, b) => b.match.score - b.field * 20 - (a.match.score - a.field * 20));
}

/** Text nodes with the matched characters wrapped in <mark>. */
export function highlightMatch(text: string, indices?: number[]): Node[] {
  if (!indices?.length) return [document.createTextNode(text)];
  const set = new Set(indices);
  const out: Node[] = [];
  let buffer = '';
  let marked = false;
  const flush = () => {
    if (!buffer) return;
    if (marked) {
      const mark = document.createElement('mark');
      mark.textContent = buffer;
      out.push(mark);
    } else out.push(document.createTextNode(buffer));
    buffer = '';
  };
  for (let i = 0; i < text.length; i++) {
    // A combining mark stays with the character before it.
    const m: boolean = i > 0 && /\p{M}/u.test(text[i]) ? marked : set.has(i);
    if (m !== marked) {
      flush();
      marked = m;
    }
    buffer += text[i];
  }
  flush();
  return out;
}
