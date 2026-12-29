import { describe, expect, it } from 'vitest';
import {
  BundleAreaPiece,
  BundleData,
  BundleManifest,
  BundlePath,
  BundleStreets,
  SourceArea,
  SourceStreets,
  SourcePlace,
  internalLink,
  readInternalLink,
  SourceFamily,
  SourcePerson,
  assignConstellations,
  compareDates,
  BundleDataReader,
  BundleManifestReader,
  BundleStreetsReader,
  DATE_PATTERN,
  Id,
  PLACE_NOTE_MAX,
  PLACE_NOTE_PATTERN,
  PlaceNote,
  computeLight,
  formatDate,
  parseDate,
  readSiteAddress,
  safeHref,
  projectX,
  projectY,
  unprojectY,
  WebUrl,
} from '../src/index.js';
import { jsonSchema } from '../scripts/json-schema.js';

describe('dates', () => {
  it('reads each precision', () => {
    expect(parseDate(1886)).toEqual({ year: 1886 });
    expect(parseDate('1886-04')).toEqual({ year: 1886, month: 4 });
    expect(parseDate('1886-04-27')).toEqual({ year: 1886, month: 4, day: 27 });
  });

  it('reads qualifiers and ranges', () => {
    expect(parseDate('about 1783')).toEqual({ year: 1783, qualifier: 'about' });
    expect(parseDate('before 1880')).toEqual({ year: 1880, qualifier: 'before' });
    expect(parseDate('after 1912-08')).toEqual({ year: 1912, month: 8, qualifier: 'after' });
    expect(parseDate('1865..1870-03')).toEqual({ year: 1865, to: { year: 1870, month: 3 } });
    expect(parseDate('1865..1865')).toEqual({ year: 1865, to: { year: 1865 } });
  });

  it('rejects what is not a date', () => {
    for (const text of ['', 'abt 1886', '1886-13', '1886-00', '86', '1886/04/27', '~1783', '<1880', 'about', 'about about 1880', '1870..1865', '1865...1870', '1865..', 'about 1865..1870', '1865..after 1870']) {
      expect(parseDate(text), text).toBeNull();
      expect(new RegExp(DATE_PATTERN).test(text) && !/1886-(13|00)|1870\.\.1865/.test(text), text).toBe(false);
    }
  });

  it('takes any year from 0001 to 9999 in four digits, and spells it so', () => {
    expect(parseDate('0850')).toEqual({ year: 850 });
    expect(parseDate('0850-04')).toEqual({ year: 850, month: 4 });
    expect(parseDate('about 0850')).toEqual({ year: 850, qualifier: 'about' });
    expect(parseDate('0800..0850')).toEqual({ year: 800, to: { year: 850 } });
    for (const text of ['0001', '0050-04', '0850', '0850-04-27', 'before 0850', '0800..0850', '0999..1001', '9999']) {
      expect(formatDate(parseDate(text)!), text).toBe(text);
      expect(text).toMatch(new RegExp(DATE_PATTERN));
    }
    expect(compareDates(parseDate('0850')!, parseDate('1066')!)).toBe(-1);
  });

  it('says to put an early year in quotes when YAML has read it as a number', () => {
    const said = (born: unknown) => SourcePerson.safeParse({ name: 'A', born }).error?.issues[0]?.message;
    expect(said(850)).toMatch(/in quotes, such as "0850"/);
    expect(said(12024)).toMatch(/^a date is a real day/);
    expect(said('0850')).toBeUndefined();
  });

  it('takes one space, none around, and no year of fewer or more than four digits', () => {
    for (const text of ['about  1886', ' 1886', '1886 ', 'about 1886 ', 'about\t1886', '0000', '0000-04', '0000..0850', '850', '850-04', '50', '00850', '12024', '86-04', '1865 ..1870', '850..1870']) {
      expect(parseDate(text), text).toBeNull();
      expect(text).not.toMatch(new RegExp(DATE_PATTERN));
    }
    for (const year of [850, 999, 10000, -1886, 0]) expect(parseDate(year), String(year)).toBeNull();
    expect(parseDate(1000)).toEqual({ year: 1000 });
    expect(parseDate('9999')).toEqual({ year: 9999 });
  });

  it('knows which years had a 29 February, by the Julian rule until 1752', () => {
    for (const text of ['1696-02-29', '1700-02-29', '1756-02-29', '2000-02-29']) expect(parseDate(text), text).not.toBeNull();
    for (const text of ['1900-02-29', '1800-02-29', '1886-02-29', '1886-02-30', '1886-04-31']) expect(parseDate(text), text).toBeNull();
  });

  it('round-trips', () => {
    for (const text of ['1886', '1886-04', '1886-04-27', 'about 1783', 'before 1880', 'after 1912-08-05', '1865..1870', '1865-02..1865-03-01']) {
      expect(formatDate(parseDate(text)!)).toBe(text);
      expect(text).toMatch(new RegExp(DATE_PATTERN));
    }
  });
});

describe('comparing dates', () => {
  const order = (a: string, b: string) => compareDates(parseDate(a)!, parseDate(b)!);

  it('is certain only when no day either could fall on overlaps', () => {
    expect(order('1849', '1850')).toBe(-1);
    expect(order('1850-06', '1850-05-31')).toBe(1);
    expect(order('1850', '1850-05')).toBeUndefined();
    expect(order('1850-05-01', '1850-05-01')).toBeUndefined();
  });

  it('takes a before date to reach back without end and an after date forward', () => {
    expect(order('before 1800', 'after 1700')).toBeUndefined();
    expect(order('before 1700', 'after 1700')).toBe(-1);
    expect(order('before 1800', '1800')).toBe(-1);
    expect(order('after 1800', '1800')).toBe(1);
  });

  it('takes a range to cover all of both its ends', () => {
    expect(order('1865..1870', '1870-12-31')).toBeUndefined();
    expect(order('1865..1870', '1871')).toBe(-1);
    expect(order('1865..1870', '1864-12-31')).toBe(1);
  });

  it('gives an about date ten years either way', () => {
    expect(order('about 1850', '1840')).toBeUndefined();
    expect(order('about 1850', '1839')).toBe(1);
    expect(order('about 1902-02', '1912-02-29')).toBeUndefined();
    expect(order('about 1902-02', '1912-03')).toBe(-1);
  });

  it('takes an about date on Feb. 29 to the end of February in a year without one', () => {
    expect(order('before 1894-03-01', 'about 1904-02-29')).toBeUndefined();
    expect(order('before 1894-02-28', 'about 1904-02-29')).toBe(-1);
    expect(order('about 1904-02-29', 'after 1914-02-27')).toBeUndefined();
    expect(order('about 1904-02-29', 'after 1914-02-28')).toBe(-1);
  });

  it('counts only days that existed, so nothing falls between the last of a month and the first of the next', () => {
    for (const [last, first] of [['1900-02-28', '1900-03-01'], ['1904-02-29', '1904-03-01'], ['2000-02-29', '2000-03-01'], ['1700-02-29', '1700-03-01'], ['1886-04-30', '1886-05-01'], ['1886-12-31', '1887-01-01']] as const) {
      expect(order(`before ${first}`, `after ${last}`), last).toBe(-1);
      expect(order(`before ${first}`, last), last).toBeUndefined();
      expect(order(`after ${last}`, first), last).toBeUndefined();
      expect(order(`after ${last.slice(0, 7)}`, `before ${first}`), last).toBe(1);
    }
    for (const [day, next] of [['1904-02-28', '1904-03-01'], ['2000-02-28', '2000-03-01']] as const) expect(order(`before ${next}`, `after ${day}`), day).toBeUndefined();
  });

  it('compares dates at both ends of the calendar', () => {
    expect(order('before 0001', '0001-01-01')).toBe(-1);
    expect(order('after 9999', '9999-12-31')).toBe(1);
    expect(order('about 0005', 'before 0001')).toBeUndefined();
    expect(order('about 9999', 'after 9999')).toBeUndefined();
  });
});

describe('source person', () => {
  it('accepts a full entry', () => {
    const person = SourcePerson.parse({
      name: 'Anna Eleanor Roosevelt',
      short: 'Eleanor Roosevelt',
      sex: 'f',
      born: '1884-10-11',
      died: 1962,
      father: { id: 'elliott-roosevelt', evidence: 'record' },
      mother: 'anna-hall',
      partners: ['franklin-d-roosevelt'],
      tags: ['first-lady'],
      media: [{ title: 'Portrait', file: 'media/eleanor.jpg', kind: 'photo' }],
    });
    expect(person.media?.[0]?.kind).toBe('photo');
  });

  it('rejects a misspelled key', () => {
    expect(SourcePerson.safeParse({ name: 'X', mothr: 'y' }).success).toBe(false);
  });

  it('takes a brief name and refuses an empty one', () => {
    expect(SourcePerson.parse({ name: 'Anna Eleanor Roosevelt', short: 'Eleanor Roosevelt', brief: 'Eleanor' }).brief).toBe('Eleanor');
    expect(SourcePerson.safeParse({ name: 'X', brief: '' }).success).toBe(false);
  });

  it('rejects a bad date and a bad id', () => {
    expect(SourcePerson.safeParse({ name: 'X', born: 'spring 1886' }).success).toBe(false);
    expect(SourcePerson.safeParse({ name: 'X', father: 'Not An Id' }).success).toBe(false);
  });

  it('rejects a misspelled key inside a source or clipping', () => {
    expect(SourcePerson.safeParse({ name: 'X', sources: [{ title: 'T', link: 'https://example.org/' }] }).success).toBe(false);
    expect(SourcePerson.safeParse({ name: 'X', clippings: [{ source: 'S', quote: 'Q', paper: 'P' }] }).success).toBe(false);
  });

  it('rejects a link that is not http', () => {
    const result = SourcePerson.safeParse({ name: 'X', sources: [{ title: 'T', url: 'javascript:alert(1)' }] });
    expect(result.success).toBe(false);
  });
});

describe('source family', () => {
  it('holds back the living, and those nothing is said of, unless told otherwise', () => {
    const usual = { show: 'name-only', unmarked: 'living', presumed_dead_after: 110 };
    expect(SourceFamily.parse({ kinlight: 2, title: 'A Family Sky' }).living).toEqual(usual);
    expect(SourceFamily.parse({ kinlight: 2, title: 'T', living: { presumed_dead_after: 'never' } }).living).toEqual({ ...usual, presumed_dead_after: 'never' });
    for (const living of ['full', { show: 'brief' }, { presumed_dead_after: 0 }]) expect(SourceFamily.safeParse({ kinlight: 2, title: 'T', living }).success).toBe(false);
  });

  it('refuses an unknown format version', () => {
    for (const kinlight of [1, 3]) expect(SourceFamily.safeParse({ kinlight, title: 'T' }).success).toBe(false);
  });
});

describe('bundle', () => {
  it('accepts a minimal manifest', () => {
    const manifest = {
      kinlight: 'bundle',
      version: 3,
      generated: '2026-12-09T00:00:00Z',
      family: { title: 'T' },
      data: 'data.0123abcd.json',
      counts: { people: 0, media: 0 },
    };
    expect(BundleManifest.safeParse(manifest).success).toBe(true);
  });

  it('accepts its own version and nothing else', () => {
    const manifest = (version: unknown) => ({
      kinlight: 'bundle',
      version,
      generated: '2026-12-09T00:00:00Z',
      family: { title: 'T' },
      data: 'data.0123abcd.json',
      counts: { people: 0, media: 0 },
    });
    expect([0, 1, 2, 3, 4, '3'].map((v) => BundleManifest.safeParse(manifest(v)).success)).toEqual([false, false, false, true, false, false]);
  });

  it('names a person or place by an internal link address', () => {
    expect(internalLink('place', 'corran-farm')).toBe('place:corran-farm');
    expect(readInternalLink('person:ellen-marsh')).toEqual({ kind: 'person', id: 'ellen-marsh' });
    expect(readInternalLink('place:corran-farm')).toEqual({ kind: 'place', id: 'corran-farm' });
    for (const href of ['https://e.org/', 'person:', 'person:Ellen', 'tag:ww2', 'place:a/../b', 'PERSON:x', ' person:x']) {
      expect(readInternalLink(href), href).toBeNull();
    }
  });

  it('reads past keys it does not know, and drops them', () => {
    const manifest = BundleManifest.parse({
      kinlight: 'bundle',
      version: 3,
      generated: '2026-12-09T00:00:00Z',
      family: { title: 'T', added_later: true },
      data: 'data.0123abcd.json',
      counts: { people: 0, media: 0 },
      added_later: 1,
    });
    expect(manifest).not.toHaveProperty('added_later');
  });

  it('holds a year to 1 through 9999, and a place to the globe', () => {
    const data = (born: unknown, place: object = {}) => ({ people: [{ id: 'ann', name: 'Ann', light: 0, born }], ties: [], places: { town: { name: 'Town', ...place } }, tags: {} });
    for (const year of [1, 850, 9999]) expect(BundleData.safeParse(data({ year, to: { year } })).success, `${year}`).toBe(true);
    for (const year of [0, -1000000000000, 10000, 1884.5]) {
      expect(BundleData.safeParse(data({ year })).success, `${year}`).toBe(false);
      expect(BundleData.safeParse(data({ year: 1884, to: { year } })).success, `to ${year}`).toBe(false);
      expect(BundleDataReader.parse(data({ year })).people, `${year}`).toEqual([{ id: 'ann', name: 'Ann', light: 0 }]);
    }
    expect(BundleData.safeParse(data({ year: 1884 }, { lat: -90, lon: 180 })).success).toBe(true);
    for (const place of [{ lat: 91, lon: 0 }, { lat: 0, lon: 1e300 }]) expect(BundleData.safeParse(data({ year: 1884 }, place)).success, JSON.stringify(place)).toBe(false);
  });

  describe('a date', () => {
    const data = (date: unknown) => ({
      people: [{ id: 'ann', name: 'Ann', light: 0, born: date, raisedBy: [{ id: 'bob', from: date }] }],
      ties: [{ a: 'ann', b: 'bob', to: date }],
      places: {},
      tags: {},
    });
    const refused = {
      'a Feb. 29 that never was': { year: 1900, month: 2, day: 29 },
      'a day past the end of its month': { year: 1886, month: 4, day: 31 },
      'a day with no month': { year: 1886, day: 4 },
      'a range that ends before it starts': { year: 1870, to: { year: 1865 } },
      'a range with a qualifier': { year: 1865, qualifier: 'about', to: { year: 1870 } },
      'a range that ends on a day that never was': { year: 1865, to: { year: 1900, month: 2, day: 29 } },
      'a range that ends on a day with no month': { year: 1865, to: { year: 1870, day: 4 } },
    };

    it.each(Object.entries(refused))('is refused, and left out by a reader, when it is %s', (_, date) => {
      expect(BundleData.safeParse(data(date)).success).toBe(false);
      expect(BundleDataReader.parse(data(date))).toEqual({
        people: [{ id: 'ann', name: 'Ann', light: 0, raisedBy: [{ id: 'bob' }] }],
        ties: [{ a: 'ann', b: 'bob', ended: 'unknown' }],
        places: {},
        tags: {},
      });
    });

    it('that a tie ended on and a reader cannot read leaves the tie ended, how unknown unless it says', () => {
      const tie = (said: object) => BundleDataReader.parse({ people: [], ties: [{ a: 'ann', b: 'bob', ...said }], places: {}, tags: {} }).ties[0];
      const never = { year: 1950, month: 2, day: 30 };
      expect(tie({ to: never })).toEqual({ a: 'ann', b: 'bob', ended: 'unknown' });
      expect(tie({ to: never, ended: 'death' })).toEqual({ a: 'ann', b: 'bob', ended: 'death' });
      expect(tie({ from: never })).toEqual({ a: 'ann', b: 'bob' });
      expect(tie({ to: { year: 1950 } })).toEqual({ a: 'ann', b: 'bob', to: { year: 1950 } });
      expect(tie({ to: null })).toEqual({ a: 'ann', b: 'bob' });
    });

    it('is read as stated exactly when its qualifier is null, and as far as it goes when a part is', () => {
      const read = (date: object) => BundleDataReader.parse(data(date)).people[0]!.born;
      expect(read({ year: 1850, qualifier: null })).toEqual({ year: 1850 });
      expect(read({ year: 1850, month: 4, day: null, qualifier: null, to: null })).toEqual({ year: 1850, month: 4 });
      expect(read({ year: 1865, qualifier: null, to: { year: 1870, month: null, day: null } })).toEqual({ year: 1865, to: { year: 1870 } });
      expect(read({ year: null })).toBeUndefined();
    });

    it('is left out by a reader rather than shown in part', () => {
      for (const date of [{ year: 1884, month: 13 }, { year: 1884, to: { century: 19 } }]) expect(BundleDataReader.parse(data(date)).people[0]).not.toHaveProperty('born');
    });

    it('may be anything the source format can say', () => {
      for (const text of ['0001', '1886-04', '1700-02-29', '2000-02-29', 'about 1783', 'after 1912-08-05', '1865..1870', '1865-02..1865-02-01']) {
        const date = parseDate(text)!;
        expect(BundleData.parse(data(date)).people[0]!.born, text).toEqual(date);
        expect(BundleDataReader.parse(data(date)).people[0]!.born, text).toEqual(date);
      }
    });
  });

  it('keeps paths inside the bundle', () => {
    expect(BundlePath.safeParse('media/3fa9c1.webp').success).toBe(true);
    for (const path of ['/etc/passwd', '../secret', 'media/../../x', './x', 'media/./x', '.published.json', 'media/.hidden', 'https://evil.example/x', 'a b']) {
      expect(BundlePath.safeParse(path).success).toBe(false);
    }
  });
});

describe('reading a bundle from the future', () => {
  const line = { kind: 'minor', points: [[0.1, 52.1], [0.2, 52.1]] };

  it('takes null for an optional value as nothing said', () => {
    const tie = (said: object) => BundleDataReader.parse({ people: [], ties: [{ a: 'ann', b: 'bob', ...said }], places: {}, tags: {} }).ties[0];
    expect(tie({ kind: 'married', ended: null })).toEqual({ a: 'ann', b: 'bob', kind: 'married' });
    expect(tie({ kind: null, ended: null, from: null, to: null, note: null })).toEqual({ a: 'ann', b: 'bob' });
    expect(tie({ ended: null, to: { year: 1950 } })).toEqual({ a: 'ann', b: 'bob', to: { year: 1950 } });
    expect(tie({ ended: null, to: { year: 1950, month: 2, day: 30 } })).toEqual({ a: 'ann', b: 'bob', ended: 'unknown' });
    const { people } = BundleDataReader.parse({ people: [{ id: 'ann', name: 'Ann', light: null, sex: null, living: null, parents: null }, { id: 'bob', name: null, light: 0 }], ties: [], places: {}, tags: {} });
    expect(people).toEqual([{ id: 'ann', name: 'Ann', light: 0 }]);
  });

  it('leaves out what it cannot read, skips the entries it cannot, and keeps the rest', () => {
    const data = BundleDataReader.parse({
      people: [
        {
          id: 'ann',
          name: 'Ann',
          sex: 'unspecified',
          light: 9,
          born: { year: 1850, qualifier: 'reckoned', calendar: 'julian' },
          died: { century: 19 },
          parents: [{ id: 'bob', slot: 'progenitor', evidence: 'dna' }, { slot: 'mother' }],
          raisedBy: [{ id: 'cy', kind: 'godparent' }],
          media: [{ kind: 'hologram', title: 'Ann speaks' }, { kind: 'photo' }],
          story: ['One.', { heading: 'Two' }, 'Three.'],
          facts: [{ kind: 'census' }],
        },
        { id: 'bob' },
        'cy',
      ],
      ties: [{ a: 'ann', b: 'bob', kind: 'handfasted', ended: 'lapsed' }, { a: 'ann' }],
      places: { town: { name: 'Town', kind: 'hamlet', lat: 'north', backdrop: 'x.jpg', area: [{ rings: [[[1, 2]]] }] }, 'Not An Id': { name: 'X' }, farm: {} },
      tags: { ww1: { label: 'War', order: 'first' }, bad: 4 },
      events: [],
    });
    expect(data).toEqual({
      people: [
        {
          id: 'ann',
          name: 'Ann',
          light: 0,
          born: { year: 1850, qualifier: 'about' },
          parents: [{ id: 'bob' }],
          raisedBy: [{ id: 'cy' }],
          media: [{ title: 'Ann speaks' }],
          story: ['One.', 'Three.'],
        },
      ],
      ties: [{ a: 'ann', b: 'bob', ended: 'unknown' }],
      places: { town: { name: 'Town', area: [] } },
      tags: { ww1: { label: 'War' } },
    });
  });

  it('reads whatever a compiler of this version writes just as it was written', () => {
    const data = {
      people: [{ id: 'ann', name: 'Ann', light: 2, parents: [{ id: 'bob', slot: 'father' as const, evidence: 'inferred' as const }], places: [{ id: 'town', note: 'Born.' }] }],
      ties: [],
      places: { town: { name: 'Town', constellations: { marsh: { story: ['Hers.'] } }, area: [{ rings: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }] } },
      tags: {},
    };
    expect(BundleDataReader.parse(data)).toEqual(BundleData.parse(data));
  });

  it('still needs people, ties, places and tags, and a version it knows', () => {
    expect(BundleDataReader.safeParse({ people: [], ties: [], places: {} }).success).toBe(false);
    const manifest = { kinlight: 'bundle', version: 3, generated: '2026-12-09T00:00:00Z', family: { title: 'T', dateStyle: 'roman', constellations: [{ id: 'a' }] }, data: 'd.json', counts: { people: 0, media: 0 } };
    expect(BundleManifestReader.parse(manifest).family).toEqual({ title: 'T', constellations: [] });
    expect(BundleManifestReader.safeParse({ ...manifest, version: 4 }).success).toBe(false);
  });

  it('skips a line of a kind it does not know in a streets file', () => {
    expect(BundleStreetsReader.parse({ kinlight: 'streets', version: 1, credit: 'x', lines: [{ ...line, kind: 'tramway' }, line] }).lines).toEqual([line]);
  });
});

describe('light', () => {
  const nothing = { words: 0, sources: 0, clippings: 0, pictures: 0, tagline: false };

  it('is zero for a bare name', () => {
    expect(computeLight(nothing)).toBe(0);
  });

  it('rises with what has come down', () => {
    expect(computeLight({ ...nothing, tagline: true })).toBe(1);
    expect(computeLight({ ...nothing, words: 120, sources: 1 })).toBe(2);
    expect(computeLight({ ...nothing, words: 200, sources: 2, clippings: 1, tagline: true })).toBe(3);
    expect(computeLight({ words: 400, sources: 3, clippings: 2, pictures: 2, tagline: true })).toBe(4);
  });
});

describe('raised by', () => {
  it('takes an id, or an id with the kind of care and its years', () => {
    const person = SourcePerson.parse({
      name: 'X',
      raised_by: ['an-uncle', { id: 'a-neighbour', kind: 'foster', from: 1902, to: '1910-06', note: 'After the fire.' }],
    });
    expect(person.raised_by).toHaveLength(2);
  });

  it('leaves a kind that is not given unsaid', () => {
    const person = SourcePerson.parse({ name: 'X', raised_by: [{ id: 'an-uncle' }] });
    expect(person.raised_by).toEqual([{ id: 'an-uncle' }]);
  });

  it('rejects a kind it does not know', () => {
    expect(SourcePerson.safeParse({ name: 'X', raised_by: [{ id: 'an-uncle', kind: 'godparent' }] }).success).toBe(false);
  });
});

describe('a person\'s places', () => {
  const places = (list: unknown) => SourcePerson.safeParse({ name: 'X', places: list });

  it('takes ids and entries with a note, trimming the note', () => {
    const result = places(['oyster-bay', { id: 'youngs-cemetery', note: '  Buried here. ' }, { id: 'sagamore-hill' }]);
    expect(result.data?.places).toEqual(['oyster-bay', { id: 'youngs-cemetery', note: 'Buried here.' }, { id: 'sagamore-hill' }]);
  });

  it('takes a note of exactly 200 characters, counting characters rather than code units', () => {
    expect(places([{ id: 'a', note: 'x'.repeat(200) }]).success).toBe(true);
    expect(places([{ id: 'a', note: '🌹'.repeat(200) }]).success).toBe(true);
    expect(places([{ id: 'a', note: 'x'.repeat(201) }]).error?.issues[0]?.message).toMatch(/at most 200 characters, and this one has 201/);
  });

  it('refuses a note that is empty once trimmed, or spans lines', () => {
    expect(places([{ id: 'a', note: ' \t ' }]).error?.issues[0]?.message).toMatch(/empty/);
    expect(places([{ id: 'a', note: 'Buried\nhere.' }]).error?.issues[0]?.message).toMatch(/one line/);
    expect(places([{ id: 'a', note: 'Buried here.\r' }]).success).toBe(true);
  });

  it('refuses an entry that is neither an id nor a place with a note', () => {
    for (const entry of [3, ['a'], { note: 'x' }, { id: 'Oyster Bay' }, { id: 'a', notes: 'x' }, 'Oyster Bay', { id: 'a', note: 4 }]) {
      expect(places([entry]).success, JSON.stringify(entry)).toBe(false);
    }
  });
});

describe('constellations', () => {
  const two = {
    kinlight: 2,
    title: 'Two families',
    constellations: [
      { id: 'marsh', title: 'The Marshes', anchor: 'ellen-marsh' },
      { id: 'thorne', title: 'The Thornes', anchor: 'jack-thorne' },
    ],
  };

  it('accepts two trees in one sky', () => {
    expect(SourceFamily.safeParse(two).success).toBe(true);
  });

  it('refuses an id that begins with `x-`, as it does for people, places and tags', () => {
    expect(SourceFamily.safeParse({ ...two, constellations: [{ ...two.constellations[0], id: 'x-marsh' }, two.constellations[1]] }).success).toBe(false);
    for (const id of ['x-ray', 'x-']) expect(Id.safeParse(id).success, id).toBe(false);
    for (const id of ['x', 'xavier-hale', 'marsh-x-hale']) expect(Id.safeParse(id).success, id).toBe(true);
  });

  it('refuses a top-level anchor beside them, and a single constellation', () => {
    expect(SourceFamily.safeParse({ ...two, anchor: 'ellen-marsh' }).success).toBe(false);
    const one = { ...two, constellations: two.constellations.slice(0, 1) };
    expect(SourceFamily.safeParse(one).success).toBe(false);
  });

  it('requires each to name its anchor', () => {
    const bad = { ...two, constellations: [two.constellations[0], { id: 'thorne', title: 'The Thornes' }] };
    expect(SourceFamily.safeParse(bad).success).toBe(false);
  });

  const link = (id: string, neighbours: string[], constellation?: string) => ({ id, neighbours, constellation });
  const order = [
    { id: 'marsh', anchor: 'ellen' },
    { id: 'thorne', anchor: 'jack' },
  ];

  it('seats each person with the nearest anchor', () => {
    const people = [
      link('ellen', ['ellen-mother', 'jack']),
      link('ellen-mother', ['ellen']),
      link('jack', ['jack-father', 'ellen']),
      link('jack-father', ['jack', 'jack-grandmother']),
      link('jack-grandmother', ['jack-father']),
    ];
    const seats = assignConstellations(people, order);
    expect(seats.get('ellen-mother')).toBe('marsh');
    expect(seats.get('jack-father')).toBe('thorne');
    expect(seats.get('jack-grandmother')).toBe('thorne');
  });

  it('gives a tie, and anyone out of reach, to the earlier constellation', () => {
    const people = [
      link('ellen', ['jack', 'child']),
      link('jack', ['ellen', 'child']),
      link('child', ['ellen', 'jack']),
      link('stranger', []),
    ];
    const seats = assignConstellations(people, order);
    expect(seats.get('child')).toBe('marsh');
    expect(seats.get('stranger')).toBe('marsh');
  });

  it('lets a person name their own', () => {
    const people = [link('ellen', ['jack', 'child']), link('jack', ['ellen', 'child']), link('child', ['ellen', 'jack'], 'thorne')];
    expect(assignConstellations(people, order).get('child')).toBe('thorne');
  });
});

describe('areas', () => {
  const square = [
    [0.1, 52.1],
    [0.2, 52.1],
    [0.2, 52.2],
    [0.1, 52.1],
  ];
  const polygon = { type: 'Polygon', coordinates: [square] };
  const message = (value: unknown) => {
    const result = SourceArea.safeParse(value);
    return result.success ? null : result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  };

  it('accepts a polygon, a MultiPolygon, a feature of either and a collection of such features', () => {
    const feature = { type: 'Feature', properties: { name: 'North field', approximate: true }, geometry: { type: 'MultiPolygon', coordinates: [[square], [square]] } };
    for (const area of [polygon, feature.geometry, feature, { type: 'FeatureCollection', features: [feature, { type: 'Feature', properties: null, geometry: polygon }] }]) {
      expect(message(area)).toBeNull();
    }
  });

  it('ignores members it does not read, such as a bounding box or other properties', () => {
    expect(message({ type: 'Feature', bbox: [0, 0, 1, 1], properties: { name: 'Croft', fill: '#00ff00' }, geometry: polygon })).toBeNull();
  });

  it('accepts an altitude after longitude and latitude, and nothing more', () => {
    expect(message({ type: 'Polygon', coordinates: [square.map(([lon, lat]) => [lon, lat, 12])] })).toBeNull();
    expect(message({ type: 'Polygon', coordinates: [square.map(([lon, lat]) => [lon, lat, 12, 3])] })).toMatch(/at most an altitude/);
  });

  it('refuses an open ring, a ring of three positions and a position out of range', () => {
    expect(message({ type: 'Polygon', coordinates: [[...square.slice(0, 3), [0.1, 52.2]]] })).toMatch(/coordinates.0: a ring must end where it starts/);
    expect(message({ type: 'Polygon', coordinates: [[square[0], square[1], square[0]]] })).toMatch(/at least four positions/);
    expect(message({ type: 'Polygon', coordinates: [square.map(([lon]) => [lon, 95])] })).toMatch(/coordinates.0.0.1: a latitude is between -90 and 90/);
    expect(message({ type: 'Polygon', coordinates: [square.map(([, lat]) => [181, lat])] })).toMatch(/a longitude is between -180 and 180/);
  });

  it('refuses a polygon with no rings, empty collections and geometry that is not land', () => {
    expect(message({ type: 'Polygon', coordinates: [] })).toMatch(/needs at least its outline/);
    expect(message({ type: 'MultiPolygon', coordinates: [] })).toMatch(/at least one polygon/);
    expect(message({ type: 'FeatureCollection', features: [] })).toMatch(/at least one feature/);
    expect(message({ type: 'Point', coordinates: [0.1, 52.1] })).not.toBeNull();
    expect(message({ type: 'Feature', properties: {}, geometry: null })).not.toBeNull();
  });

  it('refuses a collection that mixes in a feature that is not land', () => {
    const point = { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [0.1, 52.1] } };
    expect(message({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: polygon }, point] })).toMatch(/^features.1.geometry.type/);
  });

  it('refuses a name or approximate of the wrong type', () => {
    expect(message({ type: 'Feature', properties: { approximate: 'yes' }, geometry: polygon })).toMatch(/properties.approximate/);
  });

  it('takes a short name for a place and refuses an empty one', () => {
    expect(SourcePlace.parse({ name: 'Wexley, Fenmoor', short: 'Wexley' }).short).toBe('Wexley');
    expect(SourcePlace.safeParse({ name: 'Wexley, Fenmoor', short: '' }).success).toBe(false);
  });

  it('gives a place a parent and an area file', () => {
    expect(SourcePlace.parse({ name: 'Corran Farm', within: 'wexley', area: 'areas/corran.geojson' })).toMatchObject({ within: 'wexley', area: 'areas/corran.geojson' });
    expect(SourcePlace.safeParse({ name: 'Corran Farm', within: 'Wexley' }).success).toBe(false);
  });

  it('takes a cemetery, a district and a place of worship, and refuses a kind it does not know', () => {
    for (const kind of ['cemetery', 'building', 'county', 'district', 'worship']) expect(SourcePlace.parse({ name: 'X', kind }).kind).toBe(kind);
    expect(SourcePlace.safeParse({ name: 'X', kind: 'graveyard' }).success).toBe(false);
  });

  it('publishes a piece as closed rings of two numbers', () => {
    expect(BundleAreaPiece.safeParse({ rings: [square], approximate: true }).success).toBe(true);
    expect(BundleAreaPiece.safeParse({ rings: [square.map(([lon, lat]) => [lon, lat, 1])] }).success).toBe(false);
    expect(BundleAreaPiece.safeParse({ rings: [square], approximate: false }).success).toBe(false);
  });
});

describe('streets', () => {
  const road = { type: 'Feature', properties: { kind: 'minor', name: 'Mill Lane' }, geometry: { type: 'LineString', coordinates: [[0.1, 52.1], [0.2, 52.1]] } };
  const file = (features: unknown[], extra: object = {}) => ({ type: 'FeatureCollection', credit: '© OpenStreetMap contributors', features, ...extra });
  const message = (value: unknown) => {
    const result = SourceStreets.safeParse(value);
    return result.success ? null : result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  };

  it('accepts lines and multi-lines of each kind, unnamed lines, an altitude, and members it does not read', () => {
    const river = { type: 'Feature', id: 7, properties: { kind: 'water', stroke: '#00f' }, geometry: { type: 'MultiLineString', coordinates: [[[0.1, 52.1, 3], [0.2, 52.2, 4]]] } };
    const track = { ...road, properties: { kind: 'track' } };
    const major = { ...road, properties: { kind: 'major', name: 'Fen Road' } };
    expect(message(file([road, river, track, major], { bbox: [0, 52, 1, 53] }))).toBeNull();
    expect(message(file([]))).toBeNull();
  });

  it('needs a credit that says something', () => {
    expect(message({ type: 'FeatureCollection', features: [road] })).toMatch(/^credit: a streets file needs a `credit`/);
    expect(message(file([road], { credit: '  ' }))).toMatch(/^credit: a streets file needs a `credit`/);
  });

  it('refuses a kind it does not know, a missing kind, and a line of one position', () => {
    expect(message(file([{ ...road, properties: { kind: 'footpath' } }]))).toMatch(/^features.0.properties.kind/);
    expect(message(file([{ ...road, properties: null }]))).toMatch(/^features.0.properties/);
    expect(message(file([{ ...road, geometry: { type: 'LineString', coordinates: [[0.1, 52.1]] } }]))).toMatch(/at least two positions/);
  });

  it('refuses geometry that is not a line, a bare geometry, and positions out of range', () => {
    expect(message(file([{ ...road, geometry: { type: 'Point', coordinates: [0.1, 52.1] } }]))).toMatch(/LineString or a MultiLineString/);
    expect(message(road.geometry)).toMatch(/GeoJSON FeatureCollection/);
    expect(message(file([{ ...road, geometry: { type: 'LineString', coordinates: [[0.1, 91], [0.2, 52]] } }]))).toMatch(/a latitude is between -90 and 90/);
  });

  it('publishes lines of at least two plain positions', () => {
    const line = { kind: 'water', points: [[0.1, 52.1], [0.2, 52.1]] };
    expect(BundleStreets.safeParse({ kinlight: 'streets', version: 1, credit: 'x', lines: [line] }).success).toBe(true);
    expect(BundleStreets.safeParse({ kinlight: 'streets', version: 1, credit: 'x', lines: [{ ...line, points: [[0.1, 52.1]] }] }).success).toBe(false);
    expect(BundleStreets.safeParse({ kinlight: 'streets', version: 1, credit: 'x', lines: [{ ...line, points: [[0.1, 52.1, 3], [0.2, 52.1]] }] }).success).toBe(false);
    expect(BundleStreets.safeParse({ kinlight: 'streets', version: 2, credit: 'x', lines: [] }).success).toBe(false);
  });
});

describe('old maps', () => {
  const point = (x: number, y: number) => ({ x, y, lat: 52, lon: 0 });
  const map = { file: 'maps/plan.jpg', title: 'Plan of the Town', year: 1902, credit: 'County archive', points: [point(0, 0), point(10, 0), point(0, 10)] };

  it('are fitted by three or more points in the source', () => {
    expect(SourcePlace.safeParse({ name: 'Town', maps: [map] }).success).toBe(true);
    expect(SourcePlace.safeParse({ name: 'Town', maps: [{ ...map, points: map.points.slice(0, 2) }] }).success).toBe(false);
    expect(SourcePlace.safeParse({ name: 'Town', maps: [{ ...map, year: 1902.5 }] }).success).toBe(false);
    expect(SourcePlace.safeParse({ name: 'Town', maps: [{ ...map, points: [...map.points, { ...point(1, 1), lat: 91 }] }] }).success).toBe(false);
  });

  const data = (oldMap: unknown) => ({ people: [], ties: [], tags: {}, places: { town: { name: 'Town', kind: 'town', maps: [oldMap] } } });
  const good = { src: 'media/3fa9c1d2e4b7.webp', w: 3200, h: 2400, title: 'Plan', credit: 'County archive', fit: [2, 0.1, -0.1, 2, 44000, -6800000] };

  it('in a bundle carry a picture in the bundle, its size and six finite numbers', () => {
    expect(BundleData.safeParse(data(good)).success).toBe(true);
    const refused = {
      'a path that is a URL': { ...good, src: 'https://example.org/plan.webp' },
      'a path that leaves the bundle': { ...good, src: '../plan.webp' },
      'an absurd width': { ...good, w: 1_000_000 },
      'a fractional height': { ...good, h: 2.5 },
      'an infinite term': JSON.parse(JSON.stringify(good).replace('44000', '1e400')),
      'a term that is not a number': { ...good, fit: [2, 0.1, -0.1, 2, Number.NaN, 0] },
      'five terms': { ...good, fit: [2, 0, 0, 2, 0] },
    };
    for (const [what, value] of Object.entries(refused)) expect(BundleData.safeParse(data(value)).success, what).toBe(false);
  });
});

describe('the world projection', () => {
  it('is Web Mercator in meters with north up', () => {
    expect(projectX(180)).toBeCloseTo(20_037_508.34, 2);
    expect(projectY(0)).toBe(-0);
    expect(projectY(60)).toBeLessThan(0);
    expect(unprojectY(projectY(41.7845))).toBeCloseTo(41.7845, 10);
  });
});

describe('the generated JSON Schemas', () => {
  const read = (name: string) => jsonSchema(name) as { properties: Record<string, Record<string, unknown>> };

  it('bound a date written as a number to the years a date can name', () => {
    expect(read('source-person').properties.born!.anyOf).toContainEqual(expect.objectContaining({ type: 'integer', minimum: 1000, maximum: 9999 }));
  });

  it('ask for the month of a bundle date’s day, and allow a range no qualifier', () => {
    const { properties } = (read('bundle-data').properties.people as { items: { properties: Record<string, { properties: Record<string, unknown> }> } }).items;
    const needsMonth = { dependentRequired: { day: ['month'] } };
    expect(properties.born).toMatchObject({ ...needsMonth, not: { required: ['to', 'qualifier'] } });
    expect(properties.born!.properties.to).toMatchObject(needsMonth);
  });

  it('ask for at least two constellations', () => {
    expect(read('source-family').properties.constellations).toMatchObject({ type: 'array', minItems: 2 });
  });

  it('bound a place note as the compiler does', () => {
    const pattern = new RegExp(PLACE_NOTE_PATTERN, 'u');
    const longest = 'ä'.repeat(PLACE_NOTE_MAX);
    for (const note of ['x', 'Born here.', ` ${longest} `, longest, `${longest}x`, '', '  ', 'two\nlines', '🏠'.repeat(PLACE_NOTE_MAX), '🏠'.repeat(PLACE_NOTE_MAX + 1)]) {
      expect(pattern.test(note), note).toBe(PlaceNote.safeParse(note).success);
    }
  });
});

describe('an address for a person to open', () => {
  it.each([
    ['https://example.org', 'https://example.org/'],
    ['http://example.org:8080/a_(b)?c=d#e', 'http://example.org:8080/a_(b)?c=d#e'],
    ['https://münchen.example/ä', 'https://xn--mnchen-3ya.example/%C3%A4'],
  ])('%s is opened as %s', (written, opened) => {
    expect(WebUrl.safeParse(written).success).toBe(true);
    expect(safeHref(written)).toBe(opened);
  });

  it.each(['https://[bad', 'http://a:99999', 'https://example.org/"x', 'https://example.org/<b>', 'https://', 'https://exa mple.org', 'javascript:alert(1)', 'ftp://example.org'])('%s is refused', (written) => {
    expect(WebUrl.safeParse(written).success).toBe(false);
    expect(safeHref(written)).toBeNull();
  });
});

describe('a site’s address', () => {
  it.each([
    ['https://sky.example.org', 'https://sky.example.org'],
    ['HTTPS://Sky.Example.org:8443/Our-Sky/', 'https://sky.example.org:8443/Our-Sky/'],
    ['http://[::1]:4747', 'http://[::1]:4747'],
    ['https://m\u00fcnchen.example/f\u00e4mily', 'https://xn--mnchen-3ya.example/f%C3%A4mily'],
  ])('%s is read as %s', (written, address) => {
    expect(readSiteAddress(written)).toEqual({ ok: true, address });
    expect(readSiteAddress(address)).toEqual({ ok: true, address });
  });

  it.each([
    ['sky.example.org', 'scheme'],
    ['ftp://sky.example.org', 'scheme'],
    ['javascript:alert(1)', 'scheme'],
    ['https://', 'scheme'],
    ['https://sky.example.org/?c=marsh', 'query'],
    ['https://sky.example.org/#top', 'query'],
    ['https://ann:secret@sky.example.org', 'login'],
  ])('%s is refused for its %s', (written, why) => expect(readSiteAddress(written)).toEqual({ ok: false, why }));
});
