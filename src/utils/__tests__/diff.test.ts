import { describe, expect, it } from 'vitest';
import { countUnits, diffText, type DiffPart } from '../diff';
import { rng } from '../../../test/helpers';

const mark = (parts: DiffPart[]) => parts.map(p => (p.type === 'equal' ? p.text : p.type === 'insert' ? `[+${p.text}]` : `[-${p.text}]`)).join('');
const side = (parts: DiffPart[], skip: string) => parts.filter(p => p.type !== skip).map(p => p.text).join('');

describe('diffText', () => {
  it('compares words, and joins neighbouring changes', () => {
    expect(mark(diffText('The quick fox', 'The slow fox'))).toBe('The [-quick][+slow] fox');
    expect(mark(diffText('a red fox ran', 'a blue cat ran'))).toBe('a [-red fox][+blue cat] ran');
    expect(mark(diffText('one two', 'one and two'))).toBe('one [+and ]two');
    expect(diffText('same', 'same')).toEqual([{ type: 'equal', text: 'same' }]);
    expect(diffText('', '')).toEqual([]);
    expect(mark(diffText('', 'new'))).toBe('[+new]');
    expect(mark(diffText('old', ''))).toBe('[-old]');
  });

  it('compares lines and characters', () => {
    expect(mark(diffText('a\nb\nc', 'a\nB\nc', { granularity: 'line' }))).toBe('a\n[-b\n][+B\n]c');
    expect(mark(diffText('cat', 'cart', { granularity: 'character' }))).toBe('ca[+r]t');
    expect(mark(diffText('👩‍👩‍👧!', '👩‍👩‍👦!', { granularity: 'character' }))).toBe('[-👩‍👩‍👧][+👩‍👩‍👦]!');
  });

  it('always adds up to both texts', () => {
    const random = rng(7);
    const words = ['a', 'b', 'c', ' ', ' ', '\n', '.'];
    const text = () => Array.from({ length: Math.floor(random() * 30) }, () => words[Math.floor(random() * words.length)]).join('');
    for (let i = 0; i < 500; i++) {
      const [a, b] = [text(), text()];
      for (const granularity of ['word', 'line', 'character'] as const) {
        const parts = diffText(a, b, { granularity });
        expect(side(parts, 'insert')).toBe(a);
        expect(side(parts, 'delete')).toBe(b);
      }
    }
  });

  it('copes with long texts that have nothing in common', () => {
    const a = Array.from({ length: 10_000 }, (_, i) => `a${i}`).join(' ');
    const b = Array.from({ length: 10_000 }, (_, i) => `b${i}`).join(' ');
    const parts = diffText(a, b);
    expect(side(parts, 'insert')).toBe(a);
    expect(side(parts, 'delete')).toBe(b);
  });

  it('counts words without punctuation', () => {
    expect(countUnits('Hello, big world!', 'word')).toBe(3);
    expect(countUnits('a\nb', 'line')).toBe(2);
    expect(countUnits('👩‍👩‍👧', 'character')).toBe(1);
  });
});
