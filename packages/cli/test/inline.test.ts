import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeRuns, parseInline, serializeInline, type Run } from '../src/compile/inline.js';

const r = (text: string, style: Partial<Run> = {}): Run => ({ text, strong: false, em: false, ...style });

function roundTrip(runs: Run[]) {
  const text = serializeInline(runs);
  expect(normalizeRuns(parseInline(text))).toEqual(normalizeRuns(runs));
  return text;
}

describe('inline grammar', () => {
  it('writes emphasis, strong and links', () => {
    expect(roundTrip([r('a '), r('b', { em: true }), r(' '), r('c', { strong: true })])).toBe('a *b* **c**');
    expect(roundTrip([r('see '), r('here', { href: 'https://example.org/x' })])).toBe('see [here](https://example.org/x)');
  });

  it('writes links to people and places', () => {
    expect(roundTrip([r('with '), r('Ellen', { strong: true, href: 'person:ellen-marsh' }), r(' at '), r('the [old] farm', { href: 'place:corran-farm' })])).toBe(
      'with [**Ellen**](person:ellen-marsh) at [the \\[old\\] farm](place:corran-farm)',
    );
  });

  it('escapes the characters the grammar uses', () => {
    const text = roundTrip([r('2 * 3 [note] back\\slash')]);
    expect(text).toBe('2 \\* 3 \\[note\\] back\\\\slash');
  });

  it('leaves other punctuation alone', () => {
    expect(roundTrip([r('snake_case (aside) <b> & `tick` _x_ #1')])).toBe('snake_case (aside) <b> & `tick` _x_ #1');
  });

  it('handles strong and emphasis together without ambiguity', () => {
    expect(roundTrip([r('both', { strong: true, em: true })])).toBe('***both***');
    expect(roundTrip([r('a', { em: true }), r('b', { strong: true })])).toBe('*a***b**');
    expect(roundTrip([r('x', { strong: true, em: true }), r('y', { em: true })])).toBe('***x**y*');
    expect(roundTrip([r('a ', { strong: true }), r('b', { em: true })])).toBe('**a** *b*');
    expect(roundTrip([r('a', { strong: true }), r('b', { strong: true, em: true }), r('c', { strong: true })])).toBe('**a*b*c**');
  });

  it('closes styles at link boundaries', () => {
    const text = roundTrip([r('see ', { em: true }), r('here', { em: true, href: 'https://e.org/' }), r(' now', { em: true })]);
    expect(text).toBe('*see* [*here*](https://e.org/) *now*');
  });

  it('percent-encodes parentheses and spaces in addresses', () => {
    const text = serializeInline([r('wiki', { href: 'https://e.org/A_(b) c' })]);
    expect(text).toBe('[wiki](https://e.org/A_%28b%29%20c)');
    expect(parseInline(text)).toEqual([r('wiki', { href: 'https://e.org/A_%28b%29%20c' })]);
  });

  it('percent-encodes what else no address in a bundle may hold', () => {
    expect(serializeInline([r('page', { href: 'https://e.org/x"y\x01<z>' })])).toBe('[page](https://e.org/x%22y%01%3Cz%3E)');
  });

  it('collapses whitespace and trims the paragraph', () => {
    expect(serializeInline([r('  a \n  b  ')])).toBe('a b');
    expect(serializeInline([r(' ', { em: true }), r('a')])).toBe('a');
  });

  it('reads backslash before other characters as a literal backslash', () => {
    expect(parseInline('a\\b')).toEqual([r('a\\b')]);
  });
});

describe('the paragraphs the viewer’s tests read', () => {
  const cases: { runs: [text: string, styles: string, href?: string][]; text: string }[] = JSON.parse(readFileSync(join(import.meta.dirname, '../../schema/test/inline-cases.json'), 'utf8'));

  it('are as the compiler writes them', () => {
    for (const { runs, text } of cases) {
      expect(roundTrip(runs.map(([t, styles, href]) => r(t, { strong: styles.includes('strong'), em: styles.includes('em'), ...(href && { href }) })))).toBe(text);
    }
  });
});

describe('inline grammar, exhaustively', () => {
  it('round-trips random paragraphs', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)]!;
    const words = ['a', 'b c', ' ', '*', '**', '[x]', '\\', 'd\\*e', '](', 'f_g', '(h)', '  '];
    const hrefs = [undefined, undefined, 'https://e.org/1', 'person:ellen-marsh', 'place:corran-farm'];
    for (let i = 0; i < 2000; i++) {
      const runs = Array.from({ length: 1 + Math.floor(random() * 6) }, () => {
        const href = pick(hrefs);
        return { text: pick(words), strong: random() < 0.4, em: random() < 0.4, ...(href ? { href } : {}) };
      });
      const text = serializeInline(runs);
      expect(normalizeRuns(parseInline(text)), JSON.stringify(runs)).toEqual(normalizeRuns(runs));
    }
  });
});
