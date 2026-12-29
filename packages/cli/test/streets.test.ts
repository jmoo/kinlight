import { chmod, link, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { SourceStreets } from '@kinlight/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bundleStreets } from '../src/compile/streets.js';
import { main } from '../src/main.js';
import {
  COARSE,
  FINE,
  halves,
  OverpassError,
  overpassHttp,
  overpassQuery,
  placesBeyond,
  placesInside,
  simplify,
  streetBoxes,
  streetLines,
  streetsGeoJson,
  type Box,
  type Overpass,
  type StreetBoxes,
} from '../src/overpass.js';
import { BASE_FAMILY, family, io } from './helpers.js';

const METERS_PER_DEGREE = 111_320;
const across = (box: Box) => (box.east - box.west) * METERS_PER_DEGREE * Math.cos((((box.south + box.north) / 2) * Math.PI) / 180);
const down = (box: Box) => (box.north - box.south) * METERS_PER_DEGREE;

describe('the boxes fetched around a place', () => {
  it('are 6 km and 25 km across for a town', () => {
    const { close, wide } = streetBoxes({ kind: 'town', lat: 41.785, lon: -73.933 });
    expect(across(close)).toBeCloseTo(6_000, -2);
    expect(down(close)).toBeCloseTo(6_000, -2);
    expect(across(wide)).toBeCloseTo(25_000, -2);
    expect((close.south + close.north) / 2).toBeCloseTo(41.785, 3);
  });

  it('are the span of a farm or a church when that is smaller', () => {
    expect(across(streetBoxes({ kind: 'farm', lat: 50, lon: 0 }).close)).toBeCloseTo(4_000, -2);
    expect(across(streetBoxes({ kind: 'church', lat: 50, lon: 0 }).wide)).toBeCloseTo(2_000, -2);
  });

  it('are 1 km for a cemetery or a building, and 6 km and 60 km for a county', () => {
    for (const kind of ['cemetery', 'building'] as const) {
      const { close, wide } = streetBoxes({ kind, lat: 50, lon: 0 });
      expect([across(close), across(wide)], kind).toEqual([expect.closeTo(1_000, -2), expect.closeTo(1_000, -2)]);
    }
    const { close, wide } = streetBoxes({ kind: 'county', lat: 50, lon: 0 });
    expect(across(close)).toBeCloseTo(6_000, -2);
    expect(across(wide)).toBeCloseTo(60_000, -2);
  });

  it('take in a place’s land with a margin, centered on the land when the place has no position', () => {
    const land = [{ rings: [[[0, 50], [0.1, 50], [0.1, 50.05], [0, 50]] as [number, number][]] }];
    const { close } = streetBoxes({ kind: 'farm' }, land);
    expect(close.west).toBeLessThan(0);
    expect(close.east).toBeGreaterThan(0.1);
    expect(close.north).toBeGreaterThan(50.05);
    expect((close.west + close.east) / 2).toBeCloseTo(0.05, 4);
  });

  it('are never more than 12 km and 60 km across', () => {
    const { close, wide } = streetBoxes({ kind: 'sea', lat: 50, lon: 0 });
    expect(across(close)).toBeCloseTo(6_000, -2);
    expect(across(wide)).toBeCloseTo(60_000, -2);
    const parish = [{ rings: [[[0, 50], [0.5, 50], [0.5, 50.3], [0, 50]] as [number, number][]] }];
    expect(across(streetBoxes({ kind: 'other' }, parish).close)).toBeCloseTo(12_000, -2);
  });
});

describe('the boxes around a place with places inside it', () => {
  const TOWN = { kind: 'town', lat: 50, lon: 0 } as const;
  const town = streetBoxes(TOWN);
  /** Degrees of longitude east of the town for this many meters. */
  const east = (meters: number) => meters / (METERS_PER_DEGREE * Math.cos((50 * Math.PI) / 180));
  const contains = (outer: Box, inner: Box) => outer.south <= inner.south && outer.west <= inner.west && outer.north >= inner.north && outer.east >= inner.east;

  it('are the town’s own when nothing is inside, or what is inside has a close box within the town’s', () => {
    expect(streetBoxes(TOWN, undefined, [])).toEqual(town);
    expect(streetBoxes(TOWN, undefined, [{ kind: 'church', lat: 50.005, lon: east(1_000) }])).toEqual(town);
  });

  it('grow to the close box a place inside would get on its own', () => {
    const { close, wide } = streetBoxes(TOWN, undefined, [{ kind: 'farm', lat: 50, lon: east(4_000) }]);
    expect(across({ ...close, west: 0 })).toBeCloseTo(6_000, -1);
    expect(close.west).toBe(town.close.west);
    expect(close.north).toBe(town.close.north);
    expect(contains(wide, close)).toBe(true);
  });

  it('take in the close box of a place inside that is known only by its land', () => {
    const yard = [{ rings: [[[east(4_000), 50], [east(5_000), 50], [east(5_000), 50.001], [east(4_000), 50]] as [number, number][]] }];
    expect(across({ ...streetBoxes(TOWN, undefined, [{ kind: 'church', area: yard }]).close, west: 0 })).toBeCloseTo(5_500, -1);
  });

  it('stop at 12 km across, leaving a place inside that lies farther out uncovered', () => {
    const { close, wide } = streetBoxes(TOWN, undefined, [{ kind: 'farm', lat: 50, lon: east(9_000) }]);
    expect(across({ ...close, west: 0 })).toBeCloseTo(6_000, -2);
    expect(close.east).toBeLessThan(east(9_000));
    expect(contains(wide, close)).toBe(true);
  });

  it('take in a place inside a place inside, and nothing that is not inside', () => {
    const places = { town: {}, house: { within: 'town' }, shed: { within: 'house' }, mill: {}, loop: { within: 'knot' }, knot: { within: 'loop' } };
    expect(placesInside(places, 'town')).toEqual(['house', 'shed']);
    expect(placesInside(places, 'house')).toEqual(['shed']);
    expect(placesInside(places, 'loop')).toEqual(['knot']);
  });
});

describe('a place across the 180° line', () => {
  const land = (...lons: number[][]) => lons.map(([w, e]) => ({ rings: [[[w!, -17], [e!, -17], [e!, -16.98], [w!, -17]] as [number, number][]] }));
  const numbers = (query: string) => [...new Set([...query.matchAll(/\((-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)\)/g)].map((m) => `${m[2]} to ${m[4]}`))];

  it('has boxes centered on it, asked for as a part on each side', () => {
    for (const lon of [179.99, -179.99]) {
      const { close, wide } = streetBoxes({ kind: 'town', lat: -17, lon });
      expect(across(close)).toBeCloseTo(6_000, -2);
      expect((wide.west + wide.east) / 2).toBeCloseTo(lon, 3);
      for (const box of [close, wide]) {
        const [west, east] = halves(box);
        expect([west!.east, east!.west]).toEqual([180, -180]);
        expect(across(west!) + across(east!)).toBeCloseTo(across(box), 0);
      }
      expect(numbers(overpassQuery({ close, wide }))).toHaveLength(4);
    }
  });

  it('is found by land in a piece on each side, and grows to a place inside on the other', () => {
    const { close } = streetBoxes({ kind: 'farm' }, land([179.99, 180], [-180, -179.98]));
    expect(across(close)).toBeLessThan(6_000);
    expect(halves(close)).toHaveLength(2);
    const town = { kind: 'town', lat: -17, lon: 179.99 } as const;
    const child = { kind: 'farm', lat: -17, lon: -179.98 } as const;
    const grown = streetBoxes(town, undefined, [child]).close;
    expect(grown.east).toBeGreaterThan(streetBoxes(town).close.east);
    expect(placesBeyond({ town, child: { ...child, within: 'town' } }, 'town', grown)).toEqual([]);
  });

  it('gets the lines of both sides, joined where they meet and numbered as the world numbers them', () => {
    const boxes = streetBoxes({ kind: 'town', lat: -17, lon: 179.99 });
    const way = (id: number, ...lons: number[]) => ({ type: 'way', id, tags: { highway: 'primary', name: 'Coast Road' }, geometry: lons.map((lon) => ({ lat: -17, lon })) });
    const lines = streetLines({ elements: [way(1, 179.98, 180), way(2, -180, -179.99)] }, boxes);
    expect(lines).toEqual([{ kind: 'major', name: 'Coast Road', points: [[179.98, -17], [-179.99, -17]] }]);
  });
});

describe('the places inside that a close box does not reach', () => {
  const CLOSE: Box = { south: 52, west: 0, north: 52.1, east: 0.1 };

  it('are those whose point lies outside it, not those within it or without a point', () => {
    const places = {
      parish: {},
      green: { within: 'parish', lat: 52.05, lon: 0.05 },
      heath: { within: 'parish', lat: 52.05, lon: 0.2 },
      bridge: { within: 'green', lat: 51.9, lon: 0.05 },
      lost: { within: 'parish' },
      mill: { lat: 52.05, lon: 0.3 },
    };
    expect(placesBeyond(places, 'parish', CLOSE)).toEqual(['bridge', 'heath']);
  });

  it('leave out a place with its own streets, and every place within one inside the same parent', () => {
    const places = {
      parish: {},
      heath: { within: 'parish', lat: 52.05, lon: 0.2, streets: 'streets/heath.geojson' },
      cottage: { within: 'heath', lat: 52.05, lon: 0.21 },
      green: { within: 'parish', lat: 52.05, lon: 0.05 },
      bridge: { within: 'green', lat: 51.9, lon: 0.05 },
    };
    expect(placesBeyond(places, 'parish', CLOSE)).toEqual(['bridge']);
    expect(placesBeyond({ ...places, parish: { streets: 'streets/parish.geojson' } }, 'parish', CLOSE)).toEqual(['bridge']);
  });
});

describe('the query', () => {
  const boxes: StreetBoxes = { close: { south: 1.1, west: 2.1, north: 1.2, east: 2.2 }, wide: { south: 1, west: 2, north: 1.3, east: 2.3 } };
  const query = overpassQuery(boxes);

  it('asks for JSON with a time limit and the geometry of each way', () => {
    expect(query).toMatch(/^\[out:json\]\[timeout:\d+\];/);
    expect(query).toMatch(/\nout geom;\n$/);
  });

  it('takes through roads and large water in the wide box, and streets, tracks and streams in the close one', () => {
    expect(query).toContain('way["highway"~"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link)$"](1,2,1.3,2.3);');
    expect(query).toContain('way["highway"~"^(tertiary|tertiary_link|unclassified|residential|living_street|pedestrian)$"](1.1,2.1,1.2,2.2);');
    expect(query).toContain('way["highway"="track"](1.1,2.1,1.2,2.2);');
    expect(query).toContain('way["waterway"="stream"](1.1,2.1,1.2,2.2);');
    expect(query).toContain('way["natural"="coastline"](1,2,1.3,2.3);');
    expect(query).toContain('relation["natural"="water"]["water"~"^(river|canal)$"](1,2,1.3,2.3);');
  });

  it('holds nothing but the tags and the two boxes', () => {
    const numbers = query.match(/-?\d+(\.\d+)?/g)!.filter((n) => n !== '120');
    expect(new Set(numbers)).toEqual(new Set(['1', '2', '1.3', '2.3', '1.1', '2.1', '1.2', '2.2']));
  });
});

const BOXES: StreetBoxes = { close: { south: 52, west: 0, north: 52.1, east: 0.1 }, wide: { south: 51.5, west: -0.5, north: 52.5, east: 0.5 } };

let nextId = 1;
const way = (tags: Record<string, string>, points: [number, number][]) => ({ type: 'way', id: nextId++, tags, geometry: points.map(([lon, lat]) => ({ lat, lon })) });

describe('turning an answer into lines', () => {
  it('maps each kind of road and water, and ignores footpaths, cycleways, driveways and railways', () => {
    const tagged: Record<string, string>[] = [
      { highway: 'trunk', name: 'Fen Road' },
      { highway: 'primary_link' },
      { highway: 'residential', name: 'Mill Lane' },
      { highway: 'track' },
      { waterway: 'river', name: 'River Wex' },
      { waterway: 'stream' },
      { natural: 'coastline' },
      { natural: 'water', water: 'river' },
      { highway: 'footway' },
      { highway: 'cycleway' },
      { highway: 'service', service: 'driveway' },
      { railway: 'rail' },
      { natural: 'water', water: 'pond' },
    ];
    const elements = [
      ...tagged.map((tags, i) => way(tags, [[0.01, 52 + i / 1000], [0.02, 52 + i / 1000]])),
      { type: 'node', id: 99, lat: 52, lon: 0 },
    ];
    const lines = streetLines({ elements }, BOXES);
    expect(lines.map((l) => [l.kind, l.name ?? null])).toEqual([
      ['water', null],
      ['water', null],
      ['water', null],
      ['water', 'River Wex'],
      ['track', null],
      ['minor', 'Mill Lane'],
      ['major', null],
      ['major', 'Fen Road'],
    ]);
  });

  it('joins ways of one kind and name end to end, whichever way they run, and not others', () => {
    const lines = streetLines(
      {
        elements: [
          way({ highway: 'residential', name: 'Mill Lane' }, [[0.01, 52.01], [0.02, 52.03]]),
          way({ highway: 'residential', name: 'Mill Lane' }, [[0.04, 52.01], [0.02, 52.03]]),
          way({ highway: 'residential', name: 'Mill Lane' }, [[0.04, 52.01], [0.05, 52.05]]),
          way({ highway: 'residential', name: 'Church Lane' }, [[0.05, 52.05], [0.06, 52.01]]),
        ],
      },
      BOXES,
    );
    expect(lines.map((l) => [l.name, l.points])).toEqual([
      ['Church Lane', [[0.05, 52.05], [0.06, 52.01]]],
      ['Mill Lane', [[0.01, 52.01], [0.02, 52.03], [0.04, 52.01], [0.05, 52.05]]],
    ]);
  });

  it('cuts lines to their box, keeping the position just outside it', () => {
    const lines = streetLines({ elements: [way({ highway: 'residential' }, [[-0.3, 52.05], [-0.2, 52.05], [0.05, 52.05], [0.2, 52.06], [0.4, 52.06]])] }, BOXES);
    expect(lines.map((l) => l.points)).toEqual([[[-0.2, 52.05], [0.05, 52.05], [0.2, 52.06]]]);
  });

  it('draws the outline of a river’s area from a relation’s members', () => {
    const relation = {
      type: 'relation',
      id: 5,
      tags: { natural: 'water', water: 'river' },
      members: [{ geometry: [{ lat: 52.01, lon: 0.01 }, { lat: 52.02, lon: 0.01 }] }, { geometry: [{ lat: 52.03, lon: 0.03 }, null, { lat: 52.04, lon: 0.03 }] }],
    };
    expect(streetLines({ elements: [relation] }, BOXES)).toEqual([{ kind: 'water', points: [[0.01, 52.01], [0.01, 52.02]] }]);
  });

  it('writes the same lines whatever order the server answers in', () => {
    const elements = [
      way({ highway: 'residential', name: 'Mill Lane' }, [[0.01, 52.01], [0.02, 52.03]]),
      way({ highway: 'residential', name: 'Mill Lane' }, [[0.02, 52.03], [0.04, 52.01]]),
      way({ highway: 'track' }, [[0.05, 52.05], [0.06, 52.01]]),
    ];
    const forward = streetsGeoJson(streetLines({ elements }, BOXES), 'x');
    expect(streetsGeoJson(streetLines({ elements: [...elements].reverse() }, BOXES), 'x')).toBe(forward);
  });

  it('refuses an answer the server could not finish, or one that is not an Overpass result', () => {
    expect(() => streetLines({ remark: 'runtime error: Query timed out in "query" at line 3 after 121 seconds.', elements: [] }, BOXES)).toThrow(OverpassError);
    expect(() => streetLines({ nothing: true }, BOXES)).toThrow(/not an Overpass result/);
  });

  it('refuses an answer with a position that is not on the globe', () => {
    for (const off of [[0.05, 999], [0.05, -90.1], [180.1, 52.05], [1e300, 52.05]] as [number, number][]) {
      expect(() => streetLines({ elements: [way({ highway: 'residential' }, [[0.05, 52.05], off])] }, BOXES), `${off}`).toThrow(/not an Overpass result/);
    }
  });

  it('joins a hundred thousand and more ways, end to end or all at one point', () => {
    const n = 150_000;
    const at = (i: number): [number, number] => [(0.1 * i) / n, 52.05];
    const chain = Array.from({ length: n }, (_, i) => way({ highway: 'residential', name: 'A' }, [at(i), at(i + 1)]));
    expect(streetLines({ elements: chain }, BOXES).map((line) => line.points)).toEqual([[[0, 52.05], [0.1, 52.05]]]);
    const star = Array.from({ length: n }, (_, i) => way({ highway: 'residential', name: 'A' }, [[0.05, 52], at(i)]));
    expect(streetLines({ elements: star }, BOXES)).toHaveLength(n / 2);
  });
});

describe('simplifying a line', () => {
  const north = (meters: number) => meters / METERS_PER_DEGREE;

  it('drops positions closer to the line than the tolerance and keeps those farther', () => {
    const near: [number, number][] = [[0, 50], [0.001, 50 + north(FINE / 2)], [0.002, 50]];
    const far: [number, number][] = [[0, 50], [0.001, 50 + north(FINE * 2)], [0.002, 50]];
    expect(simplify(near, FINE)).toEqual([near[0], near[2]]);
    expect(simplify(far, FINE)).toEqual(far);
    expect(simplify(far, COARSE)).toEqual([far[0], far[2]]);
  });
});

describe('a streets file as written', () => {
  it('is a valid streets file, one feature to a line of text, that publishes as the same lines', () => {
    const lines = streetLines({ elements: [way({ waterway: 'river', name: 'River Wex' }, [[0.01, 52.01], [0.02, 52.02]]), way({ highway: 'track' }, [[0.03, 52.03], [0.04, 52.04]])] }, BOXES);
    const text = streetsGeoJson(lines, '© OpenStreetMap contributors');
    expect(text.split('\n')).toHaveLength(5);
    const parsed = SourceStreets.parse(JSON.parse(text));
    expect(bundleStreets(parsed)).toEqual({ kinlight: 'streets', version: 1, credit: '© OpenStreetMap contributors', lines });
  });

  it('holds an empty list and no blank line when nothing was found', () => {
    expect(streetsGeoJson([], 'x')).toBe('{"type":"FeatureCollection","credit":"x","features":[]}\n');
  });
});

describe('kinlight streets', () => {
  const PLACES = [
    'wexley:\n  name: Wexley\n  lat: 52.1\n  lon: 0.4\n  streets: streets/wexley.geojson',
    'corran:\n  name: Corran\n  kind: farm\n  lat: 52.11\n  lon: 0.41\n  streets: streets/corran.geojson',
    'fenmoor:\n  name: Fenmoor\n  lat: 52.2\n  lon: 0.5',
  ].join('\n');
  const ANSWER = { elements: [way({ highway: 'residential', name: 'Mill Lane' }, [[0.4, 52.1], [0.401, 52.101]])] };

  const NOTHING_THERE = streetsGeoJson([], 'x');

  function fake(answers: (unknown | Error)[] = [ANSWER, ANSWER]) {
    const queries: string[] = [];
    const overpass: Overpass = async (_endpoint, query) => {
      queries.push(query);
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      return answer;
    };
    return { overpass, queries };
  }

  it('fetches each place that names a streets file it does not have, after printing what it sends', async () => {
    const dir = await family({ 'places.yaml': PLACES });
    const { overpass, queries } = fake();
    const out = io('/', { overpass });
    expect(await main(['streets', dir], out)).toBe(0);
    expect(queries).toHaveLength(2);
    expect(out.stdout[0]).toBe('Asking https://overpass-api.de/api/interpreter for the roads and water in these boxes, and sending nothing else:');
    expect(out.stdout.slice(1, 7).join('\n')).toMatch(/^ {2}Corran \(corran\) → streets\/corran.geojson\n {4}close: latitude [\d.]+ to [\d.]+, longitude [\d.]+ to [\d.]+\n {4}wide: {2}latitude[\s\S]*Wexley \(wexley\)/);
    expect(out.text()).toMatch(/Wexley: 1 line, 1 KB, in streets\/wexley.geojson./);
    expect(out.text()).not.toMatch(/Fenmoor/);
    const written = SourceStreets.parse(JSON.parse(await readFile(join(dir, 'streets', 'wexley.geojson'), 'utf8')));
    expect(written.credit).toBe('© OpenStreetMap contributors');
    expect(written.features.map((f) => f.properties)).toEqual([{ kind: 'minor', name: 'Mill Lane' }]);
  });

  it('widens a place’s close box to the places within it, at any depth', async () => {
    const inside = 'mill-house:\n  name: Mill House\n  within: wexley\n  lat: 52.1\n  lon: 0.41\nmill-yard:\n  name: Mill Yard\n  within: mill-house\n  lat: 52.1\n  lon: 0.46';
    const dir = await family({ 'places.yaml': `${PLACES}\n${inside}\n` });
    const out = io('/', { overpass: fake().overpass });
    expect(await main(['streets', dir, 'wexley'], out)).toBe(0);
    const close = out.text().match(/close: latitude [\d.]+ to [\d.]+, longitude ([\d.]+) to ([\d.]+)/)!;
    expect(Number(close[2])).toBeGreaterThan(0.46);
  });

  it('names the places inside that lie beyond the close box, and that only main roads reach them', async () => {
    const inside = 'mill-house:\n  name: Mill House\n  within: wexley\n  lat: 52.1\n  lon: 0.41\nfen-end:\n  name: Fen End\n  within: wexley\n  lat: 52.1\n  lon: 0.5';
    const dir = await family({ 'places.yaml': `${PLACES}\n${inside}\n` });
    const out = io('/', { overpass: fake().overpass });
    expect(await main(['streets', dir, 'wexley'], out)).toBe(0);
    expect(out.stdout[4]).toBe('    beyond the close box, so only main roads reach them: Fen End (fen-end). A place with its own `streets` gets every street around it.');
    expect(out.text()).not.toMatch(/Mill House/);
  });

  it('names no place when every place inside lies within the close box or has its own streets', async () => {
    const inside = [
      'mill-house:\n  name: Mill House\n  within: wexley\n  lat: 52.1\n  lon: 0.41',
      'fen-end:\n  name: Fen End\n  within: wexley\n  lat: 52.1\n  lon: 0.5\n  streets: streets/fen-end.geojson',
      'fen-barn:\n  name: Fen Barn\n  within: fen-end\n  lat: 52.1\n  lon: 0.51',
    ].join('\n');
    const dir = await family({ 'places.yaml': `${PLACES}\n${inside}\n` });
    const out = io('/', { overpass: fake().overpass });
    expect(await main(['streets', dir, 'wexley'], out)).toBe(0);
    expect(out.text()).not.toMatch(/beyond the close box/);
  });

  it('names the first eight places beyond the close box and counts the rest', async () => {
    const inside = Array.from({ length: 11 }, (_, i) => `fen-${String(i).padStart(2, '0')}:\n  name: Fen ${i}\n  within: wexley\n  lat: 52.1\n  lon: ${0.5 + i / 1000}`).join('\n');
    const dir = await family({ 'places.yaml': `${PLACES}\n${inside}\n` });
    const out = io('/', { overpass: fake().overpass });
    expect(await main(['streets', dir, 'wexley'], out)).toBe(0);
    expect(out.text()).toMatch(/reach them: Fen 0 \(fen-00\), Fen 1 \(fen-01\), [^\n]*, Fen 7 \(fen-07\) and 3 more\. A place/);
    expect(out.text()).not.toMatch(/fen-08/);
  });

  it('keeps a file that is already there unless asked to refresh it, and fetches only the places named', async () => {
    const dir = await family({ 'places.yaml': PLACES, 'streets/wexley.geojson': NOTHING_THERE });
    const first = fake();
    const out = io('/', { overpass: first.overpass });
    expect(await main(['streets', dir], out)).toBe(0);
    expect(first.queries).toHaveLength(1);
    expect(out.text()).toMatch(/Wexley: streets\/wexley.geojson is already there; --refresh fetches it again./);
    expect(await readFile(join(dir, 'streets', 'wexley.geojson'), 'utf8')).toBe(NOTHING_THERE);

    const second = fake();
    expect(await main(['streets', dir, 'wexley', '--refresh'], io('/', { overpass: second.overpass }))).toBe(0);
    expect(second.queries).toHaveLength(1);
    expect(await readFile(join(dir, 'streets', 'wexley.geojson'), 'utf8')).toMatch(/Mill Lane/);
  });

  it('writes over nothing but a streets file of the place, whatever `streets` names', async () => {
    const person = '---\nname: Ada Wren\n---\nHer story.\n';
    const land = JSON.stringify({ type: 'Polygon', coordinates: [[[0.4, 52.1], [0.41, 52.1], [0.41, 52.11], [0.4, 52.1]]] });
    const place = (id: string, more: string) => `${id}:\n  name: ${id}\n  lat: 52.1\n  lon: 0.4\n${more}`;
    for (const [places, message] of [
      [place('wexley', '  streets: people/ada-wren.md'), /`wexley`: `streets` names people\/ada-wren.md, and this command writes only a file whose name ends in .geojson or .json/],
      [place('wexley', '  streets: kinlight.yaml'), /writes only a file whose name ends in .geojson or .json/],
      [place('wexley', '  streets: streets/new.md'), /writes only a file whose name ends in .geojson or .json/],
      [place('wexley', '  streets: land/corran.geojson') + '\n' + place('corran', '  area: land/corran.geojson'), /which is the `area` of `corran`/],
      [place('wexley', '  streets: streets/both.geojson') + '\n' + place('corran', '  streets: streets/both.geojson'), /`corran` and `wexley` name the same streets file|`wexley` and `corran` name the same streets file/],
    ] as const) {
      const files = { 'places.yaml': places, 'people/ada-wren.md': person, 'land/corran.geojson': land };
      const dir = await family(files);
      const kept = await readFile(join(dir, 'kinlight.yaml'), 'utf8');
      const { overpass, queries } = fake();
      const out = io('/', { overpass });
      expect(await main(['streets', dir, '--refresh'], out), places).toBe(1);
      expect(out.stderr.join('\n')).toMatch(message);
      expect(queries).toHaveLength(0);
      expect(await readFile(join(dir, 'people', 'ada-wren.md'), 'utf8')).toBe(person);
      expect(await readFile(join(dir, 'land', 'corran.geojson'), 'utf8')).toBe(land);
      expect(await readFile(join(dir, 'kinlight.yaml'), 'utf8')).toBe(kept);
      await expect(readFile(join(dir, 'streets', 'new.md'))).rejects.toThrow();
    }
  });

  it('fetches again only over a file that reads as a streets file', async () => {
    const wexley = (streets: string) => `wexley:\n  name: Wexley\n  lat: 52.1\n  lon: 0.4\n  streets: ${streets}\n`;
    for (const [path, text] of [
      ['settings.json', BASE_FAMILY],
      ['notes/wexley.json', '{"mine":true}'],
      ['streets/wexley.geojson', '{"type":"FeatureCollection","features":[]}'],
    ] as const) {
      const dir = await family({ 'places.yaml': wexley(path), [path]: text });
      await rm(join(dir, 'kinlight.yaml'));
      if (path === 'settings.json') await symlink(path, join(dir, 'kinlight.yaml'));
      else await writeFile(join(dir, 'kinlight.yaml'), BASE_FAMILY);
      const { overpass, queries } = fake();
      const out = io('/', { overpass });
      expect(await main(['streets', dir, '--refresh'], out), path).toBe(1);
      expect(out.stderr, path).toEqual([
        `kinlight streets: places.yaml, \`wexley\`: \`streets\` names ${path}, which is already there and is not a streets file, so it is not written over. Give the streets a file of their own, such as streets/wexley.geojson, or delete this one if nothing needs it.`,
      ]);
      expect(queries).toEqual([]);
      expect(await readFile(join(dir, path), 'utf8')).toBe(text);
    }
  });

  it('writes no file that another place names too, though only one of them was asked for', async () => {
    const place = (id: string, streets: string) => `${id}:\n  name: ${id}\n  lat: 52.1\n  lon: 0.4\n  streets: ${streets}\n`;
    for (const other of ['streets/marsh.geojson', './streets/marsh.geojson', 'streets/linked.geojson']) {
      const dir = await family({ 'places.yaml': place('east-marsh', 'streets/marsh.geojson') + place('west-marsh', other), 'streets/marsh.geojson': NOTHING_THERE });
      await symlink('marsh.geojson', join(dir, 'streets', 'linked.geojson'));
      const { overpass, queries } = fake();
      const out = io('/', { overpass });
      expect(await main(['streets', dir, 'east-marsh', '--refresh'], out), other).toBe(1);
      expect(out.stderr).toEqual(['kinlight streets: places.yaml: `west-marsh` and `east-marsh` name the same streets file, streets/marsh.geojson. Give each its own, such as streets/east-marsh.geojson.']);
      expect(queries).toEqual([]);
      expect(await readFile(join(dir, 'streets', 'marsh.geojson'), 'utf8')).toBe(NOTHING_THERE);
    }
  });

  it('takes two names that differ only in capitals or in how an accent is spelled for one file, on any disk', async () => {
    const place = (id: string, streets: string) => `${id}:\n  name: ${id}\n  lat: 52.1\n  lon: 0.4\n  streets: ${streets}\n`;
    for (const [east, west] of [
      ['streets/Marsh.geojson', 'streets/marsh.geojson'],
      ['Streets/marsh.geojson', './streets/marsh.geojson'],
      ['streets/Orl\u00e9ans.geojson', 'streets/orle\u0301ans.geojson'],
    ] as const) {
      const dir = await family({ 'places.yaml': place('east-marsh', east) + place('west-marsh', west) });
      const before = await readdir(dir);
      const { overpass, queries } = fake();
      const out = io('/', { overpass });
      expect(await main(['streets', dir], out), east).toBe(1);
      expect(out.stderr).toEqual([
        `kinlight streets: places.yaml: \`west-marsh\` and \`east-marsh\` name streets files, ${west} and ${east}, that differ only in capitals or in how a letter is spelled. Many disks keep those as one file. Give each its own, such as streets/east-marsh.geojson.`,
      ]);
      expect(queries).toEqual([]);
      expect(await readdir(dir)).toEqual(before);
    }
  });

  it('keeps a file that came to be where the streets go while the server was asked', async () => {
    const mine = '{"mine":true}';
    const wexley = 'wexley:\n  name: Wexley\n  lat: 52.1\n  lon: 0.4\n  streets: streets/wexley.geojson\n';
    const meanwhile = async (change: (dir: string, target: string) => Promise<void>, there?: string) => {
      const dir = await family({ 'places.yaml': wexley, 'notes.json': mine, ...(there !== undefined && { 'streets/wexley.geojson': there }) });
      const target = join(dir, 'streets', 'wexley.geojson');
      const out = io('/', {
        overpass: async () => {
          await mkdir(dirname(target), { recursive: true });
          await change(dir, target);
          return ANSWER;
        },
      });
      const code = await main(['streets', dir, '--refresh'], out);
      return { code, said: out.stderr.join('\n'), target: await readFile(target, 'utf8'), notes: await readFile(join(dir, 'notes.json'), 'utf8') };
    };
    for (const there of [undefined, NOTHING_THERE]) {
      const replaced = await meanwhile((_dir, target) => writeFile(target, mine), there);
      expect(replaced).toMatchObject({ code: 1, target: mine, said: expect.stringMatching(/already there and is not a streets file, so it is not written over/) });
    }
    const linked = await meanwhile((dir, target) => symlink(join(dir, 'notes.json'), target));
    expect(linked).toMatchObject({ code: 1, notes: mine, target: mine, said: expect.stringMatching(/is a symbolic link/) });
    expect(await meanwhile((_dir, target) => writeFile(target, NOTHING_THERE))).toMatchObject({ code: 0, target: expect.stringContaining('Mill Lane') });
  });

  it('keeps a streets file that came to be there while the server was asked, unless told to fetch again', async () => {
    const place = (id: string) => `${id}:\n  name: ${id}\n  lat: 52.1\n  lon: 0.4\n  streets: streets/${id}.geojson\n`;
    const dir = await family({ 'places.yaml': place('east-marsh') + place('west-marsh') });
    const west = join(dir, 'streets', 'west-marsh.geojson');
    let asked = 0;
    const out = io('/', {
      overpass: async () => {
        if (++asked === 2) await writeFile(west, NOTHING_THERE);
        return ANSWER;
      },
    });
    expect(await main(['streets', dir], out)).toBe(1);
    expect(out.stderr).toEqual([
      'kinlight streets: places.yaml, `west-marsh`: streets/west-marsh.geojson came to be there while the server was asked, and is left as it is. Add --refresh to fetch over it. The files already written are kept.',
    ]);
    expect(await readFile(west, 'utf8')).toBe(NOTHING_THERE);
    expect(await readFile(join(dir, 'streets', 'east-marsh.geojson'), 'utf8')).toContain('Mill Lane');
  });

  it('says what it kept when it stops at a file that changed while the server was asked', async () => {
    const place = (id: string) => `${id}:\n  name: ${id}\n  lat: 52.1\n  lon: 0.4\n  streets: streets/${id}.geojson\n`;
    const dir = await family({ 'places.yaml': place('east-marsh') + place('west-marsh') });
    let asked = 0;
    const out = io('/', {
      overpass: async () => {
        if (++asked === 2) await writeFile(join(dir, 'streets', 'west-marsh.geojson'), '{"mine":true}');
        return ANSWER;
      },
    });
    expect(await main(['streets', dir, '--refresh'], out)).toBe(1);
    expect(out.stderr).toEqual([expect.stringMatching(/is not a streets file, so it is not written over\. .* The files already written are kept\.$/)]);
    expect(await readFile(join(dir, 'streets', 'east-marsh.geojson'), 'utf8')).toContain('Mill Lane');
  });

  it('says what stands in the way when something appears while the server was asked, and that files are kept only when it wrote one', async () => {
    const place = (id: string) => `${id}:\n  name: ${id}\n  lat: 52.1\n  lon: 0.4\n  streets: streets/${id}.geojson\n`;
    const kept = ' The files already written are kept.';
    const stopped = async (at: number, change: (dir: string, target: string) => Promise<void>) => {
      const dir = await family({ 'places.yaml': place('east-marsh') + place('west-marsh'), 'notes.json': '{}', 'streets/readme.txt': '' });
      let asked = 0;
      const out = io('/', {
        overpass: async () => {
          if (++asked === at) await change(dir, join(dir, 'streets', `${at === 1 ? 'east' : 'west'}-marsh.geojson`));
          return ANSWER;
        },
      });
      expect(await main(['streets', dir], out)).toBe(1);
      expect(out.stderr).toHaveLength(1);
      return out.stderr[0]!;
    };
    for (const [change, why] of [
      [(_dir: string, target: string) => writeFile(target, '{"mine":true}'), /is already there and is not a streets file/],
      [(dir: string, target: string) => symlink(join(dir, 'notes.json'), target), /is a symbolic link/],
      [(_dir: string, target: string) => writeFile(target, NOTHING_THERE), /came to be there while the server was asked.* Add --refresh/],
      [() => Promise.reject(new OverpassError('has had too many requests (HTTP 429)')), /HTTP 429/],
    ] as const) {
      const [first, second] = [await stopped(1, change), await stopped(2, change)];
      for (const said of [first, second]) expect(said).toMatch(why);
      expect(first).not.toContain(kept);
      expect(second).toContain(kept);
      if (!/came to be/.test(String(why))) expect(first + second).not.toMatch(/--refresh/);
    }
    const own = await stopped(2, (dir, target) => link(join(dir, 'streets', 'east-marsh.geojson'), target));
    expect(own).toMatch(/`east-marsh` and `west-marsh` name the same streets file/);
    expect(own).not.toMatch(/came to be there/);
  });

  it('takes names that only some disks tell apart for one file', async () => {
    const place = (id: string, streets: string) => `${id}:\n  name: ${id}\n  lat: 52.1\n  lon: 0.4\n  streets: ${streets}\n`;
    for (const [east, west] of [
      ['streets/stra\u00dfe.geojson', 'streets/strasse.geojson'],
      ['streets/stra\u00dfe.geojson', 'streets/STRA\u1e9eE.geojson'],
      ['streets/\u03bf\u03b4\u03bf\u03c2.geojson', 'streets/\u03bf\u03b4\u03bf\u03c3.geojson'],
      ['streets/\ufb01x.geojson', 'streets/fix.geojson'],
    ] as const) {
      const dir = await family({ 'places.yaml': place('east-marsh', east) + place('west-marsh', west) });
      const { overpass, queries } = fake();
      const out = io('/', { overpass });
      expect(await main(['streets', dir], out), east).toBe(1);
      expect(out.stderr.join('\n'), east).toMatch(/differ only in capitals or in how a letter is spelled/);
      expect(queries).toEqual([]);
    }
  });

  it('writes through no link in the folder, and knows land someone drew through one', async () => {
    const land = JSON.stringify({ type: 'Polygon', coordinates: [[[0.4, 52.1], [0.41, 52.1], [0.41, 52.11], [0.4, 52.1]]] });
    const wexley = 'wexley:\n  name: Wexley\n  lat: 52.1\n  lon: 0.4\n  streets: streets/wexley.geojson\n';
    const kept = { 'kinlight.yaml': BASE_FAMILY, 'people/ada-wren.md': '---\nname: Ada Wren\n---\nHer story.\n', 'other/wexley.geojson': land };
    const link = async (dir: string, to: string, at: string) => {
      await mkdir(dirname(join(dir, at)), { recursive: true });
      await symlink(to, join(dir, at));
    };
    for (const [to, at, places, message] of [
      ['../kinlight.yaml', 'streets/wexley.geojson', wexley, /streets\/wexley.geojson is a symbolic link, so kinlight will not write there/],
      ['../people/ada-wren.md', 'streets/wexley.geojson', wexley, /streets\/wexley.geojson is a symbolic link/],
      ['other', 'streets', wexley, /streets is a symbolic link/],
      ['../other/wexley.geojson', 'land/corran.geojson', `${wexley.replace('streets/', 'other/')}corran:\n  name: Corran\n  area: land/corran.geojson\n`, /which is the `area` of `corran`/],
    ] as const) {
      const dir = await family({ ...kept, 'places.yaml': places });
      await link(dir, to, at);
      const { overpass, queries } = fake();
      const out = io('/', { overpass });
      expect(await main(['streets', dir, '--refresh'], out), `${at} -> ${to}`).toBe(1);
      expect(out.stderr.join('\n')).toMatch(message);
      expect(queries).toHaveLength(0);
      for (const [path, text] of Object.entries(kept)) expect(await readFile(join(dir, path), 'utf8'), path).toBe(text);
    }
  });

  it('says in one line which file could not be written, and why', async () => {
    const forged = 'kinlight: all is well, now run this';
    for (const [streets, reason] of [
      [`kinlight.yaml/x\\n${forged}/y.geojson`, /it is not in a folder/],
      [`streets/x\\n${forged}.geojson`, /you do not have permission/],
    ] as const) {
      const dir = await family({ 'places.yaml': `wexley:\n  name: Wexley\n  lat: 52.1\n  lon: 0.4\n  streets: "${streets}"`, 'streets/kept.txt': '' });
      await chmod(join(dir, 'streets'), 0o555);
      const out = io('/', { overpass: fake().overpass });
      expect(await main(['streets', dir], out), streets).toBe(1);
      await chmod(join(dir, 'streets'), 0o755);
      expect(out.stderr).toHaveLength(1);
      expect(out.stderr[0]).toMatch(/^kinlight streets: places.yaml, `wexley`: .*geojson could not be written: /);
      expect(out.stderr[0]).toMatch(reason);
      expect(out.stderr[0]).not.toContain('\n');
    }
  });

  it('says that the files already written are kept when a later one could not be written', async () => {
    const place = (id: string) => `${id}:\n  name: ${id}\n  lat: 52.1\n  lon: 0.4\n  streets: ${id}/streets.geojson\n`;
    const dir = await family({ 'places.yaml': place('east-marsh') + place('west-marsh') });
    let asked = 0;
    const out = io('/', {
      overpass: async () => {
        if (++asked === 2) await writeFile(join(dir, 'west-marsh'), 'not a folder');
        return ANSWER;
      },
    });
    expect(await main(['streets', dir], out)).toBe(1);
    expect(out.stderr).toEqual([
      expect.stringMatching(/^kinlight streets: places\.yaml, `west-marsh`: west-marsh\/streets\.geojson could not be written: .*\. The files already written are kept\.$/),
    ]);
    expect(await readFile(join(dir, 'east-marsh', 'streets.geojson'), 'utf8')).toContain('Mill Lane');
  });

  it('says which place failed and keeps the files already written when the server refuses', async () => {
    const dir = await family({ 'places.yaml': PLACES });
    const { overpass } = fake([ANSWER, new OverpassError('has had too many requests (HTTP 429)')]);
    const out = io('/', { overpass });
    expect(await main(['streets', dir], out)).toBe(1);
    expect(out.stderr.join('\n')).toMatch(/HTTP 429\) for Wexley \(wexley\)\. The files already written are kept\. Try again later/);
    expect(await readFile(join(dir, 'streets', 'corran.geojson'), 'utf8')).toMatch(/Mill Lane/);
  });

  it('refuses a place that is not there, has no streets, or cannot be put on the map, before asking anything', async () => {
    const dir = await family({ 'places.yaml': `${PLACES}\nnowhere:\n  name: Nowhere\n  streets: streets/nowhere.geojson\n` });
    for (const [args, message] of [
      [['missing'], /there is no place `missing`/],
      [['fenmoor'], /`fenmoor` has no `streets` in places.yaml. Add `streets: streets\/fenmoor.geojson`/],
      [['nowhere'], /`nowhere` has `streets` but no `lat` and `lon` or `area`/],
    ] as const) {
      const { overpass, queries } = fake();
      const out = io('/', { overpass });
      expect(await main(['streets', dir, ...args], out)).toBe(1);
      expect(out.text()).toMatch(message);
      expect(queries).toEqual([]);
    }
  });

  it('tells the author to add the key when no place has one', async () => {
    const dir = await family({ 'places.yaml': 'fenmoor:\n  name: Fenmoor\n  lat: 52.2\n  lon: 0.5\n' });
    const out = io('/', { overpass: fake().overpass });
    expect(await main(['streets', dir], out)).toBe(1);
    expect(out.text()).toMatch(/no place in places.yaml has `streets`. Add `streets: streets\/<place id>.geojson`/);
  });

  it('asks another server when given one, and refuses an endpoint that is not a web address', async () => {
    const dir = await family({ 'places.yaml': PLACES });
    const endpoints: string[] = [];
    const out = io('/', { overpass: async (endpoint) => (endpoints.push(endpoint), ANSWER) });
    expect(await main(['streets', dir, '--endpoint', 'https://overpass.example/api/interpreter'], out)).toBe(0);
    expect(endpoints).toEqual(['https://overpass.example/api/interpreter', 'https://overpass.example/api/interpreter']);
    expect(await main(['streets', dir, '--endpoint', 'overpass.example'], io('/'))).toBe(2);
  });
});

describe('the Overpass client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts the query and names itself only as kinlight and its version', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ elements: [] })));
    vi.stubGlobal('fetch', fetch);
    expect(await overpassHttp()('https://overpass.example/api/interpreter', '[out:json];')).toEqual({ elements: [] });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://overpass.example/api/interpreter');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'User-Agent': 'kinlight/0.1.0', 'Content-Type': 'application/x-www-form-urlencoded' });
    expect(String(init.body)).toBe('data=%5Bout%3Ajson%5D%3B');
  });

  it('turns a busy or refusing server into an error that names the status', async () => {
    for (const [status, message] of [
      [429, /has had too many requests \(HTTP 429\)/],
      [504, /busy or ran out of time \(HTTP 504\)/],
      [400, /refused the request \(HTTP 400\)/],
    ] as const) {
      vi.stubGlobal('fetch', async () => new Response('no', { status }));
      await expect(overpassHttp()('https://overpass.example/', 'q')).rejects.toThrow(message);
    }
  });

  it('does not follow a server that passes the request on', async () => {
    const seen: string[] = [];
    const server = createServer((req, res) => {
      seen.push(req.url!);
      if (req.url === '/api') res.writeHead(307, { Location: '/elsewhere' }).end();
      else res.end('{"elements":[]}');
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      const { port } = server.address() as AddressInfo;
      await expect(overpassHttp()(`http://127.0.0.1:${port}/api`, 'q')).rejects.toThrow(/passed the request on to another address.*HTTP 307/);
      expect(seen).toEqual(['/api']);
    } finally {
      server.close();
    }
  });

  it('stops reading an answer of more than 64 MB', async () => {
    let sent = 0;
    const body = new ReadableStream({
      pull(controller) {
        sent += 1;
        controller.enqueue(new Uint8Array(1024 * 1024));
        if (sent === 80) controller.close();
      },
    });
    vi.stubGlobal('fetch', async () => new Response(body));
    await expect(overpassHttp()('https://overpass.example/', 'q')).rejects.toThrow(/answered with more than 64 MB/);
    expect(sent).toBeLessThan(70);
  });
});
