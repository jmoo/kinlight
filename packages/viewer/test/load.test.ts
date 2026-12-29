import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assignConstellations } from '@kinlight/schema';
import { bridges, readConstellations } from '../src/core/constellations.js';
import { lifespan } from '../src/core/dates.js';
import { Family } from '../src/core/family.js';
import { Kinship } from '../src/core/kinship.js';
import { buildGround } from '../src/core/ground.js';
import { kindsOf } from '../src/core/kinds.js';
import { kindOf } from '../src/core/places.js';
import { MIN_DISTANCE, MODES } from '../src/core/layout.js';
import { bundleUrl, load, LoadError, type Failure } from '../src/core/load.js';
import { computeWorld } from '../src/core/world.js';
import { buildModel } from '../src/ui/model.js';
import { closestPair } from './geometry.js';

const FIXTURE = join(import.meta.dirname, '../dev/public');

type Route = () => Response;

function server(routes: Record<string, Route>) {
  const seen: string[] = [];
  const fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    seen.push(url);
    const route = routes[url];
    return route ? route() : new Response(null, { status: 404 });
  }) as typeof globalThis.fetch;
  return { fetch, seen };
}

const json = (value: unknown) => () => new Response(JSON.stringify(value), { status: 200 });
const file = (path: string) => () => new Response(readFileSync(join(FIXTURE, path)), { status: 200 });
const manifest = () => JSON.parse(readFileSync(join(FIXTURE, 'bundle/manifest.json'), 'utf8'));
const dataPath = () => `bundle/${manifest().data}`;

async function failure(promise: Promise<unknown>): Promise<Failure> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof LoadError) return e.failure;
    throw e;
  }
  throw new Error('expected a load failure');
}

describe('loading a bundle beside the viewer', () => {
  it('reads the site config, the manifest and the data', async () => {
    const { fetch } = server({
      'https://sky.test/family/kinlight.json': file('kinlight.json'),
      'https://sky.test/family/bundle/manifest.json': file('bundle/manifest.json'),
      [`https://sky.test/family/${dataPath()}`]: file(dataPath()),
    });
    const loaded = await load({ href: 'https://sky.test/family/?p=x', fetch });
    expect(loaded.site.demo).toBe(true);
    expect(loaded.manifest.family.title).toBe('Wrenfield and Fenwick');
    expect(loaded.data.people.length).toBe(loaded.manifest.counts.people);
    expect(loaded.manifestUrl).toBe('https://sky.test/family/bundle/manifest.json');
  });

  it('follows the bundle key of kinlight.json and ignores keys it does not know', async () => {
    const m = manifest();
    m.future = { anything: 1 };
    m.family.future = true;
    const data = JSON.parse(readFileSync(join(FIXTURE, dataPath()), 'utf8'));
    data.people[0].future = 'ignored';
    data.surprise = [];
    const { fetch } = server({
      'https://sky.test/kinlight.json': json({ bundle: 'skies/one', newKey: 1 }),
      'https://sky.test/skies/one/manifest.json': json(m),
      [`https://sky.test/skies/one/${m.data}`]: json(data),
    });
    const loaded = await load({ href: 'https://sky.test/', fetch });
    expect(loaded.manifestUrl).toBe('https://sky.test/skies/one/manifest.json');
    expect('future' in loaded.manifest).toBe(false);
    expect('future' in loaded.data.people[0]!).toBe(false);
  });

  it('treats a missing or broken kinlight.json as empty', async () => {
    const { fetch } = server({
      'https://sky.test/kinlight.json': () => new Response('{nope', { status: 200 }),
      'https://sky.test/bundle/manifest.json': file('bundle/manifest.json'),
      [`https://sky.test/${dataPath()}`]: file(dataPath()),
    });
    expect((await load({ href: 'https://sky.test/', fetch })).site).toEqual({});
  });

  it('leaves out an address in kinlight.json that cannot be opened, and keeps the rest', async () => {
    const { fetch } = server({
      'https://sky.test/kinlight.json': json({ bundle: 'skies/one', docs: 'https://[bad' }),
      'https://sky.test/skies/one/manifest.json': file('bundle/manifest.json'),
      [`https://sky.test/skies/one/${manifest().data}`]: file(dataPath()),
    });
    expect((await load({ href: 'https://sky.test/', fetch })).site).toEqual({ bundle: 'skies/one' });
  });

  it('refuses a bundle on another site', async () => {
    const { fetch } = server({ 'https://sky.test/kinlight.json': json({ bundle: 'https://elsewhere.test/b/' }) });
    expect((await failure(load({ href: 'https://sky.test/', fetch }))).kind).toBe('unreadable');
  });

  it('says when there is no bundle', async () => {
    const { fetch } = server({});
    expect(await failure(load({ href: 'https://sky.test/', fetch }))).toEqual({ kind: 'missing' });
  });

  it('opens a bundle from the future, leaving out what it does not know', async () => {
    const m = manifest();
    m.family.dateStyle = 'roman';
    const data = JSON.parse(readFileSync(join(FIXTURE, dataPath()), 'utf8'));
    const mira = data.people.find((p: { id: string }) => p.id === 'mira-wrenfield');
    mira.parents.push({ id: 'rose-dunmore', slot: 'donor', evidence: 'dna' });
    mira.born = { year: 1990, qualifier: 'reckoned' };
    mira.media = [{ kind: 'hologram', title: 'Mira speaks' }, { nothing: true }];
    data.ties.push({ a: 'ada-wrenfield', b: 'hester-brack', kind: 'handfasted', ended: 'lapsed' }, { between: 3 });
    data.places.gullhaven.kind = 'spaceport';
    data.people.push({ id: 'nameless' });
    const { fetch } = server({ 'https://sky.test/bundle/manifest.json': json(m), [`https://sky.test/bundle/${m.data}`]: json(data) });
    const loaded = await load({ href: 'https://sky.test/', fetch });
    const model = buildModel(loaded);
    expect(model.family.has('nameless')).toBe(false);
    expect(model.family.get('mira-wrenfield')).toMatchObject({ born: { year: 1990, qualifier: 'about' }, media: [{ title: 'Mira speaks' }] });
    expect(model.family.parents('mira-wrenfield')).toHaveLength(3);
    expect(model.family.partner('ada-wrenfield', 'hester-brack')).toMatchObject({ past: true });
    expect(model.kinship.describe('ada-wrenfield', 'hester-brack')).not.toMatch(/handfasted|undefined/);
    const ground = buildGround(model.constellations[0]!.members.map((id) => model.family.get(id)!), model.places[0]!)!;
    expect(kindsOf(ground).map((k) => k.kind)).toContain('other');
    expect(kindOf(ground.byId.get('gullhaven')!.place)).toBe('other');
  });

  it('shows a person whose dates are not real ones, without the dates', async () => {
    const m = manifest();
    const data = JSON.parse(readFileSync(join(FIXTURE, dataPath()), 'utf8'));
    const mira = data.people.find((p: { id: string }) => p.id === 'mira-wrenfield');
    for (const [born, died] of [
      [{ year: 1900, month: 2, day: 29 }, { year: 1950, day: 4 }],
      [{ year: 1870, to: { year: 1865 } }, { year: 1950, qualifier: 'about', to: { year: 1960 } }],
    ]) {
      Object.assign(mira, { born, died });
      const { fetch } = server({ 'https://sky.test/bundle/manifest.json': json(m), [`https://sky.test/bundle/${m.data}`]: json(data) });
      const shown = buildModel(await load({ href: 'https://sky.test/', fetch })).family.get('mira-wrenfield')!;
      expect(shown.name).toBe(mira.name);
      expect(lifespan(shown, 'day-month-year')).toBe('');
    }
  });

  it('checks the format version before anything else', async () => {
    for (const [version, kind] of [
      [4, 'newer'],
      [2, 'older'],
      ['3', 'foreign'],
    ] as const) {
      const { fetch } = server({ 'https://sky.test/bundle/manifest.json': json({ kinlight: 'bundle', version, junk: true }) });
      expect((await failure(load({ href: 'https://sky.test/', fetch }))).kind).toBe(kind);
    }
    const { fetch } = server({ 'https://sky.test/bundle/manifest.json': json({ kinlight: 'something-else', version: 1 }) });
    expect((await failure(load({ href: 'https://sky.test/', fetch }))).kind).toBe('foreign');
  });

  it('refuses a bundle with two people of one id, naming it', async () => {
    const m = manifest();
    const data = JSON.parse(readFileSync(join(FIXTURE, dataPath()), 'utf8'));
    data.people.push(data.people[0]);
    const { fetch } = server({ 'https://sky.test/bundle/manifest.json': json(m), [`https://sky.test/bundle/${m.data}`]: json(data) });
    expect(await failure(load({ href: 'https://sky.test/', fetch }))).toMatchObject({ kind: 'unreadable', detail: expect.stringContaining(data.people[0].id) });
  });

  it('refuses a data path that leaves the bundle', async () => {
    const m = manifest();
    m.data = '../secret.json';
    const { fetch, seen } = server({ 'https://sky.test/bundle/manifest.json': json(m) });
    expect((await failure(load({ href: 'https://sky.test/', fetch }))).kind).toBe('unreadable');
    expect(seen.some((url) => url.includes('secret'))).toBe(false);
  });

  it('reports a network failure', async () => {
    const fetch = (async () => {
      throw new TypeError('offline');
    }) as typeof globalThis.fetch;
    expect(await failure(load({ href: 'https://sky.test/', fetch }))).toEqual({ kind: 'network' });
  });
});

describe('bundle paths', () => {
  const base = 'https://sky.test/family/bundle/manifest.json';

  it('resolves plain relative paths against the manifest', () => {
    expect(bundleUrl(base, 'media/abc.webp')).toBe('https://sky.test/family/bundle/media/abc.webp');
  });

  it('refuses anything else', () => {
    for (const path of ['/media/a.webp', '../a.webp', 'media/../../a', 'https://evil.test/a.webp', 'javascript:alert(1)', '//evil.test/a', 'media\\a', '', 'media//a', 'a?b=c', 'a#b', 'data:image/png;base64,AA'])
      expect(bundleUrl(base, path), path).toBeNull();
  });
});

async function fixture(folder: string) {
  const root = join(import.meta.dirname, '../dev', folder);
  const read = (path: string) => () => new Response(readFileSync(join(root, path)), { status: 200 });
  const data = JSON.parse(readFileSync(join(root, 'bundle/manifest.json'), 'utf8')).data as string;
  const { fetch } = server({
    'https://sky.test/bundle/manifest.json': read('bundle/manifest.json'),
    [`https://sky.test/bundle/${data}`]: read(`bundle/${data}`),
  });
  const loaded = await load({ href: 'https://sky.test/', fetch });
  const family = new Family(loaded.data);
  const constellations = readConstellations(family, loaded.manifest.family);
  return { ...loaded, family, constellations, world: computeWorld(family, constellations), kin: new Kinship(family) };
}

describe('the stories to start with', () => {
  it('are each offered once, however often they are listed', async () => {
    const { family } = await fixture('public');
    const start = ['ada-wrenfield', 'mira-wrenfield', 'ada-wrenfield'];
    const [one] = readConstellations(family, { title: 'T', start });
    const [declared] = readConstellations(family, { title: 'T', constellations: [{ id: 'a', title: 'A', anchor: 'ada-wrenfield', start }] });
    expect(one!.start).toEqual(['ada-wrenfield', 'mira-wrenfield']);
    expect(declared!.start).toEqual(['ada-wrenfield', 'mira-wrenfield']);
  });
});

describe('the development fixtures', () => {
  it('lay out and read as a family', async () => {
    for (const folder of ['public', 'single']) {
      const { data, world, kin } = await fixture(folder);
      for (const mode of MODES) expect(closestPair(world.positions[mode], MIN_DISTANCE)).toBeGreaterThanOrEqual(MIN_DISTANCE * 0.99);
      expect(kin.describe('mira-wrenfield', 'josiah-wrenfield')).toBe('your great-great-grandfather');
      expect(kin.describe('mira-wrenfield', 'rose-dunmore')).toBe('your half-great-great-aunt');
      expect(kin.describe('mira-wrenfield', 'sefa-ashcombe')).toBe('your first cousin');
      expect(kin.describe('mira-wrenfield', 'bartholomew-quill')).toBeNull();
      for (const p of data.people) for (const media of p.media ?? []) for (const path of [media.src, media.thumb]) if (path) expect(bundleUrl('https://sky.test/bundle/manifest.json', path)).not.toBeNull();
    }
  });

  it('keep a single tree without constellations', async () => {
    const { constellations, manifest: m } = await fixture('single');
    expect(constellations.map((c) => [c.id, c.title, c.anchor])).toEqual([['', 'The Wrenfields', 'mira-wrenfield']]);
    expect(m.family.constellations).toBeUndefined();
  });

  it('join two constellations by one marriage and one foster link, seated by the source format’s rule', async () => {
    const { data, family, constellations, world, kin } = await fixture('public');
    expect(constellations.map((c) => [c.id, c.anchor])).toEqual([
      ['wrenfield', 'mira-wrenfield'],
      ['fenwick', 'rowan-fenwick'],
    ]);
    const rule = assignConstellations(
      data.people.map((p) => ({ id: p.id, neighbours: family.neighbours(p.id) })),
      constellations.map((c) => ({ id: c.id, anchor: c.anchor! })),
    );
    for (const p of data.people) expect([p.id, p.constellation]).toEqual([p.id, rule.get(p.id)]);
    expect(bridges(family, (id) => world.system[world.index.get(id)!]!)).toEqual([
      { a: 'mira-wrenfield', b: 'rowan-fenwick', kind: 'tie' },
      { a: 'kit-wrenfield', b: 'agnes-wedder', kind: 'care' },
    ]);
    expect(kin.describe('mira-wrenfield', 'rowan-fenwick')).toBe('your husband');
    expect(kin.describe('kit-wrenfield', 'agnes-wedder')).toBe('your foster mother');
    expect(kin.describe('clara-halloran', 'bride-halloran')).toBe('your guardian');
    expect(kin.describe('samuel-wrenfield', 'owen-dunmore')).toBe('your stepfather, who raised you');
    expect(kin.describe('ezra-fenwick', 'kit-wrenfield')).toBe('foster son of your mother');
  });

  it('keep each family’s words about the town they share in its own land', async () => {
    const { data, manifest: m, manifestUrl } = await fixture('public');
    const { places, constellations, family } = buildModel({ data, manifest: m, manifestUrl, site: {} });
    const [wrenfield, fenwick] = constellations.map((c, i) => JSON.stringify(buildGround(c.members.map((id) => family.get(id)!), places[i]!)!.byId.get('gullhaven')!.place));
    for (const text of [wrenfield, fenwick]) expect(text).toContain('Two rivers meet the sea');
    expect(wrenfield).toMatch(/second maroon.*service book/);
    expect(fenwick).toMatch(/only to sell.*yard ledger/);
    expect(wrenfield).not.toMatch(/only to sell|yard ledger/);
    expect(fenwick).not.toMatch(/maroon|service book|kept the lifeboat/);
  });
});
