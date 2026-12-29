import { spawnSync } from 'node:child_process';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BundleData, BundleManifest, BundleStreets, projectX, projectY } from '@kinlight/schema';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { compileFamily, writeBundle } from '../src/compile/index.js';
import { MAP_SIZE } from '../src/compile/media.js';
import { RefusedError } from '../src/compile/paths.js';
import { VERSION } from '../src/version.js';
import { ashdown, family, homeAt, listFiles, person, readAll, tempDir } from './helpers.js';

const NOW = new Date('2026-12-09T21:14:03.456Z');

async function compile(dir: string, now = NOW) {
  return compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache'), now });
}

async function built(dir: string, now = NOW) {
  const result = await compile(dir, now);
  expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const out = join(await tempDir(), 'bundle');
  await writeBundle(out, result.bundle!.files);
  const manifest = BundleManifest.parse(JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8')));
  const data = BundleData.parse(JSON.parse(await readFile(join(out, manifest.data), 'utf8')));
  return { out, manifest, data };
}

const ids = (who: { places?: { id: string }[] }) => who.places?.map((place) => place.id);

describe('bundle', () => {
  it('writes a manifest, a hashed data file and hashed media', async () => {
    const { out, manifest, data } = await built(await ashdown());
    expect(manifest).toMatchObject({ kinlight: 'bundle', version: 3, generated: '2026-12-09T21:14:03Z', generator: 'kinlight 0.1.0' });
    expect(manifest.data).toMatch(/^data\.[0-9a-f]{12}\.json$/);
    const files = await listFiles(out);
    expect(files.filter((f) => f.startsWith('media/')).every((f) => /^media\/[0-9a-f]{12}(\.t)?\.webp$/.test(f))).toBe(true);
    expect(files).toContain('manifest.json');
    expect(data.people.map((p) => p.id)).toEqual(['clara-ashdown', 'edwin-ashdown', 'harriet-ashdown', 'owen-pryce', 'walter-ashdown']);
    expect(manifest.counts).toEqual({ people: 5, media: 4 });
    expect(manifest.family).toMatchObject({
      title: 'The Ashdowns',
      description: ['Three generations of *entirely fictional* people, made up for [the test suite](https://example.org/kinlight).'],
      home: 'wexley',
      start: ['harriet-ashdown'],
    });
  });

  it('names every file but the manifest by a hash of its bytes', async () => {
    const { createHash } = await import('node:crypto');
    const { out } = await built(await ashdown());
    for (const [path, bytes] of await readAll(out)) {
      if (path === 'manifest.json') continue;
      const hash = /([0-9a-f]{12})/.exec(path)![1];
      expect(createHash('sha256').update(bytes).digest('hex').slice(0, 12), path).toBe(hash);
    }
  });

  it('turns source fields into bundle fields', async () => {
    const { data } = await built(await ashdown());
    const harriet = data.people.find((p) => p.id === 'harriet-ashdown')!;
    expect(harriet.born).toEqual({ year: 1871, month: 2, day: 14 });
    expect(harriet.story).toEqual([
      'Harriet took over the mill in **1912** and kept it running through *two* wars. Her ledgers survive at [the county office](https://example.org/ledgers).',
      'She grew up at [Corran Farm](place:corran-farm), and [her son](person:walter-ashdown) was born at [Wexley, Fenmoor](place:wexley) before she went back to [the farm](place:corran-farm).',
    ]);
    expect(harriet.media).toEqual([
      expect.objectContaining({ kind: 'photo', title: 'Harriet at the mill door', src: expect.stringMatching(/^media\//), thumb: expect.stringMatching(/\.t\.webp$/), w: 48, h: 64 }),
    ]);
    expect(harriet.light).toBe(2);
    expect(Object.keys(harriet)).not.toContain('partners');
    const walter = data.people.find((p) => p.id === 'walter-ashdown')!;
    expect(walter).toMatchObject({
      parents: [
        { id: 'edwin-ashdown', slot: 'father', evidence: 'record' },
        { id: 'harriet-ashdown', slot: 'mother', evidence: 'record', note: 'Named in the baptism entry.' },
      ],
    });
    const edwin = data.people.find((p) => p.id === 'edwin-ashdown')!;
    expect(edwin.born).toEqual({ year: 1868, qualifier: 'about' });
    expect(edwin.light).toBe(0);
    expect(data.places.wexley).toMatchObject({ name: 'Wexley, Fenmoor', short: 'Wexley', kind: 'town', backdrop: { src: expect.stringMatching(/^media\/[0-9a-f]{12}\.webp$/), w: 30, h: 80, credit: 'Drawn for the tests' } });
    expect(data.places['corran-farm']).toMatchObject({ name: 'Corran Farm', region: 'Fenmoor', kind: 'farm', within: 'wexley' });
    expect(data.tags).toEqual({ miller: { label: 'Millers', group: 'Lives', order: 1 } });
  });

  it('publishes a place\'s tagline, story, pictures and sources as a person\'s are', async () => {
    const { out, data } = await built(await ashdown());
    const farm = data.places['corran-farm']!;
    expect(farm.tagline).toBe('A tenant farm on the fen edge, a mile out of Wexley.');
    expect(farm.story).toEqual([
      'The farm was let to [Edwin Ashdown](person:edwin-ashdown) in 1893, and the rent book names it **Corran** from then on.',
      '[His son](person:walter-ashdown) is said to have learned to swim in the drain below [the mill](place:wexley-mill).',
    ]);
    expect(farm.media).toEqual([
      { kind: 'photo', title: 'The farmhouse from the lane', credit: 'Drawn for the tests', src: expect.stringMatching(/^media\/[0-9a-f]{12}\.webp$/), thumb: expect.stringMatching(/^media\/[0-9a-f]{12}\.t\.webp$/), w: 30, h: 60 },
    ]);
    expect(farm.sources).toEqual([{ title: 'Corran estate rent book (invented)' }]);
    const files = await listFiles(out);
    expect(files).toContain(farm.media![0]!.src);
    expect(files).toContain(farm.media![0]!.thumb);
  });

  it('puts a place on no one\'s path for being linked from its story, nor the places it links', async () => {
    const { data } = await built(await ashdown());
    expect(data.people.find((p) => p.id === 'walter-ashdown')!.places).toEqual([{ id: 'wexley' }]);
    expect(data.people.filter((p) => p.place === 'wexley-mill' || p.places?.some((place) => place.id === 'wexley-mill'))).toEqual([]);
  });

  it('merges partner entries written on either or both people', async () => {
    const { data } = await built(await ashdown());
    expect(data.ties).toEqual([
      { a: 'clara-ashdown', b: 'owen-pryce', kind: 'married' },
      { a: 'edwin-ashdown', b: 'harriet-ashdown', kind: 'married', from: { year: 1893 } },
    ]);
  });

  it('lists a tie once, with a before b, whichever side writes it', async () => {
    const dir = await family({
      'people/zoe.md': person('name: Zoe\nborn: 1900\ndied: 1980\npartners: [{ id: abe, kind: engaged, to: 1921 }]'),
      'people/abe.md': person('name: Abe\nborn: 1899\ndied: 1970\npartners: [{ id: zoe, kind: engaged }]'),
    });
    const { data } = await built(dir);
    expect(data.ties).toEqual([{ a: 'abe', b: 'zoe', kind: 'engaged', to: { year: 1921 } }]);
  });

  it('publishes a tag missing from tags.yaml labelled with its id', async () => {
    const { data } = await built(await family({ 'people/ann.md': person('name: Ann\ntags: [ww1]\nliving: false') }));
    expect(data.tags).toEqual({ ww1: { label: 'ww1' } });
  });

  it('marks a person left out of the View as list, and nobody who is offered', async () => {
    const { data } = await built(
      await family({
        'people/ann.md': person('name: Ann\nview_as: false'),
        'people/bob.md': person('name: Bob\nview_as: true'),
        'people/cy.md': person('name: Cy'),
      }),
    );
    expect(data.people.map((p) => [p.id, p.viewAs])).toEqual([
      ['ann', false],
      ['bob', undefined],
      ['cy', undefined],
    ]);
  });

  it('publishes who raised a person, a bare id not saying how', async () => {
    const { data } = await built(
      await family({
        'people/ann.md': person('name: Ann\nborn: 1850\ndied: 1920'),
        'people/bob.md': person('name: Bob\nborn: 1849\ndied: 1919'),
        'people/cy.md': person('name: Cy\nborn: 1880\ndied: 1950\nraised_by:\n  - ann\n  - { id: bob, kind: foster, from: 1886, to: about 1890, note: After the fire. }'),
      }),
    );
    expect(data.people.find((p) => p.id === 'cy')!.raisedBy).toEqual([
      { id: 'ann' },
      { id: 'bob', kind: 'foster', from: { year: 1886 }, to: { year: 1890, qualifier: 'about' }, note: 'After the fire.' },
    ]);
  });

  it('compiles a sky without constellations, carers or links to exactly these bytes', async () => {
    const dir = await family({
      'kinlight.yaml': 'kinlight: 2\ntitle: The Testers\ndescription: A *small* family.\nhome: town\nstart: [cy]\n',
      'places.yaml': 'town:\n  name: Town\n',
      'people/ann.md': person('name: Ann\nborn: 1850\ndied: 1920\npartners: [{ id: bob, from: 1875 }]'),
      'people/bob.md': person('name: Bob\nborn: 1849\ndied: 1919'),
      'people/cy.md': person('name: Cy\nborn: 1880\ndied: 1950\nfather: bob\nmother: { id: ann, evidence: record }\nplace: town', 'Cy kept *bees*.\n'),
    });
    const files = new Map((await compile(dir, new Date('2026-12-09T21:14:03Z'))).bundle!.files.map((f) => [f.path, f.bytes!.toString()]));
    expect(files.get('data.bac32d34112f.json')).toBe(
      '{"people":[{"id":"ann","name":"Ann","born":{"year":1850},"died":{"year":1920},"light":0},{"id":"bob","name":"Bob","born":{"year":1849},"died":{"year":1919},"light":0},{"id":"cy","name":"Cy","born":{"year":1880},"died":{"year":1950},"parents":[{"id":"bob","slot":"father"},{"id":"ann","slot":"mother","evidence":"record"}],"place":"town","light":0,"story":["Cy kept *bees*."]}],"ties":[{"a":"ann","b":"bob","from":{"year":1875}}],"places":{"town":{"name":"Town"}},"tags":{}}',
    );
    expect(files.get('manifest.json')).toBe(
      `{\n  "kinlight": "bundle",\n  "version": 3,\n  "generated": "2026-12-09T21:14:03Z",\n  "generator": "kinlight ${VERSION}",\n  "family": {\n    "title": "The Testers",\n    "description": [\n      "A *small* family."\n    ],\n    "anchor": "cy",\n    "home": "town",\n    "start": [\n      "cy"\n    ],\n    "dateStyle": "day-month-year"\n  },\n  "data": "data.bac32d34112f.json",\n  "counts": {\n    "people": 3,\n    "media": 0\n  }\n}\n`,
    );
  });

  it('lists the places a story links to in order of first mention, then the places listed that it does not link, without repeats', async () => {
    const { data } = await built(await ashdown());
    const who = (id: string) => data.people.find((p) => p.id === id)!;
    expect(ids(who('harriet-ashdown'))).toEqual(['corran-farm', 'wexley', 'wexley-churchyard']);
    expect(ids(who('walter-ashdown'))).toEqual(['wexley']);
    expect(who('owen-pryce')).not.toHaveProperty('places');
  });

  it('gives a place linked in the story and listed its story position and the list\'s note', async () => {
    const { data } = await built(await ashdown());
    const harriet = data.people.find((p) => p.id === 'harriet-ashdown')!;
    expect(harriet.places).toEqual([{ id: 'corran-farm', note: 'Where she grew up.' }, { id: 'wexley' }, { id: 'wexley-churchyard' }]);
  });

  it('gives a person with a list and no story a path, and a note on their own place', async () => {
    const { data } = await built(await ashdown());
    const edwin = data.people.find((p) => p.id === 'edwin-ashdown')!;
    expect(edwin).not.toHaveProperty('story');
    expect(edwin.places).toEqual([
      { id: 'corran-farm', note: 'Farmed it as a tenant from 1893.' },
      { id: 'wexley-churchyard', note: 'Buried here.' },
    ]);
  });

  it('publishes several ties of one couple, matched up across both files and in order of when they began', async () => {
    const dir = await family({
      'people/abe.md': person('name: Abe\nliving: false\npartners:\n  - { id: zoe, kind: married, from: 1931, note: At sea. }\n  - { id: zoe, kind: married, ended: divorce, from: 1920, to: 1928 }'),
      'people/zoe.md': person('name: Zoe\nliving: false\npartners: [{ id: abe, from: 1920, note: In Hull. }]'),
    });
    const { data } = await built(dir);
    expect(data.ties).toEqual([
      { a: 'abe', b: 'zoe', kind: 'married', ended: 'divorce', from: { year: 1920 }, to: { year: 1928 }, note: 'In Hull.' },
      { a: 'abe', b: 'zoe', kind: 'married', from: { year: 1931 }, note: 'At sea.' },
    ]);
  });

  it('publishes each parent link with its own evidence and note, father first', async () => {
    const dir = await family({
      'people/ann.md': person('name: Ann\nliving: false'),
      'people/bob.md': person('name: Bob\nliving: false'),
      'people/cy.md': person('name: Cy\nliving: false\nmother: { id: ann, evidence: inferred, note: From the will. }\nfather: { id: bob, note: Told. }'),
    });
    expect((await built(dir)).data.people.find((p) => p.id === 'cy')!.parents).toEqual([
      { id: 'bob', slot: 'father', note: 'Told.' },
      { id: 'ann', slot: 'mother', evidence: 'inferred', note: 'From the will.' },
    ]);
  });

  it('ignores the family\'s own x- keys wherever they stand, and publishes none of them', async () => {
    const dir = await family({
      'kinlight.yaml': `${homeAt('town')}x-mine: SECRET\nliving: { x-mine: SECRET }\n`,
      'places.yaml': 'x-notes: SECRET\ntown:\n  name: Town\n  x-mine: [SECRET]\n',
      'tags.yaml': 'x-mine: SECRET\n',
      'people/ann.md': person('name: Ann\nliving: false\nx-mine: { deep: SECRET }\nplaces: [{ id: town, x-mine: SECRET }]\nsources: [{ title: A book, x-page: SECRET }]'),
    });
    const { out, manifest } = await built(dir);
    expect(Buffer.concat([...(await readAll(out)).values()]).toString()).not.toMatch(/SECRET|x-/);
    expect(manifest.family.home).toBe('town');
    expect((await compile(dir)).diagnostics).toEqual([]);
  });

  it('writes a range and the date style as they are given', async () => {
    const dir = await family({ 'kinlight.yaml': `${homeAt('town')}date_style: ap\n`, 'places.yaml': 'town:\n  name: Town\n', 'people/ann.md': person('name: Ann\nborn: 1865..1870-04\ndied: 1912') });
    const { manifest, data } = await built(dir);
    expect(manifest.family.dateStyle).toBe('ap');
    expect(data.people[0]!.born).toEqual({ year: 1865, to: { year: 1870, month: 4 } });
  });

  it('publishes an area as pieces of rounded longitude and latitude, one per polygon', async () => {
    const { data } = await built(await ashdown());
    expect(data.places['corran-farm']!.area).toEqual([
      {
        name: 'Home field',
        rings: [
          [
            [0.401234, 52.1101],
            [0.4031, 52.1101],
            [0.4031, 52.1115],
            [0.401234, 52.1101],
          ],
        ],
      },
      {
        name: 'Fen pasture',
        approximate: true,
        rings: [
          [
            [0.405, 52.112],
            [0.409, 52.112],
            [0.409, 52.116],
            [0.405, 52.112],
          ],
        ],
      },
    ]);
  });

  it('publishes a bare polygon as one unnamed piece', async () => {
    const dir = await family({
      'kinlight.yaml': homeAt('croft'),
      'places.yaml': 'croft:\n  name: The Croft\n  area: croft.json\n',
      'croft.json': JSON.stringify({ type: 'Polygon', coordinates: [[[1, 2], [1, 3], [2, 3], [1, 2]], [[1.1, 2.5], [1.2, 2.6], [1.1, 2.6], [1.1, 2.5]]] }),
    });
    const { data } = await built(dir);
    expect(data.places.croft!.area).toEqual([{ rings: [[[1, 2], [1, 3], [2, 3], [1, 2]], [[1.1, 2.5], [1.2, 2.6], [1.1, 2.6], [1.1, 2.5]]] }]);
  });

  it('packs the streets of a place as a hashed file of lines, one per part, sorted by kind, name and position', async () => {
    const { out, data } = await built(await ashdown());
    const path = data.places.wexley!.streets!;
    expect(path).toMatch(/^streets\/[0-9a-f]{12}\.json$/);
    expect(BundleStreets.parse(JSON.parse(await readFile(join(out, path), 'utf8')))).toEqual({
      kinlight: 'streets',
      version: 1,
      credit: 'Drawn for the tests',
      lines: [
        { kind: 'water', name: 'River Wex', points: [[0.38, 52.09], [0.39, 52.095], [0.4, 52.097], [0.42, 52.1]] },
        { kind: 'track', points: [[0.401, 52.108], [0.403, 52.111], [0.405, 52.112]] },
        { kind: 'minor', name: 'Mill Lane', points: [[0.398, 52.1], [0.4, 52.102], [0.401, 52.108]] },
        { kind: 'major', name: 'Fen Road', points: [[0.37, 52.1], [0.385, 52.1005], [0.4, 52.101]] },
        { kind: 'major', name: 'Fen Road', points: [[0.4, 52.101], [0.415, 52.104], [0.43, 52.11]] },
      ],
    });
    expect(data.places['corran-farm']).not.toHaveProperty('streets');
  });

  it('rounds streets to five decimal places, dropping altitudes, repeated positions and lines that collapse', async () => {
    const line = (coordinates: number[][]) => ({ type: 'Feature', properties: { kind: 'minor' }, geometry: { type: 'LineString', coordinates } });
    const dir = await family({
      'kinlight.yaml': homeAt('town'),
      'places.yaml': 'town:\n  name: Town\n  lat: 52\n  lon: 0\n  streets: town.geojson\n',
      'town.geojson': JSON.stringify({
        type: 'FeatureCollection',
        credit: 'Drawn',
        features: [line([[0.123456, 52.000004, 10], [0.123459, 52.000001], [0.2, 52.1]]), line([[0.3, 52.3], [0.300001, 52.300004]])],
      }),
    });
    const { out, data } = await built(dir);
    const streets = BundleStreets.parse(JSON.parse(await readFile(join(out, data.places.town!.streets!), 'utf8')));
    expect(streets.lines).toEqual([{ kind: 'minor', points: [[0.12346, 52], [0.2, 52.1]] }]);
  });

  it('packs a streets file once however many places name it, and nothing for places without one', async () => {
    const dir = await family({
      'kinlight.yaml': homeAt('a'),
      'places.yaml': 'a:\n  name: A\n  lat: 52\n  lon: 0\n  within: b\n  streets: s.geojson\nb:\n  name: B\n  lat: 52\n  lon: 0\n  within: c\n  streets: s.geojson\nc:\n  name: C\n',
      's.geojson': JSON.stringify({ type: 'FeatureCollection', credit: 'Drawn', features: [] }),
      'unused.geojson': JSON.stringify({ type: 'FeatureCollection', credit: 'Drawn', features: [] }),
    });
    const { out, data } = await built(dir);
    expect(data.places.a!.streets).toBe(data.places.b!.streets);
    expect((await listFiles(out)).filter((f) => f.startsWith('streets/'))).toEqual([data.places.a!.streets]);
  });

  it('publishes an old map as a hashed picture with its title, year, credit and fit', async () => {
    const { out, data } = await built(await ashdown());
    const [map, ...more] = data.places.wexley!.maps!;
    expect(more).toEqual([]);
    expect(map).toEqual({ src: expect.stringMatching(/^media\/[0-9a-f]{12}\.webp$/), w: 120, h: 90, title: 'Plan of Wexley', year: 1902, credit: 'Drawn for the tests', fit: expect.any(Array) });
    expect(await listFiles(out)).toContain(map!.src);
    const [a, b, c, d, e, f] = map!.fit;
    const [x, y] = [a * 10 + c * 10 + e, b * 10 + d * 10 + f];
    expect([x, y]).toEqual([expect.closeTo(projectX(0.391676), -1), expect.closeTo(projectY(52.10414), -1)]);
  });

  it('caps an old map at its longest side, stripped of metadata, with its fit made over to the smaller picture', async () => {
    const big = await sharp({ create: { width: 4000, height: 1000, channels: 3, background: { r: 230, g: 220, b: 200 } } })
      .withExif({ IFD0: { Artist: 'SECRET-ARTIST' } })
      .jpeg()
      .toBuffer();
    const corner = (x: number, y: number, lat: number, lon: number) => `      - { x: ${x}, y: ${y}, lat: ${lat}, lon: ${lon} }`;
    const dir = await family({
      'kinlight.yaml': homeAt('town'),
      'places.yaml': ['town:\n  name: Town\n  lat: 52\n  lon: 0\n  maps:\n    - file: big.jpg\n      title: Big\n      credit: Drawn\n      points:', corner(0, 0, 52.01, 0), corner(4000, 0, 52.01, 0.1), corner(0, 1000, 52, 0)].join('\n'),
    });
    await writeFile(join(dir, 'big.jpg'), big);
    const { out, data } = await built(dir);
    const map = data.places.town!.maps![0]!;
    expect([map.w, map.h]).toEqual([MAP_SIZE, 800]);
    const bytes = await readFile(join(out, map.src));
    expect(bytes.includes(Buffer.from('SECRET-ARTIST'))).toBe(false);
    expect((await sharp(bytes).metadata()).width).toBe(MAP_SIZE);
    const [a, b, c, d, e, f] = map.fit;
    expect([a * MAP_SIZE + e, b * MAP_SIZE + f]).toEqual([expect.closeTo(projectX(0.1), 1), expect.closeTo(projectY(52.01), 1)]);
    expect([c * 800 + e, d * 800 + f]).toEqual([expect.closeTo(projectX(0), 1), expect.closeTo(projectY(52), 1)]);
  });

  it('links people and places from the family and constellation descriptions', async () => {
    const dir = await family({
      'kinlight.yaml': `kinlight: 2\ntitle: T\ndescription: From [[town]] with [[ann]].\nconstellations:\n  - { id: a, title: A, anchor: ann, description: '[[bob|Bob]] and kin' }\n  - { id: b, title: B, anchor: bob }\n`,
      'places.yaml': 'town:\n  name: Town\n',
      'people/ann.md': person('name: Ann Smith\nborn: 1850\ndied: 1920\npartners: [bob]'),
      'people/bob.md': person('name: Bob\nborn: 1849\ndied: 1919'),
    });
    const { manifest } = await built(dir);
    expect(manifest.family.description).toEqual(['From [Town](place:town) with [Ann Smith](person:ann).']);
    expect(manifest.family.constellations![0]!.description).toEqual(['[Bob](person:bob) and kin']);
  });

  it('defaults the anchor to the person with the most ancestors', async () => {
    const { manifest } = await built(await ashdown());
    expect(manifest.family.anchor).toBe('clara-ashdown');
  });

  it('builds byte-identical output from the same input', async () => {
    const dir = await ashdown();
    const first = await readAll((await built(dir)).out);
    await rm(join(dir, '.kinlight'), { recursive: true });
    const second = await readAll((await built(dir)).out);
    expect([...second.keys()]).toEqual([...first.keys()]);
    for (const [path, bytes] of first) expect(second.get(path)!.equals(bytes), path).toBe(true);
  });

  it('differs only in generated when built at another time', async () => {
    const dir = await ashdown();
    const first = await readAll((await built(dir, new Date('2026-01-01T00:00:00Z'))).out);
    const second = await readAll((await built(dir, new Date('2027-01-01T00:00:00Z'))).out);
    for (const [path, bytes] of first) {
      if (path === 'manifest.json') {
        expect(bytes.toString().replace(/"generated": "[^"]+"/, '')).toBe(second.get(path)!.toString().replace(/"generated": "[^"]+"/, ''));
      } else {
        expect(second.get(path)!.equals(bytes), path).toBe(true);
      }
    }
  });

  it('takes the build time from SOURCE_DATE_EPOCH', async () => {
    const { buildTime, rfc3339 } = await import('../src/compile/index.js');
    expect(rfc3339(buildTime({ SOURCE_DATE_EPOCH: '1700000000' }))).toBe('2023-11-14T22:13:20Z');
  });

  it('refuses a SOURCE_DATE_EPOCH more than a day ahead of the clock, which would make the living seem long dead', async () => {
    const { buildTime } = await import('../src/compile/index.js');
    const clock = new Date('2026-12-09T00:00:00Z');
    const at = (seconds: number) => () => buildTime({ SOURCE_DATE_EPOCH: String(seconds) }, clock);
    const now = clock.getTime() / 1000;
    expect(at(now + 86_400)().toISOString()).toBe('2026-12-10T00:00:00.000Z');
    for (const seconds of [now + 86_401, now * 1000, 1e20]) expect(at(seconds), String(seconds)).toThrow(/^SOURCE_DATE_EPOCH is .* later than today.*in seconds/);
    expect(at(now * 1000)).toThrow(RefusedError);
  });

  it('writes nothing when there are errors', async () => {
    const result = await compile(await family({ 'people/ann.md': person('name: Ann\nfather: nobody') }));
    expect(result.bundle).toBeNull();
  });

  it('replaces a previous bundle in one step, and refuses a folder that is not a bundle', async () => {
    const dir = await ashdown();
    const result = (await compile(dir)).bundle!;
    const out = join(await tempDir(), 'bundle');
    await writeBundle(out, result.files);
    await writeFile(join(out, 'leftover.txt'), 'old');
    await writeBundle(out, result.files);
    expect(await listFiles(out)).not.toContain('leftover.txt');

    const foreign = join(await tempDir(), 'mine');
    await mkdir(foreign);
    await writeFile(join(foreign, 'thesis.docx'), 'precious');
    await expect(writeBundle(foreign, result.files)).rejects.toBeInstanceOf(RefusedError);
    expect(await readFile(join(foreign, 'thesis.docx'), 'utf8')).toBe('precious');
    const parent = join(foreign, '..');
    expect((await listFiles(parent)).filter((f) => f.includes('.new-') || f.includes('.old-'))).toEqual([]);
  });

  it('clears away what a build that was killed left beside the bundle, and nothing else', async () => {
    const result = (await compile(await ashdown())).bundle!;
    const parent = await tempDir();
    const ended = spawnSync(process.execPath, ['-e', '']).pid;
    const left = [`.bundle.old-${ended}-abc-def`, `.bundle.new-${ended}-abc-def`];
    const kept = [`.bundle.new-${process.pid}-abc-def`, '.bundle.old-mine', `.other.old-${ended}-abc-def`];
    for (const name of [...left, ...kept]) {
      await mkdir(join(parent, name));
      await writeFile(join(parent, name, 'data.json'), 'old');
    }
    await writeBundle(join(parent, 'bundle'), result.files);
    expect((await readdir(parent)).sort()).toEqual([...kept, 'bundle'].sort());
  });
});

describe('the order of ties', () => {
  const partners = (...entries: string[]) => `partners:\n${entries.map((e) => `  - { ${e} }`).join('\n')}`;
  const made = async (ann: string, others: Record<string, string> = {}, setting = '') => {
    const files: Record<string, string> = { 'kinlight.yaml': `kinlight: 2\ntitle: T\n${setting}`, 'people/ann.md': person(`name: Ann\n${ann}`) };
    for (const id of ['bob', 'cy', 'dan']) files[`people/${id}.md`] = person(`name: ${id}\n${others[id] ?? 'living: false'}`);
    const dir = await family(files);
    const result = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache') });
    const { ties } = BundleData.parse(JSON.parse(String(result.bundle!.files.find((f) => f.path.startsWith('data.'))!.bytes)));
    return { mates: ties.map((t) => (t.a === 'ann' ? t.b : t.a)), warnings: result.diagnostics.filter((d) => /order of `partners`/.test(d.message)) };
  };

  it('is the order of the file when the ties have no dates', async () => {
    const { mates, warnings } = await made(`living: false\n${partners('id: cy, kind: married', 'id: dan, kind: married', 'id: bob, kind: married')}`, {
      bob: 'living: false\npartners: [{ id: ann, kind: married }]',
    });
    expect(mates).toEqual(['cy', 'dan', 'bob']);
    expect(warnings).toEqual([]);
  });

  it('is by date among those with dates, an undated one keeping its place between them', async () => {
    const { mates } = await made(`living: false\n${partners('id: dan, kind: married, from: 1900', 'id: cy, kind: married', 'id: bob, kind: married, from: 1890')}`);
    expect(mates).toEqual(['bob', 'cy', 'dan']);
  });

  it('says nothing of which came first when either person is held back', async () => {
    const list = (...ids: string[]) => partners(...ids.map((id) => `id: ${id}, kind: married`));
    for (const ids of [['dan', 'cy', 'bob'], ['cy', 'dan', 'bob']]) {
      expect((await made(`living: true\n${list(...ids)}`)).mates).toEqual(['bob', 'cy', 'dan']);
      const held = { bob: 'living: true', cy: 'living: true', dan: 'living: true' };
      expect((await made(`living: false\n${list(...ids)}`, held)).mates).toEqual(['bob', 'cy', 'dan']);
    }
  });

  it('is settled the same way each time, with a warning naming the files, when they disagree', async () => {
    const { mates, warnings } = await made(`living: false\n${partners('id: bob', 'id: cy')}`, {
      bob: `living: false\n${partners('id: cy', 'id: ann')}`,
      cy: `living: false\n${partners('id: ann', 'id: bob')}`,
    });
    expect(mates).toEqual(['bob', 'cy', 'bob']);
    expect(warnings.map((d) => `${d.file} ${d.message}`)).toEqual([expect.stringMatching(/^people\/ann\.md the order of `partners` here does not agree with the order in people\/bob\.md and people\/cy\.md/)]);
  });
});
