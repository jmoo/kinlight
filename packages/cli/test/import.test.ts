import { mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { formatDate } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { compileMarkdown } from '../src/compile/markdown.js';
import { readDate, writeDate } from '../src/gedcom/dates.js';
import { parseGedcom } from '../src/gedcom/read.js';
import { writeReport } from '../src/gedcom/report.js';
import { escapeStory, htmlToText } from '../src/gedcom/text.js';
import { main } from '../src/main.js';
import { DEATHS, HEAD_551, HEAD_7, NO_DEATHS, errorsIn, ged, imported, picker, runImport } from './gedcom.js';
import { io, listFiles, tempDir } from './helpers.js';

const ELLEN = '0 @I1@ INDI\n1 NAME Ellen /Marsh/\n';
const TWO = `${ELLEN}0 @I2@ INDI\n1 NAME Thomas /Ashdown/\n`;
const FOUR = `${TWO}0 @I3@ INDI\n1 NAME Ruth /Carver/\n0 @I4@ INDI\n1 NAME Owen /Carver/\n`;
const couple = (events: string, children = '') => imported(`${TWO}0 @F1@ FAM\n1 HUSB @I2@\n1 WIFE @I1@\n${children}${events}`);

describe('reading a GEDCOM file', () => {
  const nameIn = (bytes: Buffer) => parseGedcom(bytes).records[0]!.children[0]!.value;
  const named = (charset: string, name: string) => `0 HEAD\n1 CHAR ${charset}\n0 @I1@ INDI\n1 NAME ${name}\n0 TRLR\n`;

  it('reads UTF-8 with and without its mark, UTF-16 either way round, ASCII and Windows-1252', () => {
    const text = named('UTF-8', 'Zoë Müller');
    const wide = Buffer.from(`\ufeff${text}`, 'utf16le');
    for (const bytes of [Buffer.from(text), Buffer.from(`\ufeff${text}`), wide, Buffer.from(wide).swap16(), Buffer.from(named('ANSI', 'Zoë Müller'), 'latin1')]) expect(nameIn(bytes)).toBe('Zoë Müller');
expect(nameIn(Buffer.from(named('ANSI', 'Marsh \u0080'), 'latin1'))).toBe('Marsh €');
    expect(nameIn(Buffer.from(named('ASCII', 'Ellen')))).toBe('Ellen');
    for (const charset of ['UTF8', 'utf8', 'Utf-8']) expect(nameIn(Buffer.from(named(charset, 'Zoë Müller'))), charset).toBe('Zoë Müller');
  });

  it('refuses ANSEL and unknown character sets with what to do, but not when every letter is plain', () => {
    expect(() => parseGedcom(Buffer.from(named('ANSEL', 'Zo\u00e8e'), 'latin1'))).toThrow(/ANSEL.*Export it again.*UTF-8/);
    expect(() => parseGedcom(Buffer.from(named('IBMPC', 'Zo\u00e8e'), 'latin1'))).toThrow(/IBMPC.*Export it again.*UTF-8/);
    expect(nameIn(Buffer.from(named('ANSEL', 'Ellen')))).toBe('Ellen');
  });

  it('refuses a file that does not start with 0 HEAD', () => {
    for (const text of ['', 'hello', '%PDF-1.4', '0 @I1@ INDI\n', '1 HEAD\n']) expect(() => parseGedcom(Buffer.from(text)), text).toThrow(/not a GEDCOM file/);
  });

  it('joins CONC and CONT, undoes doubled @ by the rules of each version, and passes over junk with its line number', () => {
    const five = parseGedcom(Buffer.from('0 HEAD\n0 @N1@ NOTE a@@b\n1 CONC c \n1 CONT d\n1 CONC  e\nrubbish\n5 DEEP x\n0 TRLR\n'));
    expect(five.records[0]!.value).toBe('a@bc \nd e');
    expect(five.skipped).toEqual([{ at: 6, why: 'it is not a GEDCOM line' }, { at: 7, why: 'the line it belongs to is missing' }]);
    const seven = parseGedcom(Buffer.from(`${HEAD_7}0 @N1@ SNOTE @@a@@b\n1 CONT @@c\n0 TRLR\n`));
    expect(seven.records[0]!.value).toBe('@a@@b\n@c');
  });

  it('does not give the lines under a broken line to the one before it', () => {
    const { records } = parseGedcom(Buffer.from('0 HEAD\n0 @I1@ INDI\n1 BIRT\n1 DE-AT\n2 DATE 1886\n0 TRLR\n'));
    expect(records[0]!.children[0]).toMatchObject({ tag: 'BIRT', children: [] });
  });
});

describe('dates', () => {
  it('are read as Kinlight writes them', () => {
    const cases: [string, string][] = [['1886', '1886'], ['APR 1886', '1886-04'], ['27 apr 1886', '1886-04-27'], ['ABT 1886', 'about 1886'], ['CAL 1886', 'about 1886'], ['EST 1886', 'about 1886'], ['BEF 1886', 'before 1886'], ['AFT APR 1886', 'after 1886-04'], ['BET 1880 AND 1886', '1880..1886'], ['FROM 1880 TO MAY 1886', '1880..1886-05'], ['@#DGREGORIAN@ 1886', '1886'], ['850', '0850'], ['29 FEB 1700', '1700-02-29']];
    for (const [written, kinlight] of cases) {
      const read = readDate(written);
      expect(read.ok && formatDate(read.date), written).toBe(kinlight);
    }
  });

  it('that Kinlight cannot write are refused with the reason', () => {
    const cases: [string, RegExp][] = [['@#DJULIAN@ 1 JAN 1700', /another calendar/], ['HEBREW 1 TSH 5600', /another calendar/], ['11 FEB 1699/00', /two years/], ['44 B.C.', /before the year 1/], ['44 BCE', /before the year 1/], ['(about harvest)', /phrase/], ['INT 1886 (a guess)', /phrase/], ['BET 1886 AND 1880', /ends before/], ['FROM 1886', /one end/], ['30 FEB 1886', /no such day/], ['0', /three figures/], ['0000', /no such day/], ['10000', /not a date/], ['1886-04-27', /not a date/]];
    for (const [written, why] of cases) {
      const read = readDate(written);
      expect(read.ok ? 'read' : read.why, written).toMatch(why);
    }
  });

  it('are the same after being written and read', () => {
    for (const date of [{ year: 850 }, { year: 5000, month: 2 }, { year: 1886, month: 4, day: 27, qualifier: 'before' as const }, { year: 1880, to: { year: 1886, month: 1 } }]) expect(readDate(writeDate(date))).toMatchObject({ ok: true, date });
  });
});

describe('people', () => {
  it('take their line from the surname of the first name, and other names as aka', () => {
    expect(imported('0 @I1@ INDI\n1 NAME Ellen /Marsh/ Jr.\n1 NAME Nell /Ashdown/\n1 NAME Ellen /Marsh/ Jr.\n1 SEX F').who).toEqual({ 'ellen-marsh-jr': { name: 'Ellen Marsh Jr.', aka: ['Nell Ashdown'], line: 'Marsh', sex: 'f' } });
  });

  it('have no other name written that the file marks as private, and the report has it', () => {
    for (const word of ['confidential', 'PRIVACY']) {
      const { who, report } = imported(`${ELLEN}1 NAME Nell /Ashdown/\n2 RESN ${word}\n1 NAME Old Marsh\n2 RESN locked`);
      expect(who['ellen-marsh'], word).toEqual({ name: 'Ellen Marsh', aka: ['Old Marsh'], line: 'Marsh' });
      expect(report.list('marked'), word).toEqual([expect.stringContaining('“NAME Nell /Ashdown/”')]);
    }
  });

  it('have ids from their name alone, with no year in them', () => {
    const { people } = imported(`${ELLEN}${ELLEN}0 @I3@ INDI\n1 NAME Ellen 1950 /Marsh/\n0 @I4@ INDI\n1 NAME 1950\n0 @I5@ INDI\n1 NAME Bjørn /Ås/`);
    expect(people.map(({ id }) => id)).toEqual(['ellen-marsh', 'ellen-marsh-2', 'ellen-marsh-3', 'someone', 'bjorn-as']);
  });

  it('with no name are placeholders, and reported', () => {
    const { who, report } = imported('0 @I1@ INDI\n1 NAME //\n1 SEX M');
    expect(who['someone']).toEqual({ name: 'Not yet named', placeholder: true, sex: 'm' });
    expect(report.list('names')).toHaveLength(1);
  });

  const lifeOf = (lines: string, head = HEAD_551) => imported(`${ELLEN}${lines}`, head).who['ellen-marsh']!;
  const isDead = ({ died, living }: { died?: unknown; living?: boolean }) => died !== undefined || living === false;

  it('are dead when a death has a `Y`, or a date that is certainly past', () => {
    for (const death of ['1 DEAT Y', '1 DEAT yes', ...DEATHS.map((line) => `1 DEAT\n2 ${line}`)]) expect(isDead(lifeOf(death)), death).toBe(true);
    expect(lifeOf('1 DEAT\n2 DATE 1950')).toMatchObject({ died: 1950 });
    expect(lifeOf('1 DEAT\n2 DATE @#DJULIAN@ 3 MAR 1701')).toEqual({ name: 'Ellen Marsh', line: 'Marsh', living: false });
  });

  it('are not dead for a date of death that is certainly before they were born', () => {
    for (const date of ['1 JAN 0001', '30 DEC 1899', '1 JAN 1900', 'ABT 1900', 'BEF 1961']) expect(isDead(lifeOf(`1 BIRT\n2 DATE 2 FEB 1961\n1 DEAT\n2 DATE ${date}`)), date).toBe(false);
    for (const date of ['1961', '3 FEB 1961', 'ABT 1965', 'BEF 1990']) expect(isDead(lifeOf(`1 BIRT\n2 DATE 2 FEB 1961\n1 DEAT\n2 DATE ${date}`)), date).toBe(true);
    expect(isDead(lifeOf('1 BIRT\n2 DATE 2 FEB 1961\n1 DEAT Y\n2 DATE 1 JAN 1900'))).toBe(true);
  });

  it('are not dead for anything else in a death, and the report has it as the file does', () => {
    for (const death of ['1 DEAT', '1 DEAT ?', ...NO_DEATHS.map((line) => `1 DEAT\n2 ${line}`)]) {
      const { who, report } = imported(`${ELLEN}${death}`);
      expect(who['ellen-marsh'], death).toMatchObject({ name: 'Ellen Marsh' });
      expect(isDead(who['ellen-marsh']!), death).toBe(false);
      expect(report.list('living'), death).toEqual([expect.stringContaining('whose death the file has as “DEAT')]);
      expect(report.list('unsaid'), death).toHaveLength(1);
    }
    expect(imported(`${ELLEN}1 DEAT\n2 DATE b. 1961\n2 PLAC Wexley`).report.list('living')).toEqual([expect.stringContaining('“DEAT; DATE b. 1961; PLAC Wexley”')]);
    expect(isDead(lifeOf('1 DEAT\n2 DATE\n3 PHRASE around 1953', HEAD_7))).toBe(false);
  });

  it('are not dead when any line for their death denies it, whatever the others say', () => {
    const words = ['alive', 'Living', 'lives in Corran', '(still living)', 'still alive, 1990', 'not dead', 'not_dead', 'Not deceased', 'lebt', 'noch lebend', 'Vivant', 'vivante', 'en vie', 'vivo', 'viva', 'levende', 'in leven', '1961-present'];
    for (const word of words) {
      expect(isDead(lifeOf(`1 DEAT Y\n2 DATE ${word}`)), word).toBe(false);
      expect(isDead(lifeOf(`1 DEAT\n2 DATE 1990\n3 PHRASE ${word}`, HEAD_7)), word).toBe(false);
      expect(isDead(lifeOf(`1 DEAT\n2 DATE 1990\n1 DEAT\n2 RESN privacy\n2 DATE ${word}`)), word).toBe(false);
    }
    for (const death of ['1 DEAT N\n2 DATE 1990', '1 DEAT Living\n2 DATE 1990', '1 DEAT\n2 DATE 1990\n1 DEAT no', '1 DEAT Y\n1 DEAT N\n2 RESN privacy', '1 DEAT Y\n1 NO DEAT', '1 DEAT\n2 DATE 1990\n1 NO DEAT\n2 DATE FROM 1900 TO 1950']) {
      expect(lifeOf(death), death).toEqual({ name: 'Ellen Marsh', line: 'Marsh' });
    }
  });

  it('are dead whatever words are in the place, the cause and the age of a death that has a date', () => {
    for (const line of ['PLAC Present-day Slovakia', 'PLAC Assisted Living, Wexley', 'CAUS Living with cancer', 'AGE living']) expect(lifeOf(`1 DEAT\n2 DATE 12 MAR 1931\n2 ${line}`), line).toMatchObject({ died: '1931-03-12' });
    expect(lifeOf('1 DEAT\n2 DATE 12 MAR 1931\n2 PLAC Present-day Slovakia').places).toEqual([{ id: 'present-day-slovakia', note: 'Death, 12 March 1931' }]);
  });

  it('have no date of death that may be still to come, though the file says that they have died', () => {
    for (const [date, why] of [['2090', 'because it is in the future'], ['BEF 2060', 'because it could be a day still to come'], ['AFT 1990', 'because it could be a day still to come']]) {
      const { who, report } = imported(`${ELLEN}1 DEAT Y\n2 DATE ${date}\n2 PLAC Wexley`);
      expect(who['ellen-marsh'], date).toEqual({ name: 'Ellen Marsh', line: 'Marsh', living: false, places: [{ id: 'wexley', note: 'Death' }] });
      expect(report.list('dates'), date).toEqual([expect.stringContaining(`“${date}”, ${why}`)]);
    }
    expect(lifeOf('1 DEAT Y\n2 DATE 2090\n1 DEAT\n2 DATE 1950')).toMatchObject({ died: 1950 });
  });

  it('keep notes as a story in which nothing is markup or a link', () => {
    const { stories } = imported(`${ELLEN}1 NOTE # Not a heading\n2 CONT [[thomas]] and *this* <b>that</b>\n2 CONT ---\n1 NOTE @N1@\n0 @N1@ NOTE Second.`);
    const { paragraphs, links } = compileMarkdown(stories['ellen-marsh']!, []);
    expect(links).toEqual([]);
    expect(paragraphs.map((runs) => runs.map(({ text }) => text).join('').replace(/\s+/g, ' '))).toEqual(['# Not a heading [[thomas]] and *this* <b>that</b> ---', 'Second.']);
  });

  it('have a line break for each line or paragraph separator in a story, and a space for one anywhere else', () => {
    const { stories, who } = imported('0 @I1@ INDI\n1 NAME Ellen\u2028/Marsh/\n1 NOTE One.\u2029Two.\u2028Three.\n1 SOUR A\u2028Bible');
    expect(stories['ellen-marsh']).toBe('One.\nTwo.\nThree.');
    expect(who['ellen-marsh']).toMatchObject({ name: 'Ellen Marsh', sources: [{ title: 'A Bible' }] });
  });

  it('read HTML notes of 7.0 as text, and leave those of 5.5.1 as they are', () => {
    const note = `${ELLEN}1 NOTE <p>Kept <i>bees</i> &amp;lt; hens</p>\n2 MIME text/html`;
    expect(imported(note, HEAD_7).stories['ellen-marsh']).toBe('Kept bees \\&lt; hens');
    expect(imported(note, HEAD_551).stories['ellen-marsh']).toContain('\\<p>');
    expect(htmlToText('a<br>b<br/>c<pre>d</pre>')).toBe('a\nb\ncd');
  });

  it('cite each source once, by its title, with the page in the note', () => {
    const { who } = imported(`${ELLEN}1 BIRT\n2 SOUR @S1@\n3 PAGE 4\n1 SOUR @S1@\n2 PAGE 4\n1 SOUR A family Bible\n0 @S1@ SOUR\n1 TITL Parish\n2 CONC  register\n1 PUBL https://example.org/x`);
    expect(who['ellen-marsh']!.sources).toEqual([{ title: 'Parish register', url: 'https://example.org/x', note: '4' }, { title: 'A family Bible' }]);
  });
});

describe('places', () => {
  it('of a birth are the person’s place, and of other events are in their life with why', () => {
    const { who, places } = imported(`${ELLEN}1 BIRT\n2 DATE 1886\n2 PLAC Millbrook, Dorset\n3 MAP\n4 LATI N50.705\n4 LONG W2.52\n1 DEAT Y\n1 RESI\n2 PLAC Wexley\n1 OCCU Miller\n2 PLAC Wexley\n1 BURI\n2 PLAC Millbrook, Dorset`);
    expect(who['ellen-marsh']).toMatchObject({ place: 'millbrook-dorset', places: [{ id: 'millbrook-dorset', note: 'Birth, 1886; Burial' }, { id: 'wexley', note: 'Residence; Occupation: Miller' }] });
    expect(Object.fromEntries(places)).toEqual({ 'millbrook-dorset': { name: 'Millbrook, Dorset', lat: 50.705, lon: -2.52 }, wexley: { name: 'Wexley' } });
  });

  it('of work, a home or another event are there with what the file says it was', () => {
    const { who } = imported(`${ELLEN}1 OCCU Blacksmith\n2 DATE 1900\n2 PLAC Wexley\n1 RESI Above the forge\n2 PLAC Wexley\n1 EVEN Served in the 5th Foot\n2 TYPE Military\n2 PLAC Corran\n1 BURI Y\n2 PLAC Corran`);
    expect(who['ellen-marsh']!.places).toEqual([{ id: 'wexley', note: 'Occupation: Blacksmith, 1900; Residence: Above the forge' }, { id: 'corran', note: 'Military: Served in the 5th Foot; Burial' }]);
  });

  it('of work too long to describe in a note keep the rest, and the report has the words', () => {
    const work = `Blacksmith ${'and farrier '.repeat(30)}`.trim();
    const { who, report } = imported(`${ELLEN}1 OCCU ${work}\n2 DATE 1900\n2 PLAC Wexley`);
    expect(who['ellen-marsh']!.places).toEqual([{ id: 'wexley', note: 'Occupation, 1900' }]);
    expect(report.list('places')[0]).toContain(work);
  });

  it('that say nothing are not places, and those of a birth are kept whatever its date says', () => {
    const { who, places } = imported(`${ELLEN}1 BIRT\n2 DATE Unknown\n2 PLAC Millbrook\n1 RESI\n2 PLAC Private\n1 CENS\n2 PLAC Living\n1 BURI\n2 PLAC ____\n1 DEAT\n2 DATE 1950\n2 PLAC n/a`);
    expect(who['ellen-marsh']).toMatchObject({ place: 'millbrook', died: 1950, places: [{ id: 'millbrook', note: 'Birth' }] });
    expect([...places.keys()]).toEqual(['millbrook']);
  });

  it('take a position only from an event of people who have died, whichever comes first', () => {
    const at = (lat: string) => `2 PLAC Wexley\n3 MAP\n4 LATI N${lat}\n4 LONG E1.5\n`;
    const living = `0 @I1@ INDI\n1 NAME Ellen /Marsh/\n1 RESI\n${at('61.5')}`;
    const dead = `0 @I2@ INDI\n1 NAME Thomas /Ashdown/\n1 DEAT Y\n1 RESI\n${at('10.5')}`;
    expect(imported(living + dead).places.get('wexley')).toEqual({ name: 'Wexley', lat: 10.5, lon: 1.5 });
    const { places, report } = imported(living);
    expect(places.get('wexley')).toEqual({ name: 'Wexley' });
    expect(report.list('withheld')).toEqual([expect.stringContaining('position of “Wexley”')]);
    const wed = (wife: string) => imported(`${dead}0 @I3@ INDI\n1 NAME Ruth /Carver/\n${wife}0 @F1@ FAM\n1 HUSB @I2@\n1 WIFE @I3@\n1 MARR\n${at('10.5').replace('Wexley', 'Corran')}`).places.get('corran');
    expect(wed('')).toBeUndefined();
    expect(wed('1 DEAT Y\n')).toMatchObject({ lat: 10.5 });
  });

  it('of someone whose death the file denies are not where they died', () => {
    expect(imported(`${ELLEN}1 DEAT\n2 PLAC Living`)).toMatchObject({ who: { 'ellen-marsh': { name: 'Ellen Marsh', line: 'Marsh' } }, places: new Map() });
  });
});

it('every date that cannot be written is in the report once, as the file has it, wherever it is', () => {
  const { report } = imported(`${TWO}1 BIRT\n2 DATE 11 FEB 1699/00\n1 BIRT\n2 DATE 12 FEB 1699/00\n1 OCCU Miller\n2 DATE (some years)\n2 PLAC Wexley\n1 GRAD\n2 DATE 44 B.C.\n0 @F1@ FAM\n1 HUSB @I2@\n1 WIFE @I1@\n1 MARB\n2 DATE FROM 1709\n1 MARR\n2 DATE @#DJULIAN@ 1709`);
  const dates = report.list('dates');
  for (const date of ['11 FEB 1699/00', '12 FEB 1699/00', '(some years)', '44 B.C.', 'FROM 1709', '@#DJULIAN@ 1709']) expect(dates.filter((text) => text.includes(`“${date}”`)), date).toHaveLength(1);
  expect(dates).toHaveLength(6);
});

describe('parents and carers', () => {
  const DEAD_PARENTS = FOUR.replaceAll(/(1 NAME .*\n)/g, '$11 DEAT Y\n');
  const child = (links: string, more = '', people = FOUR) => imported(`${people}0 @I5@ INDI\n1 NAME Clara /Ashdown/\n${links}\n0 @F1@ FAM\n1 HUSB @I2@\n1 WIFE @I1@\n1 CHIL @I5@\n0 @F2@ FAM\n1 HUSB @I4@\n1 WIFE @I3@\n${more}`);

  it('by birth are father and mother, with the husband and wife of the family', () => {
    for (const links of ['', '1 FAMC @F1@', '1 FAMC @F1@\n2 PEDI birth']) expect(child(links).who['clara-ashdown'], links).toMatchObject({ father: 'thomas-ashdown', mother: 'ellen-marsh' });
  });

  it('by a second family of birth are reported and not written, and the one the file calls birth is kept', () => {
    const { who, report } = child('1 FAMC @F1@\n1 FAMC @F2@\n2 PEDI BIRTH');
    expect(who['clara-ashdown']).toMatchObject({ father: 'owen-carver', mother: 'ruth-carver' });
    expect(report.list('links')).toHaveLength(2);
  });

  it('by adoption and fostering are among those who raised them', () => {
    const { who } = child('1 FAMC @F1@\n2 PEDI foster\n1 FAMC @F2@\n2 PEDI adopted\n1 ADOP\n2 DATE 1901\n2 FAMC @F2@\n3 ADOP WIFE', '', DEAD_PARENTS);
    expect(who['clara-ashdown']!.raised_by).toEqual([{ id: 'thomas-ashdown', kind: 'foster' }, { id: 'ellen-marsh', kind: 'foster' }, { id: 'ruth-carver', kind: 'adoptive', from: 1901 }]);
    expect(who['clara-ashdown']).not.toHaveProperty('father');
  });

  it('that the file says are disproven are not written', () => {
    const { who, report } = child('1 FAMC @F1@\n2 STAT disproven');
    expect(who['clara-ashdown']).not.toHaveProperty('father');
    expect(report.list('links')[0]).toMatch(/disproven/);
  });

  it('that the file says are disproven are not written because of any other line for the same family', () => {
    const others = ['1 FAMC @F1@', '1 BIRT\n2 FAMC @F1@', '1 ADOP Y\n2 FAMC @F1@\n3 ADOP BOTH', '1 FAMC @F1@\n2 PEDI foster', '1 FAMC @F1@\n2 PEDI adopted'];
    for (const other of others) {
      for (const links of [`1 FAMC @F1@\n2 STAT disproven\n${other}`, `${other}\n1 FAMC @F1@\n2 STAT Disproven`]) {
        const { who, report } = child(`${links}\n1 FAMC @F2@`);
        expect(who['clara-ashdown'], links).toMatchObject({ father: 'owen-carver', mother: 'ruth-carver' });
        expect(who['clara-ashdown'], links).not.toHaveProperty('raised_by');
        expect(report.list('links').filter((text) => text.includes('disproven')), links).toHaveLength(1);
      }
    }
  });

  it('that the file says are challenged are written, and reported', () => {
    const { who, report } = child('1 FAMC @F1@\n2 STAT challenged');
    expect(who['clara-ashdown']).toMatchObject({ father: 'thomas-ashdown', mother: 'ellen-marsh' });
    expect(report.list('doubted')).toEqual([expect.stringMatching(/Clara Ashdown.*challenged/)]);
  });

  /** Clara in a family whose record says what she is to each parent. */
  const related = (father: string, mother: string, links = '', more = '', people = FOUR) => imported(`${people}0 @I5@ INDI\n1 NAME Clara /Ashdown/\n${links}\n0 @F1@ FAM\n1 HUSB @I2@\n1 WIFE @I1@\n1 CHIL @I5@\n${father && `2 _FREL ${father}\n`}${mother && `2 _MREL ${mother}\n`}${more}`);

  it('that the family record gives a word for are each what that word says', () => {
    const kinds = { Step: 'step', adopted: 'adoptive', Foster: 'foster', GUARDIAN: 'guardian' };
    for (const [word, kind] of Object.entries(kinds)) {
      for (const links of ['', '1 FAMC @F1@', '1 FAMC @F1@\n2 PEDI birth', '1 BIRT\n2 FAMC @F1@']) {
        const { who, report } = related(word, 'Natural', links);
        expect(who['clara-ashdown'], word).toMatchObject({ mother: 'ellen-marsh', raised_by: [{ id: 'thomas-ashdown', kind }] });
        expect(who['clara-ashdown'], word).not.toHaveProperty('father');
        expect(report.list('doubted'), word).toEqual([]);
      }
      expect(related('', word).who['clara-ashdown'], word).toMatchObject({ father: 'thomas-ashdown', raised_by: [{ id: 'ellen-marsh', kind }] });
    }
    for (const word of ['Natural', 'biological', 'Birth']) expect(related(word, word).who['clara-ashdown'], word).toMatchObject({ father: 'thomas-ashdown', mother: 'ellen-marsh' });
  });

  it('that the family record calls natural are parents though the family adopted the child', () => {
    const { who } = related('Adopted', 'Natural', '1 FAMC @F1@\n2 PEDI adopted\n1 ADOP\n2 DATE 1901\n2 FAMC @F1@', '', DEAD_PARENTS);
    expect(who['clara-ashdown']).toMatchObject({ mother: 'ellen-marsh', raised_by: [{ id: 'thomas-ashdown', kind: 'adoptive', from: 1901 }] });
    expect(who['clara-ashdown']!.raised_by).toHaveLength(1);
  });

  it('by birth are found in another family than that of a step-parent, whichever comes first', () => {
    const own = '0 @F2@ FAM\n1 HUSB @I4@\n1 WIFE @I1@\n1 CHIL @I5@\n';
    for (const links of ['1 FAMC @F1@\n1 FAMC @F2@', '1 FAMC @F2@\n1 FAMC @F1@']) {
      const { who, report } = related('Step', 'Natural', links, own);
      expect(who['clara-ashdown'], links).toMatchObject({ father: 'owen-carver', mother: 'ellen-marsh', raised_by: [{ id: 'thomas-ashdown', kind: 'step' }] });
      expect(report.list('links'), links).toEqual([]);
    }
  });

  it('that the family record gives an unknown word for are written, with the word in the report', () => {
    const { who, report } = related('Private', '');
    expect(who['clara-ashdown']).toMatchObject({ father: 'thomas-ashdown', mother: 'ellen-marsh' });
    expect(report.list('doubted')).toEqual([expect.stringMatching(/Thomas Ashdown.*Clara Ashdown.*“Private”/)]);
  });

  it('who did not adopt a child of theirs with the other are still a parent, with no other link or with one that says adopted', () => {
    const sides = { WIFE: { father: 'thomas-ashdown', carer: 'ellen-marsh' }, HUSB: { mother: 'ellen-marsh', carer: 'thomas-ashdown' } };
    for (const [by, { carer, ...parent }] of Object.entries(sides)) {
      for (const link of ['', '1 FAMC @F1@\n', '1 FAMC @F1@\n2 PEDI adopted\n']) {
        const { who, report } = child(`${link}1 ADOP Y\n2 FAMC @F1@\n3 ADOP ${by}`);
        expect(who['clara-ashdown'], by + link).toEqual({ name: 'Clara Ashdown', line: 'Ashdown', ...parent, raised_by: [{ id: carer, kind: 'adoptive' }] });
        expect(report.list('links'), by + link).toEqual([]);
      }
    }
    expect(child('1 ADOP Y\n2 FAMC @F1@\n3 ADOP WIFE\n1 ADOP Y\n2 FAMC @F1@\n3 ADOP HUSB').who['clara-ashdown']).toMatchObject({ raised_by: [{ id: 'thomas-ashdown' }, { id: 'ellen-marsh' }] });
  });

  it('are not also among those who raised the same person, and the report says so', () => {
    const { who, report } = child('1 FAMC @F1@\n1 ASSO @I1@\n2 RELA guardian\n1 ASSO @I3@\n2 RELA guardian');
    expect(who['clara-ashdown']).toMatchObject({ father: 'thomas-ashdown', mother: 'ellen-marsh', raised_by: [{ id: 'ruth-carver', kind: 'guardian' }] });
    expect(report.list('links')).toEqual([expect.stringMatching(/Ellen Marsh.*raised “Clara Ashdown”.*guardian.*written as a parent/)]);
    expect(child('1 FAMC @F1@\n1 ASSO @I1@\n2 RELA guardian').who['clara-ashdown']).not.toHaveProperty('raised_by');
  });

  it('two husbands take both places', () => {
    expect(imported(`${FOUR}0 @F1@ FAM\n1 HUSB @I2@\n1 HUSB @I4@\n1 CHIL @I1@`).who['ellen-marsh']).toMatchObject({ father: 'thomas-ashdown', mother: 'owen-carver' });
  });

  it('that would make someone their own ancestor are dropped one at a time, and reported', () => {
    const { who, report } = imported(`${TWO}0 @F1@ FAM\n1 HUSB @I1@\n1 CHIL @I2@\n0 @F2@ FAM\n1 HUSB @I2@\n1 CHIL @I1@`);
    expect([who['ellen-marsh']!.father, who['thomas-ashdown']!.father].filter(Boolean)).toHaveLength(1);
    expect(report.list('links')[0]).toMatch(/own ancestor/);
  });
});

describe('couples', () => {
  it('are tied by each event that says they were a couple', () => {
    const tie = (events: string) => couple(events).who['thomas-ashdown']!.partners;
    expect(tie('1 MARR\n2 DATE 1909')).toEqual([{ id: 'ellen-marsh', kind: 'married', from: 1909 }]);
    expect(tie('1 ENGA Y')).toEqual([{ id: 'ellen-marsh', kind: 'engaged' }]);
    expect(tie('1 MARR\n2 DATE 1909\n1 DIV\n2 DATE 1920')).toEqual([{ id: 'ellen-marsh', kind: 'married', ended: 'divorce', from: 1909, to: 1920 }]);
    expect(tie('1 ANUL Y')).toEqual([{ id: 'ellen-marsh', kind: 'married', ended: 'annulment' }]);
    expect(tie('')).toEqual(['ellen-marsh']);
  });

  it('with a child and no such event are not tied, and are named in the report', () => {
    const { who, report } = imported(`${TWO}0 @I3@ INDI\n1 NAME Clara /Ashdown/\n0 @F1@ FAM\n1 HUSB @I2@\n1 WIFE @I1@\n1 CHIL @I3@`);
    expect(who['thomas-ashdown']).not.toHaveProperty('partners');
    expect(who['ellen-marsh']).not.toHaveProperty('partners');
    expect(report.list('couples')).toEqual(['“Thomas Ashdown” (`thomas-ashdown`) and “Ellen Marsh” (`ellen-marsh`)']);
  });

  it('that the file says did not marry are tied only as two with no child are, with nothing said of what they were', () => {
    const { who } = imported(`${TWO}0 @F1@ FAM\n1 HUSB @I2@\n1 WIFE @I1@\n1 NO MARR`, HEAD_7);
    expect(who['thomas-ashdown']!.partners).toEqual(['ellen-marsh']);
    const parents = imported(`${FOUR}0 @F1@ FAM\n1 HUSB @I2@\n1 WIFE @I1@\n1 CHIL @I3@\n1 NO MARR`, HEAD_7);
    expect(parents.who['thomas-ashdown']).not.toHaveProperty('partners');
    expect(parents.report.list('couples')).toHaveLength(1);
  });

  it('are married only when nothing in the event denies it', () => {
    for (const event of ['DATE Not married', 'TYPE Unmarried', 'TYPE civil', 'PLAC Unknown', 'DATE (never married)', 'AGE none', 'DATE (at harvest)', 'DATE Single', 'DATE 2090', 'DATE Infant']) {
      const { who, report } = couple(`1 MARR\n2 ${event}`);
      expect(who['thomas-ashdown']!.partners, event).toEqual(['ellen-marsh']);
      expect(report.list('unsaid')[0], event).toContain(`“MARR; ${event}”`);
    }
    for (const event of ['DATE (at harvest, 1909)', 'PLAC Private chapel, Wexley', 'PLAC Singleton']) expect(couple(`1 MARR\n2 ${event}`).who['thomas-ashdown']!.partners, event).toEqual([{ id: 'ellen-marsh', kind: 'married' }]);
    expect(couple('1 MARR\n2 DATE 1909\n2 PLAC Not married').who['thomas-ashdown']!.partners).toEqual(['ellen-marsh']);
  });

  const partnersIn = (...families: string[]) => {
    const { who, report } = imported(`${TWO}${families.map((events, i) => `0 @F${i}@ FAM\n1 HUSB @I${i % 2 ? 1 : 2}@\n1 WIFE @I${i % 2 ? 2 : 1}@\n${events}\n`).join('')}`);
    const { partners = [] } = { ...who['thomas-ashdown'], ...who['ellen-marsh'] };
    return { ties: partners.map((entry) => (typeof entry === 'string' ? {} : { ...entry, id: undefined })), report };
  };

  it('have parted when the file has a line for it, whatever it says, and the report names one it does not vouch for', () => {
    for (const end of ['1 DIV', '1 DIV\n2 DATE Unknown', '1 DIV\n2 DATE Private', '1 DIV\n2 PLAC Unknown', '1 DIV\n2 NOTE Amicable', '1 ANUL\n2 DATE 2090', '1 EVEN\n2 TYPE Separation\n2 DATE Unknown', '1 DIVF', '1 EVEN\n2 TYPE Divorce', '1 EVEN\n2 TYPE Legal separation', '1 EVEN\n2 TYPE Marriage annulled']) {
      const { ties, report } = partnersIn(`1 MARR\n2 DATE 1909\n${end}`);
      expect(ties, end).toEqual([expect.objectContaining({ kind: 'married', from: 1909, ended: expect.any(String) as unknown })]);
      expect(report.list('endings'), end).toHaveLength(1);
    }
    for (const end of ['1 DIV Y', '1 DIV\n2 DATE 1920', '1 DIV\n2 PLAC Wexley']) expect(partnersIn(`1 MARR\n2 DATE 1909\n${end}`).report.list('endings'), end).toEqual([]);
  });

  it('have not parted when the file says that they did not', () => {
    for (const end of ['1 DIV N', '1 DIV no\n2 DATE 1920', '1 DIV\n2 DATE Not divorced', '1 ANUL\n2 CAUS (never divorced)']) {
      const { ties, report } = partnersIn(`1 MARR\n2 DATE 1909\n${end}`);
      expect(ties, end).toEqual([{ kind: 'married', from: 1909 }]);
      expect(report.list('unsaid'), end).toHaveLength(1);
    }
  });

  it('are one story in however many records of the file they are', () => {
    const [wed, divorced] = ['1 MARR\n2 DATE 1909', '1 DIV\n2 DATE 1920'];
    const over = [{ kind: 'married', ended: 'divorce', from: 1909, to: 1920 }];
    for (const families of [[`${wed}\n${divorced}`, wed], [wed, `${wed}\n${divorced}`], [divorced, wed], [`1 MARR Y\n${divorced}`, wed], [`${wed}\n${divorced}`, `${wed}\n${divorced}`]]) {
      const { ties, report } = partnersIn(...families);
      expect(ties, families.join(' | ')).toEqual(over);
      expect(report.list('links'), families.join(' | ')).toEqual([]);
    }
    expect(partnersIn('1 MARR\n2 DATE 5 JUN 1909', `${wed}\n${divorced}`).ties).toEqual([{ kind: 'married', ended: 'divorce', from: '1909-06-05', to: 1920, note: 'Also recorded as married 1909.' }]);
    expect(partnersIn('1 MARR Y\n1 DIV Y', '1 MARR Y').ties).toEqual([{ kind: 'married', ended: 'divorce' }]);
  });

  it('keep what only the repeat of an event says of it', () => {
    expect(partnersIn('1 MARR\n2 DATE 1909\n2 TYPE civil', '1 MARR\n2 DATE 1909\n2 TYPE religious\n2 NOTE By candlelight.').ties).toEqual([{ kind: 'married', from: 1909, note: 'Also recorded as married (religious). By candlelight.' }]);
  });

  it('have the kind and the beginning of whatever tie an ending ends', () => {
    expect(partnersIn('1 EVEN\n2 TYPE Partnership\n2 DATE 1908\n1 DIV\n2 DATE 1920').ties).toEqual([{ kind: 'partner', ended: 'divorce', from: 1908, to: 1920 }]);
    expect(partnersIn('1 EVEN\n2 TYPE Partnership\n2 DATE 1908\n1 MARR\n2 DATE 1909\n1 DIV\n2 DATE 1920').ties).toEqual([{ kind: 'partner', ended: 'divorce', from: 1908, to: 1920 }, { kind: 'married', ended: 'divorce', from: 1909, to: 1920 }]);
    expect(partnersIn('1 ENGA\n2 DATE 1908\n1 DIV Y').ties).toEqual([{ kind: 'engaged', ended: 'divorce', from: 1908 }]);
  });

  it('are engaged until they marry, and may be again after they part', () => {
    expect(partnersIn('1 ENGA\n2 DATE 1908\n1 MARR\n2 DATE JUN 1909\n1 DIV\n2 DATE 1920\n1 ENGA\n2 DATE 1925').ties).toEqual([{ kind: 'engaged', from: 1908, to: '1909-06' }, { kind: 'married', ended: 'divorce', from: '1909-06', to: 1920 }, { kind: 'engaged', from: 1925 }]);
  });

  it('keep the tie that ended when only one can be written, and the other is in the report', () => {
    const cases: [string, object, RegExp][] = [
      ['1 MARR\n2 DATE 1909\n1 DIV\n2 DATE 1920\n1 MARR Y', { kind: 'married', ended: 'divorce', from: 1909, to: 1920 }, /as married, and nothing in it says that this certainly began after they had parted/],
      ['1 MARR\n2 DATE 1909\n1 DIV\n2 DATE 1909\n1 EVEN\n2 TYPE Partnership\n2 DATE 1909', { kind: 'married', ended: 'divorce', from: 1909, to: 1909 }, /\(partner, from 1909, to 1909, divorce\)/],
    ];
    for (const [events, tie, lost] of cases) {
      const { ties, report } = partnersIn(events);
      expect(ties, events).toEqual([tie]);
      expect([...report.list('links'), ...report.list('joined')].join('\n'), events).toMatch(lost);
    }
  });

  it('keep a tie that certainly began after every ending, before one that ended and has no date on which it began', () => {
    const cases: [string, object[], RegExp][] = [
      ['1 _SEPR\n2 DATE 1950\n1 MARR\n2 DATE 1955', [{ kind: 'married', from: 1955 }], /to 1950, separation/],
      ['1 MARR Y\n1 DIV\n2 DATE 1920\n1 MARR\n2 DATE 1925', [{ kind: 'married', from: 1925 }], /\(married, to 1920, divorce\)/],
      ['1 DIV\n2 DATE 1920\n1 MARR\n2 DATE 1925\n1 DIV\n2 DATE 1930\n1 MARR\n2 DATE 1940', [{ kind: 'married', ended: 'divorce', from: 1925, to: 1930 }, { kind: 'married', from: 1940 }], /\(married, to 1920, divorce\)/],
      ['1 MARR Y\n1 DIV\n2 DATE 1920\n1 ENGA\n2 DATE 1924\n1 MARR\n2 DATE 1925', [{ kind: 'engaged', from: 1924, to: 1925 }, { kind: 'married', from: 1925 }], /\(married, to 1920, divorce\)/],
    ];
    for (const [events, wanted, lost] of cases) {
      const { ties, report } = partnersIn(events);
      expect(ties, events).toEqual(wanted);
      expect(report.list('links').join('\n'), events).toMatch(lost);
    }
    // Not when the ending has no date, or the later tie has none, or might have begun before it.
    for (const events of ['1 MARR Y\n1 DIV Y\n1 MARR\n2 DATE 1925', '1 MARR Y\n1 DIV\n2 DATE 1920\n1 MARR Y', '1 MARR Y\n1 DIV\n2 DATE 1920\n1 MARR\n2 DATE ABT 1925', '1 MARR Y\n1 DIV\n2 DATE 1920\n1 MARR\n2 DATE 1920']) {
      for (const tie of partnersIn(events).ties as { ended?: string }[]) expect(tie.ended, events).toBeDefined();
    }
    // Nor beside an ending that the file marks as private.
    expect(partnersIn('1 MARR Y\n1 DIV\n2 DATE 1920\n2 RESN confidential\n1 MARR\n2 DATE 1925').ties).toEqual([]);
    // Nor beside anything else of theirs that it marks so, wherever the mark is.
    const ended = [{ kind: 'married', ended: 'divorce', to: 1920 }];
    expect(partnersIn('1 MARR Y\n2 RESN privacy\n1 DIV\n2 DATE 1920\n1 MARR\n2 DATE 1925').ties).toEqual(ended);
    expect(partnersIn('1 DIV\n2 DATE 1920\n2 RESN privacy\n1 DIV\n2 DATE 1920\n1 MARR\n2 DATE 1925').ties).toEqual(ended);
    expect(partnersIn('1 RESN confidential\n1 MARR Y', '1 _SEPR\n2 DATE 1920\n1 MARR\n2 DATE 1925').ties).toEqual([{ ended: 'separation', to: 1920 }]);
    // An engagement does not put out the marriage that it came to.
    expect(partnersIn('1 MARR Y\n1 DIV Y\n1 ENGA\n2 DATE 1935\n1 MARR\n2 DATE 1940').ties).toEqual([expect.objectContaining({ kind: 'married', ended: 'divorce' })]);
  });

  it('have an ending with no date that comes before their only marriage as the end of it, and the report says so', () => {
    const { ties, report } = partnersIn('1 DIV Y\n1 MARR\n2 DATE 1909');
    expect(ties).toEqual([{ kind: 'married', ended: 'divorce', from: 1909 }]);
    expect(report.list('joined')).toEqual([expect.stringMatching(/Thomas Ashdown.*Ellen Marsh.*married, from 1909.*“DIV Y”/)]);
    expect(partnersIn('1 DIV Y\n1 MARR\n2 DATE 1909\n1 MARR\n2 DATE 1925').ties).toEqual([{ kind: 'married', ended: 'divorce', from: 1909, note: 'Also recorded as married 1925.' }]);
  });

  it('have no tie that stands unless it certainly began after every ending, and the report says what became of it', () => {
    const cases: [string[], object[], RegExp | undefined][] = [
      [['1 MARR\n2 DATE 1950\n1 DIV\n2 DATE 1955\n1 MARR\n2 DATE 1970'], [{ kind: 'married', ended: 'divorce', from: 1950, to: 1955 }, { kind: 'married', from: 1970 }], undefined],
      [['1 MARR\n2 DATE 1950\n1 DIV\n2 DATE 1955', '1 MARR\n2 DATE ABT 1950'], [{ kind: 'married', ended: 'divorce', from: 1950, to: 1955, note: 'Also recorded as married about 1950.' }], /Ellen Marsh.*married, from about 1950/],
      [['1 MARR\n2 DATE 1950\n1 DIV Y\n1 MARR\n2 DATE 1970\n2 NOTE By candlelight.'], [{ kind: 'married', ended: 'divorce', from: 1950, note: 'Also recorded as married 1970. By candlelight.' }], /married, from 1970/],
      [['1 ENGA\n2 DATE 1948\n1 DIV Y\n1 MARR\n2 DATE 1950'], [{ kind: 'engaged', ended: 'divorce', from: 1948 }, { kind: 'married', ended: 'divorce', from: 1950 }], /married, from 1950.*“DIV Y”/],
      [['1 MARR\n2 DATE 1950\n1 DIV\n2 DATE 1955\n1 ENGA\n2 DATE ABT 1947'], [{ kind: 'married', ended: 'divorce', from: 1950, to: 1955 }, { kind: 'engaged', ended: 'divorce', from: 'about 1947', to: 1955 }], /engaged, from about 1947.*“DIV; DATE 1955”/],
      [['1 DIV\n2 DATE 1955\n1 MARR\n2 DATE 1955'], [{ kind: 'married', ended: 'divorce', from: 1955, to: 1955 }], /married, from 1955/],
      [['1 MARR\n2 DATE 1950\n1 DIV\n2 DATE 1955\n1 EVEN\n2 TYPE Partnership\n2 DATE ABT 1956\n1 EVEN\n2 TYPE Partnership\n2 DATE ABT 1957'], [{ kind: 'married', ended: 'divorce', from: 1950, to: 1955 }, { kind: 'partner', ended: 'divorce', from: 'about 1956', to: 1955, note: 'Also recorded as partners about 1957.' }], /partner, from about 1956/],
    ];
    for (const [families, wanted, said] of cases) {
      const { ties, report } = partnersIn(...families);
      expect(ties, families.join(' | ')).toEqual(wanted);
      if (said) expect(report.list('joined').join('\n'), families.join(' | ')).toMatch(said);
      else expect(report.list('joined'), families.join(' | ')).toEqual([]);
    }
  });

  it('have no tie that stands because an ending is private, and the report names the tie', () => {
    const hidden = '1 DIV\n2 DATE 1955\n2 RESN privacy';
    for (const events of [`${hidden}\n1 MARR\n2 DATE 1955`, `1 MARR\n2 DATE 1950\n${hidden}\n1 MARR\n2 DATE ABT 1956`]) {
      const { ties, report } = partnersIn(events);
      expect(ties, events).toEqual([]);
      expect([...report.list('joined'), ...report.list('marked')].join('\n'), events).toMatch(/married, from (?:1955|about 1956)/);
    }
    expect(partnersIn(`${hidden}\n1 MARR\n2 DATE 1970`).ties).toEqual([]);
  });

  it('have parted when another program says so in its own words or with its own tag', () => {
    const ends = {
      divorce: ['1 EVEN\n2 TYPE Ehescheidung', '1 EVEN\n2 TYPE Skilsmisse', '1 EVEN\n2 TYPE Skilsmässa', '1 FACT\n2 TYPE Divorce', '1 _DIV'],
      separation: ['1 EVEN\n2 TYPE Séparation', '1 EVEN\n2 TYPE Seperation', '1 EVEN\n2 TYPE Trennung', '1 EVEN\n2 TYPE Estranged', '1 FACT\n2 TYPE Separation', '1 _SEPR', '1 _SEPARATED'],
      unknown: ['1 EVEN\n2 TYPE Dissolution of marriage', '1 EVEN\n2 TYPE Civil partnership dissolved', '1 EVEN\n2 TYPE Marriage ended', '1 _MEND'],
    };
    for (const [how, lines] of Object.entries(ends)) for (const line of lines) expect(partnersIn(`1 MARR\n2 DATE 1909\n${line}`).ties, line).toEqual([{ kind: 'married', ended: how, from: 1909 }]);
    expect(partnersIn('1 MARR\n2 DATE 1909\n1 _DIV N').ties).toEqual([{ kind: 'married', from: 1909 }]);
    expect(partnersIn('1 FACT\n2 TYPE Partnership\n2 DATE 1908').ties).toEqual([{ kind: 'partner', from: 1908 }]);
  });

  it('are named in the report with each line of theirs that import does not understand', () => {
    const { ties, report } = partnersIn('1 MARR\n2 DATE 1909\n1 EVEN\n2 TYPE Split up\n2 DATE 1920\n1 FACT Attended a ball\n1 _STAT Not together');
    expect(ties).toEqual([{ kind: 'married', from: 1909 }]);
    expect(report.list('unknown')).toEqual(['“EVEN; TYPE Split up; DATE 1920”', '“FACT Attended a ball”', '“\\_STAT Not together”'].map((line) => expect.stringMatching(new RegExp(`Thomas Ashdown.*Ellen Marsh.*${line.replaceAll('\\', '\\\\')}`)) as unknown));
    const typed = partnersIn('1 MARR\n2 TYPE Divorced\n2 DATE 1909');
    expect(typed.ties).toEqual([{ kind: 'married', from: 1909 }]);
    expect(typed.report.list('unknown')).toEqual([expect.stringMatching(/Thomas Ashdown.*Ellen Marsh.*“MARR; TYPE Divorced; DATE 1909”/)]);
    expect(partnersIn('1 MARR\n2 TYPE Civil\n2 DATE 1909').report.list('unknown')).toEqual([]);
  });

  it('that the file marks as private have no tie, and parents and children still have theirs', () => {
    const { who, report, places } = imported(`${TWO}0 @I3@ INDI\n1 NAME Clara /Ashdown/\n0 @F1@ FAM\n1 RESN confidential\n1 HUSB @I2@\n1 WIFE @I1@\n1 CHIL @I3@\n1 MARR\n2 DATE 1909\n2 PLAC Wexley\n1 SOUR Register`);
    expect(who).toEqual({ 'ellen-marsh': { name: 'Ellen Marsh', line: 'Marsh' }, 'thomas-ashdown': { name: 'Thomas Ashdown', line: 'Ashdown' }, 'clara-ashdown': { name: 'Clara Ashdown', line: 'Ashdown', father: 'thomas-ashdown', mother: 'ellen-marsh' } });
    expect(places.size).toBe(0);
    expect(report.list('marked')).toEqual([expect.stringContaining('The family of “Thomas Ashdown”'), expect.stringContaining('“MARR; DATE 1909; PLAC Wexley”')]);
    expect(report.list('couples')).toEqual([]);
    expect(partnersIn('1 RESN privacy').ties).toEqual([]);
  });

  it('have nothing written of one event that the file marks as private, and are not left together by its absence', () => {
    const hidden = (event: string) => `${event}\n2 RESN privacy`;
    expect(partnersIn(`1 ENGA\n2 DATE 1908\n${hidden('1 MARR\n2 DATE 1909')}`).ties).toEqual([]);
    expect(partnersIn(`1 MARR\n2 DATE 1909\n${hidden('1 MARR\n2 DATE 1910')}`).ties).toEqual([{ kind: 'married', from: 1909 }]);
    for (const end of ['1 DIV\n2 DATE 1920', '1 DIV']) {
      const { ties, report } = partnersIn(`1 MARR\n2 DATE 1909\n${hidden(end)}`);
      expect(ties, end).toEqual([]);
      expect(report.list('marked').join('\n'), end).toMatch(/divorce of.*\n.*tie between.*married, from 1909/);
      expect(partnersIn(`1 MARR\n2 DATE 1909`, `1 RESN confidential\n${end}`).ties, end).toEqual([]);
      expect(partnersIn(`${hidden(end)}\n1 MARR\n2 DATE 1909`).ties, end).toEqual([]);
    }
    expect(partnersIn('1 MARR\n2 DATE 1909\n1 DIV\n2 DATE 1920', `1 RESN confidential\n1 DIV\n2 DATE 1920`, '1 MARR\n2 DATE 1925').ties).toEqual([{ kind: 'married', ended: 'divorce', from: 1909, to: 1920 }, { kind: 'married', from: 1925 }]);
  });

  it('are said in the report to have had a second ceremony, and an engagement that has no dates of its own', () => {
    const { ties, report } = partnersIn('1 ENGA Y\n1 MARR\n2 DATE 1 JUN 1909\n1 MARR\n2 DATE 3 JUN 1909');
    expect(ties).toEqual([{ kind: 'married', from: '1909-06-01', note: 'Also recorded as married 3 June 1909.' }]);
    expect(report.list('joined')).toEqual([expect.stringMatching(/2 times.*“MARR; DATE 3 JUN 1909”/), expect.stringMatching(/engaged/)]);
  });

  it('keep the marriage when only one tie can be written, whichever record it is in, and the rest are reported', () => {
    const { who, report } = imported(`${TWO}0 @F1@ FAM\n1 HUSB @I2@\n1 WIFE @I1@\n1 EVEN\n2 TYPE Partnership\n2 DATE 1905\n0 @F2@ FAM\n1 HUSB @I2@\n1 WIFE @I1@\n1 MARR Y`);
    expect(who['thomas-ashdown']!.partners).toEqual([{ id: 'ellen-marsh', kind: 'married' }]);
    expect(report.list('links')[0]).toMatch(/partner, from 1905/);
  });

  it('of whom the file names only one have their events in the report', () => {
    const { who, report } = imported(`${ELLEN}0 @F1@ FAM\n1 WIFE @I1@\n1 MARR\n2 DATE 1909\n2 PLAC Wexley\n1 DIV Y`);
    expect(who['ellen-marsh']).toEqual({ name: 'Ellen Marsh', line: 'Marsh' });
    expect(report.list('links')).toEqual([expect.stringContaining('“MARR; DATE 1909; PLAC Wexley”'), expect.stringContaining('“DIV Y”')]);
  });

  it('may have any number of events', () => {
    const { who } = couple('1 MARR Y\n'.repeat(200_000));
    expect(who['thomas-ashdown']!.partners).toEqual([{ id: 'ellen-marsh', kind: 'married' }]);
    expect(couple('1 EVEN\n2 TYPE Partnership\n'.repeat(200_000)).who['thomas-ashdown']!.partners).toEqual([{ id: 'ellen-marsh', kind: 'partner' }]);
    const days = Array.from({ length: 200_000 }, (_, i) => `1 MARR\n2 DATE ${1 + (i % 28)} ${['JAN', 'FEB', 'MAR'][Math.floor(i / 28) % 3]} ${1000 + (Math.floor(i / 84) % 900)}\n`);
    expect(couple(`1 MARR\n2 DATE 1999\n${days.join('')}`).who['thomas-ashdown']!.partners).toEqual([expect.objectContaining({ kind: 'married', from: '1000-01-01' })]);
  }, 30_000);

  it('have one end to a tie when the file gives several with nothing between, a divorce or an annulment before any other', () => {
    const cases: [string, object[]][] = [
      ['1 MARR\n2 DATE 1950\n1 DIVF\n2 DATE 1954\n1 DIV\n2 DATE 1955\n1 MARR\n2 DATE 1970', [{ kind: 'married', ended: 'divorce', from: 1950, to: 1955, note: 'Also recorded as ended by divorce 1954.' }, { kind: 'married', from: 1970 }]],
      ['1 MARR\n2 DATE 1950\n1 _SEPR\n2 DATE 1953\n1 DIV\n2 DATE 1955', [{ kind: 'married', ended: 'divorce', from: 1950, to: 1955, note: 'Also recorded as ended by separation 1953.' }]],
      ['1 MARR\n2 DATE 1950\n1 DIV\n2 DATE 1955\n1 EVEN\n2 TYPE Separation\n2 DATE 1956', [{ kind: 'married', ended: 'divorce', from: 1950, to: 1955, note: 'Also recorded as ended by separation 1956.' }]],
      ['1 MARR\n2 DATE 1950\n1 EVEN\n2 TYPE Ended by death\n2 DATE 1980\n1 DIV Y', [{ kind: 'married', ended: 'divorce', from: 1950, note: 'Also recorded as ended by death 1980.' }]],
      ['1 MARR\n2 DATE 1950\n1 EVEN\n2 TYPE Ended by death\n1 DIV\n2 DATE 1955', [{ kind: 'married', ended: 'divorce', from: 1950, to: 1955, note: 'Also recorded as ended by death.' }]],
      ['1 MARR\n2 DATE 1950\n1 DIV\n2 DATE 1955\n1 EVEN\n2 TYPE Ended by death\n2 DATE 1980', [{ kind: 'married', ended: 'divorce', from: 1950, to: 1955, note: 'Also recorded as ended by death 1980.' }]],
    ];
    for (const [events, wanted] of cases) {
      const { ties, report } = partnersIn(events);
      expect(ties, events).toEqual(wanted);
      expect(report.list('joined').join('\n'), events).toMatch(/more than one end/);
      expect(report.list('links'), events).toEqual([]);
    }
  });

  describe('have no tie that a sky shows as current, standing or ended by a death, unless it certainly began after they parted', () => {
      const DEATH = '1 EVEN\n2 TYPE Ended by death';

    it('in each of these', () => {
      const cases: [string, object[]][] = [
        [`1 DIV Y\n${DEATH}\n1 MARR Y`, [{ kind: 'married', ended: 'divorce' }]],
        [`1 DIV\n2 DATE 1950\n${DEATH}\n1 MARR Y`, [{ kind: 'married', ended: 'divorce', to: 1950 }]],
        [`1 EVEN\n2 TYPE Partnership\n2 DATE 1940\n1 MARR\n2 DATE 1950\n${DEATH}\n2 DATE 1980\n1 DIV Y`, [{ kind: 'partner', ended: 'divorce', from: 1940 }, { kind: 'married', ended: 'divorce', from: 1950 }]],
        [`1 DIV Y\n1 MARR Y\n${DEATH}`, [{ kind: 'married', ended: 'divorce' }]],
        [`1 MARR\n2 DATE 1950\n1 DIV\n2 DATE 1955\n1 MARR\n2 DATE 1960\n${DEATH}\n2 DATE 1980`, [{ kind: 'married', ended: 'divorce', from: 1950, to: 1955 }, { kind: 'married', ended: 'death', from: 1960, to: 1980 }]],
        [`1 MARR\n2 DATE 1950\n${DEATH}\n2 DATE 1980`, [{ kind: 'married', ended: 'death', from: 1950, to: 1980 }]],
        [`1 _MEND\n2 DATE 1925\n${DEATH}\n1 MARR Y`, [{ kind: 'married', ended: 'unknown', to: 1925 }]],
        [`1 MARR\n2 DATE 1950\n${DEATH}\n2 DATE 1980\n1 EVEN\n2 TYPE Ended`, [{ kind: 'married', ended: 'unknown', from: 1950 }]],
      ];
      for (const [events, wanted] of cases) expect(partnersIn(events).ties.map((tie) => ({ ...tie, note: undefined })), events).toEqual(wanted);
    });

    type Event = { line: string; dated: boolean; is: 'start' | 'parting' | 'death' };
    const EVENTS: Event[] = [
      { line: '1 MARR', dated: true, is: 'start' },
      { line: '1 MARR Y', dated: false, is: 'start' },
      { line: '1 ENGA', dated: true, is: 'start' },
      { line: '1 EVEN\n2 TYPE Partnership', dated: true, is: 'start' },
      { line: '1 DIV', dated: true, is: 'parting' },
      { line: '1 DIV Y', dated: false, is: 'parting' },
      { line: '1 EVEN\n2 TYPE Separation', dated: true, is: 'parting' },
      { line: '1 EVEN\n2 TYPE Ended', dated: false, is: 'parting' },
      { line: DEATH, dated: true, is: 'death' },
      { line: DEATH, dated: false, is: 'death' },
    ];

    const longer = (stories: Event[][]) => stories.flatMap((story) => EVENTS.map((event) => [...story, event]));

    /** How many ties these stories have that a sky shows as current, each of them checked. Each event is five years after the one before in the file when it has a date, and then five years before. */
    const currentIn = (stories: Event[][]): number => {
      let current = 0;
      for (const [story, yearAt] of stories.flatMap((story) => [(at: number) => 1950 + 5 * at, (at: number) => 1950 - 5 * at].map((years) => [story, years] as const))) {
        const text = story.map(({ line, dated }, at) => (dated ? `${line}\n2 DATE ${yearAt(at)}` : line)).join('\n');
        const certainlyAfter = (from: unknown, kinds: Event['is'][]) => story.every(({ is, dated }, at) => !kinds.includes(is) || (dated && typeof from === 'number' && yearAt(at) < from));
        for (const tie of partnersIn(text).ties as { ended?: string; from?: unknown; to?: unknown }[]) {
          const isStanding = tie.ended === undefined && tie.to === undefined;
          if (!isStanding && tie.ended !== 'death') continue;
          current++;
          expect(certainlyAfter(tie.from, isStanding ? ['parting', 'death'] : ['parting']), `${text.replaceAll('\n', ' | ')} gave ${JSON.stringify(tie)}`).toBe(true);
        }
      }
      return current;
    };

    it('in every story of up to four events', () => {
      let stories: Event[][] = [[]];
      let current = 0;
      for (let length = 1; length <= 4; length++) current += currentIn((stories = longer(stories)));
      expect(current).toBeGreaterThan(5000);
    }, 120_000);

    // The stories of five events, in as many tests as there are events to begin with: a test that runs for a minute or more fails the whole run on a slow machine.
    it.each(EVENTS.map((first, at) => [at + 1, first.line.replaceAll('\n', ' | ') + (first.dated ? ' with a date' : ''), first] as const))('in every story of five events (%i of 10), those that begin with %s', (_at, _line, first) => {
      const current = currentIn(longer(longer(longer(longer([[first]])))));
      // Nothing that follows a parting with no date is certainly after it.
      if (first.is === 'parting' && !first.dated) expect(current).toBe(0);
      else expect(current).toBeGreaterThan(1000);
    }, 120_000);
  });

  it('may have any number of people and of notes, with a report that names each', () => {
    const { report } = imported(Array.from({ length: 200_000 }, (_, i) => `0 @I${i}@ INDI\n1 NAME Ellen /Marsh/\n`).join(''));
    expect(writeReport('marsh.ged', { skipped: [], skippedCount: 0, remarks: [] } as never, { people: 200_000, places: 0, ties: 0 }, report).length).toBeGreaterThan(200_000);
    const again = Array.from({ length: 150_000 }, (_, i) => `1 MARR Y\n2 NOTE Entry ${i}.\n`).join('');
    expect(couple(`1 MARR\n2 DATE 1950\n1 DIV\n2 DATE 1955\n1 MARR\n2 DATE ABT 1960\n${again}`).who['thomas-ashdown']!.partners).toHaveLength(1);
  }, 30_000);

  it('may have any number of repeats of one event, each with a note of its own', () => {
    const { who } = couple(Array.from({ length: 80_000 }, (_, i) => `1 MARR\n2 DATE 1950\n2 NOTE Entry ${i}.\n`).join(''));
    expect((who['thomas-ashdown']!.partners as { note: string }[])[0]!.note).toMatch(/^Entry 0\. Entry 1\. .* Entry 79999\.$/);
    const undecided = Array.from({ length: 80_000 }, (_, i) => `1 EVEN\n2 TYPE Partnership\n2 DATE ABT ${1800 + (i % 100)}\n`).join('');
    expect(couple(`1 DIV Y\n${undecided}`).who['thomas-ashdown']!.partners).toHaveLength(1);
  }, 10_000);
});

describe('kinlight import', () => {
  it('writes a family that checks clean, with a copy of the file and the report', async () => {
    const content = ged(`${TWO}1 OBJE\n2 FILE ../../etc/passwd\n1 BAPL\n2 DATE 1900\n1 _MILT x\n1 BIRT\n2 DATE 11 FEB 1699/00`);
    const { code, out, dir } = await runImport(content, { args: ['--title', 'The Marshes: a family'] });
    expect(code, out.text()).toBe(0);
    expect(await listFiles(dir)).toEqual(['.gitignore', 'kinlight.yaml', 'people/ellen-marsh.md', 'people/thomas-ashdown.md', 'research/import-report.md', 'research/marsh.ged']);
    expect(await readFile(join(dir, 'research', 'marsh.ged'), 'utf8')).toBe(content);
    expect(await readFile(join(dir, 'kinlight.yaml'), 'utf8')).toBe('kinlight: 2\ntitle: "The Marshes: a family"\nliving:\n  show: name-only\nstart:\n  - ellen-marsh\n');
    const report = await readFile(join(dir, 'research', 'import-report.md'), 'utf8');
    for (const said of ['`INDI.BAPL`: 1', '`INDI._MILT`: 1', '`INDI.OBJE`: 1', '“../../etc/passwd”', '“11 FEB 1699/00”, because it gives two years']) expect(report).toContain(said);
    expect(out.text()).toContain('2 people');
    expect(out.text()).toContain(join(dir, 'research', 'import-report.md'));
    expect(await errorsIn(dir)).toEqual([]);
  });

  it('refuses a folder with anything in it, a file, a link and the folder it is run in, and changes nothing', async () => {
    const parent = await tempDir();
    await writeFile(join(parent, 'a.ged'), ged(ELLEN));
    await mkdir(join(parent, 'full'));
    await writeFile(join(parent, 'full', 'mine.txt'), 'mine');
    await mkdir(join(parent, 'empty'));
    await symlink(join(parent, 'empty'), join(parent, 'link'));
    const before = await listFiles(parent);
    for (const [to, why] of [['full', /already has files/], ['a.ged', /is a file/], ['link', /symbolic link/], ['.', /new folder/], ['a.ged/x', /cannot be used/]] as const) {
      const out = io(parent);
      expect(await main(['import', 'a.ged', to], out), to).toBe(1);
      expect(out.text(), to).toMatch(why);
    }
    expect(await listFiles(parent)).toEqual(before);
    expect(await main(['import', 'a.ged', 'empty'], io(parent))).toBe(0);
  });

  it('says what is wrong with a file it cannot use, and writes nothing', async () => {
    for (const [content, why] of [['hello', /not a GEDCOM file/], [ged('0 @S1@ SOUR'), /no people/]] as const) {
      const { code, out, parent } = await runImport(content);
      expect(code).toBe(1);
      expect(out.text()).toMatch(why);
      expect(await listFiles(parent)).toEqual(['marsh.ged']);
    }
    const out = io(await tempDir());
    expect(await main(['import', 'none.ged', 'fam'], out)).toBe(1);
    expect(out.text()).toMatch(/does not exist/);
    expect(await main(['import', 'none.ged'], io('/'))).toBe(2);
  });

  it('leaves out a story too long to be one, whole, and names it in the report', async () => {
    const { code, out, dir } = await runImport(ged(`${TWO}1 NOTE ${'['.repeat(5_000_000)}\n0 @I3@ INDI\n1 NAME Ruth /Carver/\n1 NOTE ${'['.repeat(100_000)}`));
    expect(code, out.text()).toBe(0);
    expect(await readFile(join(dir, 'people', 'thomas-ashdown.md'), 'utf8')).toBe('---\nname: Thomas Ashdown\nline: Ashdown\n---\n');
    expect(await readFile(join(dir, 'people', 'ruth-carver.md'), 'utf8')).toContain('\\['.repeat(100_000));
    expect(await readFile(join(dir, 'research', 'import-report.md'), 'utf8')).toMatch(/Thomas Ashdown.*5,000,000 characters/);
  }, 60_000);

  it('refuses a file that would make a folder too large, whichever line repeats a note, and writes nothing', async () => {
    const shared = `0 @N1@ NOTE ${'bees and hens '.repeat(7000)}\n`;
    for (const line of ['1 NOTE @N1@', '1 SOUR A Bible\n2 NOTE @N1@']) {
      const { code, out, parent } = await runImport(ged(`${Array.from({ length: 3000 }, (_, i) => `0 @I${i}@ INDI\n1 NAME Ellen /Marsh/\n${line}`).join('\n')}\n${shared}`));
      expect(code).toBe(1);
      expect(out.text()).toMatch(/more than 200 MB/);
      expect(await listFiles(parent)).toEqual(['marsh.ged']);
      expect(await readdir(parent)).toEqual(['marsh.ged']);
    }
  }, 60_000);

  it('keeps the copy of the file inside research under a name every system allows', async () => {
    for (const [name, kept] of [['import-report.md', 'import-report.ged'], ['con.ged', 'family-con.ged'], ['..ged', 'family.ged'], ['a:b*.GED', 'a-b.ged']] as const) {
      const { code, dir, out } = await runImport(ged(ELLEN), { name });
      expect(code, out.text()).toBe(0);
      expect((await listFiles(dir)).filter((path) => path.startsWith('research/')), name).toEqual([`research/${kept}`, 'research/import-report.md'].sort());
    }
  });
});

it('any text at all is the same text once it has been made a story', () => {
  const parts = ['\\', '*', '_', '[', ']', '[[', '<', '>', '&', '#', '1.', '1)', '-', '+', '=', '~', '`', '|', '!', '(', ')', ' ', '\n', '\n\n', 'a', 'amp;', '&#35;', 'http://x.y', '\t', ':', '    ', '<!--', '"'];
  const words = (text: string) => text.replace(/\s+/g, ' ').trim();
  for (let seed = 0; seed < 20_000; seed++) {
    const { below, pick } = picker(seed);
    const text = Array.from({ length: 1 + below(9) }, () => pick(parts)).join('');
    const problems: never[] = [];
    const { paragraphs, links } = compileMarkdown(escapeStory(text), problems);
    const said = paragraphs.map((runs) => words(runs.map((run) => run.text).join('')));
    expect({ said, links, problems }, JSON.stringify(text)).toEqual({ said: text.split(/\n[^\S\n]*\n/).map(words).filter(Boolean), links: [], problems: [] });
    expect(paragraphs.flat().some((run) => run.strong || run.em || run.href !== undefined), JSON.stringify(text)).toBe(false);
  }
});
