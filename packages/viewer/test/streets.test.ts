import { describe, expect, it } from 'vitest';
import { dashRuns } from '../src/core/clip.js';
import { projectX, projectY, worldLength } from '../src/core/geo.js';
import { creditsOf, fade, loadStreets, NAME_SCALES, readStreets, STREET_SCALES, STREETS_REACH, streetsWanted, type Streets } from '../src/core/streets.js';
import type { Box } from '../src/core/world.js';
import { type NamedLine, placeNames, type Transform } from '../src/ground/names.js';

const file = (lines: unknown[], extra: Record<string, unknown> = {}) => ({ kinlight: 'streets', version: 1, credit: '© OpenStreetMap contributors', lines, ...extra });
const road = { kind: 'minor', name: 'Mill Lane', points: [[0.1, 50.7], [0.11, 50.7], [0.11, 50.71]] };

describe('reading a streets file', () => {
  it('projects each line once, with how far along it each point lies', () => {
    const streets = readStreets(file([road]))!;
    const [line] = streets.lines;
    expect(line!.kind).toBe('minor');
    expect(line!.name).toBe('Mill Lane');
    expect([...line!.xy]).toEqual([projectX(0.1), projectY(50.7), projectX(0.11), projectY(50.7), projectX(0.11), projectY(50.71)]);
    const leg = projectX(0.11) - projectX(0.1);
    expect(line!.along[1]).toBeCloseTo(leg, 6);
    expect(line!.along[2]).toBeCloseTo(leg + projectY(50.7) - projectY(50.71), 6);
    expect(streets.box).toEqual({ minX: projectX(0.1), minY: projectY(50.71), maxX: projectX(0.11), maxY: projectY(50.7) });
  });

  it('ignores a file of a version it does not know', () => {
    expect(readStreets(file([road], { version: 2 }))).toBeNull();
  });

  it('leaves out a line of a kind it does not know', () => {
    expect(readStreets(file([{ ...road, kind: 'motorway' }, road]))!.lines).toHaveLength(1);
  });

  it('refuses anything that is not a streets file', () => {
    for (const json of [
      null,
      'streets',
      [],
      { ...file([road]), kinlight: 'bundle' },
      { kinlight: 'streets', version: 1, lines: [road] },
      file([{ ...road, kind: 'motorway' }]),
      file([{ ...road, points: [[0.1, 50.7]] }]),
      file([{ ...road, points: [[0.1, 50.7], ['0.2', 50.7]] }]),
      file([{ ...road, points: [[500, 50.7], [0.1, 50.7]] }]),
      file([{ ...road, points: [[0.1, 95], [0.1, 50.7]] }]),
      file([{ ...road, points: [[0.1, 50.7, 3], [0.2, 50.7]] }]),
    ]) {
      expect(readStreets(json), JSON.stringify(json)).toBeNull();
    }
  });

  it('keeps every point finite even at the edge of the world', () => {
    const streets = readStreets(file([{ kind: 'water', points: [[-180, -90], [180, 90]] }]))!;
    expect([...streets.lines[0]!.xy].every(Number.isFinite)).toBe(true);
  });
});

describe('fetching a streets file', () => {
  const MANIFEST = 'https://sky.test/family/bundle/manifest.json';

  function server(answer: () => Response | Promise<Response>) {
    const asked: string[] = [];
    const fetch = (async (input: RequestInfo | URL) => {
      asked.push(String(input));
      return answer();
    }) as typeof globalThis.fetch;
    return { fetch, asked };
  }

  it('asks for the bundle path beside the manifest and reads the answer', async () => {
    const { fetch, asked } = server(() => new Response(JSON.stringify(file([road]))));
    const streets = await loadStreets(fetch, MANIFEST, 'streets/8db07b1ec8ec.json');
    expect(asked).toEqual(['https://sky.test/family/bundle/streets/8db07b1ec8ec.json']);
    expect(streets?.lines).toHaveLength(1);
  });

  it('never asks for a path that leaves the bundle', async () => {
    const { fetch, asked } = server(() => new Response(JSON.stringify(file([road]))));
    for (const path of ['../x.json', 'streets/../../x.json', '/streets/x.json', 'https://maps.example/tiles.json', '//maps.example/x.json', 'javascript:alert(1)']) {
      expect(await loadStreets(fetch, MANIFEST, path), path).toBeNull();
    }
    expect(asked).toEqual([]);
  });

  it('comes to nothing, without throwing, when the file is missing, is not JSON, or the network fails', async () => {
    for (const answer of [() => new Response(null, { status: 404 }), () => new Response('<html>'), () => Promise.reject(new TypeError('offline'))]) {
      expect(await loadStreets(server(answer).fetch, MANIFEST, 'streets/a.json')).toBeNull();
    }
  });
});

describe('which streets files a view calls for', () => {
  const lat = 50.7;
  const km = (n: number) => worldLength(n * 1000, lat);
  const view: Box = { minX: 0, minY: 0, maxX: km(10), maxY: km(8) };
  const sites = [
    { streets: 'streets/in.json', x: km(5), y: km(4) },
    { streets: 'streets/near.json', x: km(10 + STREETS_REACH / 1000 - 1), y: km(4) },
    { streets: 'streets/far.json', x: km(10 + STREETS_REACH / 1000 + 1), y: km(4) },
    { streets: 'streets/in.json', x: km(6), y: km(4) },
  ];

  it('are those of places in the view or near enough for their lines to cross it, each once', () => {
    expect(streetsWanted(sites, view, 10, lat)).toEqual(['streets/in.json', 'streets/near.json']);
  });

  it('are none while the map is too far out for through roads to show', () => {
    expect(streetsWanted(sites, view, STREET_SCALES.major.from, lat)).toEqual([]);
    expect(streetsWanted(sites, view, STREET_SCALES.major.from - 1, lat)).toContain('streets/in.json');
  });
});

describe('what shows at each scale', () => {
  it('brings in through roads and water when a view is narrower than about 150 km, streets and tracks narrower than about 15 km', () => {
    for (const kind of ['major', 'water'] as const) {
      expect(fade(STREET_SCALES[kind], 160)).toBe(0);
      expect(fade(STREET_SCALES[kind], 80)).toBe(1);
    }
    for (const kind of ['minor', 'track'] as const) {
      expect(fade(STREET_SCALES[kind], 16)).toBe(0);
      expect(fade(STREET_SCALES[kind], 7)).toBe(1);
    }
  });

  it('fades in over a range rather than all at once', () => {
    const { from, to } = STREET_SCALES.minor;
    const halfway = fade(STREET_SCALES.minor, (from + to) / 2);
    expect(halfway).toBeCloseTo(0.5, 6);
    expect(fade(STREET_SCALES.minor, from - 0.1)).toBeLessThan(0.05);
  });

  it('names roads only once streets are close, after the streets themselves have come in', () => {
    expect(NAME_SCALES.from).toBeLessThanOrEqual(STREET_SCALES.minor.to);
    expect(fade(NAME_SCALES, NAME_SCALES.from)).toBe(0);
    expect(fade(NAME_SCALES, NAME_SCALES.to)).toBe(1);
  });
});

describe('the credit shown with streets', () => {
  const drawn = (credit: string): Streets => ({ credit, lines: [], box: { minX: 0, minY: 0, maxX: 0, maxY: 0 } });

  it('names each source once, whatever order the files were drawn in', () => {
    expect(creditsOf([drawn('© OpenStreetMap contributors'), drawn('Invented'), drawn('© OpenStreetMap contributors')])).toEqual(['Invented', '© OpenStreetMap contributors']);
    expect(creditsOf([drawn('Invented'), drawn('© OpenStreetMap contributors')])).toEqual(['Invented', '© OpenStreetMap contributors']);
  });

  it('is nothing when nothing is drawn, and leaves out a blank credit', () => {
    expect(creditsOf([])).toEqual([]);
    expect(creditsOf([drawn('  ')])).toEqual([]);
  });

  it('keeps markup in a credit as the text it is', () => {
    const credit = '<img src=x onerror=alert(1)><a href="javascript:x">map</a>';
    expect(creditsOf([readStreets(file([road], { credit }))!])).toEqual([credit]);
  });
});

describe('dashes along a track', () => {
  it('are cut from the pattern where the line starts, so they stay put however the line is cut', () => {
    const whole = dashRuns([{ xy: [0, 0, 20, 0], from: 0 }], 3, 3);
    expect(whole).toEqual([
      [0, 0, 3, 0],
      [6, 0, 9, 0],
      [12, 0, 15, 0],
      [18, 0, 20, 0],
    ]);
    const cut = dashRuns([{ xy: [7, 0, 20, 0], from: 7 }], 3, 3);
    expect(cut).toEqual([
      [7, 0, 9, 0],
      [12, 0, 15, 0],
      [18, 0, 20, 0],
    ]);
  });

  it('carry on round a corner', () => {
    expect(dashRuns([{ xy: [0, 0, 2, 0, 2, 2], from: 0 }], 3, 3)).toEqual([[0, 0, 2, 0, 2, 1]]);
  });
});

describe('placing street names', () => {
  const view: Transform = { k: 1, tx: 0, ty: 0 };
  const free = { x: 0, y: 0, w: 400, h: 300 };
  const line = (key: string, points: number[]): NamedLine => {
    const along = [0];
    for (let i = 2; i < points.length; i += 2) along.push(along[along.length - 1]! + Math.hypot(points[i]! - points[i - 2]!, points[i + 1]! - points[i - 1]!));
    return { key, text: key, xy: points, along };
  };
  const options = (taken: { x: number; y: number; w: number; h: number }[] = []) => ({ free, taken, width: () => 60, height: 12, spacing: 100, bend: 3, budget: 20 });
  const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  it('turns a name along its line, never upside down', () => {
    const [west] = placeNames([line('west', [300, 100, 100, 200])], view, options());
    expect(Math.abs(west!.angle)).toBeLessThanOrEqual(Math.PI / 2);
    expect(west!.angle).toBeCloseTo(Math.atan2(-100, 200), 6);
    const [up] = placeNames([line('up', [200, 280, 200, 20])], view, options());
    expect(Math.abs(up!.angle)).toBeCloseTo(Math.PI / 2, 6);
  });

  it('names a road once however many pieces it is drawn in', () => {
    const placed = placeNames([line('Mill Lane', [20, 50, 380, 50]), line('Mill Lane', [20, 150, 380, 150]), line('Mill Lane', [20, 250, 380, 250])], view, options());
    expect(placed.map((p) => p.line.key)).toEqual(['Mill Lane']);
  });

  it('keeps names off what is taken and off each other', () => {
    const label = { x: 150, y: 40, w: 100, h: 20 };
    const placed = placeNames([line('a', [0, 50, 400, 50]), line('b', [0, 52, 400, 52]), line('c', [0, 200, 400, 200])], view, options([label]));
    const boxes = placed.flatMap((p) => p.boxes.map((b) => ({ key: p.line.key, b })));
    for (const { b } of boxes) expect(overlap(b, label)).toBe(false);
    for (const x of boxes) for (const y of boxes) if (x.key !== y.key) expect(overlap(x.b, y.b), `${x.key} and ${y.key}`).toBe(false);
    expect(placed.map((p) => p.line.key)).toContain('c');
  });

  it('leaves a name out where its line bends too sharply or is too short for it', () => {
    expect(placeNames([line('corner', [100, 100, 140, 100, 140, 140])], view, options())).toEqual([]);
    expect(placeNames([line('stub', [100, 100, 130, 100])], view, options())).toEqual([]);
  });

  it('keeps names inside the free part of the map', () => {
    expect(placeNames([line('off', [0, 296, 400, 296])], view, options())).toEqual([]);
    expect(placeNames([line('under a panel', [500, 100, 800, 100])], view, options())).toEqual([]);
  });

  it('appears only with the margin to spare along its line, and stays with less', () => {
    // The name and its ends take 72 pixels: this line is 6 pixels longer.
    const lane = line('lane', [100, 100, 178, 100]);
    expect(placeNames([lane], view, { ...options(), margin: 4 })).toEqual([]);
    expect(placeNames([lane], view, { ...options(), margin: 4, previous: new Map([['lane', 39]]) }).map((p) => p.at)).toEqual([39]);
  });

  it('names those it named last frame before others', () => {
    const lines = [line('a', [0, 50, 400, 50]), line('b', [0, 150, 400, 150])];
    expect(placeNames(lines, view, { ...options(), budget: 1, previous: new Map([['b', 200]]) }).map((p) => p.line.key)).toEqual(['b']);
  });

  it('looks only where a line is near the view, however far it runs', () => {
    const points = Array.from({ length: 400 }, (_, i) => [i % 2 ? 2e7 : -2e7, 100 + i / 100]).flat();
    const far = line('far', points);
    let read = 0;
    const along = new Proxy(far.along as number[], { get: (held, key) => (read++, Reflect.get(held, key)) });
    expect(placeNames([{ ...far, along }], view, options())).toHaveLength(1);
    expect(read).toBeLessThan(200 * points.length);
  });

  it('stays where it was when it still fits there', () => {
    const lane = line('lane', [0, 100, 400, 100]);
    const [first] = placeNames([lane], view, options());
    const [again] = placeNames([lane], view, { ...options(), previous: new Map([['lane', 300]]) });
    expect(first!.at).not.toBe(300);
    expect(again!.at).toBe(300);
  });
});
