import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeBasemap, type Area, type Basemap, type Path } from '../src/ground/basemap.js';

const committed = () => JSON.parse(readFileSync(join(import.meta.dirname, '../src/ground/basemap.json'), 'utf8'));
const basemap: Basemap = decodeBasemap(committed());

function insideArea(area: Area, lon: number, lat: number): boolean {
  let odd = false;
  for (const { points: p } of area.rings) {
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const [ax, ay, bx, by] = [p[i]!, p[i + 1]!, p[j]!, p[j + 1]!];
      if (ay > lat !== by > lat && lon < ((bx - ax) * (lat - ay)) / (by - ay) + ax) odd = !odd;
    }
  }
  return odd;
}

const within = (areas: Area[], lon: number, lat: number) => areas.some((a) => insideArea(a, lon, lat));
const onLand = (lon: number, lat: number) => within(basemap.land, lon, lat) && !within(basemap.lakes, lon, lat);

function crosses(paths: Path[], [ax, ay]: [number, number], [bx, by]: [number, number]): boolean {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return paths.some(({ points: p }) => {
    for (let i = 2; i < p.length; i += 2) {
      const [cx, cy, dx, dy] = [p[i - 2]!, p[i - 1]!, p[i]!, p[i + 1]!];
      const straddlesAB = side(ax, ay, bx, by, cx, cy) !== side(ax, ay, bx, by, dx, dy);
      const straddlesCD = side(cx, cy, dx, dy, ax, ay) !== side(cx, cy, dx, dy, bx, by);
      if (straddlesAB && straddlesCD) return true;
    }
    return false;
  });
}

const allPaths = (b: Basemap): Path[] => [
  ...[...b.land, ...b.lakes].flatMap((a) => a.rings),
  ...b.countryBorders,
  ...b.regionBorders,
  ...b.rivers,
];

describe('the committed base map', () => {
  it('has every layer', () => {
    for (const layer of ['land', 'lakes', 'countryBorders', 'regionBorders', 'rivers', 'names'] as const) {
      expect(basemap[layer].length, layer).toBeGreaterThan(0);
    }
    expect(basemap.source).toMatch(/Natural Earth/);
  });

  it('has rings of at least three distinct points that enclose some area', () => {
    for (const ring of [...basemap.land, ...basemap.lakes].flatMap((a) => a.rings)) {
      const p = ring.points;
      const distinct = new Set<string>();
      let twiceArea = 0;
      for (let i = 0; i < p.length; i += 2) {
        distinct.add(`${p[i]},${p[i + 1]}`);
        const j = (i + 2) % p.length;
        twiceArea += p[i]! * p[j + 1]! - p[j]! * p[i + 1]!;
      }
      expect(distinct.size).toBeGreaterThanOrEqual(3);
      expect(twiceArea).not.toBe(0);
    }
  });

  it('keeps every point on the globe and inside its path’s bounds', () => {
    const outside: string[] = [];
    for (const { points, bounds: b } of allPaths(basemap)) {
      if (b.west < -180 || b.east > 180 || b.south < -90 || b.north > 90) outside.push(JSON.stringify(b));
      for (let i = 0; i < points.length; i += 2) {
        const [lon, lat] = [points[i]!, points[i + 1]!];
        if (lon < b.west || lon > b.east || lat < b.south || lat > b.north) outside.push(`${lon}, ${lat}`);
      }
    }
    expect(outside).toEqual([]);
  });

  it.each([
    ['central Georgia, USA', -83.6, 32.8],
    ['central France', 2.4, 46.8],
    ['the English Midlands', -1.5, 52.5],
    ['Long Island, New York', -73.0, 40.8],
  ])('puts %s on land', (_, lon, lat) => {
    expect(onLand(lon, lat)).toBe(true);
  });

  it.each([
    ['the middle of the North Atlantic', -40, 35],
    ['the Gulf of Mexico', -90, 25],
    ['the English Channel', -2.5, 50.2],
    ['Lake Michigan', -87, 43.5],
  ])('puts %s off land', (_, lon, lat) => {
    expect(onLand(lon, lat)).toBe(false);
  });

  it('draws the border between Georgia and Alabama, and none across the open Atlantic', () => {
    expect(crosses(basemap.regionBorders, [-86, 33], [-84.5, 33])).toBe(true);
    expect(crosses(basemap.regionBorders, [-50, 30], [-40, 40])).toBe(false);
  });

  it('draws the border between France and Germany', () => {
    expect(crosses(basemap.countryBorders, [6, 48.5], [9, 48.5])).toBe(true);
  });

  it('names countries, states and oceans, with oceans more prominent than states', () => {
    const find = (name: string, kind: string) => basemap.names.find((n) => n.name === name && n.kind === kind);
    const georgia = find('Georgia', 'region');
    expect(georgia).toMatchObject({ lon: expect.closeTo(-83.4, 0) as number, lat: expect.closeTo(32.9, 0) as number });
    expect(find('Georgia', 'country')).toBeDefined();
    expect(find('France', 'country')).toBeDefined();
    const atlantic = basemap.names.filter((n) => n.kind === 'marine' && n.name.includes('Atlantic'));
    expect(atlantic.length).toBeGreaterThan(0);
    for (const ocean of atlantic) {
      expect(ocean.rank).toBeLessThan(georgia!.rank);
      expect(onLand(ocean.lon, ocean.lat), `${ocean.name} at ${ocean.lon}, ${ocean.lat}`).toBe(false);
    }
  });

  it('lists the names most prominent first', () => {
    const ranks = basemap.names.map((n) => n.rank);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });
});

describe('decoding a base map', () => {
  const tiny = () => ({
    format: 'kinlight-basemap',
    version: 1,
    source: 'test',
    scale: 10,
    land: [[[0, 0, 10, 0, 0, 10, -10, 0]]],
    lakes: [],
    countryBorders: [[0, 0, 5, 5]],
    regionBorders: [],
    rivers: [],
    names: [{ name: 'Square', kind: 'country', rank: 2, at: [5, 5] }],
  });

  it('undoes the grid and the differences', () => {
    const decoded = decodeBasemap(tiny());
    expect([...decoded.land[0]!.rings[0]!.points]).toEqual([0, 0, 1, 0, 1, 1, 0, 1]);
    expect(decoded.land[0]!.bounds).toEqual({ west: 0, south: 0, east: 1, north: 1 });
    expect([...decoded.countryBorders[0]!.points]).toEqual([0, 0, 0.5, 0.5]);
    expect(decoded.names).toEqual([{ name: 'Square', kind: 'country', rank: 2, lon: 0.5, lat: 0.5 }]);
  });

  it.each<[string, (f: ReturnType<typeof tiny>) => unknown]>([
    ['another format', (f) => ({ ...f, format: 'geojson' })],
    ['a later version', (f) => ({ ...f, version: 2 })],
    ['no scale', (f) => ({ ...f, scale: undefined })],
    ['a missing layer', ({ rivers: _, ...f }) => f],
    ['a cut-off path', (f) => ({ ...f, countryBorders: [[0, 0, 5]] })],
    ['a ring of two points', (f) => ({ ...f, land: [[[0, 0, 10, 0]]] })],
    ['an area with no rings', (f) => ({ ...f, land: [[]] })],
    ['a fractional coordinate', (f) => ({ ...f, rivers: [[0, 0, 0.5, 1]] })],
    ['a coordinate as text', (f) => ({ ...f, rivers: [[0, 0, '5', 1]] })],
    ['a point off the globe', (f) => ({ ...f, rivers: [[1790, 0, 20, 0]] })],
    ['a name of an unknown kind', (f) => ({ ...f, names: [{ ...f.names[0], kind: 'city' }] })],
    ['a name without a point', (f) => ({ ...f, names: [{ ...f.names[0], at: [5] }] })],
    ['the names cut off', (f) => ({ ...f, names: undefined })],
  ])('refuses %s', (_, change) => {
    expect(() => decodeBasemap(change(tiny()))).toThrow(/^basemap /);
  });

  it('refuses something that is not an object', () => {
    expect(() => decodeBasemap(null)).toThrow(/^basemap /);
    expect(() => decodeBasemap([])).toThrow(/^basemap /);
  });
});
