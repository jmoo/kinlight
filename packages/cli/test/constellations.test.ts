import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BundleData, BundleManifest } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { checkFamily, compileFamily, writeBundle } from '../src/compile/index.js';
import { main } from '../src/main.js';
import { BASE_FAMILY, family, io, person, tempDir } from './helpers.js';

const NOW = new Date('2026-12-09T00:00:00Z');

const sky = (marsh = '', thorne = '') =>
  `${BASE_FAMILY}constellations:\n  - id: marsh\n    title: The Marshes\n    anchor: ellen-marsh\n${marsh}  - id: thorne\n    title: The Thornes\n    anchor: jack-thorne\n${thorne}`;

const someone = (name: string, extra = '') => person(`name: ${name}\nborn: 1850\ndied: 1920\n${extra}`);

/** Ellen Marsh and Jack Thorne, married, each with their own parents, and two children. */
const MARSH_AND_THORNE = {
  'kinlight.yaml': sky(),
  'people/walter-marsh.md': someone('Walter Marsh', 'partners: [mary-marsh]'),
  'people/mary-marsh.md': someone('Mary Marsh'),
  'people/ellen-marsh.md': someone('Ellen Marsh', 'father: walter-marsh\nmother: mary-marsh\npartners: [jack-thorne]'),
  'people/tom-thorne.md': someone('Tom Thorne', 'partners: [ada-thorne]'),
  'people/ada-thorne.md': someone('Ada Thorne'),
  'people/jack-thorne.md': someone('Jack Thorne', 'father: tom-thorne\nmother: ada-thorne'),
  'people/rose-thorne.md': someone('Rose Thorne', 'father: jack-thorne\nmother: ellen-marsh'),
  'people/sam-thorne.md': someone('Sam Thorne', 'father: jack-thorne\nmother: ellen-marsh\nconstellation: thorne'),
};

async function problems(files: Record<string, string>) {
  return (await checkFamily(await family(files), NOW)).diagnostics;
}

async function errors(files: Record<string, string>) {
  return (await problems(files)).filter((d) => d.severity === 'error');
}

async function built(files: Record<string, string>) {
  const dir = await family(files);
  const result = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache'), now: NOW });
  expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const out = join(await tempDir(), 'bundle');
  await writeBundle(out, result.bundle!.files);
  const manifest = BundleManifest.parse(JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8')));
  const data = BundleData.parse(JSON.parse(await readFile(join(out, manifest.data), 'utf8')));
  const seat = (id: string) => data.people.find((p) => p.id === id)?.constellation;
  return { manifest, data, seat };
}

describe('constellations', () => {
  it('seats each person by the nearest anchor, the first winning a tie, unless their file says otherwise', async () => {
    const { seat } = await built(MARSH_AND_THORNE);
    expect(['walter-marsh', 'mary-marsh', 'ellen-marsh', 'rose-thorne'].map(seat)).toEqual(['marsh', 'marsh', 'marsh', 'marsh']);
    expect(['tom-thorne', 'ada-thorne', 'jack-thorne', 'sam-thorne'].map(seat)).toEqual(['thorne', 'thorne', 'thorne', 'thorne']);
  });

  it('reaches people through carers and those they cared for', async () => {
    const { seat } = await built({
      ...MARSH_AND_THORNE,
      'people/nell-fen.md': someone('Nell Fen', 'raised_by: [ada-thorne]'),
      'people/kit-fen.md': someone('Kit Fen', 'partners: [nell-fen]'),
    });
    expect([seat('nell-fen'), seat('kit-fen')]).toEqual(['thorne', 'thorne']);
  });

  it('lists the constellations in the manifest in the order kinlight.yaml lists them', async () => {
    const files = {
      ...MARSH_AND_THORNE,
      'kinlight.yaml': `${BASE_FAMILY}constellations:\n  - id: zeal\n    title: Z\n    anchor: jack-thorne\n    description: The *fen* side.\n  - id: '1900'\n    title: Nineteen Hundred\n    anchor: walter-marsh\n  - id: alder\n    title: A\n    anchor: ellen-marsh\n    home: fen\n    start: [ellen-marsh]\n`,
      'places.yaml': 'fen:\n  name: The Fen\n',
      'people/sam-thorne.md': someone('Sam Thorne', 'father: jack-thorne\nmother: ellen-marsh'),
    };
    const { manifest } = await built(files);
    expect(manifest.family.constellations).toEqual([
      { id: 'zeal', title: 'Z', description: ['The *fen* side.'], anchor: 'jack-thorne' },
      { id: '1900', title: 'Nineteen Hundred', anchor: 'walter-marsh' },
      { id: 'alder', title: 'A', anchor: 'ellen-marsh', home: 'fen', start: ['ellen-marsh'] },
    ]);
  });

  it('refuses two constellations with one id', async () => {
    const list = await errors({ ...MARSH_AND_THORNE, 'kinlight.yaml': sky().replace('id: thorne', 'id: marsh') });
    expect(list.map((d) => `${d.line} ${d.message}`)).toContainEqual(expect.stringMatching(/^7 `constellations\[2\]\.id`: two constellations have the id `marsh`/));
  });

  it('leaves out the sky-wide anchor, home and start', async () => {
    const { manifest, data } = await built(MARSH_AND_THORNE);
    expect(Object.keys(manifest.family)).toEqual(['title', 'dateStyle', 'constellations']);
    expect(data.people.every((p) => p.constellation !== undefined)).toBe(true);
  });

  it('says how many people sit in each constellation', async () => {
    const dir = await family(MARSH_AND_THORNE);
    const checked = io(dir);
    expect(await main(['check'], checked)).toBe(0);
    expect(checked.stdout).toEqual(['No problems found. 8 people in 2 constellations (The Marshes 4, The Thornes 4).']);
    const builtOut = io(dir);
    expect(await main(['build'], builtOut)).toBe(0);
    expect(builtOut.stdout.at(-1)).toMatch(/^Built 8 people in 2 constellations \(The Marshes 4, The Thornes 4\) and 0 pictures into /);
  });
});

describe('someone held back, in a sky with constellations', () => {
  /** June, living, whose only link is a marriage to Jack Thorne that ended. */
  const divorced = (show: string, june = '') => ({
    ...MARSH_AND_THORNE,
    'kinlight.yaml': `${sky()}living: { show: ${show} }\n`,
    'people/june-pike.md': person(`name: June Pike\nliving: true\npartners: [{ id: jack-thorne, kind: married, ended: divorce, from: 2015, to: 2018 }]\n${june}`),
  });
  const warnings = async (files: Record<string, string>) => (await problems(files)).filter((d) => d.file === 'kinlight.yaml').map((d) => d.message);

  it('is not seated by a tie that is not published, and the family is told', async () => {
    const files = { ...divorced('name-only'), 'people/kit-pike.md': person('name: Kit Pike\nliving: true\nmother: june-pike') };
    const { seat, data } = await built(files);
    expect(data.ties.filter((t) => t.b === 'june-pike')).toEqual([]);
    expect([seat('june-pike'), seat('kit-pike')]).toEqual(['marsh', 'marsh']);
    expect(await warnings(files)).toEqual([
      '2 people are joined to the constellations only through a tie that is over and is not published, so they are all shown in `marsh` (The Marshes): june-pike, kit-pike. Seating them by that tie would give it away. To seat them elsewhere, write `constellation:` in their files, which is published.',
    ]);
  });

  it('is seated by that tie at every level that publishes it', async () => {
    for (const show of ['tree', 'tagline', 'full']) {
      const { seat, data } = await built(divorced(show));
      expect(data.ties.filter((t) => t.b === 'june-pike'), show).toHaveLength(1);
      expect(seat('june-pike'), show).toBe('thorne');
      expect(await warnings(divorced(show)), show).toEqual([]);
    }
  });

  it('is seated by a longer way round when the shorter one is not published', async () => {
    const { seat } = await built(divorced('name-only', 'father: walter-marsh'));
    expect(seat('june-pike')).toBe('marsh');
    const mirrored = { ...divorced('name-only', 'father: tom-thorne'), 'people/june-pike.md': person('name: June Pike\nliving: true\nfather: tom-thorne\npartners: [{ id: ellen-marsh, ended: divorce }]') };
    expect((await built(mirrored)).seat('june-pike')).toBe('thorne');
  });

  it('is seated by a current tie, and where their own file says', async () => {
    expect((await built({ ...divorced('name-only'), 'people/june-pike.md': person('name: June Pike\nliving: true\npartners: [jack-thorne]') })).seat('june-pike')).toBe('thorne');
    const chosen = divorced('name-only', 'constellation: thorne');
    expect((await built(chosen)).seat('june-pike')).toBe('thorne');
    expect(await warnings(chosen)).toEqual([]);
  });
});

describe('a place two constellations share', () => {
  const SHARED = {
    ...MARSH_AND_THORNE,
    'places.yaml': 'fen:\n  name: The Fen\n  tagline: Wet.\n  story: fen.md\n  sources: [{ title: A map }]\n  constellations:\n    marsh:\n      tagline: Where the Marshes cut reed.\n      story: fen.marsh.md\n    thorne:\n      story: fen.thorne.md\n      sources: [{ title: A deed }]\n',
    'fen.md': 'It floods.\n',
    'fen.marsh.md': '[[ellen-marsh|Ellen]] cut reed.\n',
    'fen.thorne.md': 'The Thornes drained it.\n',
    'people/ellen-marsh.md': MARSH_AND_THORNE['people/ellen-marsh.md'].replace('\n---', '\nplace: fen\n---'),
  };

  it('publishes each one\'s words under its id, apart from the shared ones', async () => {
    const { data } = await built(SHARED);
    expect(data.places.fen).toEqual({
      name: 'The Fen',
      tagline: 'Wet.',
      story: ['It floods.'],
      sources: [{ title: 'A map' }],
      constellations: {
        marsh: { tagline: 'Where the Marshes cut reed.', story: ['[Ellen](person:ellen-marsh) cut reed.'] },
        thorne: { story: ['The Thornes drained it.'], sources: [{ title: 'A deed' }] },
      },
    });
  });

  it('warns of someone living named in one constellation\'s story', async () => {
    const list = await problems({ ...SHARED, 'fen.thorne.md': 'Sold to Rose Thorne.\n', 'people/rose-thorne.md': person('name: Rose Thorne\nliving: true\nfather: jack-thorne\nmother: ellen-marsh') });
    expect(list.map((d) => `${d.file} ${d.message}`)).toEqual([expect.stringMatching(/^fen.thorne.md the story of fen names Rose Thorne, who is living/)]);
  });
});

describe('constellation errors', () => {
  it('an anchor, home or start that does not exist', async () => {
    const list = await errors({ ...MARSH_AND_THORNE, 'kinlight.yaml': sky('    home: atlantis\n    start: [nobody]\n', '').replace('anchor: jack-thorne', 'anchor: jack-thorn') });
    expect(list.map((d) => `${d.line} ${d.message}`)).toEqual([
      expect.stringMatching(/^7 the home of constellation `marsh`, `atlantis`, is not in places.yaml/),
      expect.stringMatching(/^8 start `nobody` in constellation `marsh`: there is no `people\/nobody.md`/),
      expect.stringMatching(/^11 the anchor of constellation `thorne`, `jack-thorn`: there is no `people\/jack-thorn.md`. Did you mean `jack-thorne`/),
    ]);
  });

  it('two constellations with the same anchor', async () => {
    const list = await errors({ ...MARSH_AND_THORNE, 'kinlight.yaml': sky().replace('anchor: jack-thorne', 'anchor: ellen-marsh') });
    expect(list.map((d) => `${d.line} ${d.message}`)).toEqual([
      expect.stringMatching(/^9 constellations `marsh` and `thorne` both have ellen-marsh as their anchor/),
    ]);
  });

  it('a person naming a constellation that is not declared', async () => {
    const list = await errors({ ...MARSH_AND_THORNE, 'people/sam-thorne.md': someone('Sam', 'father: jack-thorne\nconstellation: thorn') });
    expect(list.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual([
      expect.stringMatching(/^people\/sam-thorne.md:6 constellation `thorn` is not declared in kinlight.yaml, which has `marsh`, `thorne`/),
    ]);
  });

  it('a person naming a constellation when the sky has none', async () => {
    const list = await errors({ 'people/ann.md': someone('Ann', 'constellation: marsh') });
    expect(list.map((d) => d.message)).toEqual([expect.stringMatching(/kinlight.yaml declares no `constellations`, so there is only one tree/)]);
  });

  it('a start entry who belongs to another constellation', async () => {
    const list = await errors({ ...MARSH_AND_THORNE, 'kinlight.yaml': sky('    start: [ellen-marsh, tom-thorne]\n') });
    expect(list.map((d) => `${d.line} ${d.message}`)).toEqual([
      expect.stringMatching(/^7 start `tom-thorne` is in constellation `thorne` \(The Thornes\), not `marsh`. Take them out of this `start`, which says nothing about them, or move them to the one of `thorne`\. To show them in `marsh` instead, write `constellation: marsh` in their file/),
    ]);
  });

  it('a person in two constellations\' `start`, to be taken out of one', async () => {
    const list = await errors({ ...MARSH_AND_THORNE, 'kinlight.yaml': sky('    start: [rose-thorne]\n', '    start: [rose-thorne]\n') });
    expect(list.map((d) => `${d.line} ${d.message}`)).toEqual([
      '11 `rose-thorne` is in the `start` of both `marsh` and `thorne`, and everyone belongs to one constellation. Take them out of one of the two.',
    ]);
  });

  it('a start entry whose only tie to the constellation is one that is withheld, saying first what gives nothing away', async () => {
    const files = {
      'kinlight.yaml': sky('', '    start: [june-pike]\n'),
      'people/ellen-marsh.md': someone('Ellen Marsh'),
      'people/jack-thorne.md': someone('Jack Thorne', 'partners: [{ id: june-pike, kind: married, ended: divorce }]'),
      'people/june-pike.md': person('name: June Pike\nliving: true'),
    };
    const [error, ...more] = await errors(files);
    expect(more).toEqual([]);
    expect(error!.message).toMatch(/^start `june-pike` is in constellation `marsh` \(The Marshes\), not `thorne`\. Take them out of this `start`, which says nothing about them, .*write `constellation: thorne` in their file\. That is published: it seats them there for every visitor, and can give away a tie that is left out\.$/);
    expect(await errors({ ...files, 'people/june-pike.md': person('name: June Pike\nliving: true\nconstellation: thorne') })).toEqual([]);
  });

  it('a top-level anchor, home or start beside constellations', async () => {
    const list = await errors({ ...MARSH_AND_THORNE, 'kinlight.yaml': `${sky()}anchor: ellen-marsh\nstart: [rose-thorne]\n` });
    expect(list.map((d) => `${d.line} ${d.message}`)).toEqual([
      expect.stringMatching(/^10 `anchor` cannot be set at the top of kinlight.yaml when it has `constellations`.*Move `anchor` into the constellation/),
      expect.stringMatching(/^11 `start` cannot be set at the top/),
    ]);
  });

  it('a single constellation', async () => {
    const list = await errors({ ...MARSH_AND_THORNE, 'kinlight.yaml': `${BASE_FAMILY}constellations:\n  - id: marsh\n    title: The Marshes\n    anchor: ellen-marsh\n` });
    expect(list.map((d) => d.message)).toEqual([expect.stringMatching(/needs at least two/)]);
  });

  it('an unknown key in a constellation, with a suggestion', async () => {
    const list = await errors({ ...MARSH_AND_THORNE, 'kinlight.yaml': sky('    anchr: walter-marsh\n') });
    expect(list.map((d) => `${d.line} ${d.message}`)).toEqual([expect.stringMatching(/^7 unknown key `anchr` in `constellations\[1\]`. Did you mean `anchor`/)]);
  });
});

describe('constellation warnings', () => {
  it('names the people no anchor can reach, who are seated in the first', async () => {
    const files: Record<string, string> = { ...MARSH_AND_THORNE, 'people/lone-pike.md': someone('Lone Pike', 'constellation: thorne') };
    for (let i = 1; i <= 12; i++) files[`people/stray-${String(i).padStart(2, '0')}.md`] = someone(`Stray ${i}`);
    const list = (await problems(files)).filter((d) => d.severity === 'warning' && d.file === 'kinlight.yaml');
    expect(list).toHaveLength(1);
    expect(list[0]!.line).toBe(3);
    expect(list[0]!.message).toBe(
      '12 people cannot be reached from any constellation\'s anchor, so they are all shown in `marsh` (The Marshes): stray-01, stray-02, stray-03, stray-04, stray-05, stray-06, stray-07, stray-08, stray-09, stray-10 and 2 more. Link them to someone in the tree, or write `constellation:` in their files.',
    );
    const { seat } = await built(files);
    expect([seat('stray-12'), seat('lone-pike')]).toEqual(['marsh', 'thorne']);
  });
});
