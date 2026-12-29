import { type BundlePerson, type BundlePlace, PlaceKind } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { buildGround, webAt } from '../src/core/ground.js';
import { type Asked, KIND_ORDER, kindsOf, reaching, visibleAt, wantedPlaces, webAmong } from '../src/core/kinds.js';
import { KIND_WORDS } from '../src/core/words.js';
import { MARK_FROM, MARK_FULL, markShare, markSize, pinRadius } from '../src/ground/frame.js';

const person = (id: string, fields: Partial<BundlePerson> = {}): BundlePerson => ({ id, name: id, light: 1, ...fields });

// Hyde Park with Saint James' Church in it and its churchyard in that, 300 m off; Springwood, a farm 2 km off; Val-Kill, a building 3 km off; all in Dutchess County.
const PLACES: Record<string, BundlePlace> = {
  dutchess: { name: 'Dutchess County', kind: 'county', lon: -73.75, lat: 41.75 },
  'hyde-park': { name: 'Hyde Park', kind: 'town', lon: -73.93, lat: 41.78, within: 'dutchess' },
  'st-james': { name: 'Saint James', kind: 'church', lon: -73.933, lat: 41.782, within: 'hyde-park' },
  churchyard: { name: 'Saint James Churchyard', kind: 'cemetery', lon: -73.9332, lat: 41.7822, within: 'st-james' },
  springwood: { name: 'Springwood', kind: 'farm', lon: -73.935, lat: 41.767, within: 'dutchess' },
  'val-kill': { name: 'Val-Kill', kind: 'building', lon: -73.9, lat: 41.763, within: 'dutchess' },
};
const g = buildGround(
  [
    person('franklin', { place: 'springwood', places: [{ id: 'hyde-park' }, { id: 'churchyard' }] }),
    person('eleanor', { place: 'hyde-park', places: [{ id: 'val-kill' }, { id: 'st-james' }] }),
    person('sara', { place: 'springwood', places: [{ id: 'st-james' }] }),
  ],
  PLACES,
)!;
const at = (id: string) => g.byId.get(id)!;
const asked = (hidden: PlaceKind[], chosen: string | null = null, path: string[] | null = null): Asked => ({ hidden: new Set(hidden), chosen, path });
const shownAt = (a: Asked, k: number) => visibleAt(g, wantedPlaces(g, a), k).shown;
/** Close enough that every place is drawn on its own. */
const CLOSE = Infinity;

describe('the kinds of place on a ground', () => {
  it('are listed in the Guide’s order, only those present, each with how many places', () => {
    expect(kindsOf(g)).toEqual([
      { kind: 'town', count: 1 },
      { kind: 'farm', count: 1 },
      { kind: 'church', count: 1 },
      { kind: 'cemetery', count: 1 },
      { kind: 'building', count: 1 },
      { kind: 'county', count: 1 },
    ]);
  });

  it('can be every kind the format knows, each with a name for one and for many', () => {
    expect([...KIND_ORDER].sort()).toEqual([...PlaceKind.options].sort());
    for (const kind of KIND_ORDER) expect(KIND_WORDS[kind].many, kind).not.toBe(KIND_WORDS[kind].one);
  });
});

describe('turning kinds of place off', () => {
  it('shows every place with nothing turned off, as the map did before any choice', () => {
    expect(shownAt(asked([]), CLOSE)).toEqual(g.places.map((p) => p.id));
    expect(webAmong(g, wantedPlaces(g, asked([])))).toBe(g.web);
  });

  it('hides the places of a kind turned off', () => {
    expect(shownAt(asked(['farm', 'building']), CLOSE).sort()).toEqual(['churchyard', 'dutchess', 'hyde-park', 'st-james']);
  });

  it('always shows the chosen place, whatever its kind', () => {
    expect(shownAt(asked(['farm'], 'springwood'), CLOSE)).toContain('springwood');
  });

  it('always shows every place on the chosen person’s path', () => {
    const path = g.paths.get('franklin')!;
    const shown = shownAt(asked(['farm', 'town', 'cemetery', 'building'], null, [...path]), CLOSE);
    for (const id of path) expect(shown, id).toContain(id);
    expect(shown).not.toContain('val-kill');
  });

  it('keeps the church inside a town turned off once the map is close enough to show the church on its own', () => {
    const k = at('st-james').reveal;
    expect(shownAt(asked(['town']), k)).toContain('st-james');
    expect(shownAt(asked(['town']), k)).not.toContain('hyde-park');
  });

  it('lets a place of a kind turned off stand for the shown places inside it until they are drawn on their own', () => {
    const k = at('st-james').reveal * 0.99;
    const { shown, holding } = visibleAt(g, wantedPlaces(g, asked(['town'])), k);
    expect(shown).toContain('hyde-park');
    expect(shown).not.toContain('st-james');
    expect([...holding]).toContain('hyde-park');
  });

  it('drops a place of a kind turned off that holds nothing shown, at every zoom', () => {
    for (const k of [0, at('st-james').reveal * 0.99, CLOSE]) expect(shownAt(asked(['town', 'church', 'cemetery']), k), String(k)).not.toContain('hyde-park');
  });

  it('marks a place as holding more only when something shown is inside it', () => {
    const k = at('churchyard').reveal * 0.99;
    expect([...visibleAt(g, wantedPlaces(g, asked([])), k).holding]).toContain('st-james');
    expect([...visibleAt(g, wantedPlaces(g, asked(['cemetery'])), k).holding]).not.toContain('st-james');
  });

  it('reaches a shown place through every place it sits within, for edge markers', () => {
    expect([...reaching(g, wantedPlaces(g, asked(['town', 'church', 'county', 'farm', 'building'])))].sort()).toEqual(['churchyard', 'dutchess', 'hyde-park', 'st-james']);
  });
});

describe('every path while kinds are turned off', () => {
  it('passes over a place turned off, joining the places either side of it', () => {
    const web = webAmong(g, wantedPlaces(g, asked(['town'])));
    expect(web).toContainEqual({ a: 'churchyard', b: 'springwood', count: 1 });
    expect(web.some((leg) => leg.a === 'hyde-park' || leg.b === 'hyde-park')).toBe(false);
  });

  it('keeps every leg between shown places, counting each path that takes it', () => {
    const web = webAmong(g, wantedPlaces(g, asked(['farm'])));
    expect(web).toContainEqual({ a: 'hyde-park', b: 'val-kill', count: 1 });
    expect(web).toContainEqual({ a: 'st-james', b: 'val-kill', count: 1 });
  });

  it('draws nothing for a life with only one place shown', () => {
    const web = webAmong(g, wantedPlaces(g, asked(['town', 'church', 'cemetery', 'building'])));
    expect(web).toEqual([]);
  });

  it('merges onto stand-ins at a distance as the whole web does', () => {
    const web = webAmong(g, wantedPlaces(g, asked(['town'])));
    expect(webAt(g, 0, web).every((leg) => leg.a !== leg.b)).toBe(true);
  });
});

describe('a pin’s mark', () => {
  it('is a dot while the place’s level is small on screen, and its mark once it spans enough of the map', () => {
    expect(markShare(0)).toBe(0);
    expect(markShare(MARK_FROM)).toBe(0);
    expect(markShare((MARK_FROM + MARK_FULL) / 2)).toBeCloseTo(0.5, 9);
    expect(markShare(MARK_FULL)).toBe(1);
    expect(markShare(10_000)).toBe(1);
  });

  it('grows from 10 pixels, for a place no life touches, to 14 for the busiest, in whole pixels', () => {
    expect(markSize(pinRadius(1))).toBe(11);
    expect(markSize(pinRadius(0))).toBe(10);
    expect(markSize(pinRadius(1000))).toBe(14);
    for (let lives = 0; lives < 60; lives++) expect(Number.isInteger(markSize(pinRadius(lives)))).toBe(true);
  });
});
