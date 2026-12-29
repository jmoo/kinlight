import { chmod, link, mkdir, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkFamily } from '../src/compile/index.js';
import { main } from '../src/main.js';
import { MigrateError, planMigration } from '../src/migrate.js';
import { family, io, listFiles, person, readAll, tempDir } from './helpers.js';

const NOW = new Date('2026-12-09T00:00:00Z');
const OLD = 'kinlight: 1\ntitle: The Testers\n';

async function migrated(files: Record<string, string>) {
  const dir = await family({ 'kinlight.yaml': OLD, ...files });
  const plan = await planMigration(dir, NOW);
  await plan.write();
  const text = (path: string) => readFile(join(dir, path), 'utf8');
  return { dir, plan, text, questions: plan.questions.map((q) => q.spots) };
}

/** The front matter of a one-person folder after migration. */
async function front(yaml: string): Promise<string> {
  const { text } = await migrated({ 'people/ann.md': `---\nname: Ann\nliving: false\n${yaml}\n---\n` });
  return /^---\nname: Ann\nliving: false\n([\s\S]*)\n---\n$/.exec(await text('people/ann.md'))![1]!;
}

async function places(yaml: string): Promise<string> {
  return (await migrated({ 'places.yaml': yaml })).text('places.yaml');
}

/** Runs the command on a folder it must refuse, and returns what it said, having seen that no file changed. */
async function refused(files: Record<string, string>, prepare: (dir: string) => Promise<unknown> = async () => {}): Promise<string> {
  const dir = await family({ 'kinlight.yaml': OLD, 'people/zoe.md': person('name: Zoe\nborn: ~1868'), ...files });
  await prepare(dir);
  const before = await readAll(dir);
  const out = io(dir);
  expect(await main(['migrate'], out)).toBe(1);
  expect(await readAll(dir)).toEqual(before);
  expect(out.stdout).toEqual([]);
  return out.stderr.join('\n');
}

const LIVING_ANN = 'name: Ann\nliving: false\n';

describe('migrate', () => {
  it('writes the new version and the living settings, and touches nothing else', async () => {
    const { text } = await migrated({ 'kinlight.yaml': '# ours\r\nkinlight: 1 # the format\r\ntitle:   "The Testers"\r\nliving: brief # as agreed\r\n' });
    expect(await text('kinlight.yaml')).toBe('# ours\r\nkinlight: 2 # the format\r\ntitle:   "The Testers"\r\nliving: { show: tagline } # as agreed\r\n');
  });

  it('turns the constellations map into a list, keeping its order, comments and layout', async () => {
    const { text } = await migrated({
      'kinlight.yaml': `${OLD}constellations:\n  # first\n  zeal: # by the sea\n    title: Z\n    anchor: ann\n\n  "1900":\n      title: N\n      anchor: ann\n  flow: { title: F, anchor: ann }\nstart: [ann]\n`,
    });
    expect(await text('kinlight.yaml')).toBe(
      'kinlight: 2\ntitle: The Testers\nconstellations:\n  # first\n  - id: zeal # by the sea\n    title: Z\n    anchor: ann\n\n  -   id: "1900"\n      title: N\n      anchor: ann\n  - { id: flow, title: F, anchor: ann }\nstart: [ann]\n',
    );
  });

  it('spells out the marks on dates and leaves plain ones as they are', async () => {
    expect(await front('born: ~1868\ndied: ">1912"')).toBe('born: about 1868\ndied: after 1912');
    expect(await front("born: '1868'\ndied: <1880-03 # the will")).toBe("born: '1868'\ndied: before 1880-03 # the will");
  });

  it('writes out what a bare partner and carer used to mean', async () => {
    expect(await front('partners: [bob, { id: cy }]\nraised_by:\n  - dee\n  - id: eve\n    from: ~1890')).toBe(
      'partners: [{ id: bob, kind: married }, { id: cy, kind: married }]\nraised_by:\n  - { id: dee, kind: guardian }\n  - id: eve\n    kind: guardian\n    from: about 1890',
    );
  });

  it('says what the family’s setting will show of someone nobody has said is living or not', async () => {
    const asked = async (living: string) => (await migrated({ 'kinlight.yaml': `${OLD}${living}`, 'people/ann.md': person('name: Ann') })).plan.questions.map((q) => q.ask.split('. ')[0]);
    const said = (what: string) => [`Nothing says whether these people are living, so only ${what} will be shown`];
    const least = said('their names and their place in the tree');
    expect(await asked('')).toEqual(least);
    expect(await asked('living: name-only\n')).toEqual(least);
    expect(await asked('living: tree\n')).toEqual(said('their names and their place in the tree, with partners from the past,'));
    expect(await asked('living: brief\n')).toEqual(said('their names, their taglines and their place in the tree, with partners from the past,'));
    expect(await asked('living: full\n')).toEqual([]);
  });

  it('turns former into a marriage that ended, and asks how', async () => {
    const { text, questions } = await migrated({ 'people/ann.md': person('name: Ann\nliving: false\npartners:\n  - { id: bob, kind: former, to: 1940 }\n  - id: cy\n    kind: former # they parted') });
    expect(await text('people/ann.md')).toBe(person('name: Ann\nliving: false\npartners:\n  - { id: bob, kind: married, ended: unknown, to: 1940 }\n  - id: cy\n    kind: married # they parted\n    ended: unknown'));
    expect(questions).toEqual([['people/ann.md:5: ann and bob', 'people/ann.md:7: ann and cy']]);
  });

  it('renames keys', async () => {
    expect(await front('places:\n  - place: town\n    note: Born.\n  - { place: farm }\nmedia:\n  - title: M\n    link: https://example.org/\nevidence: Told.')).toBe(
      'places:\n  - id: town\n    note: Born.\n  - { id: farm }\nmedia:\n  - title: M\n    url: https://example.org/\nevidence_note: Told.',
    );
    expect(await places('town:\n  name: Town\n  kind: town\n  maps:\n    - image: a.png\n  media:\n    - { title: M, link: https://example.org/ }\n')).toBe(
      'town:\n  name: Town\n  kind: town\n  maps:\n    - file: a.png\n  media:\n    - { title: M, url: https://example.org/ }\n',
    );
  });

  it('folds a backdrop and its credit together, wherever the credit stands', async () => {
    expect(await places('a:\n  name: A\n  kind: farm\n  backdrop: a.jpg # east\n  backdrop_credit: >-\n    A long\n    credit\n  lat: 1\nb:\n  backdrop_credit: Drawn\n  name: B\n  kind: farm\n  backdrop: "b.jpg"\nc: { name: C, kind: farm, backdrop: c.jpg, backdrop_credit: Us }\nd:\n  name: D\n  kind: farm\n  backdrop: d.jpg\n')).toBe(
      'a:\n  name: A\n  kind: farm\n  backdrop:\n    file: a.jpg # east\n    credit: >-\n      A long\n      credit\n  lat: 1\nb:\n  name: B\n  kind: farm\n  backdrop:\n    file: "b.jpg"\n    credit: Drawn\nc: { name: C, kind: farm, backdrop: { file: c.jpg, credit: Us } }\nd:\n  name: D\n  kind: farm\n  backdrop: d.jpg\n',
    );
  });

  it('writes town for a place that says no kind, which is what it was drawn as', async () => {
    expect(await places('a:\n  name: A # the old town\n  lat: 1\n')).toBe('a:\n  name: A # the old town\n  kind: town\n  lat: 1\n');
  });

  it('turns consent into publish, and drops a refusal, which is the default', async () => {
    expect(await front('consent: true')).toBe('publish: full');
    expect(await front('consent: false\nplace: town')).toBe('place: town');
  });

  it('asks what only a person can settle, and guesses none of it', async () => {
    const { questions, text } = await migrated({
      'people/ann.md': person('name: Ann'),
      'people/bob.md': person('name: Bob\nborn: 1850'),
      'people/cy.md': person('name: Cy\nliving: false\nfather: { id: bob, evidence: published }\nmother: ann'),
    });
    expect(questions).toEqual([['people/ann.md'], ['people/cy.md:4: father, bob'], ['ann and bob, parents of cy']]);
    expect(await text('people/ann.md')).toBe(person('name: Ann'));
  });

  it('reports a date that does not exist and an id both a person and a place have, leaving them', async () => {
    const { questions, text } = await migrated({ 'people/ann.md': person('name: Ann\nborn: 1900-02-29\nliving: false'), 'places.yaml': 'ann:\n  name: Ann Arbor\n  kind: town\n' });
    expect(questions).toEqual([['people/ann.md:3: `born: 1900-02-29` is not a date. It may name a day that does not exist.', 'places.yaml:1: `ann` is also a person, and one id can no longer name both. Rename one of them.']]);
    expect(await text('people/ann.md')).toContain('born: 1900-02-29');
  });

  it('leaves a story, and a folder that then checks clean', async () => {
    const story = '\nborn: ~1868 is only text here.\n\n---\n\nThe end.\n';
    const { dir, text } = await migrated({
      'people/ann.md': person('name: Ann\nborn: ~1868\npartners: [bob]', story),
      'people/bob.md': person('name: Bob\nborn: 1866\ndied: <1950'),
    });
    expect(await text('people/ann.md')).toBe(person('name: Ann\nborn: about 1868\npartners: [{ id: bob, kind: married }]', story));
    expect((await checkFamily(dir, NOW)).diagnostics).toEqual([]);
  });

  it('changes nothing in a folder already current, or with --check', async () => {
    const { dir } = await migrated({ 'people/ann.md': person('name: Ann\nborn: ~1868') });
    const out = io(dir);
    expect(await main(['migrate'], out)).toBe(0);
    expect(out.text()).toMatch(/already in the current format/);

    const old = await family({ 'kinlight.yaml': OLD, 'people/ann.md': person('name: Ann\nborn: ~1868') });
    const before = await readAll(old);
    const dry = io(old);
    expect(await main(['migrate', '--check'], dry)).toBe(0);
    expect(await readAll(old)).toEqual(before);
    expect(dry.stdout.slice(0, 3)).toEqual(['kinlight.yaml:1: `kinlight: 1` becomes `kinlight: 2`', 'people/ann.md:3: `~1868` becomes `about 1868`', '\n2 changes to make in 2 files. Nothing was written.']);
  });

  it('refuses a folder it cannot read, writing nothing', async () => {
    await expect(planMigration(await tempDir(), NOW)).rejects.toBeInstanceOf(MigrateError);
    const dir = await family({ 'kinlight.yaml': OLD, 'people/ann.md': person('name: [Ann') });
    const out = io(dir);
    expect(await main(['migrate'], out)).not.toBe(0);
    expect(out.text()).toMatch(/people\/ann.md:\d+: this is not valid YAML, so nothing was changed/);
    expect(await readFile(join(dir, 'kinlight.yaml'), 'utf8')).toBe(OLD);
  });

  it('replaces a file whole, never writing into the one that is there', async () => {
    const old = person('name: Ann\nborn: ~1868', 'A long story.\n');
    const dir = await family({ 'kinlight.yaml': OLD, 'people/ann.md': old });
    await link(join(dir, 'people/ann.md'), join(dir, 'same-file'));
    await chmod(join(dir, 'people/ann.md'), 0o640);
    expect(await main(['migrate'], io(dir))).toBe(0);
    expect(await readFile(join(dir, 'same-file'), 'utf8')).toBe(old);
    expect(await readFile(join(dir, 'people/ann.md'), 'utf8')).toContain('born: about 1868');
    expect((await stat(join(dir, 'people/ann.md'))).mode & 0o777).toBe(0o640);
    expect(await listFiles(dir)).toEqual(['kinlight.yaml', 'people/ann.md', 'same-file']);
  });

  it('changes nothing when one of the files cannot be written', async () => {
    const said = await refused({ 'people/ann.md': person('name: Ann\nborn: ~1868') }, (dir) => chmod(join(dir, 'people/zoe.md'), 0o444));
    expect(said).toBe('kinlight migrate: people/zoe.md could not be written: you do not have permission. Nothing was changed.');
  });

  it('finishes an interrupted run, asking every question again', async () => {
    const files = {
      'kinlight.yaml': OLD,
      'people/ann.md': person('name: Ann\nconsent: true\npartners: [{ id: bob, kind: former }]'),
      'people/bob.md': person('name: Bob\nborn: ~1868\nfather: { id: cy, evidence: published }\nmother: dee'),
      'people/cy.md': person('name: Cy\nliving: false\ndied: 1900-02-30'),
      'people/dee.md': person('name: Dee'),
    };
    const whole = await family(files);
    const asked = (await planMigration(whole, NOW)).questions;
    expect(asked).toHaveLength(5);

    const dir = await family(files);
    const plan = await planMigration(dir, NOW);
    const bob = join(dir, 'people/bob.md');
    await rename(bob, join(dir, 'aside'));
    await mkdir(bob);
    await expect(plan.write()).rejects.toMatchObject({ message: expect.stringContaining('people/bob.md could not be written: it is a folder. 1 file of 3 had been brought up to date'), questions: asked });
    await rm(bob, { recursive: true });
    await rename(join(dir, 'aside'), bob);
    expect(await readFile(join(dir, 'kinlight.yaml'), 'utf8')).toBe(OLD);
    expect(await readFile(join(dir, 'people/ann.md'), 'utf8')).toContain('ended: unknown');

    const again = await planMigration(dir, NOW);
    expect(again.questions).toEqual(asked);
    await again.write();
    await (await planMigration(whole, NOW)).write();
    expect(await readAll(dir)).toEqual(await readAll(whole));
  });

  it('says what it cannot list again after a run that was killed', async () => {
    const dir = await family({ 'kinlight.yaml': OLD, '.kinlight.yaml.kinlight-migrate': 'kinlight: 2\n' });
    const out = io(dir);
    expect(await main(['migrate'], out)).toBe(0);
    expect(out.text()).toMatch(/An earlier run was stopped before it finished.*`consent: false`/);
    expect(await listFiles(dir)).toEqual(['kinlight.yaml']);
  });

  it('refuses text that is not UTF-8, by file and line', async () => {
    const latin = Buffer.concat([Buffer.from(person('name: Ann\nborn: ~1868', 'Jos')), Buffer.from([0xe9]), Buffer.from(' told it.\n')]);
    expect(await refused({ 'people/ann.md': '' }, (dir) => writeFile(join(dir, 'people/ann.md'), latin))).toMatch(/people\/ann\.md:5: this is not UTF-8 text/);
  });

  it('refuses lines that end in a carriage return alone', async () => {
    expect(await refused({ 'people/ann.md': person('name: Ann\nborn: ~1868').replaceAll('\n', '\r') })).toMatch(/people\/ann\.md: the lines end in a way/);
    expect(await refused({ 'places.yaml': 'a:\n  name: A\r  lat: 1\n' })).toMatch(/places\.yaml:2: the lines end in a way/);
  });

  it('refuses a person with no front matter, rather than leave them out', async () => {
    expect(await refused({ 'people/ann.md': 'name: Ann\n' })).toMatch(/people\/ann\.md:1: a person's file must start with front matter/);
  });

  it('refuses a people folder or a file it cannot read', async () => {
    const dir = await family({ 'kinlight.yaml': OLD, 'people/ann.md': person('name: Ann') });
    for (const [path, mode] of [['people', 0o755], ['people/ann.md', 0o644]] as const) {
      await chmod(join(dir, path), 0);
      const out = io(dir);
      expect(await main(['migrate'], out)).toBe(1);
      expect(out.text()).toMatch(new RegExp(`${path}/? could not be read, so nothing was changed: you do not have permission`));
      await chmod(join(dir, path), mode);
    }
    expect(await readFile(join(dir, 'kinlight.yaml'), 'utf8')).toBe(OLD);
  });

  it('refuses a symbolic link, leaving the file it leads to alone', async () => {
    const outside = await tempDir();
    await mkdir(join(outside, 'people'));
    const files = { 'places.yaml': 'web:\n  name: my-service\n', 'tags.yaml': 'a: { label: A }\n', 'kinlight.yaml': OLD, 'people/ann.md': person('name: Ann\nborn: ~1868') };
    for (const [path, text] of Object.entries(files)) await writeFile(join(outside, path), text);
    const before = await readAll(outside);
    for (const path of Object.keys(files)) {
      const said = await refused({}, async (dir) => {
        await rm(join(dir, path), { recursive: true, force: true });
        await symlink(join(outside, path), join(dir, path));
      });
      expect(said).toContain(`${path} is a symbolic link`);
    }
    const dir = await family({ 'kinlight.yaml': OLD });
    await symlink(join(outside, 'people'), join(dir, 'people'));
    const out = io(dir);
    expect(await main(['migrate'], out)).toBe(1);
    expect(out.text()).toContain('people is a symbolic link');
    expect(await readAll(outside)).toEqual(before);
  });

  it('reads through a link that stays in the folder, as check does, and refuses only to change a file through one', async () => {
    const linked = async (path: string, text: string) => {
      const dir = await family({ 'kinlight.yaml': OLD, 'shared/people/zoe.md': person('name: Zoe\nliving: false') });
      await writeFile(join(dir, 'shared', path), text);
      await symlink(join(dir, 'shared', path.split('/')[0]!), join(dir, path.split('/')[0]!));
      const out = io(dir);
      return { code: await main(['migrate'], out), said: out.stderr.join('\n'), family: await readFile(join(dir, 'kinlight.yaml'), 'utf8'), shared: await readFile(join(dir, 'shared', path), 'utf8') };
    };
    const current: [string, string][] = [['tags.yaml', 'a: { label: A }\n'], ['places.yaml', 'a: { name: A, kind: farm }\n'], ['people/ann.md', person('name: Ann\nliving: false')]];
    for (const [path, text] of current) expect(await linked(path, text), path).toEqual({ code: 0, said: '', family: OLD.replace('1', '2'), shared: text });
    for (const [path, text] of [['places.yaml', 'a: { name: A }\n'], ['people/ann.md', person('name: Ann\nborn: ~1868')]] as const) {
      expect(await linked(path, text), path).toEqual({ code: 1, said: expect.stringMatching(new RegExp(`^kinlight migrate: ${path.split('/')[0]} is a symbolic link, .*so nothing was changed`)), family: OLD, shared: text });
    }
  });

  it('refuses a person who is a link, even in the folder, since a build does not read one', async () => {
    const said = await refused({ 'shared/ann.md': person('name: Ann\nliving: false') }, (dir) => symlink(join(dir, 'shared/ann.md'), join(dir, 'people/ann.md')));
    expect(said).toContain('people/ann.md is a symbolic link');
  });

  it('keeps what someone saved in a file while it was running, and says which file', async () => {
    const files = { 'kinlight.yaml': OLD, 'people/ann.md': person('name: Ann\nborn: ~1868'), 'people/bob.md': person('name: Bob\nborn: ~1866') };
    const saved = person('name: Ann\nborn: ~1868', 'A paragraph written meanwhile.\n');
    const first = await family(files);
    const plan = await planMigration(first, NOW);
    await writeFile(join(first, 'people/ann.md'), saved);
    await expect(plan.write()).rejects.toThrow(/^people\/ann\.md was saved by something else while this command was running, and is left as it was saved\. Nothing was changed\.$/);
    expect(String((await readAll(first)).get('people/ann.md'))).toBe(saved);
    expect(await listFiles(first)).toEqual(['kinlight.yaml', 'people/ann.md', 'people/bob.md']);

    const second = await family(files);
    const partly = await planMigration(second, NOW);
    // The same length, so that only what it holds tells it apart.
    const other = files['people/bob.md'].replace('1866', '1867');
    await writeFile(join(second, 'people/bob.md'), other);
    await expect(partly.write()).rejects.toThrow(/^people\/bob\.md was saved .* 1 file of 3 had been brought up to date/);
    expect(await readFile(join(second, 'people/bob.md'), 'utf8')).toBe(other);
    expect(await readFile(join(second, 'kinlight.yaml'), 'utf8')).toBe(OLD);
    expect(await listFiles(second)).toEqual(['kinlight.yaml', 'people/ann.md', 'people/bob.md']);
  });

  it('asks about someone in the `start` of a constellation that a withheld marriage no longer joins them to', async () => {
    const files = (june: string) => ({
      'kinlight.yaml': `${OLD}constellations:\n  marsh:\n    title: M\n    anchor: ellen\n    start: [ellen]\n  thorne:\n    title: T\n    anchor: jack\n    start:\n      - jack\n      - june\n`,
      'people/ellen.md': person('name: Ellen\nliving: false'),
      'people/jack.md': person('name: Jack\nliving: false\npartners: [{ id: june, kind: former }]'),
      'people/june.md': person(`name: June\n${june}`),
    });
    const about = 'kinlight.yaml:13: june, in the `start` of `thorne`, now belongs to `marsh`';
    for (const june of ['living: true', 'born: 1950']) expect((await migrated(files(june))).questions, june).toContainEqual([about]);
    for (const june of ['living: false', 'living: true\nconstellation: thorne', 'living: true\nconsent: true']) expect((await migrated(files(june))).questions.flat(), june).not.toContain(about);
  });

  it('asks it all the same when a file holds a key of the family’s own', async () => {
    const { questions } = await migrated({
      'kinlight.yaml': `${OLD}constellations:\n  marsh:\n    title: M\n    anchor: ellen\n    x-note: ours\n  thorne:\n    title: T\n    anchor: jack\n    start: [jack, june]\n`,
      'people/ellen.md': person('name: Ellen\nliving: false\nx-note: test'),
      'people/jack.md': person('name: Jack\nliving: false\npartners: [{ id: june, kind: former }]'),
      'people/june.md': person('name: June\nliving: true'),
    });
    expect(questions).toContainEqual([expect.stringMatching(/june, in the `start` of `thorne`, now belongs to `marsh`$/)]);
  });

  it('leaves a carer who is `former`, which was never a kind of care, for check to name', async () => {
    const { dir, text } = await migrated({ 'people/ann.md': person('name: Ann\nliving: false\nraised_by: [{ id: bob, kind: former }]'), 'people/bob.md': person('name: Bob\nliving: false') });
    expect(await text('people/ann.md')).toContain('raised_by: [{ id: bob, kind: former }]');
    const out = io(dir);
    expect(await main(['check'], out)).toBe(1);
    expect(out.stderr[0]).toMatch(/^people\/ann.md:4: `raised_by\[1\].*guardian/);
  });

  it('says of such a person that naming a constellation is published, and that leaving the `start` says nothing', async () => {
    const dir = await family({
      'kinlight.yaml': `${OLD}constellations:\n  marsh:\n    title: M\n    anchor: ellen\n  thorne:\n    title: T\n    anchor: jack\n    start: [june]\n`,
      'people/ellen.md': person('name: Ellen\nliving: false'),
      'people/jack.md': person('name: Jack\nliving: false\npartners: [{ id: june, kind: former }]'),
      'people/june.md': person('name: June\nliving: true'),
    });
    const ask = (await planMigration(dir, NOW)).questions.find((q) => q.ask.includes('`start`'))!.ask;
    expect(ask).toMatch(/take them out of the `start`, which says nothing about them\. .*`constellation:`.* is published: it seats them there for every visitor/);
  });

  it('passes over a folder in people/ whose name ends in .md, as the compiler does', async () => {
    const { text } = await migrated({ 'people/notes.md/draft.txt': 'x', 'people/ann.md': person('name: Ann\nborn: ~1868') });
    expect(await text('people/ann.md')).toContain('about 1868');
  });

  it('names every file that needs a hand at once', async () => {
    const said = await refused({ 'people/ann.md': person('name: [Ann'), 'people/bob.md': 'Bob', 'places.yaml': '- a\n' });
    expect(said.split('\n').map((line) => /[\w/]+\.(?:md|yaml):\d+/.exec(line)?.[0])).toEqual(['people/ann.md:3', 'people/bob.md:1', 'places.yaml:1']);
  });

  it('keeps the comments around a refusal of consent it takes out', async () => {
    expect(await front('consent: false # she said no, 2024\nplace: town')).toBe('# she said no, 2024\nplace: town');
    const flow = async (yaml: string) => (await migrated({ 'people/ann.md': person(yaml) })).text('people/ann.md');
    expect(await flow('{ name: Ann, living: false,\n  consent: false, # asked in 2024, she said no\n  # her second marriage\n  partners: [{ id: bob, kind: engaged }] }')).toBe(
      person('{ name: Ann, living: false,\n  # asked in 2024, she said no\n  # her second marriage\n  partners: [{ id: bob, kind: engaged }] }'),
    );
    expect(await flow('{ name: Ann, living: false, # known\n  consent: false # last\n  , }')).toBe(person('{ name: Ann, living: false, # known\n  # last\n   }'));
  });

  it('refuses to lose a comment it has no place for', async () => {
    expect(await refused({ 'people/ann.md': person('name: Ann\ndied: >- # the will\n  >1912') })).toMatch(/people\/ann\.md:3: the comment `# the will` would be lost/);
  });

  it('lists everyone whose consent: false it takes out, and how to hold them back', async () => {
    const { plan } = await migrated({ 'people/ann.md': person(`${LIVING_ANN}consent: false`), 'people/bob.md': person('name: Bob\nliving: false\nconsent: true') });
    expect(plan.questions).toEqual([{ ask: expect.stringMatching(/had no effect.*`publish: name-only`/), spots: ['people/ann.md'] }]);
  });

  it('leaves a consent that is neither true nor false, and says so', async () => {
    const { text, questions } = await migrated({ 'people/ann.md': person(`${LIVING_ANN}consent: yes`) });
    expect(await text('people/ann.md')).toContain('consent: yes');
    expect(questions).toEqual([[expect.stringMatching(/^people\/ann\.md:4: `consent` is neither/)]]);
  });

  it('keeps the quotes of keys written as JSON writes them', async () => {
    expect(await front('places: [{"place":"farm","note":"Born"}]\nmedia: [{\'link\':"https://example.org/","title":"M"}]')).toBe(
      'places: [{"id":"farm","note":"Born"}]\nmedia: [{\'url\':"https://example.org/","title":"M"}]',
    );
  });

  it('refuses a change that an anchor or an alias would carry somewhere else', async () => {
    const line = async (files: Record<string, string>) => /\S+:\d+(?=: .*YAML anchors and aliases)/.exec(await refused(files))?.[0];
    expect(await line({ 'places.yaml': 'a:\n  name: A\n  backdrop: a.jpg\n  backdrop_credit: &c Us\nb:\n  name: B\n  backdrop: b.jpg\n  backdrop_credit: *c\n' })).toBe('places.yaml:8');
    expect(await line({ 'places.yaml': 'a:\n  name: A\n  kind: farm\n  backdrop: &x a.jpg\n  backdrop_credit: Us\nb:\n  name: B\n  kind: farm\n  backdrop: *x\n' })).toBe('places.yaml:9');
    expect(await line({ 'people/ann.md': person(`${LIVING_ANN}partners: [&b bob]\nline: *b`) })).toBe('people/ann.md:5');
    expect(await line({ 'kinlight.yaml': `${OLD}constellations:\n  a: &q\n    title: A\n    anchor: ann\n  b:\n    title: B\n    anchor: ann\n` })).toBe('kinlight.yaml:4');
  });

  it('converts through an anchor and its alias where both mean the same', async () => {
    expect(await front('born: &d ~1868\ndied: *d')).toBe('born: &d about 1868\ndied: *d');
  });

  it('converts a date in a block of text, wherever it stands', async () => {
    expect(await front('died: >-\n  >1912')).toBe('died: after 1912');
    expect(await front('died: |\n  ~1912-03\nplace: town')).toBe('died: about 1912-03\nplace: town');
  });

  it('refuses what it cannot rewrite, by line, with what to do', async () => {
    expect(await refused({ 'people/ann.md': person('? name\n: Ann\nliving: false\npartners:\n  - ? id\n    : bob') })).toMatch(/people\/ann\.md:\d+: this is written in a way this command cannot change safely, so nothing was changed\. Write it in the usual way/);
  });

  it('gives the line of each question as the file now stands, and as it stood with --check', async () => {
    const files = { 'people/ann.md': person(`${LIVING_ANN}partners:\n  - id: bob\n    kind: former\n  - id: cy\n    kind: former\nfather:\n  id: dee\n  evidence: published`) };
    const dir = await family({ 'kinlight.yaml': OLD, ...files });
    const plan = await planMigration(dir, NOW);
    expect(plan.questions.map((q) => q.spots)).toEqual([['people/ann.md:6: ann and bob', 'people/ann.md:8: ann and cy'], ['people/ann.md:11: father, dee']]);
    expect((await plan.write()).map((q) => q.spots)).toEqual([['people/ann.md:6: ann and bob', 'people/ann.md:9: ann and cy'], ['people/ann.md:13: father, dee']]);
  });

  it('sends a folder from a newer kinlight to the kinlight that matches it', async () => {
    expect(await refused({ 'kinlight.yaml': 'kinlight: 3\ntitle: T\n' })).toMatch(/source format version 3, and this kinlight reads version 2/);
  });

  it('takes the space out of a date, and asks about a year it cannot read and a constellation that begins with `x-`', async () => {
    expect(await front('born: " 1886 "\ndied: ~ 1912')).toBe('born: "1886"\ndied: about 1912');
    const { questions } = await migrated({
      'kinlight.yaml': `${OLD}constellations:\n  x-a:\n    title: A\n    anchor: ann\n  b:\n    title: B\n    anchor: ann\n`,
      'people/ann.md': person('name: Ann\nliving: false\nborn: ~50\ndied: 12024'),
    });
    expect(questions).toEqual([[expect.stringMatching(/`born: ~50` is not a date.*A year has four digits/), expect.stringMatching(/`died: 12024` is not a date.*A year has four digits/), expect.stringMatching(/the constellation `x-a` needs another id/)]]);
  });

  it('gives a year of three digits its zero, in quotes where it would be read as a number', async () => {
    expect(await front('born: 850\ndied: "900-04"')).toBe('born: "0850"\ndied: "0900-04"');
    expect(await front('born: ~850 # a guess\ndied: <900-04')).toBe('born: about 0850 # a guess\ndied: before 0900-04');
    expect(await front('born: 0850')).toBe('born: "0850"');
  });

  it('names a constellation whose id is now too long', async () => {
    const id = 'z'.repeat(65);
    const { questions } = await migrated({ 'kinlight.yaml': `${OLD}constellations:\n  ${id}:\n    title: Z\n    anchor: ann\n  b:\n    title: B\n    anchor: ann\n` });
    expect(questions).toEqual([[expect.stringMatching(/^kinlight\.yaml:4: `z+` is longer than the 64 characters/)]]);
  });
});
