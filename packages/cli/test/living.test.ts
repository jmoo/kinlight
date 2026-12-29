import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BundleData, BundleManifest, type BundlePerson, type PublishLevel } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { checkFamily, compileFamily, writeBundle } from '../src/compile/index.js';
import { BASE_FAMILY, ashdown, family, listFiles, person, readAll, tempDir } from './helpers.js';

const SECRETS = [
  'SECRET-TAGLINE-CLARA',
  'SECRET-EVIDENCE-CLARA',
  'SECRET-SOURCE-CLARA',
  'SECRET-MEDIA-CLARA',
  'SECRET-STORY-CLARA',
  'SECRET-LINK-CLARA',
];

async function buildWith(policy: PublishLevel, edit?: (dir: string) => Promise<void>) {
  const dir = await ashdown();
  const yaml = join(dir, 'kinlight.yaml');
  await writeFile(yaml, (await readFile(yaml, 'utf8')).replace('show: name-only', `show: ${policy}`));
  if (edit) await edit(dir);
  const result = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache'), now: new Date('2026-12-09T00:00:00Z') });
  expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const out = join(await tempDir(), 'bundle');
  await writeBundle(out, result.bundle!.files);
  const manifest = BundleManifest.parse(JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8')));
  const data = BundleData.parse(JSON.parse(await readFile(join(out, manifest.data), 'utf8')));
  const who = (id: string) => data.people.find((p) => p.id === id)!;
  return { dir, out, data, who };
}

async function addLine(dir: string, id: string, line: string): Promise<void> {
  const file = join(dir, 'people', `${id}.md`);
  await writeFile(file, (await readFile(file, 'utf8')).replace(/^name: /m, `${line}\nname: `));
}

async function leaks(out: string, needles: string[]): Promise<string[]> {
  const found: string[] = [];
  for (const [path, bytes] of await readAll(out)) {
    for (const needle of needles) if (bytes.includes(needle)) found.push(`${needle} in ${path}`);
  }
  return found;
}

describe('people nothing says are living or not', () => {
  const build = async (front: string, now = '2026-12-09T00:00:00Z') => {
    const dir = await family({ 'people/ann.md': person(`name: Ann\ntagline: SECRET\n${front}`, 'SECRET story.\n') });
    const result = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache'), now: new Date(now) });
    return result.bundle!.files.map((f) => String(f.bytes)).join('\n');
  };

  it('are published as the living are, without being called living', async () => {
    for (const front of ['', 'born: 1950', 'born: after 1850', 'born: about 1910', 'born: 1916-12-09']) {
      const text = await build(front);
      expect(text, front).not.toContain('SECRET');
      expect(text, front).not.toContain('"living"');
      expect(text, front).not.toContain('"born"');
    }
  });

  it('are published in full once a died date, living: false or a birth over 110 years ago settles it', async () => {
    for (const front of ['died: before 1950', 'living: false', 'born: 1916-12-08', 'born: about 1890', 'born: before 1900']) {
      expect(await build(front), front).toContain('SECRET story.');
    }
  });

  it('are judged on the day of the build', async () => {
    expect(await build('born: 1916-12-09', '2026-12-10T00:00:00Z')).toContain('SECRET story.');
  });
});

describe('living people', () => {
  it('name-only publishes only the listed fields', async () => {
    const { who } = await buildWith('name-only');
    const clara: BundlePerson = who('clara-ashdown');
    expect(clara).toEqual({ id: 'clara-ashdown', name: 'Clara Ruth Ashdown Pryce', short: 'Clara Ashdown Pryce', sex: 'f', living: true, parents: [{ id: 'walter-ashdown', slot: 'father' }], line: 'Ashdown', light: 0 });
  });

  it('name-only publishes a choice to leave someone out of the View as list, and nothing more', async () => {
    const before = (await buildWith('name-only')).who('clara-ashdown');
    const after = (await buildWith('name-only', (dir) => addLine(dir, 'clara-ashdown', 'view_as: false'))).who('clara-ashdown');
    expect(after).toEqual({ ...before, viewAs: false });
  });

  it('name-only leaks nothing withheld anywhere in the bundle', async () => {
    const { out } = await buildWith('name-only');
    expect(await leaks(out, [...SECRETS, '1958', 'wexley.png'])).toEqual([]);
  });

  it('leaves out a picture only a withheld person refers to', async () => {
    const { out, data } = await buildWith('name-only');
    const media = (await listFiles(out)).filter((f) => f.startsWith('media/') && !f.endsWith('.t.webp'));
    const referenced = new Set([
      ...data.people.flatMap((p) => (p.media ?? []).map((m) => m.src)),
      ...Object.values(data.places).map((p) => p.backdrop?.src),
      ...Object.values(data.places).flatMap((p) => (p.media ?? []).map((m) => m.src)),
      ...Object.values(data.places).flatMap((p) => (p.maps ?? []).map((m) => m.src)),
    ]);
    expect(media.every((f) => referenced.has(f))).toBe(true);
    expect(media).toHaveLength(4);
  });

  it('publishes a place\'s story and papers under every policy', async () => {
    for (const policy of ['name-only', 'tree', 'tagline', 'full'] as const) {
      const farm = (await buildWith(policy)).data.places['corran-farm']!;
      expect(farm.story, policy).toHaveLength(2);
      expect(farm.media, policy).toHaveLength(1);
      expect(farm.sources, policy).toHaveLength(1);
    }
  });

  it('withholds the dates of a tie with a guarded person', async () => {
    const { data } = await buildWith('name-only');
    expect(data.ties.find((t) => t.b === 'owen-pryce')).toEqual({ a: 'clara-ashdown', b: 'owen-pryce', kind: 'married' });
  });

  it('withholds how a parent link is known, and its note', async () => {
    const { who } = await buildWith('name-only', async (dir) => {
      const file = join(dir, 'people', 'clara-ashdown.md');
      await writeFile(file, (await readFile(file, 'utf8')).replace('father: walter-ashdown', 'father: { id: walter-ashdown, evidence: family, note: SECRET-NOTE }'));
    });
    expect(who('clara-ashdown').parents).toEqual([{ id: 'walter-ashdown', slot: 'father' }]);
  });

  it('withholds the evidence and note of a published person\'s link to a guarded parent, and keeps those of the other', async () => {
    const dir = await family({
      'people/ann.md': person('name: Ann\nliving: true'),
      'people/bob.md': person('name: Bob\ndied: 1990'),
      'people/cy.md': person('name: Cy\ndied: 1980\nmother: { id: ann, evidence: record, note: SECRET }\nfather: { id: bob, evidence: family, note: Told by a cousin. }'),
    });
    const result = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache') });
    const text = String(result.bundle!.files.find((f) => f.path.startsWith('data.'))!.bytes);
    expect(text).not.toContain('SECRET');
    const cy = BundleData.parse(JSON.parse(text)).people.find((p) => p.id === 'cy')!;
    expect(cy.parents).toEqual([
      { id: 'bob', slot: 'father', evidence: 'family', note: 'Told by a cousin.' },
      { id: 'ann', slot: 'mother' },
    ]);
  });

  it('publishes no tie that is over when either person is guarded', async () => {
    const dir = await family({
      'people/ann.md': person('name: Ann\nliving: true\npartners: [{ id: bob, kind: married, ended: unknown }, { id: cy, to: 1990 }, { id: dee, kind: partner, from: 1991 }]'),
      'people/bob.md': person('name: Bob\nliving: true'),
      'people/cy.md': person('name: Cy\ndied: 1999'),
      'people/dee.md': person('name: Dee\nliving: true'),
      'people/eli.md': person('name: Eli\ndied: 1980\npartners: [{ id: cy, kind: married, ended: divorce, to: 1970 }]'),
    });
    const result = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache') });
    const data = BundleData.parse(JSON.parse(String(result.bundle!.files.find((f) => f.path.startsWith('data.'))!.bytes)));
    expect(data.ties).toEqual([
      { a: 'ann', b: 'dee', kind: 'partner' },
      { a: 'cy', b: 'eli', kind: 'married', ended: 'divorce', to: { year: 1970 } },
    ]);
  });

  it('publishes only the places and tags something published reaches', async () => {
    const dir = await family({
      'kinlight.yaml': `${BASE_FAMILY}home: town\nregions: [Vale, SECRET-REGION, Coast]\n`,
      'places.yaml': ['town: { name: Town, region: Vale }', 'farm: { name: Farm, story: farm.md }', 'mill: { name: Mill, within: river }', 'river: { name: River, region: Coast }', 'flat: { name: SECRET-PLACE, region: SECRET-REGION, within: block }', 'block: { name: SECRET-BLOCK }', 'inn: { name: Inn }'].join('\n'),
      'farm.md': 'Its corn went to [[mill]].\n',
      'tags.yaml': 'ww1: { label: War }\nsecret: { label: SECRET-TAG }\n',
      'people/ann.md': person('name: Ann\ndied: 1950\ntags: [ww1]\nplaces: [inn]', 'Born at [[farm]].'),
      'people/bob.md': person('name: Bob\nliving: true\nmother: ann\nplace: flat\nplaces: [block]\ntags: [secret]', 'Lives at [[flat]].'),
    });
    const result = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache') });
    const text = result.bundle!.files.map((f) => String(f.bytes)).join('\n');
    expect(text).not.toContain('SECRET');
    const data = BundleData.parse(JSON.parse(String(result.bundle!.files.find((f) => f.path.startsWith('data.'))!.bytes)));
    expect(Object.keys(data.places)).toEqual(['farm', 'inn', 'mill', 'river', 'town']);
    expect(Object.keys(data.tags)).toEqual(['ww1']);
    expect(result.bundle!.manifest.family.regions).toEqual(['Vale', 'Coast']);
  });

  it('publishes only who raised a guarded person, without the kind of care', async () => {
    const { who, out } = await buildWith('name-only', async (dir) => {
      await addLine(dir, 'clara-ashdown', 'raised_by: [{ id: edwin-ashdown, kind: foster, from: 1961, to: 1966, note: SECRET-CARE-NOTE-CLARA }]');
      await addLine(dir, 'walter-ashdown', 'raised_by: [{ id: clara-ashdown, kind: guardian, from: 1962, note: SECRET-CARER-NOTE-CLARA }]');
      await addLine(dir, 'owen-pryce', 'raised_by: [{ id: edwin-ashdown, kind: step, from: 1960, note: Told by Owen. }]');
    });
    expect(who('clara-ashdown').raisedBy).toEqual([{ id: 'edwin-ashdown' }]);
    expect(who('walter-ashdown').raisedBy).toEqual([{ id: 'clara-ashdown' }]);
    expect(who('owen-pryce').raisedBy).toEqual([{ id: 'edwin-ashdown', kind: 'step', from: { year: 1960 }, note: 'Told by Owen.' }]);
    expect(await leaks(out, ['SECRET-CARE-NOTE-CLARA', 'SECRET-CARER-NOTE-CLARA', '"year":1961', '"year":1962', '"year":1966'])).toEqual([]);
  });

  it('tagline adds the tagline to what tree publishes', async () => {
    const { who, out } = await buildWith('tagline');
    expect(who('clara-ashdown')).toEqual({ id: 'clara-ashdown', name: 'Clara Ruth Ashdown Pryce', short: 'Clara Ashdown Pryce', sex: 'f', living: true, parents: [{ id: 'walter-ashdown', slot: 'father' }], line: 'Ashdown', brief: 'Clara Pryce', aka: [{ name: 'Clara Ashdown' }], tagline: 'SECRET-TAGLINE-CLARA', light: 0 });
    expect(await leaks(out, SECRETS.filter((s) => s !== 'SECRET-TAGLINE-CLARA'))).toEqual([]);
  });

  it('full publishes everything, with a computed light', async () => {
    const { who } = await buildWith('full');
    const clara = who('clara-ashdown');
    expect(clara).toMatchObject({ tagline: 'SECRET-TAGLINE-CLARA', evidenceNote: 'SECRET-EVIDENCE-CLARA', place: 'wexley', tags: ['miller'], born: { year: 1958, month: 9, day: 30 } });
    expect(clara.media?.[0]).toMatchObject({ title: 'SECRET-MEDIA-CLARA', w: 40, h: 40 });
    expect(clara.light).toBeGreaterThan(0);
  });

  it('never derives places from a withheld story', async () => {
    for (const policy of ['name-only', 'tree', 'tagline'] as const) {
      const { who } = await buildWith(policy);
      expect(who('clara-ashdown'), policy).not.toHaveProperty('places');
    }
    expect((await buildWith('full')).who('clara-ashdown').places).toEqual([{ id: 'corran-farm' }]);
  });

  it('publishes a living person\'s listed places and notes only with their place and story', async () => {
    const listed = (agreed = false) => async (dir: string) => {
      await addLine(dir, 'clara-ashdown', `places: [{ id: wexley-churchyard, note: SECRET-PLACE-NOTE-CLARA }]${agreed ? '\npublish: full' : ''}`);
    };
    for (const policy of ['name-only', 'tree', 'tagline'] as const) {
      const { who, out } = await buildWith(policy, listed());
      expect(who('clara-ashdown'), policy).not.toHaveProperty('places');
      expect(await leaks(out, ['SECRET-PLACE-NOTE-CLARA']), policy).toEqual([]);
    }
    for (const [policy, agreed] of [['full', false], ['name-only', true]] as const) {
      const clara = (await buildWith(policy, listed(agreed))).who('clara-ashdown');
      expect(clara.places, policy).toEqual([{ id: 'corran-farm' }, { id: 'wexley-churchyard', note: 'SECRET-PLACE-NOTE-CLARA' }]);
    }
  });

  it('publish: full publishes a living person in full whatever the family shows', async () => {
    const { who, data } = await buildWith('name-only');
    expect(who('owen-pryce')).toMatchObject({ living: true, tagline: 'Agreed to a full entry.', born: { year: 1956 }, story: ['Owen tells the family stories at every gathering.'] });
    expect(data.ties.find((t) => t.a === 'edwin-ashdown')?.from).toEqual({ year: 1893 });
  });

  it('ignores a light override on a guarded person', async () => {
    const { who } = await buildWith('tagline', async (dir) => {
      const file = join(dir, 'people', 'clara-ashdown.md');
      await writeFile(file, (await readFile(file, 'utf8')).replace('living: true', 'living: true\nlight: 4'));
    });
    expect(who('clara-ashdown').light).toBe(0);
  });
});

describe('levels', () => {
  /** Ann, living, with everything about her that a level might hold back marked by a word naming the lowest level that shows it. */
  const files = {
    'places.yaml': 'home: { name: FULL-PLACE }\n',
    'tags.yaml': 'potter: { label: FULL-TAG }\n',
    'people/ann.md': person(
      [
        'name: Ann Marsh\nshort: Ann\nsex: f\nliving: true\nline: Marsh\norder: 2',
        'aka: [TREE-AKA]\nbrief: TREE-BRIEF\ntagline: TAGLINE-TAGLINE',
        'born: 1960\nplace: home\ntags: [potter]\nevidence_note: FULL-EVIDENCE\nsources: [{ title: FULL-SOURCE }]\nwanted: [{ title: FULL-WANTED }]',
        'father: { id: bob, evidence: inferred, note: FULL-FATHER }',
        'raised_by: [{ id: dan, kind: foster, from: 1961, note: FULL-CARER }]',
        'partners:\n  - { id: cy, kind: married, from: 1981, note: FULL-TIE }\n  - { id: dan, kind: engaged, ended: separation, note: FULL-OVER }',
      ].join('\n'),
      'FULL-STORY.\n',
    ),
    'people/bob.md': person('name: Bob\nliving: false'),
    'people/cy.md': person('name: Cy\nliving: false'),
    'people/dan.md': person('name: Dan\nliving: false'),
    'people/eve.md': person('name: Eve\nliving: false\nmother: { id: ann, evidence: record, note: FULL-MOTHER }'),
  };
  const withAnn = (line: string) => ({ ...files, 'people/ann.md': files['people/ann.md'].replace('living: true', line) });
  const build = async (living: string, all: Record<string, string> = files) => {
    const dir = await family({ ...all, 'kinlight.yaml': `${BASE_FAMILY}living: ${living}\n` });
    const result = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache'), now: new Date('2026-12-09T00:00:00Z') });
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const text = String(result.bundle!.files.find((f) => f.path.startsWith('data.'))!.bytes);
    const data = BundleData.parse(JSON.parse(text));
    return { text, data, ann: data.people.find((p) => p.id === 'ann')!, eve: data.people.find((p) => p.id === 'eve')!, warnings: result.diagnostics.map((d) => d.message) };
  };
  const NAME_ONLY = { id: 'ann', name: 'Ann Marsh', short: 'Ann', sex: 'f', living: true, line: 'Marsh', order: 2, light: 0, parents: [{ id: 'bob', slot: 'father' }], raisedBy: [{ id: 'dan' }] };
  const TREE = { ...NAME_ONLY, aka: [{ name: 'TREE-AKA' }], brief: 'TREE-BRIEF', parents: [{ id: 'bob', slot: 'father', evidence: 'inferred' }], raisedBy: [{ id: 'dan', kind: 'foster' }] };

  it('name-only, the default, publishes a name and a place in the tree', async () => {
    for (const living of ['{ show: name-only }', '{}']) {
      const { text, data, ann, eve } = await build(living);
      expect(ann).toEqual(NAME_ONLY);
      expect(eve.parents).toEqual([{ id: 'ann', slot: 'mother' }]);
      expect(data.ties).toEqual([{ a: 'ann', b: 'cy', kind: 'married' }]);
      expect(text).not.toMatch(/TREE|TAGLINE|FULL|19[68]/);
    }
  });

  it('tree adds other names and what kind each link is', async () => {
    const { text, data, ann, eve } = await build('{ show: tree }');
    expect(ann).toEqual(TREE);
    expect(eve.parents).toEqual([{ id: 'ann', slot: 'mother', evidence: 'record' }]);
    expect(data.ties).toEqual([
      { a: 'ann', b: 'cy', kind: 'married' },
      { a: 'ann', b: 'dan', kind: 'engaged', ended: 'separation' },
    ]);
    expect(text).not.toMatch(/TAGLINE|FULL|19[68]/);
  });

  it('tagline adds the tagline', async () => {
    const { text, ann } = await build('{ show: tagline }');
    expect(ann).toEqual({ ...TREE, tagline: 'TAGLINE-TAGLINE' });
    expect(text).not.toMatch(/FULL|19[68]/);
  });

  it('full publishes everything', async () => {
    const { text } = await build('{ show: full }');
    for (const word of ['TREE-AKA', 'TAGLINE-TAGLINE', 'FULL-PLACE', 'FULL-TAG', 'FULL-EVIDENCE', 'FULL-SOURCE', 'FULL-WANTED', 'FULL-FATHER', 'FULL-CARER', 'FULL-TIE', 'FULL-OVER', 'FULL-STORY', 'FULL-MOTHER']) expect(text).toContain(word);
  });

  it('unmarked: living holds back someone nothing is said of, and not-living publishes them in full', async () => {
    const unsaid = withAnn('view_as: true');
    const held = await build('{ unmarked: living }', unsaid);
    const { living: _, ...rest } = NAME_ONLY;
    expect(held.ann).toEqual(rest);
    expect(held.warnings).toEqual([expect.stringMatching(/1 person is held back as if living.*: ann\./)]);
    const shown = await build('{ unmarked: not-living }', unsaid);
    expect(shown.text).toContain('FULL-STORY');
    expect(shown.warnings).toEqual([]);
  });

  it('unmarked: not-living still holds back someone marked living', async () => {
    expect((await build('{ unmarked: not-living }')).ann).toEqual(NAME_ONLY);
  });

  it('presumed_dead_after decides how old a birth settles it, and never means none does', async () => {
    const old = withAnn('view_as: true');
    expect((await build('{ presumed_dead_after: 60 }', old)).text).toContain('FULL-STORY');
    expect((await build('{ presumed_dead_after: 70 }', old)).text).not.toContain('FULL');
    const ancient = { ...old, 'people/ann.md': old['people/ann.md'].replace('born: 1960', 'born: 1760') };
    expect((await build('{}', ancient)).text).toContain('FULL-STORY');
    expect((await build('{ presumed_dead_after: never }', ancient)).text).not.toContain('FULL');
  });

  it('publish on one person shows more of them than the family does', async () => {
    expect((await build('{ show: name-only }', withAnn('living: true\npublish: tagline'))).ann).toEqual({ ...TREE, tagline: 'TAGLINE-TAGLINE' });
  });

  it('publish on one person shows less of them than the family does', async () => {
    expect((await build('{ show: full }', withAnn('living: true\npublish: name-only'))).text).not.toMatch(/TREE|TAGLINE|FULL|19[68]/);
  });

  it('publish holds back someone who has died, too', async () => {
    const { living: _, ...rest } = NAME_ONLY;
    expect((await build('{ show: full }', withAnn('living: false\npublish: name-only'))).ann).toEqual(rest);
  });

  it('a link shows only what the stricter of the two people allows', async () => {
    const strict = { ...files, 'people/dan.md': person('name: Dan\nliving: true\npublish: tree'), 'people/cy.md': person('name: Cy\nliving: true\npublish: name-only'), 'people/bob.md': person('name: Bob\nliving: true\npublish: tree') };
    const { data, ann } = await build('{ show: full }', strict);
    expect(data.ties[0]).toEqual({ a: 'ann', b: 'cy', kind: 'married' });
    expect(ann.parents).toEqual([{ id: 'bob', slot: 'father', evidence: 'inferred' }]);
    expect(ann.raisedBy).toEqual([{ id: 'dan', kind: 'foster' }]);
  });
});

describe('ties whose dates are withheld', () => {
  const tiesOf = async (show: string, entries: string[]) => {
    const dir = await family({
      'kinlight.yaml': `${BASE_FAMILY}living: { show: ${show} }\n`,
      'people/tim.md': person(`name: Tim\nliving: true\npartners:\n${entries.map((e) => `  - { id: tina, ${e} }`).join('\n')}`),
      'people/tina.md': person('name: Tina\nliving: true'),
    });
    const result = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache') });
    return BundleData.parse(JSON.parse(String(result.bundle!.files.find((f) => f.path.startsWith('data.'))!.bytes))).ties.map(({ kind, ended }) => [kind, ended]);
  };

  it('are published in an order that depends on neither the dates nor the file', async () => {
    const orders = [
      ['kind: married, ended: divorce, from: 1999, to: 2000', 'kind: partner, from: 2001'],
      ['kind: partner, from: 2001', 'kind: married, ended: divorce, from: 1999, to: 2000'],
      ['kind: partner, from: 1990', 'kind: married, ended: divorce, from: 1999, to: 2000'],
    ];
    for (const show of ['tree', 'tagline']) {
      for (const entries of orders) expect(await tiesOf(show, entries), `${show}: ${entries.join('; ')}`).toEqual([['partner', undefined], ['married', 'divorce']]);
    }
    const [first, , early] = orders;
    expect(await tiesOf('full', first!)).toEqual([['married', 'divorce'], ['partner', undefined]]);
    expect(await tiesOf('full', early!)).toEqual([['partner', undefined], ['married', 'divorce']]);
  });
});

describe('an id that holds a year', () => {
  const warned = async (files: Record<string, string>) => (await checkFamily(await family(files), new Date('2026-12-09T00:00:00Z'))).diagnostics.filter((d) => d.message.includes('ids are published'));

  it('is warned of when it gives away a birth or death that is held back', async () => {
    const list = await warned({
      'people/june-marsh-1994.md': person('name: June Marsh\nliving: true\nborn: 1994-02-03\nmother: ada-marsh-1950'),
      'people/ada-marsh-1950.md': person('name: Ada Marsh\ndied: 1949..1950\npublish: name-only'),
    });
    expect(list.map((d) => `${d.severity} ${d.file}:${d.line} ${d.message}`)).toEqual([
      expect.stringMatching(/^warning people\/ada-marsh-1950.md:3 the id `ada-marsh-1950` gives the year 1950, from a `died` date that is not published/),
      expect.stringMatching(/^warning people\/june-marsh-1994.md:4 the id `june-marsh-1994` gives the year 1994, from a `born` date that is not published.*Rename the file.*Links already sent/),
    ]);
  });

  it('is left alone when the date is published, or the year is not theirs', async () => {
    expect(
      await warned({
        'people/tom-marsh-1868.md': person('name: Tom Marsh\nborn: 1868\ndied: 1940'),
        'people/june-marsh-1994.md': person('name: June Marsh\nliving: true\nborn: 1994\npublish: full\nfather: tom-marsh-1868'),
        'people/kit-marsh-2.md': person('name: Kit Marsh\nliving: true\nborn: 1990\nfather: tom-marsh-1868'),
      }),
    ).toEqual([]);
  });
});

describe('a place story that names someone held back', () => {
  it('is warned of whichever Unicode form either name is typed in', async () => {
    for (const [named, told] of [['NFD', 'NFC'], ['NFC', 'NFD']] as const) {
      const { diagnostics } = await checkFamily(
        await family({
          'kinlight.yaml': `${BASE_FAMILY}home: port\n`,
          'places.yaml': 'port: { name: Port, story: port.md }\n',
          'port.md': `The boat was sold to ${'José Marsh'.normalize(told)}.\n`,
          'people/jose-marsh.md': person(`name: ${'José Marsh'.normalize(named)}\nliving: true`),
        }),
      );
      expect(diagnostics.map((d) => d.message), named).toEqual([expect.stringMatching(/^the story of port names Jos.*living and not published in full/)]);
    }
  });
});
