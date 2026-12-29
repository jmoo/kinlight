import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Inline, parseInline, plainText } from '../src/core/markdown.js';

const text = (t: string): Inline => ({ type: 'text', text: t });

describe('the inline grammar', () => {
  it('reads emphasis, strong and links', () => {
    expect(parseInline('a *b* **c** [d](https://example.org/x)')).toEqual([
      text('a '),
      { type: 'em', children: [text('b')] },
      text(' '),
      { type: 'strong', children: [text('c')] },
      text(' '),
      { type: 'link', href: 'https://example.org/x', children: [text('d')] },
    ]);
  });

  it('nests emphasis inside strong and links', () => {
    expect(parseInline('**a *b***')).toEqual([{ type: 'strong', children: [text('a '), { type: 'em', children: [text('b')] }] }]);
    expect(parseInline('[*a*](http://example.org)')).toEqual([
      { type: 'link', href: 'http://example.org/', children: [{ type: 'em', children: [text('a')] }] },
    ]);
  });

  it('keeps parentheses inside an address', () => {
    expect(parseInline('[w](https://en.wikipedia.org/wiki/Foo_(bar))')).toEqual([
      { type: 'link', href: 'https://en.wikipedia.org/wiki/Foo_(bar)', children: [text('w')] },
    ]);
  });

  it('honours backslash escapes', () => {
    expect(parseInline('\\*not\\* \\[x\\] \\\\ \\n')).toEqual([text('*not* [x] \\ \\n')]);
  });

  it('leaves unterminated markers as text', () => {
    expect(parseInline('a *b')).toEqual([text('a *b')]);
    expect(parseInline('**a *b**')).toEqual([{ type: 'strong', children: [text('a *b')] }]);
    expect(parseInline('[a](https://x.org')).toEqual([text('[a](https://x.org')]);
    expect(parseInline('a ] b [ c')).toEqual([text('a ] b [ c')]);
    expect(parseInline('****')).toEqual([text('****')]);
    expect(parseInline('*a [b* c](https://x.org)')).toEqual([{ type: 'em', children: [text('a [b')] }, text(' c](https://x.org)')]);
  });
});

/** A paragraph as `[text, styles, address]` runs, and as the compiler writes it. Shared with the compiler's tests. */
const CASES: { runs: [text: string, styles: string, href?: string][]; text: string }[] = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../schema/test/inline-cases.json'), 'utf8'),
);

/** Parsed nodes back as runs, neighbors of one style joined. */
function runsOf(nodes: Inline[], styles: ReadonlySet<string> = new Set(), href?: string): (typeof CASES)[number]['runs'] {
  const out: (typeof CASES)[number]['runs'] = [];
  for (const node of nodes) {
    const under =
      node.type === 'text'
        ? [[node.text, ['strong', 'em'].filter((s) => styles.has(s)).join(' '), ...(href ? [href] : [])] as (typeof out)[number]]
        : node.type === 'link' || node.type === 'ref'
          ? runsOf(node.children, styles, node.type === 'link' ? node.href : `${node.kind}:${node.id}`)
          : runsOf(node.children, new Set([...styles, node.type]), href);
    for (const run of under) {
      const last = out[out.length - 1];
      if (last && last[1] === run[1] && last[2] === run[2]) last[0] += run[0];
      else out.push(run);
    }
  }
  return out;
}

describe('what the compiler writes', () => {
  it.each(CASES.map(({ runs, text }) => [text, runs] as const))('reads %s', (source, runs) => {
    expect(runsOf(parseInline(source))).toEqual(runs);
  });
});

describe('internal links', () => {
  it('read person and place addresses', () => {
    expect(parseInline('[Eleanor](person:eleanor-roosevelt) at [Val-Kill](place:val-kill)')).toEqual([
      { type: 'ref', kind: 'person', id: 'eleanor-roosevelt', children: [text('Eleanor')] },
      text(' at '),
      { type: 'ref', kind: 'place', id: 'val-kill', children: [text('Val-Kill')] },
    ]);
  });

  it('hold emphasis and strong', () => {
    expect(parseInline('[*her* **home**](place:val-kill)')).toEqual([
      {
        type: 'ref',
        kind: 'place',
        id: 'val-kill',
        children: [{ type: 'em', children: [text('her')] }, text(' '), { type: 'strong', children: [text('home')] }],
      },
    ]);
  });

  it('give their text alone to plainText', () => {
    expect(plainText(parseInline('see [*Anna*](person:anna)'))).toBe('see Anna');
  });

  it('leave near misses as literal text', () => {
    for (const href of ['person:', 'person:Anna', 'person:a--b', 'person:-a', 'Place:x', 'place:x y', 'place: x', 'person:<script>', 'people:anna', 'person:anna/x', 'person::anna']) {
      const source = `[x](${href})`;
      const nodes = parseInline(source);
      expect(nodes.some((n) => n.type !== 'text'), href).toBe(false);
      expect(plainText(nodes), href).toBe(source);
    }
  });

  it('do not nest inside links or each other', () => {
    for (const source of ['[a [b](person:b) c](https://a.org)', '[a [b](https://b.org) c](place:a)', '[a [b](person:b) c](place:a)']) {
      const nodes = parseInline(source);
      expect(nodes.filter((n) => n.type === 'link' || n.type === 'ref'), source).toHaveLength(1);
      expect(nodes[0]!.type, source).toBe('text');
    }
  });

  it('link only the innermost of 20,000 that would each close around the one before', () => {
    const nodes = parseInline('[a'.repeat(20000) + '](person:a)'.repeat(20000));
    expect(nodes.map((n) => n.type)).toEqual(['text', 'ref', 'text']);
  });
});

describe('hostile input', () => {
  it('treats HTML as text', () => {
    expect(parseInline('<script>alert(1)</script>')).toEqual([text('<script>alert(1)</script>')]);
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([text('<img src=x onerror=alert(1)>')]);
  });

  it('refuses links that are not http(s)', () => {
    for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:x', '/local', '//evil.example', 'ftp://x.org', 'http://']) {
      const nodes = parseInline(`[x](${href})`);
      expect(nodes.some((n) => n.type === 'link'), href).toBe(false);
      expect(plainText(nodes)).toBe(`[x](${href})`);
    }
  });

  it('refuses addresses with spaces, quotes or angle brackets', () => {
    expect(parseInline('[x](https://a.org/"onmouseover="x)').some((n) => n.type === 'link')).toBe(false);
    expect(parseInline('[x](https://a.org/<b>)').some((n) => n.type === 'link')).toBe(false);
    expect(parseInline('[x](https://a.org/ y)').some((n) => n.type === 'link')).toBe(false);
  });

  it('does not put a link inside a link', () => {
    const nodes = parseInline('[a [b](https://b.org) c](https://a.org)');
    expect(nodes.filter((n) => n.type === 'link')).toHaveLength(1);
    expect(plainText(nodes)).toBe('[a b c](https://a.org)');
  });

  it('gets through 20,000 addresses that never close, as text', () => {
    for (const source of ['[x]('.repeat(20000), '[x](person:a'.repeat(20000)]) expect(parseInline(source)).toEqual([text(source)]);
  });

  it('gets through long runs of markers, losing none of the words', () => {
    expect(plainText(parseInline('*'.repeat(20000) + '['.repeat(20000) + '**a'.repeat(5000))).replace(/\*/g, '')).toBe('['.repeat(20000) + 'a'.repeat(5000));
  });
});

describe('alternating markers', () => {
  it('lose none of the words, however many there are', () => {
    expect(plainText(parseInline('['.repeat(20000) + '*a**a'.repeat(5000))).replace(/\*/g, '')).toBe('['.repeat(20000) + 'a'.repeat(10000));
  });
});

describe('the work of reading addresses nested in one another', () => {
  afterEach(() => void vi.restoreAllMocks());

  /** The letters given to the address parser and to regular expressions, and those the expressions matched, while `work` runs. */
  function lettersRead(work: () => void): { urls: number; given: number; matched: number } {
    const read = { urls: 0, given: 0, matched: 0 };
    const RealURL = URL;
    vi.stubGlobal('URL', class extends RealURL {
      constructor(address: string) {
        read.urls += address.length;
        super(address);
      }
    });
    const exec = RegExp.prototype.exec;
    vi.spyOn(RegExp.prototype, 'exec').mockImplementation(function (this: RegExp, text: string) {
      const match = exec.call(this, text);
      read.given += text.length;
      read.matched += match?.[0].length ?? 0;
      return match;
    });
    try {
      work();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
    return read;
  }

  const nested = (link: string, last = '') => link.repeat(2000) + last + ')'.repeat(2000);

  it.each(['[x](http://%zz', '[x](https://', '[x](http://%?', '[x](person:A', '[x](https://a\x01/', '[x](https://a\x01?'])('stays in step with the paragraph’s length when none can be read: %s', (link) => {
    const source = nested(link);
    const { urls, matched } = lettersRead(() => expect(parseInline(source)).toEqual([text(source)]));
    expect(urls + matched).toBeLessThan(6 * source.length);
  });

  it('stays in step with it when something no address holds is inside them all', () => {
    for (const last of ['"', '<', '>', ' ']) {
      const source = nested('[x](http://a.example/', last);
      const { urls, given } = lettersRead(() => expect(parseInline(source)).toEqual([text(source)]));
      expect(urls + given, last).toBeLessThan(6 * source.length);
    }
  });
});
