import type { BundleOldMap, BundlePerson, BundlePlace } from '@kinlight/schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectX, projectY } from '../src/core/geo.js';
import { buildGround, type Ground, webAt } from '../src/core/ground.js';
import { type OldMap, oldMapsOf } from '../src/core/oldmaps.js';
import { readStreets, type Streets, streetsBeside } from '../src/core/streets.js';
import { nearestX, pathBox, unwrapPath, WORLD } from '../src/core/wrap.js';
import { GroundRenderer } from '../src/ground/canvas2d.js';
import { containsAround } from '../src/ground/frame.js';
import type { Scan } from '../src/ground/scans.js';
import type { GroundFrame } from '../src/ground/types.js';
import { Camera } from '../src/sky/camera.js';
import { calls, fakeCanvas, stubCanvas } from './canvas.js';

const W = 1000;
const H = 700;
const city = (name: string, lon: number, lat: number, fields: Partial<BundlePlace> = {}): BundlePlace => ({ name, kind: 'city', lon, lat, ...fields });

const FAMILIES: Record<string, Record<string, BundlePlace>> = {
  'Toronto, Berlin and Auckland': { toronto: city('Toronto', -79.4, 43.7), berlin: city('Berlin', 13.4, 52.5), auckland: city('Auckland', 174.8, -36.8) },
  'the Americas, Europe and India': { lima: city('Lima', -77, -12), denver: city('Denver', -105, 39.7), paris: city('Paris', 2.35, 48.86), pune: city('Pune', 73.86, 18.52) },
  'both sides of the date line only': { suva: city('Suva', 178.44, -18.14), apia: city('Apia', -171.77, -13.83) },
};

function groundOf(places: Record<string, BundlePlace>): Ground {
  const person: BundlePerson = { id: 'ada', name: 'Ada Quill', light: 1, places: Object.keys(places).map((id) => ({ id })) };
  return buildGround([person], places)!;
}

beforeEach(stubCanvas);
afterEach(() => vi.unstubAllGlobals());

/** Draws a ground looked at from a world point, carried into the world centered on 0 as the camera carries it. */
function draw(ground: Ground, at: { x: number; y: number }, k: number, extra: Partial<GroundFrame> = {}): GroundRenderer {
  const camera = new Camera();
  camera.onGround = true;
  camera.width = W;
  camera.height = H;
  camera.limits = { min: 0, max: 10 };
  camera.goTo({ ...at, k }, true);
  camera.hold();
  const renderer = new GroundRenderer(fakeCanvas());
  renderer.resize(W, H, 1);
  const shown = ground.places.map((p) => p.id);
  calls.length = 0;
  renderer.draw({
    width: W,
    height: H,
    time: 0,
    motion: false,
    camera,
    free: { x: 0, y: 0, w: W, h: H },
    keepClear: [],
    ground,
    state: { chosen: null, path: null, web: true, hidden: new Set() },
    hovered: null,
    standIn: (id) => id,
    shown,
    wanted: new Set(shown),
    lit: null,
    holding: new Set(),
    web: webAt(ground, 1),
    path: [],
    far: [],
    streets: [],
    oldMaps: [],
    mapOutlines: [],
    metersPerPixel: 1 / k,
    descent: 1,
    falling: [],
    ...extra,
  });
  return renderer;
}

describe.each(Object.entries(FAMILIES))('a family of %s', (_, places) => {
  const ground = groundOf(places);

  it('has every place in the middle of the map when the view is on it', () => {
    for (const gp of ground.places) expect(draw(ground, gp, 0.001).pinAt(W / 2, H / 2), gp.id).toBe(gp.id);
  });

  it('has every place at its own longitude, a whole number of worlds away', () => {
    for (const gp of ground.places) {
      const worlds = (gp.x - projectX(gp.place.lon!)) / WORLD;
      expect(worlds, gp.id).toBeCloseTo(Math.round(worlds), 9);
    }
  });

  it('draws both ends of every line between places', () => {
    for (const { a, b } of webAt(ground, 1)) {
      for (const [from, to] of [
        [a, b],
        [b, a],
      ] as const) {
        draw(ground, ground.byId.get(from)!, 0.001, { web: [{ a, b, count: 1 }] });
        expect(calls.some((c) => (c.name === 'moveTo' || c.name === 'lineTo') && Math.hypot((c.args[0] as number) - W / 2, (c.args[1] as number) - H / 2) < 1), `${from} to ${to}`).toBe(true);
      }
    }
  });
});

/** A map 1000 by 500 pixels at 20 world units a pixel, its top left corner at a longitude and latitude. */
const oldMap = (title: string, lon: number, lat: number): BundleOldMap => ({
  src: `media/${title}.webp`,
  w: 1000,
  h: 500,
  title,
  credit: 'County archive',
  fit: [20, 0, 0, 20, projectX(lon), projectY(lat)],
});

describe('what lies on the land of a place moved across the date line', () => {
  const maps = [oldMap('Harbor', -171.8, -13.8)];
  const ground = groundOf({ suva: city('Suva', 178.44, -18.14), apia: city('Apia', -171.77, -13.83, { maps }) });
  const apia = ground.byId.get('apia')!;

  it('is moved with it: an old map lies around its place', () => {
    const [map] = oldMapsOf(ground) as [OldMap];
    expect(map.box.minX).toBeLessThan(apia.x);
    expect(map.box.maxX).toBeGreaterThan(apia.x);
    expect(map.fit[4]).toBeCloseTo(map.box.minX, 6);
    expect(map.corners[0]).toBeCloseTo(map.box.minX, 6);
  });

  it('is drawn: an old map’s picture covers the middle of a view of its place', () => {
    const [map] = oldMapsOf(ground) as [OldMap];
    const scan = { levels: [{ width: 1000, height: 500 }] } as unknown as Scan;
    draw(ground, apia, 0.01, { oldMaps: [{ map, scan, alpha: 1, settled: true }] });
    const placed = calls.filter((c) => c.name === 'transform').map((c) => c.args as number[]);
    expect(placed).toHaveLength(1);
    const [a, , , , e] = placed[0]!;
    expect(e!).toBeLessThan(W / 2);
    expect(e! + a! * 1000).toBeGreaterThan(W / 2);
  });

  it('is on one side of the line for maps of places on either side, so that the one on top hides the one below', () => {
    const both = groundOf({
      west: city('West', 179.99, -17, { maps: [oldMap('West', 179.9, -16.95)] }),
      east: city('East', -179.99, -17, { maps: [oldMap('East', -180, -16.95)] }),
    });
    const [a, b] = oldMapsOf(both) as [OldMap, OldMap];
    expect(a.box.minX < b.box.maxX && b.box.minX < a.box.maxX).toBe(true);
  });

  it('is moved with it: its streets', () => {
    const file = readStreets({ kinlight: 'streets', version: 1, credit: 'c', lines: [{ kind: 'minor', points: [[-171.78, -13.83], [-171.76, -13.83]] }] })!;
    const streets: Streets = streetsBeside(file, apia.x);
    expect(streets.box.minX).toBeLessThan(apia.x);
    expect(streets.box.maxX).toBeGreaterThan(apia.x);
    expect(streets.lines[0]!.xy[0]).toBeCloseTo(streets.box.minX, 6);
    expect(streetsBeside(file, projectX(-171.77))).toBe(file);
  });

  it('is one narrow stretch when its streets lie on both sides of the line', () => {
    const lines = [
      { kind: 'minor', points: [[179.99, -17], [-179.99, -17]] },
      { kind: 'minor', points: [[-179.98, -17], [-179.97, -17]] },
    ];
    const { box } = streetsBeside(readStreets({ kinlight: 'streets', version: 1, credit: 'c', lines })!, projectX(180));
    expect(box.maxX - box.minX).toBeCloseTo(projectX(0.04), 3);
  });
});

describe('a leg exactly halfway around the world', () => {
  const [a, b] = [projectX(-90), projectX(90)];

  it('goes the same way from either end', () => {
    expect(nearestX(b, a)).toBe(b);
    expect(nearestX(a, b)).toBe(a);
  });

  it('comes back along itself', () => {
    expect(unwrapPath([a, b, a])).toEqual([a, b, a]);
    const box = pathBox([a, b, a].map((x) => ({ x, box: { minX: x, minY: 0, maxX: x, maxY: 0 } })))!;
    expect(box.maxX - box.minX).toBeCloseTo(WORLD / 2, 3);
  });
});

/** A closed ring around a box of longitudes and latitudes. */
const ring = (west: number, south: number, east: number, north: number): [number, number][] => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
  [west, south],
];

describe('an area in two pieces across the date line', () => {
  const area = [{ rings: [ring(179.8, -17, 180, -16.7)] }, { rings: [ring(-180, -17, -179.9, -16.7)] }];
  const degree = projectX(1);

  it('is framed as one area', () => {
    for (const lon of [179.97, -179.97]) {
      const { level, x } = groundOf({ taveuni: city('Taveuni', lon, -16.85, { area }) }).byId.get('taveuni')!;
      expect((level.maxX - level.minX) / degree, String(lon)).toBeLessThan(1);
      expect(level.minX < x && x < level.maxX, String(lon)).toBe(true);
    }
  });

  it('puts a place with no point of its own in its middle, not at Greenwich', () => {
    const { x, level } = groundOf({ taveuni: { name: 'Taveuni', kind: 'district', area } }).byId.get('taveuni')!;
    expect((x - projectX(179.95)) / degree).toBeCloseTo(0, 6);
    expect((level.maxX - level.minX) / degree).toBeLessThan(1);
  });

  it('is under a pointer on either side of the line', () => {
    const { areas } = groundOf({ taveuni: { name: 'Taveuni', kind: 'district', area } }).byId.get('taveuni')!;
    const y = projectY(-16.85);
    const on = (lon: number) => areas.some((a) => containsAround(a, projectX(lon), y));
    expect([179.9, -179.95, 179.7, -179.8].map(on)).toEqual([true, true, false, false]);
  });

  it('leaves an area in pieces far from the line where it is written', () => {
    const isles = [{ rings: [ring(-6, 50, -5, 51)] }, { rings: [ring(1, 52, 2, 53)] }];
    const { areas } = groundOf({ isles: { name: 'Isles', kind: 'district', area: isles } }).byId.get('isles')!;
    expect(areas.map((a) => a.rings[0]![0])).toEqual([projectX(-6), projectX(1)]);
  });
});
