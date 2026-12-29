import { BundleDataReader, type BundleData, type BundlePerson } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { dateValue, eraOf, formatDate, lifespan } from '../src/core/dates.js';
import { Family } from '../src/core/family.js';
import { buildFilters } from '../src/core/filters.js';
import { lineages } from '../src/core/lineage.js';
import { bridges } from '../src/core/constellations.js';
import { fold, joinedTo, Search, scope } from '../src/core/search.js';
import { GROUND_WORDS, lightWords, VIEW_AS_WORDS } from '../src/core/words.js';
import { build, tiny } from './tiny.js';

describe('the filters of a family that names a group as the viewer names its own', () => {
  const labels = (group: string) => {
    const data = village();
    data.tags = { weaver: { label: 'Weavers', group }, sea: { label: 'At sea' } };
    return buildFilters(new Family(data), { family: { title: 'T' } }).map((g) => [g.label, g.filters.map((f) => f.label)]);
  };

  it('puts tags with no group in the family’s own "Threads"', () => {
    const tags = labels('Threads').filter(([label]) => label === 'Threads');
    expect(tags).toEqual([['Threads', ['At sea', 'Weavers']]]);
  });

  it('keeps the family’s "Places" apart from the places', () => {
    expect(labels('Places').map(([label]) => label)).toEqual(['Places', 'Threads', 'Places', 'Family lines', 'Now']);
  });
});

function village(): BundleData {
  const data = build({
    'ana-sorel': ['f'],
    'bea-sorel': ['f'],
    'ciro-maren': ['m', undefined, 'ana-sorel'],
    'unnamed-one': [''],
    'dag-oberg': ['m'],
  });
  const [ana, bea, ciro, gap, dag] = data.people as [BundlePerson, BundlePerson, BundlePerson, BundlePerson, BundlePerson];
  ana.name = 'Ána Sörel';
  ana.short = 'Ana';
  ana.light = 4;
  ana.place = 'mill';
  ana.tags = ['weaver', 'sea'];
  ana.line = 'Sorel';
  bea.name = 'Beatrix Sorel';
  bea.aka = [{ name: 'Bea the elder' }];
  bea.line = 'Sorel';
  bea.place = 'quay';
  ciro.name = 'Ciro Maren';
  ciro.tags = ['sea'];
  ciro.place = 'farm';
  gap.name = 'Not yet named';
  gap.placeholder = true;
  dag.name = 'Dag O’Berg';
  dag.living = true;
  data.places = {
    mill: { name: 'Millbrook', region: 'Uplands', kind: 'town' },
    quay: { name: 'Saltquay', region: 'Coast', kind: 'port' },
    farm: { name: 'Hollin Farm', kind: 'farm' },
  };
  data.tags = {
    weaver: { label: 'Weavers', group: 'Lives', order: 2 },
    sea: { label: 'At sea', group: 'Lives', order: 1 },
  };
  return data;
}

describe('search', () => {
  const family = new Family(village());
  const search = new Search(family);

  it('ignores accents, case and apostrophes', () => {
    expect(fold('Ána  Sörel')).toBe('ana sorel');
    expect(fold('Łódź Þórður Œuvre Đorđe Işık')).toBe('lodz thordur oeuvre dorde isik');
    expect(search.find('ana sorel')[0]).toBe('ana-sorel');
    expect(search.find('ÓBERG')[0]).toBe('dag-oberg');
  });

  it('finds by short name, other names, place, tag and line', () => {
    expect(search.find('elder')).toEqual(['bea-sorel']);
    expect(search.find('millbrook')).toEqual(['ana-sorel']);
    expect(search.find('coast')).toEqual(['bea-sorel']);
    expect(search.find('at sea')).toEqual(expect.arrayContaining(['ana-sorel', 'ciro-maren']));
  });

  it('ranks names above places and needs every word', () => {
    expect(search.find('sorel')).toEqual(['ana-sorel', 'bea-sorel']);
    expect(search.find('sorel quay')).toEqual(['bea-sorel']);
    expect(search.find('sorel zzz')).toEqual([]);
    expect(search.find('  ')).toEqual([]);
  });

  it('puts placeholders last', () => {
    family.get('unnamed-one')!.name = 'Not yet named Sorel';
    const again = new Search(family);
    expect(again.find('sorel').at(-1)).toBe('unnamed-one');
  });
});

describe('search across constellations', () => {
  // Three constellations: the Hale sky, the Vane sky joined to it by a marriage, and the
  // Moss sky joined to the Vane sky only.
  const data = build(
    {
      'hal-hale': ['m'],
      'ida-hale': ['f', 'hal-hale'],
      'una-vane': ['f'],
      'vic-vane': ['m', undefined, 'una-vane'],
      'wes-vane': ['m', undefined, 'una-vane'],
      'mae-moss': ['f', 'wes-vane'],
      'ned-moss': ['m'],
    },
    [['ida-hale', 'vic-vane', 'married']],
  );
  for (const p of data.people) p.constellation = p.id.split('-')[1];
  for (const p of data.people) p.name = `${p.id.split('-')[0]} Rowan`;
  const family = new Family(data);
  const order = ['hale', 'vane', 'moss'];
  const systemOf = (id: string) => order.indexOf(family.get(id)!.constellation!);
  const links = bridges(family, systemOf);
  const search = new Search(family);
  const ranked = search.find('rowan', Infinity);

  it('joins a constellation to the far ends of its crossing links and nobody else', () => {
    expect([...joinedTo(0, links, systemOf)]).toEqual(['vic-vane']);
    expect([...joinedTo(1, links, systemOf)].sort()).toEqual(['ida-hale', 'mae-moss']);
    expect([...joinedTo(2, links, systemOf)]).toEqual(['wes-vane']);
  });

  it('lists the visited constellation and those joined to it, and counts the rest per constellation', () => {
    const { hits, held } = scope(ranked, 0, systemOf, joinedTo(0, links, systemOf));
    expect(hits.sort()).toEqual(['hal-hale', 'ida-hale', 'vic-vane']);
    expect(held.map((h) => [h.system, h.ids.sort()])).toEqual([
      [1, ['una-vane', 'wes-vane']],
      [2, ['mae-moss', 'ned-moss']],
    ]);
  });

  it('holds nothing back when every match is listed', () => {
    expect(scope(search.find('hal'), 0, systemOf, joinedTo(0, links, systemOf)).held).toEqual([]);
  });

  it('keeps the rank order and the limit for the listed matches', () => {
    const { hits } = scope(ranked, 1, systemOf, new Set(), 2);
    expect(hits).toEqual(ranked.filter((id) => ['una-vane', 'vic-vane', 'wes-vane'].includes(id)).slice(0, 2));
  });

  it('always lists a joined match, its own people giving way, still in rank order', () => {
    const { hits } = scope(ranked, 1, systemOf, joinedTo(1, links, systemOf), 3);
    const own = ranked.filter((id) => ['una-vane', 'vic-vane', 'wes-vane'].includes(id));
    expect(hits).toEqual(ranked.filter((id) => ['ida-hale', 'mae-moss', own[0]].includes(id)));
  });

  it('holds a joined match past the limit with its constellation, so it is still counted', () => {
    const { hits, held } = scope(ranked, 1, systemOf, joinedTo(1, links, systemOf), 1);
    const across = ranked.filter((id) => ['ida-hale', 'mae-moss'].includes(id));
    expect(hits).toEqual([across[0]]);
    expect(held.flatMap((h) => h.ids)).toContain(across[1]);
  });

  it('lists everyone in a family with one constellation, as the whole-sky search does', () => {
    const one = new Family(village());
    const all = new Search(one).find('sorel');
    expect(scope(all, 0, () => 0, new Set())).toEqual({ hits: all, held: [] });
  });
});

describe('filters', () => {
  const family = new Family(village());
  const groups = buildFilters(family, { family: { title: 'x', regions: ['Coast', 'Uplands'] } });

  it('groups tags by group in tag order, places by region, then lines and the living', () => {
    expect(groups.map((g) => g.label)).toEqual(['Lives', 'Places', 'Family lines', 'Now']);
    expect(groups[0]!.filters.map((f) => f.label)).toEqual(['At sea', 'Weavers']);
    expect(groups[1]!.filters.map((f) => f.label)).toEqual(['Coast', 'Uplands', 'Hollin Farm']);
    expect([...groups[0]!.filters[0]!.ids]).toEqual(['ana-sorel', 'ciro-maren']);
    expect([...groups[2]!.filters[0]!.ids]).toEqual(['ana-sorel', 'bea-sorel']);
    expect([...groups[3]!.filters[0]!.ids]).toEqual(['dag-oberg']);
  });

  it('treats a tag group named Other like any other, with the living in a group of their own', () => {
    const data = village();
    for (const tag of Object.values(data.tags ?? {})) tag.group = 'Other';
    expect(buildFilters(new Family(data), { family: { title: 'x' } }).map((g) => g.label)).toEqual(['Other', 'Places', 'Family lines', 'Now']);
  });

  it('labels a tag missing from the tag list with its id, under Threads', () => {
    const data = village();
    data.people[1]!.tags = ['orphan-tag'];
    const labels = buildFilters(new Family(data), { family: { title: 'x' } });
    expect(labels.at(-4)).toEqual({ label: 'Threads', filters: [{ key: 'tag:orphan-tag', label: 'orphan-tag', ids: new Set(['bea-sorel']) }] });
  });
});

describe('dates', () => {
  it('says how sure a date is', () => {
    expect(formatDate({ year: 1783, qualifier: 'about' })).toBe('about 1783');
    expect(formatDate({ year: 1880, qualifier: 'before' })).toBe('before 1880');
    expect(formatDate({ year: 1884, month: 10, day: 11 })).toBe('1884');
    expect(formatDate({ year: 1884, month: 10, day: 11 }, 'ap')).toBe('Oct. 11, 1884');
    expect(formatDate({ year: 1936, month: 3, day: 13 }, 'ap')).toBe('March 13, 1936');
    expect(formatDate({ year: 1912, month: 3, qualifier: 'after' }, 'ap')).toBe('after March 1912');
  });

  it('writes a full date in the style the family chose', () => {
    const born = { year: 1884, month: 10, day: 11 };
    expect(formatDate(born, 'day-month-year')).toBe('11 October 1884');
    expect(formatDate(born, 'month-day-year')).toBe('October 11, 1884');
    expect(formatDate({ year: 1884, month: 10 }, 'day-month-year')).toBe('October 1884');
    expect(formatDate({ year: 1912, month: 3, qualifier: 'after' }, 'day-month-year')).toBe('after March 1912');
  });

  it('writes a range as the span it covers, and sorts it by its middle', () => {
    const range = { year: 1865, to: { year: 1870, month: 3 } };
    expect(formatDate(range)).toBe('between 1865 and 1870');
    expect(formatDate(range, 'month-day-year')).toBe('between 1865 and March 1870');
    expect(formatDate({ year: 1865, month: 1, to: { year: 1865, month: 3 } })).toBe('1865');
    expect(dateValue(range)).toBeGreaterThan(dateValue({ year: 1867 }));
    expect(dateValue(range)).toBeLessThan(dateValue({ year: 1869 }));
  });

  it('abbreviates a month in AP style only when a day follows it', () => {
    const days = Array.from({ length: 12 }, (_, i) => formatDate({ year: 1900, month: i + 1, day: 2 }, 'ap'));
    expect(days).toEqual([
      'Jan. 2, 1900',
      'Feb. 2, 1900',
      'March 2, 1900',
      'April 2, 1900',
      'May 2, 1900',
      'June 2, 1900',
      'July 2, 1900',
      'Aug. 2, 1900',
      'Sept. 2, 1900',
      'Oct. 2, 1900',
      'Nov. 2, 1900',
      'Dec. 2, 1900',
    ]);
    expect(formatDate({ year: 1900, month: 9 }, 'ap')).toBe('September 1900');
    expect(lifespan({ born: { year: 1884, month: 10, day: 11 }, died: { year: 1962, month: 11, day: 7 } }, 'ap')).toBe('Oct. 11, 1884 – Nov. 7, 1962');
  });

  it('writes a lifespan from whatever is known', () => {
    expect(lifespan({ born: { year: 1884 }, died: { year: 1962 } })).toBe('1884 – 1962');
    expect(lifespan({ born: { year: 1783, qualifier: 'about' } })).toBe('born about 1783');
    expect(lifespan({ died: { year: 1880, qualifier: 'before' } })).toBe('died before 1880');
    expect(lifespan({})).toBe('');
  });

  it('sets a life in the caption about 28 years after birth, never after death, and the living in no year', () => {
    expect(eraOf({ born: { year: 1884 }, died: { year: 1962 } })).toBe('about 1912');
    expect(eraOf({ born: { year: 1900 }, died: { year: 1918 } })).toBe('about 1918');
    expect(eraOf({ died: { year: 1880, qualifier: 'before' } })).toBe('about 1870');
    expect(eraOf({})).toBe('');
    expect(eraOf({ born: { year: 1950 }, living: true })).toBe('');
  });

  it('orders partial dates sensibly', () => {
    expect(dateValue({ year: 1900 })).toBeGreaterThan(dateValue({ year: 1900, month: 1 }));
    expect(dateValue({ year: 1900, month: 2, day: 1 })).toBeGreaterThan(dateValue({ year: 1900, month: 1, day: 31 }));
  });
});

describe('family index', () => {
  const family = new Family(tiny());

  it('finds parents, children, partners and siblings', () => {
    expect(family.parents('me')).toEqual(['dad', 'mum']);
    expect(family.children('dad')).toEqual(['halfbro', 'me', 'sib-x', 'sister']);
    expect(family.partners('dad').map((m) => [m.id, m.kind, m.past])).toEqual([
      ['dads-ex', 'married', true],
      ['mum', 'married', false],
    ]);
    expect(family.siblings('me')).toEqual([
      { id: 'halfbro', half: true },
      { id: 'sib-x', half: false },
      { id: 'sister', half: false },
    ]);
    family.get('sister')!.order = 1;
    family.get('me')!.born = { year: 1990 };
    expect(new Family(family.data).children('dad')).toEqual(['sister', 'me', 'halfbro', 'sib-x']);
  });

  it('shows a tie as over when the date it ended on cannot be read', () => {
    const past = (tie: object) =>
      new Family(
        BundleDataReader.parse({
          people: ['ann', 'bob'].map((id) => ({ id, name: id, light: 0 })),
          ties: [{ a: 'ann', b: 'bob', kind: 'married', ...tie }],
          places: {},
          tags: {},
        }),
      ).partner('ann', 'bob')!.past;
    const never = { year: 1950, month: 2, day: 30 };
    expect(past({ to: never })).toBe(true);
    expect(past({ to: never, ended: 'death' })).toBe(false);
    expect(past({ from: never })).toBe(false);
  });

  it('drops references to people not in the bundle', () => {
    const data = build({ a: ['f', 'ghost', 'b'], b: ['f'] }, [['a', 'nobody', 'married']]);
    const f = new Family(data);
    expect(f.parents('a')).toEqual(['b']);
    expect(f.partners('a')).toEqual([]);
  });

  it('finds carers and the people they raised, from both sides', () => {
    const data = build({ kit: ['f'], ned: ['m'], ada: ['f'], tom: ['m'] });
    const [kit, ned] = data.people as [BundlePerson, BundlePerson];
    kit.raisedBy = [{ id: 'ada', kind: 'foster', from: { year: 1902 }, to: { year: 1910 }, note: 'After the fire.' }, { id: 'tom', kind: 'guardian' }];
    ned.raisedBy = [{ id: 'ada', kind: 'foster' }];
    const f = new Family(data);
    expect(f.carers('kit')).toEqual([
      { id: 'ada', kind: 'foster', from: { year: 1902 }, to: { year: 1910 }, note: 'After the fire.' },
      { id: 'tom', kind: 'guardian' },
    ]);
    expect(f.raised('ada').map((c) => c.id)).toEqual(['kit', 'ned']);
    expect(f.raised('tom')).toEqual([{ id: 'kit', kind: 'guardian' }]);
    expect(f.neighbours('kit')).toEqual(['ada', 'tom']);
    expect(f.neighbours('ada')).toEqual(['kit', 'ned']);
  });

  it('drops a carer who is missing, the person themself, or listed twice', () => {
    const data = build({ kit: ['f'], ada: ['f'] });
    data.people[0]!.raisedBy = [
      { id: 'ghost', kind: 'guardian' },
      { id: 'kit', kind: 'guardian' },
      { id: 'ada', kind: 'step' },
      { id: 'ada', kind: 'foster' },
    ];
    const f = new Family(data);
    expect(f.carers('kit')).toEqual([{ id: 'ada', kind: 'step' }]);
    expect(f.raised('kit')).toEqual([]);
  });
});

describe('lineages', () => {
  it('starts a line at each great-grandparent and spreads it to relatives', () => {
    const family = new Family(tiny());
    const lines = lineages(family, 'me');
    expect(lines.get('me')).toBe(-1);
    expect(lines.get('dad')).toBe(-1);
    expect(lines.get('ggpa')).toBe(lines.get('g6ma'));
    expect(lines.get('ggpa')).not.toBe(lines.get('ggma'));
    expect(lines.get('great-uncle')).toBe(lines.get('ggpa'));
    expect(lines.get('great-uncles-wife')).toBe(lines.get('ggpa'));
  });
});

describe('light in words', () => {
  it('describes the record, from a name to a whole life', () => {
    expect(lightWords(0)).toMatch(/name/);
    expect(lightWords(4)).toMatch(/detail/);
    expect(lightWords(9)).toBe(lightWords(4));
  });
});

describe('headings', () => {
  it('are in sentence case in the View as list and over the places with no spot on the map', () => {
    for (const heading of [VIEW_AS_WORDS.label, VIEW_AS_WORDS.living, VIEW_AS_WORDS.others, VIEW_AS_WORDS.everyone, GROUND_WORDS.byNameHeading])
      expect(heading).toMatch(/^[A-Z][^A-Z]*$/);
  });
});
