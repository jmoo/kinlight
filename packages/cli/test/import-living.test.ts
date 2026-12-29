import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BundleData, BundlePerson } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { HEAD_551, HEAD_7, NO_DEATHS, ged, picker, published, runExport, runImport } from './gedcom.js';
import { family, person } from './helpers.js';

/** The sky and the report that come of importing these records and building the folder as it stands. */
async function skyOf(records: string, head = HEAD_551): Promise<{ data: BundleData; who: Record<string, BundlePerson>; report: string }> {
  const { code, out, dir } = await runImport(ged(records, head));
  expect(code, out.text()).toBe(0);
  const data = await published(dir);
  return { data, who: Object.fromEntries(data.people.map((one) => [one.id, one])), report: await readFile(join(dir, 'research', 'import-report.md'), 'utf8') };
}

const couple = (thomas: string, ellen: string, events: string, more = '') => `0 @I1@ INDI
1 NAME Thomas /Marsh/
${thomas}0 @I2@ INDI
1 NAME Ellen /Ashdown/
${ellen}${more}0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
${events}`;

describe('the published sky of an imported family', () => {
  const EVENTS = `1 CHIL @I3@
2 SOUR @S1@
3 PAGE Clara Marsh, born 3 May 1988
1 SOUR @S1@
2 PAGE Ellen Ashdown, widow
1 MARR
2 DATE 4 JUN 1985
2 PLAC Wexley
2 SOUR @S1@
3 PAGE Ellen Ashdown, born 2 Feb 1961
1 DIV
2 DATE 1990
2 PLAC Corran
0 @S1@ SOUR
1 TITL Register
`;
  const CLARA = '0 @I3@ INDI\n1 NAME Clara /Marsh/\n1 BIRT\n2 DATE 3 MAY 1988\n';

  it('has nothing of a marriage, a divorce, the living partner or the child in what it shows of the partner who died', async () => {
    const { data, who, report } = await skyOf(couple('1 DEAT\n2 DATE 1995\n', '', EVENTS, CLARA));
    expect(who['thomas-marsh']).toEqual({ id: 'thomas-marsh', name: 'Thomas Marsh', line: 'Marsh', died: { year: 1995 }, light: 0 });
    expect(JSON.stringify(data)).not.toMatch(/1985|1988|1990|1961|Wexley|Corran|Register|widow/);
    for (const said of ['Facts about people who may be living', 'DATE 4 JUN 1985; PLAC Wexley', 'DATE 1990; PLAC Corran', 'Ellen Ashdown, born 2 Feb 1961', 'Ellen Ashdown, widow']) expect(report).toContain(said);
    expect(report).toContain('`FAM.CHIL.SOUR`: 1');
  });

  it('has the places and sources of a marriage for both partners when the file says both have died, and never those of a child’s link', async () => {
    const { who } = await skyOf(couple('1 DEAT\n2 DATE 1995\n', '1 DEAT Y\n', EVENTS, CLARA));
    for (const id of ['thomas-marsh', 'ellen-ashdown']) {
      expect(who[id]!.places).toEqual([{ id: 'wexley', note: 'Marriage, 4 June 1985' }, { id: 'corran', note: 'Divorce, 1990' }]);
      expect(who[id]!.sources?.map(({ note }) => note)).toEqual(['Ellen Ashdown, widow', 'Ellen Ashdown, born 2 Feb 1961']);
    }
  });

  it('has nothing of a marriage in what it shows of one partner when the file marks the other as private', async () => {
    const { data } = await skyOf(couple('1 DEAT Y\n', '1 RESN confidential\n1 DEAT Y\n', EVENTS, CLARA));
    expect(JSON.stringify(data)).not.toMatch(/1985|1990|1961|Wexley|Corran|Register/);
  });

  it('shows only the name of someone whose death the file denies or does not prove', async () => {
    const deaths = [...NO_DEATHS, 'DATE Living', 'DATE (still living)', 'DATE Not dead', 'DATE Private', 'PLAC Living', 'PLAC ?', 'CAUS unknown', 'AGE n/a', 'TYPE living'];
    const id = (i: number) => `ellen-${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))}-marsh`;
    const { who, report } = await skyOf(deaths.map((death, i) => `0 @I${i}@ INDI\n1 NAME ${id(i).replaceAll('-', ' ')}\n1 BIRT\n2 DATE 2 FEB 1961\n2 PLAC Corran\n1 DEAT\n2 ${death}\n1 NOTE Kept bees.`).join('\n'));
    const listed = report.split('## People with no death in the file')[1]!.split('##')[0]!.split('\n');
    deaths.forEach((death, i) => {
      expect(who[id(i)], death).toEqual({ id: id(i), name: id(i).replaceAll('-', ' '), light: 0 });
      expect(listed.find((text) => text.includes(`\`${id(i)}\``)), death).toContain('whose death the file has as “DEAT');
    });
  });

  it('shows only the name of someone the file marks as private, dead or not, and all of someone it marks as locked', async () => {
    const marked = (word: string) => skyOf(`0 @I1@ INDI\n1 NAME Ellen /Marsh/\n1 RESN ${word}\n1 BIRT\n2 DATE 1850\n1 DEAT Y\n1 NOTE Kept bees.`);
    for (const word of ['confidential', 'PRIVACY', 'LOCKED, CONFIDENTIAL']) {
      const { who, report } = await marked(word);
      expect(who['ellen-marsh'], word).toEqual({ id: 'ellen-marsh', name: 'Ellen Marsh', line: 'Marsh', light: 0 });
      expect(report, word).toContain('publish: name-only');
    }
    expect((await marked('locked')).who['ellen-marsh']).toMatchObject({ born: { year: 1850 }, story: expect.anything() as unknown });
  });

  it('holds back, after an export with the living and an import, everyone the first folder held back', async () => {
    const first = await family({ 'people/ellen-marsh.md': person('name: Ellen Marsh\nborn: 1850\ndied: 1910\npublish: name-only', 'Kept bees.'), 'people/ruth-carver.md': person('name: Ruth Carver\nborn: 1870\nliving: true') });
    const { text } = await runExport(first, ['--with-living']);
    const { dir } = await runImport(text);
    expect((await published(dir)).people).toEqual([{ id: 'ellen-marsh', name: 'Ellen Marsh', light: 0 }, { id: 'ruth-carver', name: 'Ruth Carver', light: 0 }]);
  });
});

describe('the ties a sky shows of a couple whose file tells of', () => {
  const DEAD = '1 DEAT Y\n';
  const tiesOf = async (events: string, death = '') => (await skyOf(couple(death, death, events))).data.ties.map(({ a: _a, b: _b, ...tie }) => tie);
  const date = (year: number, month?: number, day?: number) => ({ year, ...(month && { month }), ...(day && { day }) });
  const cases: [string, string, { living: object[]; dead: object[] }][] = [
    ['an engagement, a marriage and a divorce', '1 ENGA\n2 DATE 1989\n1 MARR\n2 DATE 1990\n1 DIV\n2 DATE 1999', { living: [], dead: [{ kind: 'engaged', from: date(1989), to: date(1990) }, { kind: 'married', ended: 'divorce', from: date(1990), to: date(1999) }] }],
    ['a civil and a church wedding, then a divorce', '1 MARR\n2 TYPE civil\n2 DATE 1 JUN 1990\n1 MARR\n2 TYPE religious\n2 DATE 3 JUN 1990\n1 DIV\n2 DATE 1999', { living: [], dead: [{ kind: 'married', ended: 'divorce', from: date(1990, 6, 1), to: date(1999), note: 'Also recorded as married 3 June 1990 (religious).' }] }],
    ['a dated engagement, and a marriage and a divorce with no date', '1 ENGA\n2 DATE 1909\n1 MARR Y\n1 DIV Y', { living: [], dead: [{ kind: 'married', ended: 'divorce', note: 'Engaged 1909.' }] }],
    ['a marriage, a divorce and a second marriage', '1 MARR\n2 DATE 1970\n1 DIV\n2 DATE 1980\n1 MARR\n2 DATE 1985', { living: [{ kind: 'married' }], dead: [{ kind: 'married', ended: 'divorce', from: date(1970), to: date(1980) }, { kind: 'married', from: date(1985) }] }],
    ['the same events out of order', '1 DIV\n2 DATE 1999\n1 MARR\n2 DATE 3 JUN 1990\n1 MARR\n2 DATE 1 JUN 1990', { living: [], dead: [{ kind: 'married', ended: 'divorce', from: date(1990, 6, 1), to: date(1999), note: 'Also recorded as married 3 June 1990.' }] }],
    ['a divorce with no date, before the only marriage', '1 DIV Y\n1 MARR\n2 DATE 1990', { living: [], dead: [{ kind: 'married', ended: 'divorce', from: date(1990) }] }],
    ['an engagement and a divorce', '1 ENGA\n2 DATE 1989\n1 DIV\n2 DATE 1999', { living: [], dead: [{ kind: 'engaged', ended: 'divorce', from: date(1989), to: date(1999) }] }],
    ['an engagement', '1 ENGA\n2 DATE 1989', { living: [{ kind: 'engaged' }], dead: [{ kind: 'engaged', from: date(1989) }] }],
    ['a marriage it denies', '1 MARR\n2 DATE Not married', { living: [{}], dead: [{}] }],
  ];
  for (const [name, events, { living, dead }] of cases) {
    it(`${name}, living or dead`, async () => {
      expect(await tiesOf(events)).toEqual(living);
      expect(await tiesOf(events, DEAD)).toEqual(dead);
    });
  }
});

/** Whether someone's record says that they have died and are not private. Everyone else has a marker in each value of theirs. */
type Status = 'dead' | 'dead, no date' | 'no death' | 'bare death' | 'denied death' | 'future death' | 'dead, private' | 'private';
const OPEN: readonly Status[] = ['dead', 'dead, no date'];
const STATUSES: readonly Status[] = [...OPEN, ...OPEN, ...OPEN, 'no death', 'bare death', 'denied death', 'future death', 'dead, private', 'private'];

/** What gives a marker away: the letters in marked words, a marked place's latitude, and the years that only marked dates fall in. */
const MARKER = /zq\d+z|61\.\d|\b(?:19[3-9]\d|20\d\d)\b/gi;

/** A family in which every value that is of, or tells of, someone who may be living or a couple with one of them holds a marker, and where each marker is. */
function markedFamily(seed: number): { records: string; head: string; where: Map<string, string> } {
  const { below, chance, pick } = picker(seed);
  const seven = chance(0.4);
  const where = new Map<string, string>();
  const records: string[] = [];
  let lines: string[] = [];
  const line = (level: number, text: string) => lines.push(`${level} ${text}`);
  const text = (at: string, secret: boolean) => {
    if (!secret) return pick(['Kept bees', 'Wexley', 'Corran']);
    const word = `Zq${where.size}z`;
    where.set(word, at);
    return word;
  };
  const date = (secret: boolean) => {
    const year = secret ? 1930 + below(95) : 1850 + below(76);
    return pick([`${year}`, `ABT ${year}`, `4 JUN ${year}`, `BET ${year} AND ${year + 1}`]);
  };

  const cite = (level: number, at: string, secret: boolean) => {
    if (secret && chance(0.4)) {
      line(level, `SOUR @S${where.size}@`);
      records.push(`0 @S${where.size}@ SOUR\n1 TITL ${text(`${at} SOUR TITL`, true)}`);
    } else line(level, `SOUR ${chance(0.5) ? '@S@' : text(`${at} SOUR`, secret)}`);
    if (chance(0.6)) line(level + 1, `PAGE ${text(`${at} SOUR PAGE`, secret)}`);
    if (chance(0.3)) line(level + 1, `NOTE ${text(`${at} SOUR NOTE`, secret)}`);
  };
  /** The notes and sources that any line can have. */
  const about = (level: number, at: string, secret: boolean) => {
    if (chance(0.3)) line(level, `NOTE ${text(`${at} NOTE`, secret)}`);
    if (chance(0.15)) {
      line(level, `${seven ? 'SNOTE' : 'NOTE'} @N${where.size}n${records.length}@`);
      records.push(`0 ${lines.at(-1)!.split(' ')[2]} ${seven ? 'SNOTE' : 'NOTE'} ${text(`${at} shared note`, secret)}`);
    }
    if (chance(0.4)) cite(level, at, secret);
  };
  const event = (tag: string, at: string, secret: boolean, value = '') => {
    line(1, `${tag} ${value}`.trim());
    if (tag === 'EVEN' && !lines.at(-1)!.includes('TYPE')) line(2, `TYPE ${secret && at.startsWith('INDI') ? text(`${at} TYPE`, true) : pick(['Partnership', 'Separation', 'Ended'])}`);
    if (chance(0.8)) line(2, `DATE ${date(secret)}`);
    if (seven && chance(0.2)) line(2, `AGE ${text(`${at} AGE`, secret)}`);
    if (chance(0.7)) {
      // A place that both the dead and the living are tied to is published, so what the living give of it must not be.
      line(2, `PLAC ${chance(0.5) ? pick(['Wexley', 'Corran']) : text(`${at} PLAC`, secret)}`);
      if (chance(0.6)) lines.push('3 MAP', `4 LATI N${secret ? `61.${1000 + below(9000)}` : '10.5'}`, '4 LONG E1.5');
    }
    about(2, at, secret);
  };

  const people = Array.from({ length: 3 + below(6) }, (_, i) => ({ i, status: pick(STATUSES) }));
  type One = (typeof people)[number];
  const secretOf = (one: One | undefined) => one !== undefined && !OPEN.includes(one.status);
  const families = Array.from({ length: 1 + below(4) }, (_, i) => {
    const [husband, wife] = [pick(people), pick(people)];
    const wed = wife === husband ? undefined : wife;
    return { i, husband, wife: wed, children: people.filter((one) => one !== husband && one !== wed && chance(0.4)), marked: chance(0.15) };
  });
  type Of = (typeof families)[number];
  const secretCouple = ({ husband, wife, marked }: Of) => marked || secretOf(husband) || secretOf(wife);

  const person = (one: One) => {
    const secret = secretOf(one);
    const { i, status } = one;
    const at = (tag: string) => `INDI (${status}) ${tag}`;
    lines = [`0 @I${i}@ INDI`, `1 NAME ${pick(['Ellen', 'Thomas', 'Ruth'])} /${pick(['Marsh', 'Ashdown', 'Carver'])}/`];
    about(2, at('NAME'), secret);
    if (chance(0.2)) line(1, `NAME ${text(at('aka'), secret)}`);
    if (status.endsWith('private')) line(1, `RESN ${pick(['confidential', 'PRIVACY'])}`);
    if (chance(0.7)) event('BIRT', at('BIRT'), secret);
    if (status === 'dead') line(1, 'DEAT\n2 DATE 1901');
    if (status === 'dead, no date') line(1, 'DEAT Y');
    if (status === 'dead, private') event('DEAT', at('DEAT'), true, 'Y');
    if (status === 'bare death') line(1, 'DEAT');
    if (status === 'future death') line(1, `DEAT\n2 DATE ${pick(['2090', 'FROM 2090 TO 2099', '(expected 2090)'])}`);
    if (status === 'denied death') line(1, `DEAT\n2 ${pick(['DATE Living', 'DATE (still living)', 'PLAC Alive', 'CAUS Unknown', 'AGE n/a', 'DATE Private', 'DATE 0000', 'PLAC --', 'PLAC Wexley', 'CAUS Fever', 'DATE Lebt', 'DATE 1990\n1 NO DEAT', 'DATE BEF 2060', 'DATE AFT 1990', 'DATE b. 1961'])}`);
    if (/death$/.test(status)) about(2, at('DEAT'), true);
    for (let n = below(4); n > 0; n--) event(pick(['RESI', 'OCCU', 'EVEN', 'CENS', 'EMIG', 'FACT', 'BURI']), at('event'), secret, chance(0.5) ? text(at('value'), secret) : '');
    if (!secret && chance(0.3)) {
      event(pick(['RESI', 'CENS']), at('event marked private'), true);
      line(2, 'RESN privacy');
    }
    for (const family of families) {
      const couple = secret || secretCouple(family);
      const link = `@F${family.i}@`;
      if (family.children.includes(one)) {
        if (chance(0.7)) {
          line(1, `FAMC ${link}`);
          if (chance(0.4)) line(2, `PEDI ${pick(['birth', 'adopted', 'foster'])}`);
          about(2, at('FAMC'), couple);
        }
        if (chance(0.4)) {
          const tag = pick(['ADOP', 'ADOP', 'CHR']);
          const by = tag === 'ADOP' ? pick(['HUSB', 'WIFE', 'BOTH', '']) : '';
          const named = by === 'HUSB' ? [family.husband] : by === 'WIFE' ? [family.wife] : [family.husband, family.wife];
          const adoption = secret || named.some(secretOf);
          event(tag, at(`${tag} by ${by}`), adoption);
          line(2, `FAMC ${link}`);
          if (by) line(3, `ADOP ${by}`);
          about(3, at(`${tag} FAMC`), couple);
        }
      }
      if (family.husband === one || family.wife === one) {
        line(1, `FAMS ${link}`);
        about(2, at('FAMS'), couple);
      }
    }
    if (chance(0.5)) {
      const other = pick(people);
      line(1, `ASSO @I${other.i}@`);
      line(2, `${seven ? 'ROLE' : 'RELA'} ${pick(['guardian', 'stepfather', 'godparent'])}`);
      about(2, at('ASSO'), secret || secretOf(other));
    }
    about(1, at(''), secret);
    records.push(lines.join('\n'));
  };

  const family = (one: Of) => {
    const secret = secretCouple(one);
    lines = [`0 @F${one.i}@ FAM`, `1 HUSB @I${one.husband.i}@`, ...(one.wife ? [`1 WIFE @I${one.wife.i}@`] : [])];
    if (one.marked) line(1, `RESN ${pick(['confidential', 'privacy'])}`);
    for (const child of one.children) {
      const hidden = secret || secretOf(child);
      line(1, `CHIL @I${child.i}@`);
      if (chance(0.2)) line(2, `${pick(['_FREL', '_MREL'])} ${pick(['Natural', 'Step', 'Adopted', text('CHIL _FREL', hidden)])}`);
      about(2, 'FAM CHIL', hidden);
    }
    for (let n = below(5); n > 0; n--) {
      const marked = chance(0.15);
      event(pick(['MARR', 'MARR', 'DIV', 'ENGA', 'ANUL', 'EVEN', 'CENS']), `FAM event${marked ? ' marked private' : ''}`, secret || marked, pick(['', 'Y']));
      if (marked) line(2, 'RESN confidential');
    }
    about(1, 'FAM', secret);
    records.push(lines.join('\n'));
  };
  people.forEach(person);
  families.forEach(family);
  records.push('0 @S@ SOUR\n1 TITL Register');
  return { records: records.join('\n'), head: seven ? HEAD_7 : HEAD_551, where };
}

const FAMILIES = 1500;

it('a sky holds nothing about anyone the file does not say has died, or marks as private, wherever in the file it is', async () => {
  const found = new Map<string, string>();
  let markers = 0;
  let shown = 0;
  for (let seed = 0; seed < FAMILIES; seed++) {
    const { records, head, where } = markedFamily(seed);
    const { data } = await skyOf(records, head);
    const sky = JSON.stringify(data);
    markers += where.size;
    shown += data.people.reduce((sum, { places = [], sources = [], story = [] }) => sum + places.length + sources.length + story.length, 0);
    for (const [marker] of sky.matchAll(MARKER)) {
      const at = where.get(marker.replace('zq', 'Zq')) ?? `a ${marker.startsWith('61') ? 'position' : 'date'}, in ${sky.slice(Math.max(0, sky.indexOf(marker) - 60), sky.indexOf(marker) + 10)}`;
      if (!found.has(at)) found.set(at, `seed ${seed}: ${marker}`);
    }
  }
  expect(Object.fromEntries([...found].slice(0, 20))).toEqual({});
  expect(markers).toBeGreaterThan(FAMILIES * 10);
  expect(shown).toBeGreaterThan(FAMILIES * 5);
}, 240_000);
