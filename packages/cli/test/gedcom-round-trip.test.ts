import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import { compareDates, parseDate } from '@kinlight/schema';
import { stringify } from 'yaml';
import { describe, expect, it } from 'vitest';
import { modelFamily } from '../src/compile/index.js';
import { main } from '../src/main.js';
import { HEAD_7, errorsIn, ged, picker, runExport, runImport } from './gedcom.js';
import { FIXTURES, ashdown, family, io, tempDir } from './helpers.js';

const EXAMPLE = join(FIXTURES, '..', '..', '..', '..', 'examples', 'roosevelt');

/** Everything about a family that GEDCOM carries, by people's names, whatever their ids are. */
async function facts(dir: string) {
  const { model } = await modelFamily(dir, { everything: true });
  const { source, data } = model!;
  const nameOf = (id: string) => source.people.get(id)!.data.name;
  const placeOf = (id: string) => data.places[id]!.name;
  const byText = <T,>(list: T[]) => [...list].sort((x, y) => (JSON.stringify(x) < JSON.stringify(y) ? -1 : 1));
  const people = data.people.map(({ id, name, sex, born, died, aka, placeholder, parents = [], raisedBy = [], place, places = [], story, sources }) => ({
    name,
    sex,
    born,
    died,
    dead: source.people.get(id)!.data.living === false || died !== undefined,
    aka,
    placeholder,
    parents: Object.fromEntries(parents.map((parent) => [parent.slot, nameOf(parent.id)])),
    carers: byText(raisedBy.map((carer) => ({ name: nameOf(carer.id), kind: carer.kind }))),
    place: place && placeOf(place),
    places: places.map((entry) => ({ name: placeOf(entry.id), note: entry.note })),
    story,
    sources,
  }));
  const ties = data.ties.map(({ a, b, kind, ended, from, to, note }) => ({ couple: [nameOf(a), nameOf(b)].sort(), kind, ended, from, to, note }));
  return { people: byText(people), ties: byText(ties) };
}

const GIVEN = ['Ellen', 'Thomas', 'Ruth', 'Walter', 'Clara', 'Edwin', 'Harriet', 'Owen', 'Ada', 'Jonas'];
const LINES = ['Marsh', 'Ashdown', 'Carver'];
const DATES = ['1886', 'about 1886-04', 'before 1886-04-27', 'after 1890', '1880..1886', '1880-02..1881', '0850', 'before 0987', '1700-02-29', '9999'];
const PLACES = { millbrook: { name: 'Millbrook', lat: 50.705, lon: -2.52 }, wexley: { name: 'Wexley, Dorset' }, corran: { name: 'Corran', lat: -0.5, lon: 0 } };
const STORY = ['She kept bees.', 'Known as *the miller*, with a **long** walk to [Wexley](https://example.org/).', `He wrote ${'a very long letter @ home and '.repeat(20)}then stopped.`, 'One.\n\nTwo & three < four.'];

/**
 * The ties of one couple. A sky shows a tie as current when it stands or a death ended it, and several ties have one
 * of those only as the last, and only when every ending of the couple has a date, but for a partnership beside a
 * marriage. An engagement may end at the marriage it came to.
 */
function madeTies(seed: number): object[] {
  const { below, chance, pick } = picker(seed);
  const note = () => chance(0.2) && { note: 'By the register.' };
  const end = (year: number, isDated = chance(0.4), byDeath = true) => ({ ended: pick(['divorce', 'annulment', 'separation', 'unknown', ...(byDeath ? ['death'] : [])]), ...(isDated && { to: `${year + 3}-01-02` }) });
  const times = 1 + (chance(0.4) ? 1 + below(3) : 0);
  if (times === 1) {
    if (chance(0.1)) return [{ kind: 'partner', from: '1800', ...note() }, { kind: 'married', from: '1830', ...note() }];
    return [{ ...(chance(0.8) && { kind: pick(['married', 'engaged', 'partner']) }), ...(chance(0.6) && { from: pick(['1800', '1800-06', 'about 1800']) }), ...(chance(0.5) && end(1800)), ...note() }];
  }
  const years = [1800, 1830, 1860, 1890, 1920].slice(0, times);
  const allDated = chance(0.5);
  const isLastStanding = allDated && chance(0.5);
  const ties = years.flatMap((year, i) => {
    const from = pick([`${year}`, `${year}-06`, `about ${year}`]);
    const over = i === times - 1 && isLastStanding ? {} : end(year, allDated || chance(0.4), allDated && i === times - 1);
    if (chance(0.3)) return [{ kind: 'engaged', from: `${year - 12}`, to: from, ...note() }, { kind: 'married', from, ...over, ...note() }];
    return [{ ...(chance(0.8) && { kind: pick(['married', 'engaged', 'partner']) }), from, ...over, ...note() }];
  });
  return chance(0.3) ? ties.reverse() : ties;
}

function madeFamily(seed: number): Record<string, string> {
  const { below, chance, pick } = picker(seed);
  const ids = GIVEN.slice(0, 2 + below(8)).map((given) => ({ id: given.toLowerCase(), given, line: pick(LINES) }));
  const files: Record<string, string> = { 'kinlight.yaml': 'kinlight: 2\ntitle: The Marshes\n', 'places.yaml': stringify(PLACES) };
  const cared = new Set<string>();
  const wed = new Set<string>();
  ids.forEach(({ id, given, line }, i) => {
    const older = ids.slice(i + 1).map((other) => other.id);
    const front: Record<string, unknown> = { name: chance(0.2) ? given : `${given} ${line}` };
    if (chance(0.7)) front.line = line;
    if (chance(0.8)) front.sex = pick(['f', 'm', 'x']);
    if (chance(0.6)) front.born = pick(DATES);
    // A date of death that is certainly before the birth proves no death when it is read again.
    const died = pick(DATES.slice(0, -1));
    if (chance(0.4) && !(front.born && compareDates(parseDate(died)!, parseDate(front.born as string)!) === -1)) front.died = died;
    else if (chance(0.5)) front.living = false;
    if (chance(0.2)) front.aka = [`${given} of Wexley`, 'Old Marsh'];
    if (chance(0.1)) front.placeholder = true;
    const parents = [...older];
    for (const slot of ['father', 'mother']) if (parents.length > 0 && chance(0.6)) front[slot] = parents.splice(below(parents.length), 1)[0];
    const raised = parents.filter(() => chance(0.2)).slice(0, 4);
    for (const carer of raised) cared.add(`${id} ${carer}`);
    if (raised.length > 0) front.raised_by = raised.map((carer) => ({ id: carer, ...(chance(0.8) && { kind: pick(['guardian', 'adoptive', 'foster', 'step']) }), ...(chance(0.5) && { from: pick(DATES.slice(0, 2)) }), ...(chance(0.3) && { to: '1901' }), ...(chance(0.3) && { note: 'By deed.' }) }));
    const partners: object[] = [];
    for (const { id: other } of ids) {
      const couple = [id, other].sort().join(' ');
      if (other === id || wed.has(couple) || !chance(0.25)) continue;
      wed.add(couple);
      partners.push(...madeTies(seed + wed.size).map((tie) => ({ id: other, ...tie })));
    }
    if (partners.length > 0) front.partners = partners;
    if (chance(0.5)) front.place = pick(Object.keys(PLACES));
    if (chance(0.4)) front.places = [{ id: 'wexley', note: 'Worked the mill' }, 'corran'];
    if (chance(0.4)) front.sources = [{ title: 'Parish register' }, { title: 'A long title '.repeat(30).trim(), note: 'Page 4 @ the back', url: 'https://example.org/a_b?c=d' }];
    files[`people/${id}.md`] = `---\n${stringify(front)}---\n${chance(0.5) ? `\n${pick(STORY)}\n` : ''}`;
  });
  return files;
}

/** The facts with the two things a story loses on its way: its emphasis and its links. */
const plain = (value: unknown) => JSON.parse(JSON.stringify(value).replaceAll('[Wexley](https://example.org/)', 'Wexley').replaceAll('*', '')) as unknown;

for (let part = 0; part < 3; part++) {
  it(`export and then import gives back the same people, dates, parents, ties and carers (${part + 1} of 3)`, async () => {
    let ties = 0;
    for (let seed = part; seed < 600; seed += 3) {
      const files = madeFamily(seed);
      const dir = await family(files);
      expect(await errorsIn(dir), `seed ${seed}`).toEqual([]);
      const { text, code, out } = await runExport(dir, ['--with-living']);
      expect(code, out.text()).toBe(0);
      const back = await runImport(text);
      expect(back.code, back.out.text()).toBe(0);
      const before = await facts(dir);
      ties += before.ties.length;
      expect(plain(await facts(back.dir)), `seed ${seed}`).toEqual(plain(before));
    }
    expect(ties).toBeGreaterThan(200);
  }, 120_000);
}

it('the ashdown family, exported with its living people, comes back the same but for what GEDCOM has no place for', async () => {
  const dir = await ashdown();
  const { text, code } = await runExport(dir, ['--with-living']);
  expect(code).toBe(0);
  const back = await runImport(text);
  expect(back.code, back.out.text()).toBe(0);
  // Its stories have headings and its places sit within others, neither of which GEDCOM can say.
  const carried = async (from: string) => {
    const { people, ties } = await facts(from);
    return { people: people.map((person) => ({ ...person, story: undefined, place: undefined, places: undefined })), ties };
  };
  expect(await carried(back.dir)).toEqual(await carried(dir));
});

describe('the Roosevelt example', () => {
  it('exports, and the family imported from that has no errors and no warnings', async () => {
    const dir = await tempDir();
    await cp(EXAMPLE, dir, { recursive: true, filter: (path) => !path.includes('.kinlight') });
    const { text, code } = await runExport(dir);
    expect(code).toBe(0);
    const back = await runImport(text, { args: ['--title', 'The Roosevelts'] });
    expect(back.code, back.out.text()).toBe(0);
    const out = io(back.dir);
    expect(await main(['check', back.dir], out)).toBe(0);
    expect(out.stdout).toEqual(['No problems found.']);
  });
});

const FAMILY_551 = `
0 @I1@ INDI
1 NAME Ellen /Marsh/
1 NAME Nell /Marsh/
1 SEX F
1 BIRT
2 DATE 27 APR 1886
2 PLAC Millbrook, Dorset
3 MAP
4 LATI N50.705
4 LONG W2.52
1 DEAT
2 DATE BET 1950 AND 1951
1 RESI
2 DATE ABT 1910
2 PLAC Wexley
1 FAMC @F1@
1 FAMC @F2@
2 PEDI foster
1 FAMS @F3@
1 NOTE Kept bees.
2 CONT
2 CONT And w
2 CONC rote letters to m@@il.
1 SOUR @S1@
2 PAGE Page 4
0 @I2@ INDI
1 NAME Thomas /Marsh/
1 SEX M
1 DEAT Y
1 FAMS @F1@
0 @I3@ INDI
1 NAME Ruth /Carver/
1 SEX F
1 FAMS @F1@
0 @I4@ INDI
1 NAME Harriet /Ashdown/
1 SEX F
1 FAMS @F2@
0 @I5@ INDI
1 NAME Owen /Carver/
1 SEX M
1 FAMS @F3@
0 @F1@ FAM
1 HUSB @I2@
1 WIFE @I3@
1 CHIL @I1@
1 MARR
2 DATE AFT 1880
0 @F2@ FAM
1 WIFE @I4@
1 CHIL @I1@
0 @F3@ FAM
1 HUSB @I5@
1 WIFE @I1@
1 ENGA
2 DATE JUN 1909
1 MARR
2 DATE 1 JAN 1910
1 DIV
2 DATE 1920
0 @S1@ SOUR
1 TITL Parish register of Millbrook
`;

const FAMILY_7 = `
0 @I1@ INDI
1 NAME Ellen /Marsh/
1 SEX X
1 BIRT
2 DATE BEF 1886
1 NO MARR
1 FAMC @F1@
2 PEDI ADOPTED
1 ADOP
2 DATE 1890
2 FAMC @F1@
3 ADOP BOTH
1 ASSO @I4@
2 ROLE OTHER
3 PHRASE Guardian
1 SNOTE @N1@
1 SOUR @S1@
2 PAGE Folio 2
0 @I2@ INDI
1 NAME Thomas /Marsh/
1 DEAT Y
0 @I3@ INDI
1 NAME Ruth /Carver/
1 DEAT Y
0 @I4@ INDI
1 NAME Owen /Carver/
0 @F1@ FAM
1 HUSB @I2@
1 WIFE @I3@
1 CHIL @I1@
1 MARR Y
0 @N1@ SNOTE <p>Kept <b>bees</b> &amp; hens.</p><p>Second.</p>
1 MIME text/html
0 @S1@ SOUR
1 TITL Deed book
1 PUBL https://example.org/deeds
`;

describe('import and then export keeps what the mapping carries', () => {
  const both = async (content: string) => {
    const { dir, code, out } = await runImport(content);
    expect(code, out.text()).toBe(0);
    const { text } = await runExport(dir, ['--with-living']);
    return { dir, text };
  };
  const block = (text: string, starts: string) => text.split(/\n(?=0 )/).find((record) => record.includes(starts))!;

  it('of a 5.5.1 file', async () => {
    const { dir, text } = await both(ged(FAMILY_551));
    const ellen = block(text, '1 NAME Ellen /Marsh/');
    for (const said of ['1 NAME Nell Marsh', '1 SEX F', '1 BIRT\n2 DATE 27 APR 1886', '1 DEAT\n2 DATE BET 1950 AND 1951', '2 PLAC Millbrook, Dorset\n3 MAP\n4 LATI N50.705\n4 LONG W2.52', '2 PLAC Wexley\n2 NOTE Residence, about 1910', '2 NOTE Birth, 27 April 1886', '2 PEDI birth', '2 PEDI foster', '1 NOTE Kept bees.\n2 CONT\n2 CONT And wrote letters to m@@il.', '2 NOTE Page 4']) expect(ellen).toContain(said);
    expect(block(text, 'Thomas /Marsh/')).toContain('1 DEAT Y');
    for (const said of ['1 MARR\n2 DATE AFT 1880', '1 ENGA\n2 DATE JUN 1909\n1 MARR\n2 DATE 1 JAN 1910\n1 DIV\n2 DATE 1920', '1 TITL Parish register of Millbrook']) expect(text).toContain(said);
    expect((await facts(dir)).ties).toHaveLength(3);
    expect(await facts((await runImport(text)).dir)).toEqual(await facts(dir));
  });

  it('of a 7.0 file', async () => {
    const { dir, text } = await both(ged(FAMILY_7, HEAD_7));
    const ellen = block(text, '1 NAME Ellen /Marsh/');
    for (const said of ['1 SEX X', '1 BIRT\n2 DATE BEF 1886', '1 ADOP Y\n2 FAMC', '3 ADOP BOTH', '2 PEDI adopted\n2 NOTE From 1890.', '2 RELA guardian', '1 NOTE Kept bees & hens.\n2 CONT\n2 CONT Second.', '2 NOTE Folio 2']) expect(ellen).toContain(said);
    for (const said of ['1 TITL Deed book', '1 PUBL https://example.org/deeds']) expect(text).toContain(said);
    expect(await facts((await runImport(text)).dir)).toEqual(await facts(dir));
  });
});
