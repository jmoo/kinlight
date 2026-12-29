import { describe, expect, it } from 'vitest';
import { compileMarkdown, publishStory, type StoryProblem } from '../src/compile/markdown.js';

const NAMES: Record<string, string> = { 'ellen-marsh': 'Ellen Marsh', thornbury: 'Thornbury, Kent' };

function md(source: string) {
  const problems: StoryProblem[] = [];
  const story = compileMarkdown(source, problems);
  const published = publishStory(story, (id) => ({ href: `${id === 'thornbury' ? 'place' : 'person'}:${id}`, name: NAMES[id] ?? id }));
  return { ...published, links: story.links, problems };
}

describe('story Markdown', () => {
  it('keeps emphasis, strong and web links', () => {
    expect(md('A _quiet_ and __bold__ [life](https://e.org/).').paragraphs).toEqual(['A *quiet* and **bold** [life](https://e.org/).']);
  });

  it('splits paragraphs and joins soft line breaks', () => {
    expect(md('one\ntwo\n\nthree').paragraphs).toEqual(['one two', 'three']);
  });

  it('flattens headings, lists, quotes and code into plain paragraphs', () => {
    const { paragraphs } = md('# Early life\n\n- first\n- second\n\n> quoted\n\n```\ncode *here*\n```\n\nuse `x*y`\n\n---\n');
    expect(paragraphs).toEqual(['Early life', 'first', 'second', 'quoted', 'code \\*here\\*', 'use x\\*y']);
  });

  it('keeps an image only as its description', () => {
    expect(md('![the mill](https://e.org/m.jpg) stood').paragraphs).toEqual(['the mill stood']);
  });

  it('resolves reference links', () => {
    expect(md('See [the ledger][l].\n\n[l]: https://e.org/ledger').paragraphs).toEqual(['See [the ledger](https://e.org/ledger).']);
  });

  it('turns autolinks into links', () => {
    expect(md('<https://e.org/>').paragraphs).toEqual(['[https://e.org/](https://e.org/)']);
  });

  it('rejects raw HTML with its line', () => {
    const { problems } = md('fine\n\n<div>no</div>\n\nand <b>inline</b>');
    expect(problems.map((p) => p.line)).toEqual([3, 5]);
    expect(problems[0]!.message).toMatch(/raw HTML/);
  });

  it('rejects links that are not http(s)', () => {
    for (const source of ['[x](javascript:alert(1))', '[x](mailto:a@b.c)', '[x](relative/page)', '<mailto:a@b.c>']) {
      expect(md(source).problems, source).toHaveLength(1);
    }
  });

  it('counts words of the published text', () => {
    expect(md('one **two** [three](https://e.org/)\n\nfour').words).toBe(4);
  });
});

describe('internal links', () => {
  it('shows the name, or the text after the bar', () => {
    expect(md('With [[ellen-marsh]] at [[thornbury|the farm]].').paragraphs).toEqual(['With [Ellen Marsh](person:ellen-marsh) at [the farm](place:thornbury).']);
  });

  it('lists every link with its line, in the order written', () => {
    expect(md('[[thornbury]] and\n*[[ellen-marsh]]*\n\nthen [[thornbury]]').links).toEqual([
      { id: 'thornbury', line: 1 },
      { id: 'ellen-marsh', line: 2 },
      { id: 'thornbury', line: 4 },
    ]);
  });

  it('counts a line break inside a link toward the lines after it', () => {
    expect(md('[[thornbury|the\nfarm]] then [[ellen-marsh]]').links.map((l) => l.line)).toEqual([1, 2]);
  });

  it('takes styles from around the link and shows its text as written', () => {
    expect(md('**[[ellen-marsh|*not* emphasis]]**').paragraphs).toEqual(['[**\\*not\\* emphasis**](person:ellen-marsh)']);
  });

  it('counts the shown words', () => {
    expect(md('[[ellen-marsh]] stayed').words).toBe(3);
  });

  it('keeps escaped brackets, code and addresses literal', () => {
    const { paragraphs, links, problems } = md('\\[\\[ellen-marsh]] and \\[[ellen-marsh]] and `[[Not An Id]]`\n\n```\n[[ellen-marsh]]\n```\n\n[a](https://e.org/[[x]])');
    expect(paragraphs).toEqual(['\\[\\[ellen-marsh\\]\\] and \\[\\[ellen-marsh\\]\\] and \\[\\[Not An Id\\]\\]', '\\[\\[ellen-marsh\\]\\]', '[a](https://e.org/[[x]])']);
    expect(links).toEqual([]);
    expect(problems).toEqual([]);
  });

  it('leaves brackets with no closing pair, or split by a blank line, as text', () => {
    const { paragraphs, problems } = md('a [[ b\n\nc ]] d [[ellen-marsh');
    expect(paragraphs).toEqual(['a \\[\\[ b', 'c \\]\\] d \\[\\[ellen-marsh']);
    expect(problems).toEqual([]);
  });

  it('refuses a malformed link, saying how to write brackets as text', () => {
    for (const [source, message] of [
      ['[[]]', /`\[\[\]\]` names no one/],
      ['[[|Ellen]]', /names no one/],
      ['[[Ellen Marsh]]', /`Ellen Marsh` is not an id/],
      ['[[ellen-marsh|]]', /nothing after `\|`/],
      ['[[ellen-marsh [[thornbury]]', /a link inside a link/],
      ['[see [[ellen-marsh]]](https://e.org/)', /inside the text of another link/],
    ] as const) {
      const { problems } = md(`fine\n\n${source}`);
      expect(problems, source).toEqual([{ line: 3, message: expect.stringMatching(message) }]);
    }
    expect(md('[[Ellen Marsh]]').problems[0]!.message).toMatch(/write `\\\[\\\[`/);
  });

  it('keeps hostile text inert', () => {
    const { paragraphs, problems } = md('[[javascript:alert(1)]] [[<script>]] [[x|<img onerror=alert(1)>]]');
    expect(problems.map((p) => p.message)).toEqual([expect.stringMatching(/is not an id/), expect.stringMatching(/is not an id/)]);
    expect(paragraphs).toEqual(['\\[\\[javascript:alert(1)\\]\\] \\[\\[<script>\\]\\] [<img onerror=alert(1)>](person:x)']);
  });

  it('reads a story of tens of thousands of unclosed brackets', () => {
    const { problems, links } = md(`${'[['.repeat(20_000)}\n\n${'[[\n\n'.repeat(10_000)}]]`);
    expect(links).toEqual([]);
    expect(problems).toEqual([]);
  });

  it('cannot be fooled by the characters links stand in for', () => {
    const { paragraphs, links } = md('\uFDD00\uFDD1 [[ellen-marsh]]');
    expect(paragraphs).toEqual(['\uFDD00\uFDD1 [Ellen Marsh](person:ellen-marsh)']);
    expect(links).toEqual([{ id: 'ellen-marsh', line: 1 }]);
  });
});
