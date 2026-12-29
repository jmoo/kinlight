import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type BundleData, type BundlePerson, type BundlePlace, PLACE_SPAN } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { projectX, worldLength } from '../src/core/geo.js';
import { buildGround, type Ground, HOME_METERS, MIN_SPAN, NEST_PX, NEST_SHARE, OPEN_PX, pathAt, standIn, trailOf, webAt } from '../src/core/ground.js';
import { groundPlaceIds } from '../src/core/places.js';
import type { Box } from '../src/core/world.js';

const person = (id: string, fields: Partial<BundlePerson> = {}): BundlePerson => ({ id, name: id, light: 1, ...fields });
const town = (name: string, lon: number, lat: number, fields: Partial<BundlePlace> = {}): BundlePlace => ({ name, kind: 'town', lon, lat, ...fields });
const square = (west: number, south: number, side: number): [number, number][] => [
  [west, south],
  [west + side, south],
  [west + side, south + side],
  [west, south + side],
  [west, south],
];

const PLACES: Record<string, BundlePlace> = {
  county: { name: 'Dutchess County', kind: 'other', lon: -73.75, lat: 41.75 },
  'hyde-park': town('Hyde Park', -73.93, 41.78, { within: 'county', region: 'Hudson Valley' }),
  springwood: { name: 'Springwood', kind: 'farm', lon: -73.935, lat: 41.767, within: 'hyde-park', region: 'Hudson Valley' },
  manhattan: { name: 'Manhattan', kind: 'city', lon: -73.97, lat: 40.78, region: 'New York City' },
  campobello: town('Campobello', -66.95, 44.88),
  nowhere: { name: 'Nowhere Known', kind: 'farm' },
  orchard: { name: 'The Orchard', kind: 'farm', area: [{ rings: [square(-74.0, 41.0, 0.02)], name: 'north field' }] },
  unrelated: town('Unrelated', 2.35, 48.86),
};

const ground = (people: BundlePerson[], regions: string[] = []): Ground => buildGround(people, PLACES, regions)!;
const width = (b: Box) => b.maxX - b.minX;
const height = (b: Box) => b.maxY - b.minY;

describe('a path', () => {
  it('starts at the person’s place, then follows their story without repeats', () => {
    const g = ground([person('eleanor', { place: 'hyde-park', places: [{ id: 'manhattan' }, { id: 'hyde-park' }, { id: 'campobello' }] })]);
    expect(g.paths.get('eleanor')).toEqual(['hyde-park', 'manhattan', 'campobello']);
  });

  it('leaves out a place that cannot be located, and reports it with who touches it', () => {
    const g = ground([person('eleanor', { places: [{ id: 'manhattan' }, { id: 'nowhere' }, { id: 'campobello' }] })]);
    expect(g.paths.get('eleanor')).toEqual(['manhattan', 'campobello']);
    expect(g.byId.has('nowhere')).toBe(false);
    expect(g.unlocated.map((u) => [u.id, u.people.map((v) => v.id)])).toEqual([['nowhere', ['eleanor']]]);
  });

  it('can be a single place', () => {
    expect(ground([person('anna', { place: 'campobello' })]).paths.get('anna')).toEqual(['campobello']);
  });

  it('is absent for someone with no place that can be located', () => {
    const g = ground([person('anna', { place: 'campobello' }), person('lost', { places: [{ id: 'nowhere' }] })]);
    expect(g.paths.has('lost')).toBe(false);
  });

  it('ignores ids that name no place, including ones a plain object answers to', () => {
    const g = ground([person('anna', { place: 'constructor', places: [{ id: 'missing' }, { id: 'campobello' }] })]);
    expect(g.paths.get('anna')).toEqual(['campobello']);
  });
});

describe('locating a place', () => {
  it('puts an area-only place at the center of its area', () => {
    const orchard = ground([person('anna', { places: [{ id: 'orchard' }] })]).byId.get('orchard')!;
    const outline = orchard.areas[0]!.rings[0]!;
    expect(orchard.x).toBeCloseTo((outline[0]! + outline[2]!) / 2, 6);
    expect(orchard.y).toBeCloseTo((outline[1]! + outline[5]!) / 2, 6);
    expect(orchard.areas[0]!.name).toBe('north field');
    expect(orchard.areas[0]!.approximate).toBe(false);
    expect(outline).toHaveLength(10);
  });
});

describe('the places on a ground', () => {
  it('are those on its paths and their locatable surroundings, and nothing else', () => {
    const g = ground([person('franklin', { place: 'springwood' })]);
    expect(g.places.map((p) => p.id).sort()).toEqual(['county', 'hyde-park', 'springwood']);
  });

  it('know their parent and children on this ground', () => {
    const g = ground([person('franklin', { place: 'springwood' })]);
    expect(g.byId.get('springwood')!.parent).toBe('hyde-park');
    expect(g.byId.get('hyde-park')!.children).toEqual(['springwood']);
    expect(g.byId.get('county')!.parent).toBeNull();
  });

  it('skip a surrounding place that cannot be located and hang on the next one out', () => {
    const places = { ...PLACES, parish: { name: 'Parish', kind: 'other' as const, within: 'county' }, chapel: { name: 'Chapel', kind: 'church' as const, lon: -73.8, lat: 41.7, within: 'parish' } };
    const g = buildGround([person('anna', { place: 'chapel' })], places)!;
    expect(g.byId.get('chapel')!.parent).toBe('county');
    expect(g.unlocated).toEqual([]);
  });

  it('survive places that sit within each other in a loop', () => {
    const places = { a: town('A', 0, 0, { within: 'b' }), b: town('B', 1, 1, { within: 'a' }) };
    const g = buildGround([person('anna', { place: 'a' })], places)!;
    expect([g.byId.get('a')!.parent, g.byId.get('b')!.parent]).toEqual([null, null]);
  });

  it('list who touches them, by birth year then name, the undated last, telling home from mention', () => {
    const g = ground([
      person('zed', { born: { year: 1900 }, places: [{ id: 'manhattan' }] }),
      person('undated', { place: 'manhattan' }),
      person('amy', { born: { year: 1900 }, places: [{ id: 'manhattan' }] }),
      person('old', { born: { year: 1850 }, place: 'manhattan' }),
    ]);
    expect(g.byId.get('manhattan')!.people).toEqual([
      { id: 'old', home: true },
      { id: 'amy', home: false },
      { id: 'zed', home: false },
      { id: 'undated', home: true },
    ]);
    expect(g.byId.get('county')).toBeUndefined();
  });

  it('carry each person\'s note on them, as written', () => {
    const g = ground([
      person('ted', { place: 'manhattan', places: [{ id: 'manhattan', note: 'Born on East 20th Street.' }, { id: 'campobello', note: '<b>Summers</b> [[x]]' }] }),
      person('amy', { places: [{ id: 'manhattan' }] }),
      person('odd', { places: [{ id: 'manhattan' }, { id: 'constructor', note: 'not a place on the path' }] }),
    ]);
    expect(g.byId.get('manhattan')!.people).toEqual([
      { id: 'amy', home: false },
      { id: 'odd', home: false },
      { id: 'ted', home: true, note: 'Born on East 20th Street.' },
    ]);
    expect(g.byId.get('campobello')!.people).toEqual([{ id: 'ted', home: false, note: '<b>Summers</b> [[x]]' }]);
  });

  it('leave out a living person published without places', () => {
    const g = ground([person('anna', { place: 'campobello' }), person('kit', { living: true, light: 0 })]);
    expect(g.paths.has('kit')).toBe(false);
    expect(g.places.flatMap((p) => p.people.map((v) => v.id))).toEqual(['anna']);
  });
});

describe('two constellations', () => {
  it('get separate grounds whose people and counts do not mix', () => {
    const marsh = [person('ellen', { places: [{ id: 'hyde-park' }, { id: 'manhattan' }] }), person('kit', { places: [{ id: 'manhattan' }, { id: 'hyde-park' }] })];
    const thorne = [person('jack', { places: [{ id: 'manhattan' }, { id: 'campobello' }] })];
    const a = ground(marsh);
    const b = ground(thorne);
    expect(a.byId.get('manhattan')!.people.map((v) => v.id)).toEqual(['ellen', 'kit']);
    expect(b.byId.get('manhattan')!.people.map((v) => v.id)).toEqual(['jack']);
    expect(a.web).toEqual([{ a: 'hyde-park', b: 'manhattan', count: 2 }]);
    expect(b.web).toEqual([{ a: 'campobello', b: 'manhattan', count: 1 }]);
    expect(a.byId.has('campobello')).toBe(false);
    expect(b.byId.has('hyde-park')).toBe(false);
  });
});

describe('a family on both sides of the date line', () => {
  const PACIFIC: Record<string, BundlePlace> = {
    suva: town('Suva', 178.44, -18.14),
    apia: { name: 'Apia', kind: 'farm', area: [{ rings: [square(-171.77, -13.84, 0.01)] }] },
  };
  const g = buildGround([person('mere', { places: [{ id: 'suva' }, { id: 'apia' }] })], PACIFIC)!;
  const degree = worldLength(1, 0) * 111_320;

  it('has one box around its places, not one around the world', () => {
    expect(width(g.box) / degree).toBeGreaterThan(9);
    expect(width(g.box) / degree).toBeLessThan(12);
  });

  it('keeps a place’s land around its point', () => {
    const apia = g.byId.get('apia')!;
    const outline = apia.areas[0]!.rings[0]!;
    expect(apia.x).toBeCloseTo((outline[0]! + outline[2]!) / 2, 6);
    expect(apia.x - g.byId.get('suva')!.x).toBeCloseTo(9.795 * degree, -4);
  });

  it('keeps a place on the line itself beside its neighbors, whichever sign its longitude has', () => {
    for (const lon of [180, -180]) {
      const on = buildGround([person('mere', { places: [{ id: 'suva' }, { id: 'line' }] })], { suva: PACIFIC.suva!, line: town('Line', lon, -17) })!;
      expect(width(on.box) / degree, String(lon)).toBeLessThan(3);
    }
  });

  it('leaves the places of a family elsewhere at their own longitudes', () => {
    const { x } = ground([person('anna', { places: [{ id: 'manhattan' }, { id: 'unrelated' }] })]).byId.get('manhattan')!;
    expect(x).toBe(projectX(-73.97));
  });
});

describe('a place’s level', () => {
  it('fits its area, padded', () => {
    const orchard = ground([person('anna', { places: [{ id: 'orchard' }] })]).byId.get('orchard')!;
    const outline = orchard.areas[0]!.rings[0]!;
    const side = outline[2]! - outline[0]!;
    expect(orchard.level.minX).toBeLessThan(outline[0]!);
    expect(orchard.level.maxX).toBeGreaterThan(outline[2]!);
    expect(width(orchard.level) / side).toBeLessThan(2);
  });

  it('fits its children on this ground', () => {
    const places = { ...PLACES, mill: town('Mill', -73.0, 41.78, { within: 'hyde-park' }) };
    const g = buildGround([person('anna', { places: [{ id: 'hyde-park' }, { id: 'mill' }] })], places)!;
    const level = g.byId.get('hyde-park')!.level;
    expect(level.minX).toBeLessThan(g.byId.get('hyde-park')!.x);
    expect(level.maxX).toBeGreaterThan(g.byId.get('mill')!.x);
  });

  it('is never tighter than its kind’s span, for a place inside nothing, when its children are close by', () => {
    const places = { ...PLACES, 'hyde-park': town('Hyde Park', -73.93, 41.78) };
    const g = buildGround([person('franklin', { places: [{ id: 'hyde-park' }, { id: 'springwood' }] })], places)!;
    expect(g.byId.get('hyde-park')!.parent).toBeNull();
    const level = g.byId.get('hyde-park')!.level;
    expect(width(level)).toBeGreaterThanOrEqual(worldLength(PLACE_SPAN.town, 41.78) * 0.999);
  });

  it('otherwise follows its kind: a farm tighter than a town, a town tighter than the sea', () => {
    const places = { farm: { name: 'Farm', kind: 'farm' as const, lon: 0, lat: 0 }, town: town('Town', 1, 0), sea: { name: 'Sea', kind: 'sea' as const, lon: 2, lat: 0 } };
    const g = buildGround([person('anna', { places: [{ id: 'farm' }, { id: 'town' }, { id: 'sea' }] })], places)!;
    const [farm, t, sea] = ['farm', 'town', 'sea'].map((id) => width(g.byId.get(id)!.level));
    expect(farm).toBeCloseTo(PLACE_SPAN.farm, 3);
    expect(t).toBeCloseTo(PLACE_SPAN.town, 3);
    expect(farm!).toBeLessThan(t!);
    expect(t!).toBeLessThan(sea!);
  });

  it('is its kind’s span for a cemetery and a county inside nothing', () => {
    const places = { yard: { name: 'Yard', kind: 'cemetery' as const, lon: 0, lat: 0 }, shire: { name: 'Shire', kind: 'county' as const, lon: 3, lat: 0 } };
    const g = buildGround([person('anna', { places: [{ id: 'yard' }, { id: 'shire' }] })], places)!;
    expect(width(g.byId.get('yard')!.level)).toBeCloseTo(PLACE_SPAN.cemetery, 3);
    expect(width(g.byId.get('shire')!.level)).toBeCloseTo(PLACE_SPAN.county, 3);
  });

  it('is a building’s span for a building inside a town', () => {
    const places = { town: town('Town', 0, 50), store: { name: 'Store', kind: 'building' as const, lon: 0.002, lat: 50.001, within: 'town' } };
    const g = buildGround([person('anna', { places: [{ id: 'store' }] })], places)!;
    expect(g.byId.get('store')!.parent).toBe('town');
    expect(width(g.byId.get('store')!.level)).toBeCloseTo(worldLength(PLACE_SPAN.building, 50.001), 6);
  });

  it('is never degenerate, even for a sliver of land', () => {
    const sliver: BundlePlace = { name: 'Sliver', kind: 'farm', area: [{ rings: [[[0, 0], [0.000001, 0], [0.000001, 0], [0, 0]]] }] };
    const g = buildGround([person('anna', { place: 'sliver' })], { sliver })!;
    const level = g.byId.get('sliver')!.level;
    expect(width(level)).toBeCloseTo(MIN_SPAN, 1);
    expect(height(level)).toBeCloseTo(MIN_SPAN, 1);
  });
});

describe('the level of a place inside another', () => {
  // A town with a cottage 3.5 km east of its point, a farm 2 km south with a pond 650 m from its
  // point, and a common whose land is 10 km across.
  const INSIDE: Record<string, BundlePlace> = {
    town: town('Town', 0, 50),
    cottage: { name: 'Cottage', kind: 'other', lon: 0.049, lat: 49.99, within: 'town' },
    farm: { name: 'Farm', kind: 'farm', lon: 0, lat: 49.982, within: 'town' },
    pond: { name: 'Pond', kind: 'sea', lon: 0.009, lat: 49.982, within: 'farm' },
    common: { name: 'Common', kind: 'other', area: [{ rings: [square(-0.07, 49.95, 0.14)] }], within: 'town' },
    moor: { name: 'Moor', kind: 'other', lon: 3, lat: 50 },
  };
  const g = buildGround([person('anna', { places: Object.keys(INSIDE).map((id) => ({ id })) })], INSIDE)!;
  const at = (id: string) => g.byId.get(id)!;
  const across = (id: string) => Math.max(width(at(id).level), height(at(id).level));

  it('is at most half its parent’s, whatever its kind, and still shows it on its own', () => {
    for (const [id, parent] of [['cottage', 'town'], ['pond', 'farm']] as const) {
      expect(across(id), id).toBeLessThan(across(parent));
      expect(across(id), id).toBeLessThanOrEqual(NEST_SHARE * Math.min(width(at(parent).level), height(at(parent).level)) * 1.001);
      expect(NEST_PX / across(id), id).toBeGreaterThanOrEqual(at(id).reveal * 0.999);
    }
  });

  it('is its kind’s span when that is already tighter, as for a farm in a town', () => {
    expect(width(at('farm').level)).toBeCloseTo(worldLength(PLACE_SPAN.farm, 49.982), 6);
  });

  it('two deep, is no wider than its parent, which is no wider than the town', () => {
    expect(across('pond')).toBeLessThanOrEqual(across('farm'));
    expect(across('farm')).toBeLessThanOrEqual(across('town'));
  });

  it('keeps the extent of its land when it has some', () => {
    const outline = at('common').areas[0]!.rings[0]!;
    expect(at('common').level.minX).toBeLessThan(outline[0]!);
    expect(at('common').level.maxX).toBeGreaterThan(outline[2]!);
  });

  it('leaves a place inside nothing to its kind', () => {
    expect(width(at('moor').level)).toBeCloseTo(worldLength(PLACE_SPAN.other, 50), 6);
  });
});

describe('the web', () => {
  it('merges legs shared by several paths, in either direction, with their count', () => {
    const g = ground([
      person('a', { places: [{ id: 'hyde-park' }, { id: 'manhattan' }, { id: 'campobello' }] }),
      person('b', { places: [{ id: 'manhattan' }, { id: 'hyde-park' }] }),
      person('c', { places: [{ id: 'campobello' }] }),
    ]);
    expect(g.web).toEqual([
      { a: 'hyde-park', b: 'manhattan', count: 2 },
      { a: 'campobello', b: 'manhattan', count: 1 },
    ]);
  });
});

describe('regions', () => {
  it('follow the family’s region order, then name, with the unregioned apart', () => {
    const g = ground([person('a', { places: [{ id: 'springwood' }, { id: 'manhattan' }, { id: 'campobello' }] })], ['New York City']);
    expect(g.regions.map((r) => [r.name, r.places])).toEqual([
      ['New York City', ['manhattan']],
      ['Hudson Valley', ['hyde-park', 'springwood']],
    ]);
    expect(g.loose).toEqual(['campobello', 'county']);
  });

  it('each fit their places, and the ground fits them all', () => {
    const g = ground([person('a', { places: [{ id: 'springwood' }, { id: 'manhattan' }, { id: 'campobello' }] })]);
    const inside = (outer: Box, inner: Box) => outer.minX <= inner.minX && outer.minY <= inner.minY && outer.maxX >= inner.maxX && outer.maxY >= inner.maxY;
    for (const r of g.regions) for (const id of r.places) expect(inside(r.box, g.byId.get(id)!.level), id).toBe(true);
    for (const p of g.places) expect(inside(g.box, p.level), p.id).toBe(true);
  });
});

describe('the places a constellation’s ground shows', () => {
  it('are the places its people touch that can be located, and those they sit within', () => {
    expect([...groundPlaceIds([person('a', { places: [{ id: 'nowhere' }, { id: 'springwood' }] })], PLACES)].sort()).toEqual(['county', 'hyde-park', 'springwood']);
  });

  it('are none, and no ground is built, when no one has a place that can be located', () => {
    const people = [person('a', { places: [{ id: 'nowhere' }] }), person('b')];
    expect(groundPlaceIds(people, PLACES).size).toBe(0);
    expect(buildGround(people, PLACES)).toBeNull();
  });
});

describe('places inside places', () => {
  // A harbor town with a quay 80 m off, and two sheds on the quay 40 m apart; an inland farm 5 km away.
  const NESTED: Record<string, BundlePlace> = {
    harbor: town('Harbor', 0, 50, { region: 'Coast' }),
    quay: { name: 'Quay', kind: 'other', lon: 0.0011, lat: 50, within: 'harbor', region: 'Coast' },
    east: { name: 'East shed', kind: 'other', lon: 0.0011, lat: 50.00036, within: 'quay', region: 'Coast' },
    west: { name: 'West shed', kind: 'other', lon: 0.0011, lat: 49.99964, within: 'quay', region: 'Coast' },
    farm: { name: 'Farm', kind: 'farm', lon: 0.07, lat: 50 },
  };
  const g = buildGround(
    [person('a', { places: [{ id: 'east' }, { id: 'farm' }, { id: 'west' }] }), person('b', { places: [{ id: 'quay' }, { id: 'harbor' }] })],
    NESTED,
    ['Coast'],
  )!;
  const at = (id: string) => g.byId.get(id)!;

  it('are stood for by the place they sit within until the map comes to its level', () => {
    const k = at('quay').reveal;
    expect(k).toBeCloseTo(NEST_PX / Math.max(width(at('harbor').level), height(at('harbor').level)), 9);
    expect(k).toBeLessThan(OPEN_PX / Math.abs(at('quay').x - at('harbor').x));
    expect(standIn(g, 'quay', k * 0.99)).toBe('harbor');
    expect(standIn(g, 'quay', k)).toBe('quay');
  });

  it('two deep, appear only once both places around them have opened', () => {
    expect(at('east').reveal).toBe(Math.max(at('quay').reveal, at('quay').opens));
    expect(at('east').reveal).toBeGreaterThan(at('quay').reveal);
    expect(standIn(g, 'east', at('quay').reveal)).toBe('quay');
    expect(standIn(g, 'east', 0)).toBe('harbor');
    expect(standIn(g, 'east', at('east').reveal)).toBe('east');
  });

  it('have a level that, fitted to the map, shows them on their own and opens them', () => {
    for (const id of ['quay', 'east', 'west']) {
      const k = NEST_PX / Math.max(width(at(id).level), height(at(id).level));
      expect(k, id).toBeGreaterThanOrEqual(at(id).reveal * 0.999);
      if (at(id).children.length) expect(k, id).toBeGreaterThanOrEqual(at(id).opens * 0.999);
    }
  });

  it('do not make the town they sit in show less than a town', () => {
    expect(width(at('harbor').level)).toBeGreaterThanOrEqual(worldLength(PLACE_SPAN.town, 50) * 0.999);
  });

  it('draw a path to the place standing for them, without stopping twice in one place', () => {
    expect(pathAt(g, g.paths.get('a')!, 0)).toEqual(['harbor', 'farm', 'harbor']);
    expect(pathAt(g, g.paths.get('b')!, 0)).toEqual(['harbor']);
    expect(pathAt(g, g.paths.get('a')!, Infinity)).toEqual(['east', 'farm', 'west']);
  });

  it('merge the web’s legs onto the places standing for them, leaving out legs inside one place', () => {
    expect(webAt(g, 0)).toEqual([{ a: 'farm', b: 'harbor', count: 2 }]);
    expect(webAt(g, Infinity)).toEqual([
      { a: 'east', b: 'farm', count: 1 },
      { a: 'farm', b: 'west', count: 1 },
      { a: 'harbor', b: 'quay', count: 1 },
    ]);
  });

  it('lead down from their region through the places around them', () => {
    expect(trailOf(g, 'east')).toEqual({ region: g.regions[0], places: ['harbor', 'quay', 'east'] });
    expect(trailOf(g, 'farm')).toEqual({ region: null, places: ['farm'] });
  });
});

describe('arriving at a place with places inside it', () => {
  /** The zoom at which a place's level fits into `NEST_PX`, the least room the map gives it. */
  const fitted = (gp: { level: Box }) => NEST_PX / Math.max(width(gp.level), height(gp.level));
  /** About this many meters north of a latitude, in degrees. */
  const north = (meters: number) => meters / 111_200;
  const build = (places: Record<string, BundlePlace>) => buildGround([person('anna', { places: Object.keys(places).map((id) => ({ id })) })], places)!;
  const shownAt = (g: Ground, k: number) => g.places.filter((p) => standIn(g, p.id, k) === p.id).map((p) => p.id).sort();

  it('shows a place sitting on the very point of the place it is in', () => {
    const g = build({ ashcombe: town('Ashcombe', 1, 50), hall: { name: 'Ashcombe Hall', kind: 'building', lon: 1, lat: 50, within: 'ashcombe' } });
    const ashcombe = g.byId.get('ashcombe')!;
    expect(Number.isFinite(ashcombe.opens), String(ashcombe.opens)).toBe(true);
    expect(g.byId.get('hall')!.reveal).toBeLessThanOrEqual(fitted(ashcombe));
    expect(shownAt(g, fitted(ashcombe))).toEqual(['ashcombe', 'hall']);
  });

  it('shows two places on one point and a third elsewhere', () => {
    const g = build({
      ashcombe: town('Ashcombe', 1, 50),
      mill: { name: 'Mill', kind: 'building', lon: 1.01, lat: 50, within: 'ashcombe' },
      millhouse: { name: 'Millhouse', kind: 'building', lon: 1.01, lat: 50, within: 'ashcombe' },
      croft: { name: 'Croft', kind: 'farm', lon: 1, lat: 50.03, within: 'ashcombe' },
    });
    const ashcombe = g.byId.get('ashcombe')!;
    expect(Number.isFinite(ashcombe.opens), String(ashcombe.opens)).toBe(true);
    expect(shownAt(g, fitted(ashcombe))).toEqual(['ashcombe', 'croft', 'mill', 'millhouse']);
  });

  it('shows everything in a county, though two of its places are 20 m apart and the rest kilometers', () => {
    const g = build({
      shire: { name: 'Fernshire', kind: 'county', lon: 1, lat: 50 },
      court: { name: 'Courthouse', kind: 'building', lon: 1, lat: 50, within: 'shire' },
      gaol: { name: 'Gaol', kind: 'building', lon: 1, lat: 50 + north(20), within: 'shire' },
      east: town('Eastbury', 1.2, 50.05, { within: 'shire' }),
      west: town('Westbury', 0.8, 49.9, { within: 'shire' }),
    });
    const shire = g.byId.get('shire')!;
    expect(shire.opens).toBeLessThan(OPEN_PX / Math.abs(g.byId.get('gaol')!.y - shire.y) / 100);
    expect(shownAt(g, fitted(shire))).toEqual(['court', 'east', 'gaol', 'shire', 'west']);
  });

  it('keeps a town inside a county at the level of a town when its only place stands on its own point', () => {
    const g = build({
      shire: { name: 'Fernshire', kind: 'county', lon: 1, lat: 50 },
      ashcombe: town('Ashcombe', 1.1, 50, { within: 'shire' }),
      court: { name: 'Courthouse', kind: 'building', lon: 1.1, lat: 50, within: 'ashcombe' },
    });
    const ashcombe = g.byId.get('ashcombe')!;
    expect(width(ashcombe.level)).toBeGreaterThan(worldLength(MIN_SPAN, 50) * 10);
    expect(shownAt(g, fitted(ashcombe))).toContain('court');
  });

  it('shows the places inside a place within another, when they share one point', () => {
    const g = build({
      shire: { name: 'Fernshire', kind: 'county', lon: 1, lat: 50 },
      ashcombe: town('Ashcombe', 1.1, 50, { within: 'shire' }),
      chapel: { name: 'Chapel', kind: 'church', lon: 1.1, lat: 50, within: 'ashcombe' },
      yard: { name: 'Chapel yard', kind: 'cemetery', lon: 1.1, lat: 50, within: 'ashcombe' },
    });
    const ashcombe = g.byId.get('ashcombe')!;
    expect(width(ashcombe.level)).toBeGreaterThanOrEqual(worldLength(MIN_SPAN, 50) * 0.999);
    expect(height(ashcombe.level)).toBeGreaterThanOrEqual(worldLength(MIN_SPAN, 50) * 0.999);
    for (const p of g.places) {
      expect([p.level.minX, p.level.minY, p.level.maxX, p.level.maxY, p.reveal].every(Number.isFinite), p.id).toBe(true);
      expect(Number.isNaN(p.opens), p.id).toBe(false);
    }
    expect(shownAt(g, fitted(ashcombe))).toEqual(['ashcombe', 'chapel', 'shire', 'yard']);
  });

  it('opens a place whose places are far apart once they stand apart, before its level is reached', () => {
    const g = build({
      ashcombe: town('Ashcombe', 1, 50),
      upper: { name: 'Upper Farm', kind: 'farm', lon: 1, lat: 50.08, within: 'ashcombe' },
      lower: { name: 'Lower Farm', kind: 'farm', lon: 1, lat: 49.92, within: 'ashcombe' },
    });
    const ashcombe = g.byId.get('ashcombe')!;
    const separate = OPEN_PX / Math.min(...['upper', 'lower'].map((id) => Math.abs(g.byId.get(id)!.y - ashcombe.y)));
    expect(ashcombe.opens).toBeCloseTo(separate, 12);
    expect(ashcombe.opens).toBeLessThan(fitted(ashcombe));
  });

  it('shows a place inside another at its own level, even when that is wider than the place around it', () => {
    const g = build({
      harbor: town('Harbor', 1, 50),
      tollgate: { name: 'Tollgate', kind: 'other', lon: 1, lat: 50 + north(1000), within: 'harbor' },
      upper: { name: 'Upper Cottage', kind: 'other', lon: 1, lat: 50.2, within: 'tollgate' },
      lower: { name: 'Lower Cottage', kind: 'other', lon: 1, lat: 49.8, within: 'tollgate' },
    });
    const tollgate = g.byId.get('tollgate')!;
    expect(height(tollgate.level)).toBeGreaterThan(height(g.byId.get('harbor')!.level));
    expect(tollgate.reveal).toBeLessThanOrEqual(fitted(tollgate));
    expect(shownAt(g, fitted(tollgate))).toEqual(['harbor', 'lower', 'tollgate', 'upper']);
  });

  it('keeps a county’s towns and a town’s buildings hidden at the whole map of a family spread over a continent', () => {
    const g = build({
      shire: { name: 'Fernshire', kind: 'county', lon: -80, lat: 40 },
      ashcombe: town('Ashcombe', -80.1, 40.05, { within: 'shire' }),
      hall: { name: 'Ashcombe Hall', kind: 'building', lon: -80.1, lat: 40.05, within: 'ashcombe' },
      brill: town('Brill', -90, 35),
      corran: town('Corran', -70, 45),
    });
    const k = Math.min(1200 / width(g.home), 800 / height(g.home));
    expect(shownAt(g, k)).toEqual(['brill', 'corran', 'shire']);
  });
});

describe('the home of a ground', () => {
  // Four towns about a hundred kilometers apart, a port across the ocean and a county with a farm in it across the ocean.
  const SPREAD: Record<string, BundlePlace> = {
    ashby: town('Ashby', -80, 40),
    brill: town('Brill', -79, 40.5),
    corran: town('Corran', -81, 39.5),
    dunmore: town('Dunmore', -80.5, 41),
    port: { name: 'Westport', kind: 'port', lon: -9.5, lat: 53.8 },
    kerry: { name: 'County Kerry', kind: 'other', lon: -9.7, lat: 52.1 },
    croft: { name: 'The Croft', kind: 'farm', lon: -9.8, lat: 52.0, within: 'kerry' },
  };
  const lives = (n: number, place: string) => Array.from({ length: n }, (_, i) => person(`${place}-${i}`, { place }));
  const build = (people: BundlePerson[], places: Record<string, BundlePlace> = SPREAD) => buildGround(people, places)!;
  const inside = (outer: Box, inner: Box) => outer.minX <= inner.minX && outer.minY <= inner.minY && outer.maxX >= inner.maxX && outer.maxY >= inner.maxY;

  it('leaves out places across the ocean from a family that lived in one region, which are its far places', () => {
    const g = build([...lives(5, 'ashby'), ...lives(4, 'brill'), ...lives(3, 'corran'), ...lives(3, 'dunmore'), ...lives(1, 'port'), ...lives(2, 'croft')]);
    expect(g.far).toEqual(['kerry', 'port']);
    for (const id of ['ashby', 'brill', 'corran', 'dunmore']) expect(inside(g.home, g.byId.get(id)!.level), id).toBe(true);
    expect(g.home.maxX).toBeLessThan(g.byId.get('kerry')!.x);
    expect(width(g.home)).toBeLessThan(width(g.box) / 10);
  });

  it('is the whole ground for a family spread evenly, with no far places', () => {
    const places = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`t${i}`, town(`T${i}`, -120 + 10 * (i % 4), 30 + 5 * Math.floor(i / 4))]));
    const g = build(Object.keys(places).flatMap((id) => lives(2, id)), places);
    expect(g.home).toEqual(g.box);
    expect(g.far).toEqual([]);
  });

  it('is the whole ground when there is one place', () => {
    const g = build(lives(3, 'ashby'));
    expect(g.home).toEqual(g.box);
    expect(g.far).toEqual([]);
  });

  it('is the whole ground when two places an ocean apart hold as many lives each', () => {
    const g = build([...lives(4, 'ashby'), ...lives(4, 'port')]);
    expect(g.home).toEqual(g.box);
    expect(g.far).toEqual([]);
  });

  it('keeps places near a family that all lived in one spot, however small the spread', () => {
    const places = { ...SPREAD, near: town('Near', -80 + 2.5, 40) };
    const g = build([...lives(9, 'ashby'), ...lives(1, 'near'), ...lives(1, 'port')], places);
    expect(worldLength(HOME_METERS, 40)).toBeGreaterThan(g.byId.get('near')!.x - g.byId.get('ashby')!.x);
    expect(g.far).toEqual(['port']);
    expect(inside(g.home, g.byId.get('near')!.level)).toBe(true);
  });

  it('follows the lives: a place across the ocean that most of the family touches pulls home to it', () => {
    const g = build([...lives(1, 'ashby'), ...lives(1, 'brill'), ...lives(1, 'corran'), ...lives(6, 'port')]);
    expect(g.far).toEqual(['ashby', 'brill', 'corran']);
    expect(g.home).toEqual(g.byId.get('port')!.level);
  });

  it('counts a life touching a place within another toward the place it sits within, once', () => {
    const g = build([...lives(2, 'ashby'), person('both', { places: [{ id: 'kerry' }, { id: 'croft' }] }), ...lives(1, 'croft')]);
    expect(g.far).toEqual([]);
    expect(g.home).toEqual(g.box);
  });
});

describe('the lives inside a place', () => {
  /** The fictional fixture family's Wrenfield constellation. */
  function wrenfield(edit: (data: BundleData) => void = () => {}): Ground {
    const dir = join(import.meta.dirname, '../dev/public/bundle');
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    const data: BundleData = JSON.parse(readFileSync(join(dir, manifest.data), 'utf8'));
    edit(data);
    return buildGround(
      data.people.filter((p) => p.constellation === 'wrenfield'),
      data.places,
    )!;
  }
  const names = (g: Ground, id: string) => g.byId.get(id)!.livesInside;

  it('names everyone whose path touches a place inside it, at any depth, each once, by birth year then name', () => {
    expect(names(wrenfield(), 'brannoc-down')).toEqual([
      'thomas-wrenfield',
      'mary-ann-gale',
      'owen-dunmore',
      'josiah-wrenfield',
      'hester-brack',
      'bride-halloran',
      'bartholomew-quill',
      'samuel-wrenfield',
      'clara-halloran',
      'walter-thorne',
      'edith-moss',
      'jory-pellow',
      'arthur-wrenfield',
      'kit-wrenfield',
      'hugh-pellow',
      'marian-dunmore',
      'edwin-wrenfield',
    ]);
  });

  it('leaves out the lives the place lists as its own', () => {
    const g = wrenfield();
    expect(g.byId.get('brannoc-down')!.people.map((v) => v.id)).toEqual(['nell-thorne']);
    expect(names(g, 'gullhaven')).toEqual(['owen-dunmore']);
    expect(names(g, 'gullhaven-quay')).toEqual(['josiah-wrenfield', 'hester-brack', 'samuel-wrenfield', 'rose-dunmore', 'arthur-wrenfield']);
  });

  it('gives a place on the map only for the places inside it the lives in them, and still no lives of its own', () => {
    const g = wrenfield((data) => {
      const lettie = data.people.find((p) => p.id === 'lettie-wrenfield')!;
      if (lettie.place === 'tamarack-county') delete lettie.place;
      lettie.places = lettie.places?.filter(({ id }) => id !== 'tamarack-county');
    });
    const county = g.byId.get('tamarack-county')!;
    expect(county.people).toEqual([]);
    expect(county.livesInside).toEqual(['rose-dunmore', 'kit-wrenfield']);
  });

  it('is empty for a place with nothing inside it', () => {
    expect(names(wrenfield(), 'net-loft')).toEqual([]);
  });
});
