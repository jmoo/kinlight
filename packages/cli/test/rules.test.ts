import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BundleData } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { checkFamily, compileFamily } from '../src/compile/index.js';
import { BASE_FAMILY, family, homeAt, person, picture, tempDir } from './helpers.js';

const NOW = new Date('2026-12-09T00:00:00Z');

const parent = (id: string, extra = '') => person(`name: ${id}\nborn: 1850\ndied: 1920\n${extra}`);
const child = (extra: string) => person(`name: Child\nborn: 1880\ndied: 1950\n${extra}`);

async function problems(files: Record<string, string>) {
  return (await checkFamily(await family(files), NOW)).diagnostics;
}

async function errors(files: Record<string, string>) {
  return (await problems(files)).filter((d) => d.severity === 'error');
}

async function warnings(files: Record<string, string>) {
  return (await problems(files)).filter((d) => d.severity === 'warning');
}

const couple = {
  'people/ann.md': parent('Ann'),
  'people/bob.md': parent('Bob'),
};

describe('errors', () => {
  it('a folder without kinlight.yaml', async () => {
    const dir = await tempDir();
    const list = (await checkFamily(dir, NOW)).diagnostics;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ severity: 'error', file: 'kinlight.yaml' });
    expect(list[0]!.message).toMatch(/not a Kinlight family/);
  });

  it('a source version this compiler does not know', async () => {
    const list = await errors({ 'kinlight.yaml': 'title: X\nkinlight: 3\n' });
    expect(list).toEqual([expect.objectContaining({ file: 'kinlight.yaml', line: 2 })]);
    expect(list[0]!.message).toMatch(/version 3.*reads version 2/);
  });

  it('a source version that is no version at all, without sending anyone to migrate', async () => {
    for (const version of ['0', '-1', '1.5', '"2"', '[1]']) {
      const list = await errors({ 'kinlight.yaml': `kinlight: ${version}\ntitle: X\n` });
      expect(list, version).toEqual([expect.objectContaining({ file: 'kinlight.yaml', line: 1, message: expect.stringMatching(/is not a version of the format\. This kinlight reads version 2/) })]);
      expect(list[0]!.message, version).not.toMatch(/migrate/);
    }
  });

  it('an address no browser can open, at its line, wherever a `url` stands', async () => {
    for (const url of ['https://[bad', 'http://a:99999', 'https://e.org/"x', 'https://e.org/<b>']) {
      const list = await errors({
        'kinlight.yaml': `${BASE_FAMILY}links:\n  - label: Home\n    url: '${url}'\n`,
        'people/ann.md': person(`name: Ann\nliving: false\nsources:\n  - title: Book\n    url: '${url}'\nclippings:\n  - source: Gazette\n    quote: Hers.\n    url: '${url}'\nmedia:\n  - title: Stone\n    url: '${url}'`),
        'places.yaml': `farm:\n  name: Farm\n  sources:\n    - title: Deed\n      url: '${url}'\n`,
      });
      expect(list.map((d) => `${d.file}:${d.line}`).sort(), url).toEqual(['kinlight.yaml:5', 'people/ann.md:10', 'people/ann.md:13', 'people/ann.md:6', 'places.yaml:5']);
      for (const { message } of list) expect(message, url).toMatch(/^`[\w.[\]-]+`: no browser can open this address/);
    }
  });

  it('an older source version, in one line that names the command to run', async () => {
    const dir = await family({ 'kinlight.yaml': 'kinlight: 1\ntitle: X\n', 'people/ann.md': person('name: Ann\nborn: ~1850') });
    const list = (await checkFamily(dir, NOW)).diagnostics;
    expect(list.map((d) => d.message)).toEqual([`this folder is written in an older format. Run \`kinlight migrate ${dir}\` to bring it up to date.`]);
  });

  it('invalid YAML, with its line', async () => {
    const list = await errors({ 'people/ann.md': '---\nname: Ann\nborn: [1850\n---\n' });
    expect(list[0]).toMatchObject({ file: 'people/ann.md' });
    expect(list[0]!.message).toMatch(/not valid YAML/);
  });

  it('a person file without front matter', async () => {
    const list = await errors({ 'people/ann.md': 'Just a story.' });
    expect(list[0]!.message).toMatch(/front matter/);
  });

  it('an unknown key, with the line and a suggestion', async () => {
    const list = await errors({ 'people/ann.md': '---\nname: Ann\nbron: 1850\n---\n' });
    expect(list).toEqual([expect.objectContaining({ file: 'people/ann.md', line: 3 })]);
    expect(list[0]!.message).toMatch(/unknown key `bron`.*Did you mean `born`/);
  });

  it('an unknown key in a nested entry', async () => {
    const list = await errors({ 'people/ann.md': person('name: Ann\nsources:\n  - title: Book\n    pages: 4') });
    expect(list[0]).toMatchObject({ line: 5 });
    expect(list[0]!.message).toMatch(/`pages`.*`sources\[1\]`/);
  });

  it('a bad date', async () => {
    const list = await errors({ 'people/ann.md': person('name: Ann\nborn: abt 1886') });
    expect(list).toEqual([expect.objectContaining({ line: 3 })]);
    expect(list[0]!.message).toMatch(/YYYY/);
  });

  it('a bad id, in a reference and in a file name', async () => {
    expect((await errors({ 'people/ann.md': person('name: Ann\nfather: Bob Smith') }))[0]!.message).toMatch(/hyphens/);
    const list = await errors({ 'people/Ann Smith.md': person('name: Ann') });
    expect(list[0]!.message).toMatch(/`ann-smith.md`/);
  });

  it('a link that is not http(s)', async () => {
    const list = await errors({ 'people/ann.md': person('name: Ann\nsources:\n  - title: Book\n    url: ftp://e.org/x') });
    expect(list[0]).toMatchObject({ line: 5 });
    expect(list[0]!.message).toMatch(/http/);
  });

  it('YAML 1.1 booleans stay text', async () => {
    const list = await errors({ 'people/ann.md': person('name: Ann\nliving: yes') });
    expect(list[0]!.message).toMatch(/`living` should be true or false/);
  });

  it('dangling ids everywhere they can appear', async () => {
    const list = await errors({
      'kinlight.yaml': `${BASE_FAMILY}anchor: zed\nhome: nowhere\nstart: [ann, zed]\n`,
      'people/ann.md': person('name: Ann\nfather: bob\nmother: { id: cat }\npartners: [dan]\nplace: atlantis'),
    });
    const messages = list.map((d) => `${d.file}:${d.line} ${d.message}`);
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^kinlight.yaml:3 anchor `zed`/),
        expect.stringMatching(/^kinlight.yaml:4 home `nowhere`/),
        expect.stringMatching(/^kinlight.yaml:5 start `zed`/),
        expect.stringMatching(/^people\/ann.md:3 father `bob`: there is no `people\/bob.md`/),
        expect.stringMatching(/^people\/ann.md:4 mother `cat`/),
        expect.stringMatching(/^people\/ann.md:5 partner `dan`/),
        expect.stringMatching(/^people\/ann.md:6 place `atlantis`/),
      ]),
    );
    expect(list).toHaveLength(7);
  });

  it('a person who is their own ancestor', async () => {
    const list = await errors({
      'people/ann.md': person('name: Ann\nfather: bob'),
      'people/bob.md': person('name: Bob\nmother: cat'),
      'people/cat.md': person('name: Cat\nfather: ann'),
    });
    expect(list).toHaveLength(1);
    expect(list[0]!.message).toMatch(/ann is their own ancestor: ann → bob → cat → ann/);
  });

  it('a person marked living who has a died date', async () => {
    const list = await errors({ 'people/ann.md': person('name: Ann\nliving: true\ndied: 1990') });
    expect(list.map((d) => `${d.line} ${d.message}`)).toEqual(['4 marked `living: true` and also given a `died` date. Remove whichever is wrong.']);
  });

  it('a person who is their own parent or partner', async () => {
    const list = await errors({ 'people/ann.md': person('name: Ann\nmother: ann\npartners: [ann]') });
    expect(list.map((d) => d.message)).toEqual([
      expect.stringMatching(/own mother/),
      expect.stringMatching(/own partner/),
    ]);
  });

  it('two partner entries that disagree', async () => {
    const list = await errors({
      'people/ann.md': person('name: Ann\npartners: [{ id: bob, kind: engaged, from: 1890 }]'),
      'people/bob.md': person('name: Bob\npartners: [{ id: ann, kind: married }]'),
    });
    expect(list).toHaveLength(1);
    expect(list[0]!.message).toMatch(/"married".*"engaged, from 1890"/);
  });

  it('two partner entries that disagree, naming one that nothing else has been matched to', async () => {
    const list = await errors({
      'people/ann.md': person('name: Ann\npartners: [{ id: bob, from: 1920 }, { id: bob, from: 1930 }]'),
      'people/bob.md': person('name: Bob\npartners: [{ id: ann, from: 1920 }, { id: ann, from: 1940 }]'),
    });
    expect(list.map((d) => d.message)).toEqual([expect.stringMatching(/"no kind, from 1940".*"no kind, from 1930"/)]);
  });

  it('agreeing partner entries on both people are fine', async () => {
    const list = await errors({
      'people/ann.md': person('name: Ann\npartners: [{ id: bob, kind: married, ended: divorce, from: 1890 }]'),
      'people/bob.md': person("name: Bob\npartners: [{ id: ann, from: '1890' }]"),
    });
    expect(list).toEqual([]);
  });

  it('a tie that could be more than one of those in the other file, whatever order they are listed in', async () => {
    const spells = ['{ id: bob, kind: married, from: 1921, to: 1926, ended: divorce }', '{ id: bob, kind: partner, from: 1931 }'];
    for (const [first, second] of [spells, [...spells].reverse()]) {
      const files = (entry: string) => ({
        'people/ann.md': person(`name: Ann\npartners:\n  - ${first}\n  - ${second}`),
        'people/bob.md': person(`name: Bob\npartners:\n  - ${entry}`),
      });
      expect(await errors(files('{ id: ann, note: In the chapel. }'))).toEqual([
        expect.objectContaining({ file: 'people/bob.md', line: 4, message: expect.stringMatching(/^the tie with ann could be either of 2 in people\/ann\.md: .*\. Give it the `from` of the one meant\.$/) }),
      ]);
      for (const entry of ['{ id: ann, from: 1931, note: In the chapel. }', '{ id: ann, kind: partner }']) expect(await errors(files(entry)), entry).toEqual([]);
    }
  });

  it('a tie is matched to the one it can only be, by when it ended, whatever order they are listed in', async () => {
    const between = async (spells: string[], entry: string) => {
      const [ann, bob] = [spells.map((spell) => `  - { id: bob, ${spell} }`), [`  - { id: ann, ${entry} }`]];
      const results = [];
      for (const listed of [ann, [...ann].reverse()]) {
        const files = { 'people/ann.md': person(`name: Ann\nliving: false\npartners:\n${listed.join('\n')}`), 'people/bob.md': person(`name: Bob\nliving: false\npartners:\n${bob!.join('\n')}`) };
        const { bundle, diagnostics } = await compileFamily(await family(files), { cacheDir: await tempDir() });
        const data = bundle?.files.find((file) => file.path === bundle.manifest.data);
        results.push(data ? (JSON.parse(data.bytes!.toString()) as BundleData).ties.map(({ a: _a, b: _b, ...tie }) => tie) : diagnostics.map((d) => d.message));
      }
      expect(results[1], entry).toEqual(results[0]);
      return results[0];
    };
    const [first, second] = ['kind: married, from: 1921, to: 1926, ended: divorce', 'kind: married, from: 1931'];
    const both = [{ kind: 'married', ended: 'divorce', from: { year: 1921 }, to: { year: 1926 } }, { kind: 'married', from: { year: 1931 } }];
    expect(await between([first, second], 'to: 1926')).toEqual(both);
    expect(await between([first, second], 'kind: married, to: 1926')).toEqual(both);
    expect(await between(['from: 1921', 'from: 1931'], 'to: 1926')).toEqual([{ from: { year: 1921 }, to: { year: 1926 } }, { from: { year: 1931 } }]);
    expect(await between(['from: 1915', 'from: 1921, to: 1926'], 'to: 1926')).toEqual([{ from: { year: 1915 } }, { from: { year: 1921 }, to: { year: 1926 } }]);

    for (const entry of ['kind: married', 'note: In the chapel.', 'to: 1940']) expect(await between(['kind: married, from: 1921', second], entry), entry).toEqual([expect.stringMatching(/could be either of 2 .*"married, from 1921" or "married, from 1931"/)]);
    expect(await between(['from: 1921', 'from: 1931'], 'to: 1910')).toEqual([expect.stringMatching(/^`to` 1910 is earlier than `from` 1921 in people\/ann\.md/)]);
  });

  it('two ties of one couple that could have begun on the same day keep the order of the file, and nothing is warned of', async () => {
    const built = async (spells: string[], bob = '') => {
      const files = { 'people/ann.md': person(`name: Ann\nliving: false\npartners:\n${spells.map((spell) => `  - { id: bob, ${spell} }`).join('\n')}`), 'people/bob.md': person(`name: Bob\nliving: false${bob}`) };
      const { bundle, diagnostics } = await compileFamily(await family(files), { cacheDir: await tempDir() });
      expect(diagnostics.filter((d) => /partners/.test(d.message))).toEqual([]);
      const data = bundle!.files.find((file) => file.path === bundle!.manifest.data)!;
      return (JSON.parse(data.bytes!.toString()) as BundleData).ties.map((tie) => tie.kind);
    };
    for (const [engaged, married] of [
      ['from: 1921-01', 'from: 1921'],
      ['from: about 1931', 'from: 1921'],
      ['from: before 1940', 'from: before 1930'],
      ['from: 1921..1923', 'from: 1921'],
    ]) {
      const spells = [`kind: engaged, ${engaged}`, `kind: married, ${married}`];
      expect(await built(spells), engaged).toEqual(['engaged', 'married']);
      expect(await built([...spells].reverse()), engaged).toEqual(['married', 'engaged']);
    }
    const spells = ['kind: engaged, from: 1921-01', 'kind: married, from: 1921'];
    expect(await built(spells, '\npartners:\n  - { id: ann, from: 1921 }')).toEqual(['engaged', 'married']);
    expect(await built([...spells].reverse(), '\npartners:\n  - { id: ann, from: 1921 }')).toEqual(['married', 'engaged']);
  });

  it('a tie that starts after the last of a month and ends before the first of the next', async () => {
    const tie = (from: string, to: string) => errors({ ...couple, 'people/cy.md': person(`name: Cy\npartners:\n  - { id: ann, from: ${from}, to: ${to} }`) });
    expect((await tie('after 1900-02-28', 'before 1900-03-01')).map((d) => d.message)).toEqual([expect.stringMatching(/^`to` before 1900-03-01 is earlier than `from` after 1900-02-28/)]);
    expect(await tie('after 1904-02-28', 'before 1904-03-01')).toEqual([]);
  });

  it('a tie that begins, in one file, after it ends in the other', async () => {
    const files = (ann: string, bob: string) => ({ 'people/ann.md': person(`name: Ann\npartners:\n  - { id: bob, ${ann} }`), 'people/bob.md': person(`name: Bob\npartners:\n  - { id: ann, ${bob} }`) });
    const message = '`to` 1940 is earlier than `from` 1950 in people/ann.md. One of them is wrong, or the two are swapped.';
    expect(await errors(files('from: 1950', 'to: 1940'))).toEqual([expect.objectContaining({ file: 'people/bob.md', line: 4, message })]);
    expect(await errors(files('to: 1940', 'from: 1950'))).toEqual([expect.objectContaining({ file: 'people/ann.md', line: 4, message: message.replace('ann', 'bob') })]);
    expect(await errors(files('from: 1950', 'from: 1950, to: 1940'))).toHaveLength(1);
    expect(await errors(files('from: 1940', 'to: 1940'))).toEqual([]);
  });

  it('one partner listed twice with nothing to tell the two entries apart', async () => {
    const list = await errors({ ...couple, 'people/cy.md': person('name: Cy\npartners: [ann, { id: ann, from: 1890 }]') });
    expect(list.map((d) => d.message)).toEqual([expect.stringMatching(/^ann is listed 2 times in `partners`.*its own `from`/)]);
  });

  it('someone listed twice in one `start`, the family’s or a constellation’s', async () => {
    const plain = await errors({ ...couple, 'kinlight.yaml': `${BASE_FAMILY}start:\n  - ann\n  - bob\n  - ann\n` });
    expect(plain.map((d) => d.message)).toEqual(['ann is listed twice in `start`. Keep one entry.']);
    const parts = 'constellations:\n  - { id: one, title: One, anchor: ann, start: [ann, ann] }\n  - { id: two, title: Two, anchor: bob, start: [bob] }\n';
    const split = await errors({ ...couple, 'kinlight.yaml': `${BASE_FAMILY}${parts}` });
    expect(split.map((d) => d.message)).toEqual(['ann is listed twice in `start`. Keep one entry.']);
  });

  it('a tie or a spell of care that ends before it starts', async () => {
    const list = await errors({ ...couple, 'people/cy.md': person('name: Cy\npartners:\n  - { id: ann, from: 1890, to: 1880 }\nraised_by:\n  - { id: bob, from: 1870-05, to: before 1870 }') });
    expect(list.map((d) => `${d.line} ${d.message}`)).toEqual([
      expect.stringMatching(/^4 `to` 1880 is earlier than `from` 1890/),
      expect.stringMatching(/^6 `to` before 1870 is earlier than `from` 1870-05/),
    ]);
  });

  it('one person as both father and mother', async () => {
    const list = await errors({ ...couple, 'people/cy.md': person('name: Cy\nfather: ann\nmother: { id: ann }') });
    expect(list.map((d) => `${d.line} ${d.message}`)).toEqual([expect.stringMatching(/^4 ann is named as both the father and the mother/)]);
  });

  it('a date that does not exist', async () => {
    for (const date of ['1900-02-29', '1885-13', '1886-04-31', '~1868', '1870..1865', 'about 1865..1870']) {
      const list = await errors({ 'people/ann.md': person(`name: Ann\nborn: "${date}"`) });
      expect(list.map((d) => d.message), date).toEqual([expect.stringMatching(/^`born`: a date is a real day/)]);
    }
  });

  it('a place or tag named like something every JavaScript object has', async () => {
    const list = await errors({ 'places.yaml': 'town:\n  name: Town\n', 'people/ann.md': person('name: Ann\nplace: constructor') });
    expect(list.map((d) => d.message)).toEqual([expect.stringMatching(/`constructor`.*not in places.yaml/)]);
  });

  it('half of a position, and one off the globe', async () => {
    const list = await errors({ 'places.yaml': 'a:\n  name: A\n  lat: 52\nb:\n  name: B\n  lon: 0\n' });
    expect(list.map((d) => `${d.line} ${d.message}`)).toEqual([expect.stringMatching(/^3 `a` has `lat` but no `lon`/), expect.stringMatching(/^6 `b` has `lon` but no `lat`/)]);
    const off = await errors({ 'places.yaml': 'a:\n  name: A\n  lat: 95\n  lon: 200\n' });
    expect(off.map((d) => d.line)).toEqual([3, 4]);
  });

  it('an id longer than 64 characters', async () => {
    const long = 'a'.repeat(65);
    const list = await errors({ [`people/${long}.md`]: person('name: Ann'), 'places.yaml': `${long}:\n  name: A\n` });
    expect(list.map((d) => d.file).sort()).toEqual([`people/${long}.md`, 'places.yaml'].sort());
  });

  describe('a place\'s constellations', () => {
    const sky = `${BASE_FAMILY}constellations:\n  - { id: marsh, title: M, anchor: ann }\n  - { id: thorne, title: T, anchor: bob }\n`;
    const place = (under: string) => ({ ...couple, 'kinlight.yaml': sky, 'places.yaml': `town:\n  name: Town\n  constellations:\n${under}` });

    it('one that is not declared', async () => {
      const list = await errors(place('    fen: { tagline: Theirs. }\n'));
      expect(list.map((d) => `${d.file}:${d.line} ${d.message}`)).toContainEqual(expect.stringMatching(/^places.yaml:4 `fen`, under the `constellations` of `town`, is not declared in kinlight.yaml, which has `marsh`, `thorne`/));
    });

    it('a story that is missing or outside the folder, and a picture that is missing', async () => {
      const list = await errors(place('    marsh: { story: gone.md }\n    thorne:\n      story: ../t.md\n      media: [{ title: M, file: gone.png }]\n'));
      expect(list.filter((d) => d.file === 'places.yaml').map((d) => `${d.line} ${d.message}`)).toEqual([
        expect.stringMatching(/^4 `gone.md` does not exist/),
        expect.stringMatching(/^6 `..\/t.md` points outside/),
        expect.stringMatching(/^7 `gone.png` does not exist/),
      ]);
    });

    it('an unknown key', async () => {
      const list = await errors(place('    marsh: { taglin: Theirs. }\n'));
      expect(list.map((d) => d.message)).toContainEqual(expect.stringMatching(/unknown key `taglin`.*`tagline`/));
    });
  });

  it('a missing media file and a missing backdrop', async () => {
    const list = await errors({
      'people/ann.md': person('name: Ann\nmedia:\n  - file: media/gone.jpg\n    title: Gone'),
      'places.yaml': 'town:\n  name: Town\n  backdrop: media/also-gone.jpg\n',
    });
    expect(list.map((d) => `${d.file}:${d.line}`)).toEqual(['people/ann.md:4', 'places.yaml:3']);
    expect(list[0]!.message).toMatch(/does not exist/);
  });

  it('media paths that leave the family folder', async () => {
    const outside = await tempDir();
    await writeFile(join(outside, 'secret.jpg'), 'x');
    const dir = await family({
      'people/ann.md': person(
        `name: Ann\nmedia:\n  - file: ../${'x'}.jpg\n    title: Up\n  - file: ${join(outside, 'secret.jpg')}\n    title: Absolute\n  - file: media/link.jpg\n    title: Link`,
      ),
    });
    await mkdir(join(dir, 'media'), { recursive: true });
    await symlink(join(outside, 'secret.jpg'), join(dir, 'media', 'link.jpg'));
    const list = (await checkFamily(dir, NOW)).diagnostics.filter((d) => d.severity === 'error');
    expect(list.map((d) => d.message)).toEqual([
      expect.stringMatching(/outside the family folder/),
      expect.stringMatching(/absolute path/),
      expect.stringMatching(/link to a file outside/),
    ]);
  });

  it('SVG and PDF files, for now', async () => {
    const list = await errors({
      'people/ann.md': person('name: Ann\nmedia:\n  - file: media/a.svg\n    title: A\n  - file: media/b.pdf\n    title: B'),
      'media/a.svg': '<svg/>',
      'media/b.pdf': '%PDF',
    });
    expect(list.map((d) => d.message)).toEqual([expect.stringMatching(/SVG drawings/), expect.stringMatching(/PDF documents/)]);
  });

  it('a link in a story to an address no browser can open, with its line', async () => {
    for (const address of ['https://a.example:99999/x', 'https://a.example%zz/', '<https://a.example\\x>', '<https://a.example\x01>', 'https://#x']) {
      const list = await errors({ 'people/ann.md': person('name: Ann\nborn: 1850\ndied: 1920', `Fine.\n\nSee [the page](${address}).\n`) });
      expect(list.map((d) => `${d.line} ${d.message}`), address).toEqual([expect.stringMatching(/^8 the address of the link to `https:.*` cannot be opened/)]);
    }
    expect(await errors({ 'people/ann.md': person('name: Ann\nborn: 1850\ndied: 1920', '[the page](<https://a.example/x"y>) and [a port](https://a.example:8080/x_(y))\n') })).toEqual([]);
  });

  it('raw HTML in a story, with its line', async () => {
    const list = await errors({ 'people/ann.md': '---\nname: Ann\n---\n\nA story.\n\n<script>alert(1)</script>\n' });
    expect(list).toEqual([expect.objectContaining({ file: 'people/ann.md', line: 7 })]);
  });

  it('raw HTML in the family description', async () => {
    const list = await errors({ 'kinlight.yaml': `${BASE_FAMILY}description: |\n  fine\n\n  <b>no</b>\n` });
    expect(list).toEqual([expect.objectContaining({ file: 'kinlight.yaml', line: 6 })]);
    expect(list[0]!.message).toMatch(/in the description/);
  });

  it('a carer who does not exist', async () => {
    const list = await errors({ ...couple, 'people/cy.md': child('father: bob\nraised_by: [dot]') });
    expect(list.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual([expect.stringMatching(/^people\/cy.md:6 raised_by `dot`: there is no `people\/dot.md`/)]);
  });

  it('a person who is their own carer', async () => {
    const list = await errors({ ...couple, 'people/cy.md': child('father: bob\nraised_by: [cy]') });
    expect(list.map((d) => d.message)).toEqual([expect.stringMatching(/cy is listed in `raised_by` as raising themselves/)]);
  });

  it('the same carer listed twice', async () => {
    const list = await errors({ ...couple, 'people/cy.md': child('father: bob\nraised_by:\n  - ann\n  - { id: ann, kind: foster }') });
    expect(list.map((d) => `${d.line} ${d.message}`)).toEqual([expect.stringMatching(/^8 ann is listed twice in `raised_by`/)]);
  });

  it('two people who each raised the other', async () => {
    const list = await errors({
      'people/ann.md': parent('Ann', 'raised_by: [bob]'),
      'people/bob.md': parent('Bob', 'raised_by: [ann]'),
    });
    expect(list.map((d) => `${d.file} ${d.message}`)).toEqual([expect.stringMatching(/^people\/ann.md ann and bob are each listed in `raised_by` as raising the other.*people\/bob.md/)]);
  });

  describe('a person\'s places', () => {
    const town = { 'places.yaml': 'town:\n  name: Town\nfarm:\n  name: Farm\n' };
    const listed = async (list: string) => (await errors({ ...town, 'people/ann.md': person(`name: Ann\nplaces:\n${list}`) })).map((d) => `${d.line} ${d.message}`);

    it('an entry naming a place not in places.yaml', async () => {
      expect(await listed('  - town\n  - { id: atlantis, note: Sank. }')).toEqual([
        '5 the place `atlantis` in `places` is not in places.yaml. Add it there, or correct the id.',
      ]);
    });

    it('the same place listed twice', async () => {
      expect(await listed('  - town\n  - farm\n  - { id: town, note: Buried here. }')).toEqual([
        '6 town is listed twice in `places`. Keep one entry, with everything its note needs to say.',
      ]);
    });

    it('a note that is empty once trimmed', async () => {
      expect(await listed('  - { id: town, note: "  " }')).toEqual(['4 `places[1].note`: the note is empty. Write one, or remove `note`.']);
    });

    it('a note longer than 200 characters', async () => {
      expect(await listed(`  - id: town\n    note: ${'Lived here. '.repeat(17)}`)).toEqual([
        '5 `places[1].note`: a note is at most 200 characters, and this one has 203. Shorten it, and tell the rest in the story.',
      ]);
    });

    it('a note that spans lines', async () => {
      expect(await listed('  - id: town\n    note: |\n      Buried here.\n      Stone moved in 1950.')).toEqual([
        '5 `places[1].note`: a note is one line. Join its lines, and tell anything longer in the story.',
      ]);
    });

    it('an entry that is neither a place id nor a mapping with `id`', async () => {
      expect(await listed('  - [town]\n  - { note: Buried here. }\n  - Old Town')).toEqual([
        '4 `places[1]`: each entry is a place id, or `id:` with a place id and an optional `note:`.',
        '5 `places[2].id` is required.',
        '6 `places[3]`: an id is lowercase letters and digits joined by single hyphens, and does not begin with `x-`.',
      ]);
    });

    it('an unknown key in an entry, as anywhere in a person', async () => {
      expect(await listed('  - { id: town, notes: Buried here. }')).toEqual(['4 unknown key `notes` in `places[1]`. Did you mean `note`?']);
    });
  });

  it('a malformed link in a story, with its line', async () => {
    const list = await errors({ 'people/ann.md': person('name: Ann', '\nSee [[Bob Smith]].\n') });
    expect(list.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual([expect.stringMatching(/^people\/ann.md:5 `\[\[Bob Smith\]\]`: `Bob Smith` is not an id/)]);
  });

  it('a link to an id that is neither a person nor a place', async () => {
    const list = await errors({
      'kinlight.yaml': `${BASE_FAMILY}description: |\n  Begins at [[atlantis]].\n`,
      'people/ann.md': person('name: Ann', '\nWith [[bob|Bob]].\n'),
    });
    expect(list.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual([
      expect.stringMatching(/^kinlight.yaml:4 `\[\[atlantis\]\]` links to nothing: there is no `people\/atlantis.md` and no place `atlantis`/),
      expect.stringMatching(/^people\/ann.md:5 `\[\[bob\]\]` links to nothing/),
    ]);
  });

  it('an id that is both a person and a place, linked or not', async () => {
    const list = await errors({ 'people/ann.md': person('name: Ann'), 'places.yaml': 'ann:\n  name: Ann Arbor\n' });
    expect(list.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual([expect.stringMatching(/^places.yaml:1 `ann` is both a place here and a person/)]);
  });

  it('a place within a place that does not exist, within itself, or in a loop', async () => {
    const list = await errors({ 'places.yaml': 'a:\n  name: A\n  within: nowhere\nb:\n  name: B\n  within: b\nc:\n  name: C\n  within: d\nd:\n  name: D\n  within: e\ne:\n  name: E\n  within: c\n' });
    expect(list.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual([
      expect.stringMatching(/^places.yaml:3 within `nowhere` is not in places.yaml/),
      expect.stringMatching(/^places.yaml:6 `b` is named as within itself/),
      expect.stringMatching(/^places.yaml:9 `c` is within itself: c → d → e → c/),
    ]);
  });

  it('an area file that is missing, outside the folder, not JSON or not an area', async () => {
    const list = await errors({
      'places.yaml': ['a:\n  name: A\n  area: gone.geojson', 'b:\n  name: B\n  area: ../b.geojson', 'c:\n  name: C\n  area: c.geojson', 'd:\n  name: D\n  area: d.geojson'].join('\n'),
      'c.geojson': '{ "type": "Polygon", ',
      'd.geojson': JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]] }),
    });
    expect(list.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual([
      expect.stringMatching(/^places.yaml:3 `gone.geojson` does not exist/),
      expect.stringMatching(/^places.yaml:6 `..\/b.geojson` points outside the family folder/),
      expect.stringMatching(/^places.yaml:9 `c.geojson` is not valid JSON/),
      expect.stringMatching(/^places.yaml:12 `d.geojson` is not an area: at `coordinates\[0\]`, a ring must end where it starts/),
    ]);
  });

  it('a streets file that is missing says how to fetch it, and one outside the folder is refused', async () => {
    const list = await errors({ 'places.yaml': 'a:\n  name: A\n  lat: 52\n  lon: 0\n  streets: streets/a.geojson\nb:\n  name: B\n  lat: 52\n  lon: 0\n  streets: ../b.geojson\n' });
    expect(list.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual([
      expect.stringMatching(/^places.yaml:5 `streets\/a.geojson` does not exist. Run `kinlight streets` to fetch the streets around `a` from OpenStreetMap, or remove `streets` from the place./),
      expect.stringMatching(/^places.yaml:10 `..\/b.geojson` points outside the family folder/),
    ]);
  });

  it('a streets file that is not JSON or not a streets file', async () => {
    const list = await errors({
      'places.yaml': 'a:\n  name: A\n  lat: 52\n  lon: 0\n  streets: a.geojson\nb:\n  name: B\n  lat: 52\n  lon: 0\n  streets: b.geojson\n',
      'a.geojson': '{ "type": "FeatureCollection", ',
      'b.geojson': JSON.stringify({ type: 'FeatureCollection', credit: 'Drawn', features: [{ type: 'Feature', properties: { kind: 'footpath' }, geometry: { type: 'LineString', coordinates: [[0, 52], [0.1, 52]] } }] }),
    });
    expect(list.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual([
      expect.stringMatching(/^places.yaml:5 `a.geojson` is not valid JSON .*delete it and run `kinlight streets <folder> a` to fetch it again./),
      expect.stringMatching(/^places.yaml:10 `b.geojson` is not a streets file: at `features\[0\].properties.kind`, /),
    ]);
  });

  it('a place with streets that cannot be put on the map', async () => {
    const list = await errors({
      'places.yaml': 'a:\n  name: A\n  streets: a.geojson\n',
      'a.geojson': JSON.stringify({ type: 'FeatureCollection', credit: 'Drawn', features: [] }),
    });
    expect(list.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual([expect.stringMatching(/^places.yaml:3 `a` has `streets` but no `lat` and `lon` or `area`/)]);
  });

  describe('a place\'s story and papers', () => {
    const at = (list: { file: string; line?: number; message: string }[]) => list.map((d) => `${d.file}:${d.line} ${d.message}`);
    const told = (story: string, extra = '') => `farm:\n  name: Farm\n  story: ${story}\n${extra}town:\n  name: Town\n`;

    it('a story file that is missing', async () => {
      expect(at(await errors({ 'places.yaml': told('places/farm.md') }))).toEqual([expect.stringMatching(/^places.yaml:3 `places\/farm.md` does not exist/)]);
    });

    it('a story file outside the family folder', async () => {
      expect(at(await errors({ 'places.yaml': told('../farm.md') }))).toEqual([expect.stringMatching(/^places.yaml:3 `..\/farm.md` points outside the family folder/)]);
    });

    it('a story file that is not Markdown', async () => {
      expect(at(await errors({ 'places.yaml': told('places/farm.txt'), 'places/farm.txt': 'A story.' }))).toEqual([
        expect.stringMatching(/^places.yaml:3 the story of `farm`, `places\/farm.txt`, is not a Markdown file.*`places\/farm.md`/),
      ]);
    });

    it('a story file among the people', async () => {
      const list = await errors({ 'places.yaml': told('people/barn.md'), 'people/barn.md': '---\nname: Farm\n---\nA story.' });
      expect(at(list)).toEqual([expect.stringMatching(/^places.yaml:3 the story of `farm`, `people\/barn.md`, is in people\/, where every file is a person/)]);
    });

    it('a story file with front matter', async () => {
      const list = await errors({ 'places.yaml': told('places/farm.md'), 'places/farm.md': '---\nmedia: []\n---\nA story.' });
      expect(at(list)).toEqual([expect.stringMatching(/^places\/farm.md:1 a place's story file holds only the story.*under `farm` in places.yaml/)]);
    });

    it('a link to an unknown id and a malformed link, at their lines in the story file', async () => {
      const list = await errors({ 'places.yaml': told('places/farm.md'), 'places/farm.md': 'Near [[town]].\n\nBuilt by [[nobody]].\n\nSee [[Old Town]].\n' });
      expect(at(list)).toEqual([
        expect.stringMatching(/^places\/farm.md:3 `\[\[nobody\]\]` links to nothing/),
        expect.stringMatching(/^places\/farm.md:5 `\[\[Old Town\]\]`: `Old Town` is not an id/),
      ]);
    });

    it('a link from a place\'s story to the place itself', async () => {
      const list = await errors({ 'places.yaml': told('places/farm.md'), 'places/farm.md': 'Once more\n[[farm|the farm]].\n' });
      expect(at(list)).toEqual(['places/farm.md:2 `[[farm]]` is a link from the story of farm to itself. Write the place\'s name as plain text.']);
    });

    it('raw HTML in a place\'s story, with its line', async () => {
      const list = await errors({ 'places.yaml': told('places/farm.md'), 'places/farm.md': 'A farm.\n\n<img src=x onerror=alert(1)>\n' });
      expect(at(list)).toEqual([expect.stringMatching(/^places\/farm.md:3 raw HTML/)]);
    });

    it('a media file that is missing or outside the folder', async () => {
      const media = '  media:\n    - file: media/gone.jpg\n      title: Gone\n    - file: ../deed.jpg\n      kind: document\n      title: Deed\n';
      expect(at(await errors({ 'places.yaml': `farm:\n  name: Farm\n${media}` }))).toEqual([
        expect.stringMatching(/^places.yaml:4 `media\/gone.jpg` does not exist/),
        expect.stringMatching(/^places.yaml:6 `..\/deed.jpg` points outside the family folder/),
      ]);
    });

    it('an unknown key in a media or source entry, as anywhere in a person', async () => {
      const list = await errors({ 'places.yaml': 'farm:\n  name: Farm\n  media:\n    - { title: Deed, file_name: deed.jpg }\n  sources:\n    - { title: Deed book, page: 4 }\n' });
      expect(at(list)).toEqual([
        expect.stringMatching(/^places.yaml:4 unknown key `file_name` in `farm.media\[1\]`/),
        expect.stringMatching(/^places.yaml:6 unknown key `page` in `farm.sources\[1\]`/),
      ]);
    });
  });

  it('a carer link does not count toward being your own ancestor', async () => {
    const list = await errors({
      'people/ann.md': parent('Ann', 'raised_by: [cy]'),
      'people/bob.md': parent('Bob'),
      'people/cy.md': child('father: bob\nmother: ann'),
    });
    expect(list).toEqual([]);
  });
});

describe('warnings', () => {
  it('two family links to one address, however it is written', async () => {
    const links = 'links:\n  - { label: Record, url: "https://example.org" }\n  - { label: Album, url: "https://EXAMPLE.org/" }\n  - { label: Other, url: "https://example.org/other" }\n';
    const list = await warnings({ ...couple, 'kinlight.yaml': `${BASE_FAMILY}${links}` });
    expect(list.filter((d) => d.file === 'kinlight.yaml').map((d) => d.message)).toEqual([
      'the link "Album" goes to the same address as "Record". Correct its `url`, or keep one of the two.',
    ]);
  });

  it('says nothing of a region or a group of tags named as the viewer names its own', async () => {
    const files = {
      ...couple,
      'people/ann.md': parent('Ann', 'place: fen\ntags: [sea, mill]\npartners: [bob]\n'),
      'places.yaml': 'fen: { name: Fen, kind: town, lat: 52, lon: 0.4, region: Elsewhere }\n',
      'tags.yaml': 'sea: { label: At sea, group: Places }\nmill: { label: Millers, group: Threads }\n',
    };
    expect(await problems(files)).toEqual([]);
  });

  it('files that look meant for Kinlight and are not read', async () => {
    const list = await warnings({ 'place.yaml': '', 'notes.txt': '', 'people/ann.markdown': '', 'people/old/bob.md': '', 'people/.keep': '', '.hidden.yaml': '' });
    expect(list.map((d) => `${d.file} ${d.message}`)).toEqual([
      expect.stringMatching(/^people\/ann.markdown this file is not read/),
      expect.stringMatching(/^people\/old this folder is not read/),
      expect.stringMatching(/^place.yaml this file is not read.*kinlight.yaml, places.yaml, tags.yaml/),
    ]);
  });

  it('a place\'s constellations in a sky that has none', async () => {
    const list = await warnings({ ...couple, 'people/cy.md': child('father: bob\nmother: ann'), 'places.yaml': 'town:\n  name: Town\n  constellations:\n    marsh: { tagline: Theirs. }\n' });
    expect(list.map((d) => `${d.line} ${d.message}`)).toEqual([expect.stringMatching(/^3 `town` has `constellations`, but kinlight.yaml declares none/)]);
  });

  it('a tag missing from tags.yaml', async () => {
    const list = await warnings({ 'people/ann.md': person('name: Ann\ntags: [ww1]\nliving: false') });
    expect(list).toEqual([expect.objectContaining({ line: 3 })]);
    expect(list[0]!.message).toMatch(/tag `ww1` has no entry/);
  });

  it('died before born', async () => {
    const list = await warnings({ 'people/ann.md': person('name: Ann\nborn: 1850-05\ndied: 1850-02') });
    expect(list.map((d) => d.message)).toEqual([expect.stringMatching(/died 1850-02 is earlier than born 1850-05/)]);
  });

  it('a parent born after their child', async () => {
    const list = await warnings({ ...couple, 'people/cy.md': child('father: bob\nmother: ann\nborn: 1840').replace('born: 1880\n', '') });
    expect(list.map((d) => d.message)).toEqual([
      expect.stringMatching(/father bob was born 1850, after this person \(1840\)/),
      expect.stringMatching(/mother ann was born 1850/),
    ]);
  });

  it('approximate dates are not compared', async () => {
    const list = await warnings({ 'people/ann.md': person('name: Ann\nborn: about 1850\ndied: 1849') });
    expect(list).toEqual([]);
  });

  it('someone with no parents, children or partners', async () => {
    const list = await warnings({ ...couple, 'people/cy.md': child('father: bob') });
    expect(list.map((d) => `${d.file} ${d.message}`)).toEqual([expect.stringMatching(/^people\/ann.md ann has no parents/)]);
  });

  it('but not someone joined to the tree only by a care link', async () => {
    const list = await warnings({
      ...couple,
      'people/cy.md': child('father: bob\nmother: ann'),
      'people/dot.md': person('name: Dot\ndied: 1950'),
      'people/eve.md': person('name: Eve\ndied: 1990\nraised_by: [dot]'),
    });
    expect(list.map((d) => d.message).filter((m) => /float free/.test(m))).toEqual([]);
  });

  it('living, but born more than 110 years ago', async () => {
    const list = await warnings({ 'people/ann.md': person('name: Ann\nborn: 1900\nliving: true') });
    expect(list[0]!.message).toMatch(/more than 110 years ago/);
  });

  describe('people held back only because nothing says whether they are living', () => {
    const family = {
      'people/ann.md': person('name: Ann\nborn: 1950\npartners: [bob]'),
      'people/bob.md': person('name: Bob'),
      'people/cy.md': person('name: Cy\nliving: true\nfather: bob'),
      'people/dee.md': person('name: Dee\nliving: false\nfather: bob'),
      'people/eli.md': person('name: Eli\ndied: before 1950\nfather: bob'),
      'people/fay.md': person('name: Fay\npublish: full\nfather: bob'),
    };

    it('once, naming them all and how to settle it', async () => {
      const list = await warnings({ 'kinlight.yaml': `${BASE_FAMILY}living: { show: name-only }\n`, ...family });
      expect(list.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual([
        'kinlight.yaml:3 2 people are held back as if living, because nothing in their files says whether they are: ann, bob. For anyone who has died, write `living: false` in their file, or a `died` date as near as you know it, even `died: before 1950`. For anyone alive, write `living: true`.',
      ]);
    });

    it('but not when the policy publishes the living in full', async () => {
      expect(await warnings({ 'kinlight.yaml': `${BASE_FAMILY}living: { show: full }\n`, ...family })).toEqual([]);
    });

    it('nor when the family takes the unmarked for not living', async () => {
      expect(await warnings({ 'kinlight.yaml': `${BASE_FAMILY}living: { unmarked: not-living }\n`, ...family })).toEqual([]);
    });
  });

  it('a carer who is also the father or mother', async () => {
    const list = await warnings({ ...couple, 'people/cy.md': child('father: bob\nmother: ann\nraised_by: [ann, { id: bob, kind: step }]') });
    expect(list.map((d) => d.message)).toEqual([
      expect.stringMatching(/ann is this person's mother and is also listed in `raised_by`/),
      expect.stringMatching(/bob is this person's father/),
    ]);
  });

  describe('a place\'s story that names someone living', () => {
    const living = {
      ...couple,
      'people/cy.md': child('father: bob\nmother: ann').replace('name: Child\nborn: 1880\ndied: 1950', 'name: Cy Ward\nborn: 1960\nliving: true'),
      'places.yaml': 'farm:\n  name: Farm\n  story: farm.md\n',
    };
    const named = async (story: string, policy = 'name-only') =>
      (await warnings({ ...living, 'kinlight.yaml': `${homeAt('farm')}living: { show: ${policy} }\n`, 'farm.md': story })).map((d) => `${d.file}:${d.line} ${d.message}`);

    it('by a link, at its line', async () => {
      expect(await named('Built in 1890.\n\n[[cy|The present owner]] keeps bees.\n')).toEqual([
        'farm.md:3 the story of farm names Cy Ward, who is living and not published in full. A place\'s story is published just as it is written, so everything it says about them is shared. Leave them out of it, or write `publish: full` in their file if they have agreed.',
      ]);
    });

    it('by their full name in plain text, across a line break', async () => {
      expect(await named('Sold in 1990 to *Cy\nWard*.\n', 'tagline')).toEqual([expect.stringMatching(/^farm.md:undefined the story of farm names Cy Ward, who is living and not published in full/)]);
    });

    it('nor when nothing published leads to the place', async () => {
      expect(await warnings({ ...living, 'farm.md': 'Sold to Cy Ward.\n' })).toEqual([]);
    });

    it('and someone held back only because nothing says whether they are living', async () => {
      const list = await warnings({ ...living, 'kinlight.yaml': homeAt('farm'), 'people/cy.md': living['people/cy.md'].replace('\nliving: true', ''), 'farm.md': 'Sold to Cy Ward.\n' });
      expect(list.map((d) => d.message)).toContainEqual(expect.stringMatching(/names Cy Ward, who is not published in full/));
    });

    it('but not by part of a name or a longer word', async () => {
      expect(await named('Cy planted the orchard. The Wards of Cy Wardley came later.\n')).toEqual([]);
    });

    it('nor when the policy publishes the living in full, or they consented', async () => {
      expect(await named('Sold to Cy Ward.\n', 'full')).toEqual([]);
      const consented = await warnings({ ...living, 'kinlight.yaml': homeAt('farm'), 'people/cy.md': living['people/cy.md'].replace('living: true', 'living: true\npublish: full'), 'farm.md': 'Sold to Cy Ward.\n' });
      expect(consented).toEqual([]);
    });
  });

  it('a clean family has nothing to say', async () => {
    expect(await problems({ ...couple, 'people/cy.md': child('father: bob\nmother: ann') })).toEqual([]);
  });
});

describe('a picture `check` cannot publish', () => {
  const MESSAGE = /^this picture could not be read as a JPEG, PNG, WebP, GIF, AVIF or TIFF\. Save it again as a JPEG or PNG\.$/;

  it('is an error told by what the file holds, whoever it is of', async () => {
    const list = await errors({
      'kinlight.yaml': `${BASE_FAMILY}home: town\n`,
      'people/ann.md': person('name: Ann\nliving: true\nmedia: [{ file: media/ann.jpg, title: Ann }]'),
      'places.yaml': 'town: { name: Town, backdrop: { file: media/town.png, credit: Ours } }\n',
      'media/ann.jpg': 'these are words',
      'media/town.png': 'so are these',
    });
    expect(list.map((d) => d.file).sort()).toEqual(['media/ann.jpg', 'media/town.png']);
    for (const { message } of list) expect(message).toMatch(MESSAGE);
  });

  it('is not one with another format’s ending', async () => {
    const dir = await family({ 'people/ann.md': person('name: Ann\nliving: false\nmedia: [{ file: ann.png, title: Ann }]') });
    await writeFile(join(dir, 'ann.png'), await picture());
    expect((await checkFamily(dir)).diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });
});

describe('an id that begins with `x-`', () => {
  it('is refused for a person, a tag and a constellation', async () => {
    const list = await errors({
      'kinlight.yaml': `${BASE_FAMILY}constellations:\n  - { id: x-marsh, title: A, anchor: ann }\n  - { id: hale, title: B, anchor: ann }\n`,
      'people/ann.md': person('name: Ann\nliving: false\ntags: [x-club]'),
      'people/x-ray.md': person('name: Ray\nliving: false'),
    });
    expect(list.map((d) => d.file).sort()).toEqual(['kinlight.yaml', 'people/ann.md', 'people/x-ray.md']);
    for (const { message } of list) expect(message).toMatch(/not begin(ning)? with `x-`/);
  });
});

describe('a tie to the year one of the two died', () => {
  const warned = async (tie: string, died = '1931-04-09') =>
    (await checkFamily(await family({ 'people/ann.md': person(`name: Ann\nliving: false\npartners:\n  - { id: bob, kind: married }\n  - { id: cy, kind: married, ${tie} }`), 'people/bob.md': person('name: Bob\nliving: false'), 'people/cy.md': person(`name: Cy\nliving: false\ndied: ${died}`) }))).diagnostics
      .filter((d) => d.severity === 'warning')
      .map((d) => `${d.file}:${d.line} ${d.message}`);

  it('is warned of when it does not say how it ended', async () => {
    const said = [expect.stringMatching(/^people\/ann\.md:6 the tie with cy has a `to` in 1931, the year cy died, .*add `ended: death`/)];
    expect(await warned('from: 1906, to: 1931')).toEqual(said);
    expect(await warned('to: about 1931')).toEqual(said);
  });

  it('is left alone when it says so, ends in another year, or neither year is certain', async () => {
    for (const tie of ['to: 1931, ended: death', 'to: 1931, ended: divorce', 'to: 1930', 'from: 1931', 'to: before 1931']) expect(await warned(tie), tie).toEqual([]);
    expect(await warned('to: 1931', '1930..1931')).toEqual([]);
  });
});

describe('an engagement left open beside a marriage that is over', () => {
  const warned = async (...partners: string[]) =>
    (await checkFamily(await family({ 'people/ann.md': person(`name: Ann\nliving: false\npartners:\n${partners.map((tie) => `  - { id: bob, ${tie} }`).join('\n')}`), 'people/bob.md': person('name: Bob\nliving: false') }))).diagnostics
      .filter((d) => d.severity === 'warning')
      .map((d) => `${d.file}:${d.line} ${d.message}`);

  it('is warned of, since the two are shown as engaged still', async () => {
    const said = [expect.stringMatching(/^people\/ann\.md:5 the engagement to bob has no `to` .* shown as engaged still\. If it ended when they married, give it a `to`\.$/)];
    expect(await warned('kind: engaged, from: 1920', 'kind: married, from: 1921, to: 1926, ended: divorce')).toEqual(said);
    expect(await warned('kind: engaged, from: about 1920', 'kind: married, from: 1921, to: 1926')).toEqual(said);
  });

  it('is left alone when it has an end, the marriage stands or ended in a death, or it certainly came after', async () => {
    for (const ties of [
      ['kind: engaged, from: 1920, to: 1921', 'kind: married, from: 1921, to: 1926, ended: divorce'],
      ['kind: engaged, from: 1920, ended: unknown', 'kind: married, from: 1921, to: 1926, ended: divorce'],
      ['kind: engaged, from: 1920', 'kind: married, from: 1921'],
      ['kind: engaged, from: 1920', 'kind: married, from: 1921, to: 1926, ended: death'],
      ['kind: married, from: 1921, to: 1926, ended: divorce', 'kind: engaged, from: 1930'],
      ['kind: partner, from: 1920', 'kind: married, from: 1921, to: 1926, ended: divorce'],
    ])
      expect(await warned(...ties), ties.join(' | ')).toEqual([]);
  });
});

describe('a year before 1000', () => {
  const born = async (date: string) => (await problems({ 'people/ann.md': person(`name: Ann\nborn: ${date}`) })).filter((d) => d.severity === 'error').map((d) => `${d.line} ${d.message}`);

  it('is read in quotes, and bare where YAML takes it for text', async () => {
    for (const date of ['"0850"', '0850-04', '0850-04-27', 'about 0850', '0800..0850']) expect(await born(date), date).toEqual([]);
  });

  it('is refused as a bare number, with a word on quotes', async () => {
    for (const date of ['0850', '850']) expect(await born(date), date).toEqual([expect.stringMatching(/^3 .*four digits and in quotes, such as "0850"/)]);
    expect(await born('0000')).toHaveLength(1);
  });

  it('is found in the id of someone held back, with or without its zero', async () => {
    const said = async (id: string, died: string) => (await warnings({ [`people/${id}.md`]: person(`name: Ann\npublish: name-only\ndied: ${died}`) })).filter((d) => d.message.includes('ids are published'));
    for (const id of ['ann-850', 'ann-0850']) expect(await said(id, '"0850"'), id).toHaveLength(1);
    expect(await said('ann-1850', '"0850"')).toEqual([]);
    expect(await said('ann-2', '"0002"')).toEqual([]);
  });
});
