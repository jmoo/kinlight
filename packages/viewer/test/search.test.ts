import type { BundlePlace } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { groundPlaceIds } from '../src/core/places.js';
import { PLACE_LIMIT, placeRoom, PlaceSearch, rowsOf, withinOnMap } from '../src/core/search.js';
import { build } from './tiny.js';

const places: Record<string, BundlePlace> = {
  vale: { name: 'Ashdown Vale', kind: 'county', lat: 51, lon: -1 },
  hall: { name: 'Ashdown Hall', kind: 'building', lat: 51.01, lon: -1.01, within: 'kettle' },
  kettle: { name: 'Kettlewick', kind: 'town', lat: 51.02, lon: -1.02, within: 'vale' },
  church: { name: 'St Brannoc’s Church', kind: 'church', lat: 51.03, lon: -1.03, within: 'kettle' },
  marsh: { name: 'Cold Marsh', kind: 'farm', lat: 51.04, lon: -1.04 },
  told: { name: 'Ashdown Moor', kind: 'other' },
  away: { name: 'Ashdown Quay', kind: 'port', lat: 50, lon: -4 },
};
const onMap = new Set(['vale', 'hall', 'kettle', 'church', 'marsh']);

describe('finding places', () => {
  const search = new PlaceSearch(onMap, places);

  it('finds a place on the map by its name, ignoring case, accents and apostrophes', () => {
    expect(search.find('KETTLEWICK')).toEqual(['kettle']);
    expect(search.find('brannocs')).toEqual(['church']);
    expect(search.find('cöld')).toEqual(['marsh']);
  });

  it('finds a place by its short name as well', () => {
    const named = new PlaceSearch(['mill'], { mill: { name: 'Tannery Row Works', short: 'The Mill', kind: 'building', lat: 51, lon: -1 } });
    expect(named.find('mill')).toEqual(['mill']);
    expect(named.find('tannery')).toEqual(['mill']);
  });

  it('gives places the rows people leave empty', () => {
    expect(placeRoom(8, 8)).toBe(PLACE_LIMIT);
    expect(placeRoom(0, 8)).toBe(PLACE_LIMIT + 8);
    expect(placeRoom(11, 8)).toBe(PLACE_LIMIT);
  });

  it('finds only places on the map', () => {
    expect(search.find('ashdown')).toEqual(['hall', 'vale']);
    expect(search.find('moor')).toEqual([]);
    expect(search.find('quay')).toEqual([]);
  });

  it('needs every word, and finds nothing for an empty query', () => {
    expect(search.find('ashdown hall')).toEqual(['hall']);
    expect(search.find('ashdown zzz')).toEqual([]);
    expect(search.find('  ')).toEqual([]);
  });

  it('ranks a name that starts with the query above a word that does, and that above a match inside a word', () => {
    const more = new PlaceSearch(['a', 'b', 'c'], {
      a: { name: 'Old Wickham', kind: 'town' },
      b: { name: 'Kettlewick', kind: 'town' },
      c: { name: 'Wickham Cross', kind: 'town' },
    });
    expect(more.find('wick')).toEqual(['c', 'a', 'b']);
  });

  it('lists at most the limit', () => {
    const many = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`p${i}`, { name: `Pennock ${i}`, kind: 'farm' } as BundlePlace]));
    expect(new PlaceSearch(Object.keys(many), many).find('pennock')).toHaveLength(PLACE_LIMIT);
    expect(new PlaceSearch(Object.keys(many), many).find('pennock', 2)).toEqual(['p0', 'p1']);
  });

  it('searches the places the map is built from', () => {
    const data = build({ 'ada-hale': ['f'] });
    data.people[0]!.place = 'hall';
    const ids = groundPlaceIds(data.people, places);
    expect(new PlaceSearch(ids, places).find('kettlewick')).toEqual(['kettle']);
    expect(new PlaceSearch(ids, places).find('cold marsh')).toEqual([]);
  });
});

describe('what a found place lies within', () => {
  it('is the nearest place it sits within that is on the map', () => {
    expect(withinOnMap('hall', places, onMap)).toBe('kettle');
    expect(withinOnMap('hall', places, new Set(['hall', 'vale']))).toBe('vale');
    expect(withinOnMap('vale', places, onMap)).toBeNull();
  });

  it('is nothing when the places sit within each other in a loop', () => {
    const loop: Record<string, BundlePlace> = { a: { name: 'A', kind: 'town', within: 'b' }, b: { name: 'B', kind: 'town', within: 'a' } };
    expect(withinOnMap('a', loop, new Set(['a', 'b']))).toBeNull();
  });
});

describe('the search list', () => {
  const scoped = {
    hits: ['ana', 'bea'],
    held: [
      { system: 1, ids: ['cal', 'dot'] },
      { system: 2, ids: ['eli'] },
    ],
  };

  it('lists the people, then the places, then a line for each constellation held back', () => {
    expect(rowsOf(scoped, ['kettle', 'hall'], [])).toEqual([
      { kind: 'person', id: 'ana' },
      { kind: 'person', id: 'bea' },
      { kind: 'place', id: 'kettle' },
      { kind: 'place', id: 'hall' },
      { kind: 'more', system: 1, count: 2 },
      { kind: 'more', system: 2, count: 1 },
    ]);
  });

  it('keeps the places above the people of an opened constellation, however many', () => {
    const many = { hits: ['ana'], held: [{ system: 1, ids: Array.from({ length: 40 }, (_, i) => `p${i}`) }] };
    const rows = rowsOf(many, ['kettle'], [1]);
    expect(rows.findIndex((r) => r.kind === 'place')).toBe(1);
    expect(rows.filter((r) => r.kind === 'person')).toHaveLength(41);
  });

  it('opens a held constellation in place of its line', () => {
    expect(rowsOf(scoped, [], [2]).slice(2)).toEqual([
      { kind: 'more', system: 1, count: 2 },
      { kind: 'person', id: 'eli' },
    ]);
  });

  it('is the people alone when no place matches', () => {
    expect(rowsOf({ hits: ['ana'], held: [] }, [], [])).toEqual([{ kind: 'person', id: 'ana' }]);
  });
});
