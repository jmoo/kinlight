import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PublishLevel } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { compileFamily } from '../src/compile/index.js';
import { parseGedcom } from '../src/gedcom/read.js';
import { GedcomWriter } from '../src/gedcom/write.js';
import { main } from '../src/main.js';
import { stringify } from 'yaml';
import { picker, runExport } from './gedcom.js';
import { ashdown, family, io, listFiles, person, tempDir } from './helpers.js';

const records = (text: string) => text.split(/\n(?=0 )/);
const block = (text: string, holds: string) => records(text).find((record) => record.includes(holds))!;

/** Two living people, and one who has died, with every word named for the least that must be shown for it to be published. */
const guarded = (show: PublishLevel) =>
  family({
    'kinlight.yaml': `kinlight: 2\ntitle: The Marshes\nliving: { show: ${show} }\n`,
    'places.yaml': 'home: { name: FULL-HOME, lat: 1.2345, lon: 2, within: county }\ncounty: { name: FULL-COUNTY }\nwork: { name: FULL-WORK }\nstory: { name: FULL-STORY-PLACE }\nspare: { name: NEVER-PLACE }\nopen: { name: Wexley }\n',
    'people/ellen-marsh.md': person(
      `name: Ellen Marsh
aka: [TREE-AKA]
sex: f
living: true
born: 1961-02-03
tagline: TAGLINE-ELLEN
line: Marsh
father: { id: thomas-marsh, evidence: record, note: FULL-PARENT }
place: home
places: [{ id: work, note: FULL-WHY }]
tags: [miller]
evidence_note: FULL-EVIDENCE
sources: [{ title: FULL-SOURCE, note: FULL-PAGE, url: https://example.org/FULL-URL }]
raised_by: [{ id: ruth-carver, kind: guardian, from: 1963, to: 1971, note: FULL-CARE }]
partners:
  - { id: owen-carver, kind: married, from: 1983, to: 1989, ended: divorce, note: FULL-TIE }
  - { id: ruth-carver, kind: partner, from: 1991, note: FULL-SECOND }`,
      'FULL-STORY by [[story]] and [[owen-carver]].\n',
    ),
    'people/owen-carver.md': person('name: Owen Carver\nborn: 1959'),
    'people/ruth-carver.md': person('name: Ruth Carver\nborn: 1902\ndied: 1995\nplace: open\nsources: [{ title: Parish register }]\nraised_by: [{ id: owen-carver, kind: step, from: 1965, note: FULL-OTHER-CARE }]', 'She kept bees with [[ellen-marsh]].'),
    'people/thomas-marsh.md': person('name: Thomas Marsh\nliving: false'),
  });

const FULL = ['FULL-HOME', 'FULL-COUNTY', 'FULL-WORK', 'FULL-STORY-PLACE', 'FULL-WHY', 'FULL-SOURCE', 'FULL-PAGE', 'FULL-URL', 'FULL-CARE', 'FULL-OTHER-CARE', 'FULL-TIE', 'FULL-SECOND', 'FULL-STORY by', '1.2345', '1961', '1959', '1963', '1971', '1965', '1983', '1989', '1991'];
const TREE = ['TREE-AKA', 'guardian', 'step-parent', 'DIV Y'];
const NEVER = ['NEVER-PLACE', 'TAGLINE-ELLEN', 'FULL-EVIDENCE', 'FULL-PARENT', 'miller', 'ellen-marsh'];

describe('without --with-living, the file holds nothing the bundle would not publish', () => {
  const expected: Record<PublishLevel, { has: string[]; lacks: string[] }> = {
    'name-only': { has: [], lacks: [...TREE, ...FULL] },
    tree: { has: TREE, lacks: FULL },
    tagline: { has: TREE, lacks: FULL },
    full: { has: [...TREE.filter((word) => word !== 'DIV Y'), ...FULL], lacks: [] },
  };

  for (const show of PublishLevel.options) {
    it(`at ${show}`, async () => {
      const dir = await guarded(show);
      const { text, code, out } = await runExport(dir);
      expect(code, out.text()).toBe(0);
      const holds = (word: string) => text.includes(word);
      expect(expected[show].has.filter((word) => !holds(word))).toEqual([]);
      expect([...expected[show].lacks, ...NEVER].filter(holds)).toEqual([]);

      const { bundle } = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache') });
      const published = bundle!.files.map((file) => String(file.bytes)).join('\n');
      const words = (text.match(/[A-Z]+-[A-Z-]+\b|\b1[89]\d\d\b/g) ?? []).filter((word) => !['UTF-', 'LINEAGE-LINKED'].includes(word));
      expect(words.filter((word) => !published.includes(word))).toEqual([]);
      expect(text).toContain('She kept bees with Ellen Marsh.');
    });
  }

  it('at name-only a living person’s record is their name, sex and family links, and their ties have no dates', async () => {
    const { text } = await runExport(await guarded('name-only'));
    const ellen = block(text, '1 NAME Ellen /Marsh/');
    expect(ellen.split('\n').slice(1).map((line) => line.replace(/@.*@/, '@@'))).toEqual(['1 NAME Ellen /Marsh/', '1 SEX F', '1 FAMC @@', '2 PEDI birth', '1 FAMS @@', '1 ASSO @@', '2 RELA carer']);
    for (const fam of records(text).filter((record) => / FAM\n/.test(record))) expect(fam).not.toMatch(/DATE|NOTE|DIV/);
  });

  it('is the same file whatever the living people’s own files hold beyond that', async () => {
    const dir = await guarded('name-only');
    const before = (await runExport(dir)).text;
    await writeFile(join(dir, 'people', 'ellen-marsh.md'), person('name: Ellen Marsh\nsex: f\nliving: true\nline: Marsh\nfather: thomas-marsh\nraised_by: [ruth-carver]\npartners: [{ id: ruth-carver, kind: partner }]'));
    await writeFile(join(dir, 'people', 'owen-carver.md'), person('name: Owen Carver'));
    expect((await runExport(dir)).text).toBe(before);
  });

  describe('and what the command prints is the same whenever the sky is', () => {
    const printed = async (files: Record<string, string>) => {
      const dir = await family(files);
      const { bundle } = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache') });
      const { out, path, code } = await runExport(dir);
      expect(code, out.text()).toBe(0);
      return { sky: bundle!.files.map((file) => String(file.bytes)).join('\n'), said: out.text().replace(path, 'out.ged') };
    };
    const expectSame = async (first: Record<string, string>, second: Record<string, string>, why = '') => {
      const [a, b] = [await printed(first), await printed(second)];
      if (a.sky !== b.sky) return false;
      expect(a.said, why).toBe(b.said);
      return true;
    };

    it('though a living mother’s link has a grade and a note', async () => {
      const clara = (mother: string) => ({ 'people/clara-marsh.md': person(`name: Clara Marsh\nborn: 1950\ndied: 2001\nmother: ${mother}`), 'people/ellen-marsh.md': person('name: Ellen Marsh\nliving: true') });
      expect(await expectSame(clara('{ id: ellen-marsh, evidence: family, note: Told that she was adopted. }'), clara('ellen-marsh'))).toBe(true);
    });

    it('though only one family says that someone has died', async () => {
      expect(await expectSame({ 'people/a.md': person('name: Ellen Marsh') }, { 'people/a.md': person('name: Ellen Marsh\nliving: false') })).toBe(true);
    });

    it('though the living have dates that a check would warn of', async () => {
      const ellen = (more: string) => ({ 'people/a.md': person(`name: Ellen Marsh\nliving: true${more}`), 'people/b.md': person('name: Clara Marsh\nliving: true\nmother: a') });
      expect(await expectSame(ellen('\nborn: 1850'), ellen(''))).toBe(true);
    });

    it('whatever one thing is left out of a family', async () => {
      let same = 0;
      for (let seed = 0; seed < 400; seed++) {
        const { below, chance, pick } = picker(seed);
        const ids = ['ada', 'bram', 'cora', 'dan'];
        const people = ids.map((id, i) => {
          const older = ids.slice(i + 1);
          const front: Record<string, unknown> = { name: `${id} Marsh`, ...pick([{ living: true }, { living: false }, { died: 1950 }, {}]) };
          const extra: Record<string, unknown> = {
            publish: pick(['name-only', 'tree', 'tagline', 'full']), line: 'Carver', short: 'Al', brief: 'Allie', aka: ['Lee'], tagline: 'Kept bees.', evidence_note: 'Told.', born: 1960, place: 'mill', tags: ['bees'],
            clippings: [{ source: 'Wexley Post', quote: 'Bees.' }], wanted: [{ title: 'A will' }], media: [{ kind: 'photo', title: 'Bees', url: 'https://example.org/' }], sources: [{ title: 'Register' }], places: ['corran'],
            ...(older.length > 0 && { mother: { id: older[0], evidence: 'record', note: 'By the register.' }, raised_by: [{ id: older.at(-1), kind: pick(['foster', 'adoptive', 'step']), from: 1970, note: 'By deed.' }], partners: [{ id: older.at(-1), kind: 'married', from: 1980, ...(chance(0.5) && { ended: 'divorce' }), note: 'By license.' }] }),
          };
          for (const [key, value] of Object.entries(extra)) if (chance(0.5)) front[key] = value;
          return { id, front };
        });
        const files = () => ({ 'places.yaml': 'mill: { name: Millbrook, tagline: A mill. }\ncorran: { name: Corran }\n', ...Object.fromEntries(people.map(({ id, front }) => [`people/${id}.md`, person(stringify(front))])) });
        const whole = files();
        const { front } = pick(people);
        const key = pick(Object.keys(front).filter((name) => name !== 'name'));
        const value = front[key];
        if (key === 'mother') front[key] = (value as { id: string }).id;
        else if (Array.isArray(value) && typeof value[0] === 'object') front[key] = [Object.fromEntries(Object.entries(value[0] as object).filter(([name]) => name !== pick(['note', 'kind', 'from', 'ended']) || below(2) === 0))];
        else delete front[key];
        if (key === 'clippings' || key === 'media' || key === 'sources' || key === 'wanted') delete front[key];
        if (await expectSame(whole, files(), `seed ${seed}, ${key}`)) same++;
      }
      expect(same).toBeGreaterThan(60);
    }, 60_000);
  });

  it('holds back what the ashdown fixture marks as secret, at every level that does', async () => {
    const dir = await ashdown();
    const yaml = await readFile(join(dir, 'kinlight.yaml'), 'utf8');
    for (const show of ['name-only', 'tree', 'tagline']) {
      await writeFile(join(dir, 'kinlight.yaml'), yaml.replace('show: name-only', `show: ${show}`));
      const { text, code } = await runExport(dir);
      expect(code).toBe(0);
      expect(text.match(/SECRET[\w-]*|1958/g), show).toBeNull();
    }
  });

  it('gives a person who asks for less in their own file no more than that, dead or not', async () => {
    const dir = await family({ 'people/ellen-marsh.md': person('name: Ellen Marsh\nliving: false\nborn: 1850\npublish: name-only', 'Secret.') });
    expect(block((await runExport(dir)).text, 'INDI')).toBe('0 @I1@ INDI\n1 NAME Ellen Marsh');
  });
});

describe('with --with-living', () => {
  it('writes everything, marks the living as private and says who the file is for', async () => {
    const { text, out } = await runExport(await guarded('name-only'), ['--with-living']);
    expect(FULL.filter((word) => !text.includes(word))).toEqual([]);
    for (const name of ['Ellen /Marsh/', 'Owen Carver']) expect(block(text, `1 NAME ${name}\n`).split('\n')[1]).toBe('1 RESN privacy');
    for (const name of ['Ruth Carver', 'Thomas Marsh']) expect(block(text, `1 NAME ${name}\n`)).not.toContain('RESN');
    expect(out.stdout.filter((line) => /living people.*your own use/.test(line))).toHaveLength(1);
  });

  it('says nothing of the living when nobody is living or held back', async () => {
    const { out } = await runExport(await family({ 'people/ellen-marsh.md': person('name: Ellen Marsh\ndied: 1950') }), ['--with-living']);
    expect(out.text()).not.toMatch(/living/);
  });
});

describe('the file', () => {
  it('has the header 5.5.1 asks for, the version that wrote it and no date', async () => {
    const { text } = await runExport(await family({ 'people/ellen-marsh.md': person('name: Ellen Marsh') }));
    const { version } = JSON.parse(await readFile(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as { version: string };
    expect(records(text).slice(0, 2)).toEqual([
      `0 HEAD\n1 SOUR KINLIGHT\n2 VERS ${version}\n2 NAME Kinlight\n1 SUBM @U1@\n1 GEDC\n2 VERS 5.5.1\n2 FORM LINEAGE-LINKED\n1 CHAR UTF-8`,
      '0 @U1@ SUBM\n1 NAME The Testers',
    ]);
    expect(text.endsWith('\n0 TRLR\n')).toBe(true);
  });

  it('marks a surname only where the line is the end of the name', async () => {
    const dir = await family({
      'people/a.md': person('name: Ellen Marsh\nline: Marsh'),
      'people/b.md': person('name: Ellen Marsh Carver\nline: Marsh'),
      'people/c.md': person('name: Ellen Tidmarsh\nline: marsh'),
      'people/d.md': person('name: Marsh\nline: Marsh'),
      'people/e.md': person('name: Ellen Marsh/Carver'),
    });
    expect((await runExport(dir)).text.match(/(?<=1 NAME )[^T].*/g)).toEqual(['Ellen /Marsh/', 'Ellen Marsh Carver', 'Ellen Tidmarsh', '/Marsh/', 'Ellen Marsh-Carver']);
  });

  it('never calls the place a person is known by the place they were born', async () => {
    const dir = await family({ 'places.yaml': 'mill: { name: Millbrook }', 'people/a.md': person('name: Ellen\nborn: 1850\nplace: mill') });
    expect(block((await runExport(dir)).text, 'INDI')).toBe('0 @I1@ INDI\n1 NAME Ellen\n1 BIRT\n2 DATE 1850\n1 EVEN\n2 TYPE Associated place\n2 PLAC Millbrook');
  });

  it('gives two people who only share a child a family with no event', async () => {
    const dir = await family({ 'people/a.md': person('name: Ellen\ndied: 1900'), 'people/b.md': person('name: Thomas\ndied: 1900'), 'people/c.md': person('name: Clara\ndied: 1900\nmother: a\nfather: b') });
    expect(block((await runExport(dir)).text, ' FAM\n')).toBe('0 @F1@ FAM\n1 HUSB @I2@\n1 WIFE @I1@\n1 CHIL @I3@');
  });

  /** Clara, raised by Ellen and Thomas, and what else there is. */
  const raised = (carers: string, more: Record<string, string> = {}) =>
    family({ 'people/a.md': person(`name: Clara\ndied: 1950\nraised_by: [${carers}]`), 'people/b.md': person('name: Ellen\nsex: f\ndied: 1940'), 'people/c.md': person('name: Thomas\nsex: m\ndied: 1940'), ...more });
  const familiesIn = (text: string) => records(text).filter((record) => / FAM\n/.test(record));

  it('gives the years someone cared for an adopted child in a note, and never as the date of the adoption', async () => {
    const { text } = await runExport(await raised('{ id: b, kind: adoptive, from: 1902, to: 1910, note: After the fire. }'));
    const clara = block(text, '1 NAME Clara');
    expect(clara).toContain('1 ADOP Y\n2 FAMC @F1@\n3 ADOP WIFE');
    expect(clara).toContain('1 FAMC @F1@\n2 PEDI adopted\n2 NOTE From 1902 until 1910. After the fire.');
    expect(clara).not.toMatch(/DATE 19(?!50)/);
  });

  it('makes a couple of two people who raised a child only when they were one, or have a child together', async () => {
    const both = '{ id: b, kind: foster }, { id: c, kind: foster }';
    expect(familiesIn((await runExport(await raised(both))).text)).toEqual(['0 @F1@ FAM\n1 WIFE @I2@\n1 CHIL @I1@', '0 @F2@ FAM\n1 HUSB @I3@\n1 CHIL @I1@']);
    const tied = await raised(both, { 'people/b.md': person('name: Ellen\nsex: f\ndied: 1940\npartners: [c]') });
    expect(familiesIn((await runExport(tied)).text)).toEqual(['0 @F1@ FAM\n1 EVEN\n2 TYPE Couple\n1 HUSB @I3@\n1 WIFE @I2@\n1 CHIL @I1@']);
    const parents = await raised(both, { 'people/d.md': person('name: Owen\ndied: 1950\nmother: b\nfather: c') });
    expect(familiesIn((await runExport(parents)).text)).toEqual(['0 @F1@ FAM\n1 HUSB @I3@\n1 WIFE @I2@\n1 CHIL @I4@\n1 CHIL @I1@']);
  });

  it('has a space for every line separator and run of spaces in its text', async () => {
    const dir = await family({ 'people/a.md': person(`name: Ellen\ndied: 1950\nsources: [{ title: "A\\u2028Bible", note: "Page  4\\u20291 NAME x${' '.repeat(300)}end" }]`) });
    const { text } = await runExport(dir);
    expect(text).not.toMatch(/[\u2028\u2029]| {2}| $/m);
    expect(text).toContain('2 NOTE Page 4 1 NAME x end');
  });

  it('names no place twice when one is within another whose name starts with it', async () => {
    const dir = await family({ 'places.yaml': 'town: { name: Wexley, within: parish }\nparish: { name: "Wexley, Fenmoor", within: county }\ncounty: { name: Fenmoor }\n', 'people/a.md': person('name: Ellen\ndied: 1950\nplace: town') });
    expect((await runExport(dir)).text).toContain('2 PLAC Wexley, Fenmoor\n');
  });

  it('has no line longer than 255 characters, none that ends in a space, and text that reads back whole', () => {
    const long = ['word '.repeat(400).trim(), '@'.repeat(700), 'x'.repeat(1000), 'a b c d e '.repeat(100).trim(), '\u{1f600}'.repeat(300), `one\n\n${'two '.repeat(200).trim()}\nthree`];
    for (const text of long) {
      const out = new GedcomWriter();
      out.line(0, 'HEAD');
      out.record('@N1@', 'NOTE x');
      out.long(1, 'TEXT', text);
      out.line(0, 'TRLR');
      const lines = out.text().split('\n');
      expect(Math.max(...lines.map((line) => line.length + 1))).toBeLessThanOrEqual(255);
      expect(lines.filter((line) => line.endsWith(' '))).toEqual([]);
      expect(lines.filter((line) => /[\ud800-\udbff]$/.test(line))).toEqual([]);
      expect(parseGedcom(Buffer.from(out.text())).records[0]!.children[0]!.value).toBe(text);
    }
  });

  it('is the same to the byte each time', async () => {
    const dir = await ashdown();
    expect((await runExport(dir)).text).toBe((await runExport(dir)).text);
  });
});

describe('kinlight export', () => {
  const small = () => family({ 'people/ellen-marsh.md': person('name: Ellen Marsh\ndied: 1950\ntagline: Kept bees.\ntags: [x]'), 'tags.yaml': 'x: { label: X }' });

  it('names the file from the title, in the folder it is run in, and says what it left out', async () => {
    const cwd = await tempDir();
    const out = io(cwd);
    expect(await main(['export', await small()], out)).toBe(0);
    expect(await listFiles(cwd)).toEqual(['the-testers.ged']);
    expect(out.text()).toContain('taglines (1), tags (1)');
  });

  it('replaces a file it wrote, and any other only with --force', async () => {
    const cwd = await tempDir();
    const dir = await small();
    const run = async (...args: string[]) => {
      const out = io(cwd);
      return { code: await main(['export', dir, '--out', 'x.ged', ...args], out), text: out.text() };
    };
    expect((await run()).code).toBe(0);
    expect((await run()).code).toBe(0);
    await writeFile(join(cwd, 'x.ged'), '0 HEAD\n1 SOUR OTHER\n');
    const refused = await run();
    expect(refused.code).toBe(1);
    expect(refused.text).toMatch(/not written by kinlight export/);
    expect(await readFile(join(cwd, 'x.ged'), 'utf8')).toBe('0 HEAD\n1 SOUR OTHER\n');
    expect((await run('--force')).code).toBe(0);
  });

  it('never writes through a link or over a folder, even with --force', async () => {
    const cwd = await tempDir();
    const dir = await small();
    await writeFile(join(cwd, 'real.ged'), '0 HEAD\n1 SOUR KINLIGHT\n');
    await symlink(join(cwd, 'real.ged'), join(cwd, 'link.ged'));
    await symlink(join(cwd, 'gone.ged'), join(cwd, 'dangling.ged'));
    await mkdir(join(cwd, 'folder.ged'));
    for (const name of ['link.ged', 'dangling.ged', 'folder.ged', 'none/x.ged']) expect(await main(['export', dir, '--out', name, '--force'], io(cwd)), name).toBe(1);
    expect(await readFile(join(cwd, 'real.ged'), 'utf8')).toBe('0 HEAD\n1 SOUR KINLIGHT\n');
  });

  it('writes nothing from a family with errors', async () => {
    const { code, text, out } = await runExport(await family({ 'people/a.md': person('name: Ellen\nfather: nobody') }));
    expect(code).toBe(1);
    expect(text).toBe('');
    expect(out.text()).toMatch(/nobody/);
  });
});
