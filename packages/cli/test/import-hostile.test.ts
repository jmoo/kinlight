import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { errorsIn, picker, runImport } from './gedcom.js';
import { listFiles, readAll } from './helpers.js';

const TEXT = [
  'Ellen /Marsh/', 'Ellen /Marsh/', 'Thomas /Ashdown/ Jr.', '/Carver/', '//', '', ' ', '/', 'x', 'X-Ray /X/', 'Ellen 1950 /Marsh/', '1950', '---', '...', '--- |', '- a: b', '{ id: x }', '[a, b]', '"quoted', "it's", '# heading', '> quote', '* list', '1. list', '1) list',
  '[[ellen-marsh]]', '[[nobody|Nobody]]', '\\[[x]]', '\\\\[[x]]', '[a](javascript:alert(1))', '![a](b.png)', '<script>alert(1)</script>', '<!-- x', '<https://example.org>', 'https://example.org/a_b_', '&lt;b&gt;', '&amp;lt;', '**bold', '__proto__', 'constructor', 'null', 'true', '~', '0x10', '1e3', '.inf', '%TAG', '!!js/function x', '&anchor', '*alias', '| ', '\u0000', 'a\u0000b', '\u001b[31mred', '\u202eabc', '\u200b', '\ufeff', '\ufdd00\ufdd1', '\ufffe', '\ud800', '家族', 'Ælfgifu Þórsdóttir', '\u0301', '\u2028x\u2029', '\u0085', 'a\tb', '@@I1@@', '@I1@ x', '../../etc/passwd', 'C:\\x', '~~~', '```', '=== ', '***', '+ x', '\\', ':', 'a: b', 'a #b', '\u{1f600}'.repeat(200), 'Hill, '.repeat(60),
];
const DATES = [
  '1886', '27 APR 1886', 'APR 1886', '30 FEB 1886', '31 JUN 1886', 'ABT 1886', 'BEF 1886', 'AFT 1886', 'CAL 1886', 'EST 27 APR 1886', 'BET 1880 AND 1886', 'BET 1886 AND 1880', 'BET ABT 1880 AND 1886', 'FROM 1880 TO 1886', 'FROM 1886', 'TO 1880', '1648/49', '11 FEB 1699/00', '44 B.C.', '0', '0000', '00', '5', '99', '0099', '850', '9999', '10000', '99999999999', '-5', '(about harvest)', 'INT 1886 (a guess)', '@#DJULIAN@ 1 JAN 1700', '@#DHEBREW@ 1 TSH 5600', '@#DGREGORIAN@ 1886', '@#DFRENCH R@ 1 VEND 3', 'JULIAN 1700', '1886-04-27', '4/27/1886', '29 FEB 1700', '29 FEB 1800', '0 JAN 1886', '32 JAN 1886', 'abt. 1886', 'Unknown', '', 'BET 1886 AND', 'AND 1886', '1886..1890',
];
const EVENTS = ['BIRT', 'DEAT', 'BURI', 'RESI', 'OCCU', 'ADOP', 'CENS', 'EVEN', 'FACT', 'BAPL', '_MILT', 'CHAN'];
const COUPLE = ['MARR', 'MARR', 'ENGA', 'DIV', 'ANUL', 'EVEN', 'FACT', '_DIV', '_STAT', 'NO', 'MARB'];
const TYPES = ['Partnership', 'couple', 'Separation', 'Trennung', 'Ended', 'Ended by death', 'Associated place', 'Place in their life', 'not known', 'civil', ''];
const JUNK = ['junk', '1', '99 NAME x', '100 NAME x', '-1 NAME', '1  NAME  x ', '7 NAME deep', '0', '1 @X@', '0 @I1@', '\u0000', '2 CONT', '3 CONC x', '0 TRLR', '0 HEAD', '01 NAME x', '1 NA-ME x', 'x'.repeat(5000), '1 NOTE @N1@', '1 name lower', '0 @ @ INDI', '2 DATE 1886'];

/** A GEDCOM file of a few people and families whose every line may be wrong. */
function hostile(seed: number): string {
  const { below, chance, pick } = picker(seed);
  const seven = chance(0.35);
  const lines = ['0 HEAD', ...(chance(0.9) ? ['1 GEDC', `2 VERS ${seven ? '7.0' : pick(['5.5.1', '5.5', '5.5.5', '4.0', ''])}`] : []), ...(chance(0.8) ? ['1 CHAR UTF-8'] : [])];
  const people = 1 + below(7);
  const families = below(6);
  const wild = chance(0.5) ? 0.12 : 0.01;
  const person = () => (chance(wild) ? pick(['@I99@', '@VOID@', '@F1@', '@N1@', '@I1', 'I1', '']) : `@I${1 + below(people)}@`);
  const fam = () => (chance(wild) ? pick(['@F99@', '@VOID@', '@I1@', 'F1']) : `@F${1 + below(Math.max(1, families))}@`);
  const text = () => (chance(wild * 4) ? pick(TEXT) : pick(TEXT.slice(0, 4)));
  const junk = () => {
    if (chance(wild)) lines.push(pick(JUNK));
  };
  const under = (level: number) => {
    if (chance(0.6)) lines.push(`${level} DATE ${pick(DATES)}`);
    if (seven && chance(0.1)) lines.push(`${level + 1} PHRASE ${text()}`);
    if (chance(0.3)) lines.push(`${level} PLAC ${text()}`, ...(chance(0.5) ? [`${level + 1} MAP`, `${level + 2} LATI ${pick(['N1.5', 'S90', 'N91', 'x', '', '-5'])}`, `${level + 2} LONG ${pick(['E1', 'W180', 'E181', 'W0', 'N5'])}`] : []));
    if (chance(0.2)) lines.push(`${level} TYPE ${pick(TYPES)}`);
    if (chance(0.15)) cite(level);
    if (chance(0.1)) note(level);
    if (chance(0.05)) lines.push(`${level} RESN ${pick(['confidential', 'privacy', 'locked'])}`);
    junk();
  };
  const note = (level: number) => {
    lines.push(chance(0.2) ? `${level} NOTE @N1@` : chance(0.2) ? `${level} SNOTE @N1@` : `${level} NOTE ${text()}`);
    if (seven && chance(0.4)) lines.push(`${level + 1} MIME text/html`);
    for (let i = below(4); i > 0; i--) lines.push(`${level + 1} ${pick(['CONT', 'CONC'])} ${text()}`);
    if (chance(0.01)) lines.push(`${level + 1} CONC ${pick(['[', '*', '> ', '<b>', '\\', '&amp;', '[[', '_a_ ']).repeat(20000)}`);
  };
  const cite = (level: number) => {
    lines.push(`${level} SOUR ${pick(['@S1@', '@S1@', '@S9@', '@I1@', text()])}`);
    if (chance(0.5)) lines.push(`${level + 1} PAGE ${text()}`);
  };
  for (let i = 1; i <= people; i++) {
    lines.push(`0 @I${chance(wild / 3) ? 1 : i}@ INDI`);
    for (let n = chance(0.05) ? 0 : 1 + below(2); n > 0; n--) lines.push(`1 NAME ${text()}`, ...(chance(0.1) ? [`2 GIVN ${text()}`, `2 SURN ${text()}`] : []), ...(chance(0.1) ? [`2 TYPE ${pick(TYPES)}`] : []));
    if (chance(0.8)) lines.push(`1 SEX ${pick(['M', 'F', 'X', 'U', 'f', '', 'MF'])}`);
    for (let n = below(5); n > 0; n--) {
      const event = pick(EVENTS);
      lines.push(`1 ${event} ${pick(['', '', 'Y', 'N', text()])}`);
      under(2);
      if ((event === 'ADOP' || event === 'BIRT') && chance(0.7)) lines.push(`2 FAMC ${fam()}`, ...(chance(0.5) ? [`3 ADOP ${pick(['HUSB', 'WIFE', 'BOTH', 'x'])}`] : []));
    }
    for (let n = below(4); n > 0; n--) lines.push(`1 FAMC ${fam()}`, ...(chance(0.6) ? [`2 PEDI ${pick(['birth', 'adopted', 'foster', 'sealing', 'OTHER', 'BIRTH', ''])}`] : []), ...(chance(0.1) ? [`2 STAT ${pick(['disproven', 'challenged'])}`] : []), ...(chance(0.1) ? [`2 NOTE ${text()}`] : []));
    if (chance(0.3)) lines.push(`1 FAMS ${fam()}`);
    if (chance(0.3)) lines.push(`1 ASSO ${person()}`, `2 ${pick(['RELA', 'ROLE'])} ${pick(['guardian', 'Step-parent', 'carer', 'foster mother', 'godparent', '__proto__', ''])}`);
    if (chance(0.4)) note(1);
    if (chance(0.3)) cite(1);
    if (chance(0.1)) lines.push('1 OBJE', `2 FILE ${pick(['../../../etc/passwd', '/etc/passwd', 'https://example.org/x.jpg', ''])}`);
    if (chance(0.05)) lines.push('1 RESN confidential');
    junk();
  }
  for (let i = 1; i <= families; i++) {
    lines.push(`0 @F${chance(wild / 3) ? 1 : i}@ FAM`);
    if (chance(0.8)) lines.push(`1 HUSB ${person()}`);
    if (chance(0.8)) lines.push(`1 WIFE ${person()}`);
    if (chance(0.1)) lines.push(`1 ${pick(['HUSB', 'WIFE'])} ${person()}`);
    for (let n = below(3); n > 0; n--) lines.push(`1 CHIL ${person()}`, ...(chance(0.2) ? [`2 ${pick(['_FREL', '_MREL'])} ${pick(['Natural', 'Step', 'adopted', 'Guardian', 'x', '__proto__'])}`] : []));
    if (chance(0.05)) lines.push('1 RESN confidential');
    for (let n = below(5); n > 0; n--) {
      const event = pick(COUPLE);
      lines.push(`1 ${event} ${event === 'NO' ? 'MARR' : pick(['', 'Y', 'N'])}`);
      under(2);
    }
    junk();
  }
  if (chance(0.7)) lines.push('0 @S1@ SOUR', `1 ${pick(['TITL', 'ABBR', 'AUTH', 'PUBL'])} ${text()}`, `1 PUBL ${pick(['https://example.org/a', 'javascript:alert(1)', 'https://', 'http://[', 'https://a@b'])}`);
  if (chance(0.7)) lines.push(`0 @N1@ ${seven ? 'SNOTE' : 'NOTE'} ${text()}`, `1 CONT ${text()}`);
  if (chance(0.9)) lines.push('0 TRLR');
  return `${lines.join(pick(['\n', '\r\n', '\r']))}\n`;
}

const FILES = 3000;
const PARTS = 6;

for (let part = 0; part < PARTS; part++) {
  it(`whatever a GEDCOM file holds, import writes a family with no errors or nothing at all (${part + 1} of ${PARTS})`, async () => {
    let written = 0;
    for (let seed = part; seed < FILES; seed += PARTS) {
      const { code, out, parent, dir } = await runImport(hostile(seed));
      expect(out.text(), `seed ${seed}`).not.toContain('bug in kinlight');
      if (code === 0) {
        written++;
        expect(await errorsIn(dir), `seed ${seed}`).toEqual([]);
        expect((await listFiles(parent)).filter((path) => !path.startsWith('fam/')), `seed ${seed}`).toEqual(['marsh.ged']);
      } else {
        expect(await listFiles(parent), `seed ${seed}: ${out.text()}`).toEqual(['marsh.ged']);
      }
    }
    expect(written).toBeGreaterThan((FILES / PARTS) * 0.95);
  }, 120_000);
}

it('import writes byte for byte the same folder from the same file', async () => {
  for (let seed = 0; seed < 40; seed++) {
    const [first, second] = [await runImport(hostile(seed)), await runImport(hostile(seed))];
    if (first.code !== 0) continue;
    expect(await readAll(first.dir), `seed ${seed}`).toEqual(await readAll(second.dir));
  }
});

it('import of random bytes after a GEDCOM header leaves a family with no errors or nothing', async () => {
  for (let seed = 0; seed < 200; seed++) {
    const { below } = picker(seed);
    const bytes = Buffer.concat([Buffer.from('0 HEAD\n1 GEDC\n2 VERS 5.5.1\n1 CHAR ANSI\n0 @I1@ INDI\n1 NAME '), Buffer.from(Array.from({ length: 400 }, () => below(256))), Buffer.from('\n0 @I2@ INDI\n1 NAME Ellen /Marsh/\n')]);
    const { code, out, dir } = await runImport(bytes);
    expect(out.text(), `seed ${seed}`).not.toContain('bug in kinlight');
    if (code === 0) expect(await errorsIn(dir), `seed ${seed}`).toEqual([]);
    else await expect(access(join(dir, 'kinlight.yaml'))).rejects.toThrow();
  }
});
