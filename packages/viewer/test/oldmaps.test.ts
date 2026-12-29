import { type BundleOldMap, type BundlePlace, projectX, projectY } from '@kinlight/schema';
import { describe, expect, it, vi } from 'vitest';
import { buildGround } from '../src/core/ground.js';
import { creditOf, MAP_FETCH_PX, MAP_LEAST_PX, MAP_READ_PX, MAP_STAMP_PX, mapsAt, mapsOfPlace, type OldMap, oldMapsOf } from '../src/core/oldmaps.js';
import { INK, PAPER, readScan, toneScan } from '../src/core/tone.js';
import type { Box } from '../src/core/world.js';
import { WORLD } from '../src/core/wrap.js';
import { loadScan } from '../src/ground/scans.js';

/** A map 1000 by 500 pixels at 2 world units a pixel, its top left corner at the world point given, drawn north up. */
const oldMap = (fields: Partial<BundleOldMap> = {}, at = [projectX(0), projectY(52)]): BundleOldMap => ({
  src: 'media/0123456789ab.webp',
  w: 1000,
  h: 500,
  title: 'Plan of the Town',
  credit: 'County archive',
  fit: [2, 0, 0, 2, at[0]!, at[1]!],
  ...fields,
});

const town = (maps: BundleOldMap[]): BundlePlace => ({ name: 'Town', kind: 'town', lon: 0.01, lat: 51.995, maps });

function groundWith(maps: BundleOldMap[]) {
  return buildGround([{ id: 'ann', name: 'Ann', light: 1, place: 'town' }], { town: town(maps) }, [])!;
}

describe('old maps on the ground', () => {
  it('are placed by their fit: each corner of the picture where the fit puts it', () => {
    const [map] = oldMapsOf(groundWith([oldMap()]));
    const [x, y] = [projectX(0), projectY(52)];
    expect([...map!.corners]).toEqual([x, y, x + 2000, y, x + 2000, y + 1000, x, y + 1000]);
    expect(map!.box).toEqual({ minX: x, minY: y, maxX: x + 2000, maxY: y + 1000 });
    expect(map!.side).toBe(2000);
    expect(map!.key).toBe('town/0');
  });

  it('leave out a map laid far wider or taller than the world, and keep one of the whole world with its margins', () => {
    const refused = [[1e100, 0, 0, 1e100, 0, 0], [1e16, 0, 0, 1e16, 0, 0], [2, 0, 0, 1e6, 0, 0]].map((fit) => oldMap({ fit: fit as BundleOldMap['fit'] }));
    expect(oldMapsOf(groundWith(refused))).toEqual([]);
    const side = (1.2 * WORLD) / 1000;
    expect(oldMapsOf(groundWith([oldMap({ h: 1000, fit: [side, 0, 0, side, -0.6 * WORLD, -0.6 * WORLD] })]))).toHaveLength(1);
  });

  it('are drawn oldest first, those without a year before any with one', () => {
    const maps = oldMapsOf(groundWith([oldMap({ title: 'C', year: 1911 }), oldMap({ title: 'B' }), oldMap({ title: 'A', year: 1874 })]));
    expect(maps.map((m) => m.title)).toEqual(['B', 'A', 'C']);
  });

  it('leave out a map whose fit gives the picture no area, turns it over, or is not finite', () => {
    const refused = [
      oldMap({ fit: [0, 0, 0, 0, 0, 0] }),
      oldMap({ fit: [2, 0, 0, -2, 0, 0] }),
      oldMap({ fit: [1e308, 0, 0, 1e308, 0, 0] }),
      oldMap({ fit: [2, 0, 0, 2, Number.NaN, 0] }),
    ];
    expect(oldMapsOf(groundWith(refused))).toEqual([]);
    expect(mapsOfPlace({ id: 'town', place: town([...refused, oldMap()]) }).map((m) => m.key)).toEqual(['town/4']);
  });

  it('show their title and year, then their credit', () => {
    expect(creditOf({ title: 'Plan of the Town', year: 1902, credit: 'County archive' })).toBe('Plan of the Town, 1902. County archive');
    expect(creditOf({ title: 'Plan of the Town', credit: 'County archive' })).toBe('Plan of the Town. County archive');
  });
});

describe('the old maps a view calls for', () => {
  const [plan, later] = oldMapsOf(groundWith([oldMap({ title: 'Plan', year: 1874 }), oldMap({ title: 'Survey', year: 1911, src: 'media/ba9876543210.webp' }, [projectX(0) + 1500, projectY(52) + 800])])) as [OldMap, OldMap];
  const everywhere: Box = { minX: -1e9, minY: -1e9, maxX: 1e9, maxY: 1e9 };
  /** The zoom at which a map's longest edge is this many screen pixels. */
  const zoomFor = (map: OldMap, px: number) => px / map.side;

  it('is nothing for a map out of view, or too small to see', () => {
    const away: Box = { minX: 0, minY: 0, maxX: 1, maxY: 1 };
    expect(mapsAt([plan], away, zoomFor(plan, 400), null)).toEqual({ fetch: [], drawn: [], outlined: [], choices: [] });
    expect(mapsAt([plan], everywhere, zoomFor(plan, MAP_LEAST_PX - 1), null)).toEqual({ fetch: [], drawn: [], outlined: [], choices: [] });
  });

  it('is an outline far out, with nothing fetched', () => {
    const at = mapsAt([plan], everywhere, zoomFor(plan, MAP_FETCH_PX - 1), null);
    expect(at.fetch).toEqual([]);
    expect(at.drawn).toEqual([]);
    expect(at.outlined).toEqual([{ map: plan, amount: 1 }]);
  });

  it('fetches a picture a little before it shows, then turns from outline to picture as the map comes close', () => {
    expect(mapsAt([plan], everywhere, zoomFor(plan, MAP_FETCH_PX), null)).toMatchObject({ fetch: [plan.src], drawn: [] });
    const halfway = mapsAt([plan], everywhere, zoomFor(plan, (MAP_STAMP_PX + MAP_READ_PX) / 2), null);
    expect(halfway.drawn).toEqual([{ map: plan, amount: expect.closeTo(0.5, 6) }]);
    expect(halfway.outlined).toEqual([{ map: plan, amount: expect.closeTo(0.5, 6) }]);
    const close = mapsAt([plan], everywhere, zoomFor(plan, MAP_READ_PX), null);
    expect(close.drawn).toEqual([{ map: plan, amount: 1 }]);
    expect(close.outlined).toEqual([]);
  });

  it('draws the later of two overlapping maps on top, or the one picked, and offers both', () => {
    const k = zoomFor(plan, 1000);
    const latest = mapsAt([plan, later], everywhere, k, null);
    expect(latest.drawn.map((d) => d.map.title)).toEqual(['Plan', 'Survey']);
    expect(latest.choices.map((m) => m.title)).toEqual(['Plan', 'Survey']);
    expect(mapsAt([plan, later], everywhere, k, plan.key).drawn.map((d) => d.map.title)).toEqual(['Survey', 'Plan']);
  });

  it('offers no choice between maps that do not overlap', () => {
    const [a, b] = oldMapsOf(groundWith([oldMap({ title: 'West' }), oldMap({ title: 'East' }, [projectX(0) + 5000, projectY(52)])]));
    expect(mapsAt([a!, b!], everywhere, zoomFor(a!, 1000), null).choices).toEqual([]);
  });
});

describe('toning a scan for the night map', () => {
  type Rgb3 = [number, number, number];
  const W = 240;
  const H = 180;
  /** A fixed pseudo-random number in [-1, 1] for a pixel, as grain. */
  const grain = (x: number, y: number) => (((Math.imul(x * 374761393 + y * 668265263, 1274126177) >>> 0) % 2001) / 1000 - 1);
  const luma = ([r, g, b]: ArrayLike<number> & Iterable<number>) => (54 * r! + 183 * g! + 19 * b!) >> 8;

  /** A generated sheet, and which of its pixels are ink. */
  function sheet(ground: (x: number, y: number) => Rgb3, ink: (x: number, y: number) => Rgb3 | null) {
    const rgba = new Uint8ClampedArray(W * H * 4);
    const isInk: boolean[] = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const over = ink(x, y);
        rgba.set([...(over ?? ground(x, y)), 255], (y * W + x) * 4);
        isInk.push(over !== null);
      }
    }
    return { rgba, isInk };
  }

  const lines = (color: Rgb3, every = 18) => (x: number, y: number) => (x % every === 0 || y % every === 0 ? color : null);
  /** Paper, yellowed and foxed: cream with grain. */
  const paper = (x: number, y: number): Rgb3 => [228 + 6 * grain(x, y), 214 + 6 * grain(x, y), 176 + 6 * grain(x, y)];
  /** A blueprint's ground: blue, in slow blotches spanning a third of the range, with grain. */
  const blueprint = (x: number, y: number): Rgb3 => {
    const blotch = 1 + 0.55 * Math.sin(x / 23) * Math.sin(y / 31) + 0.15 * grain(x, y);
    return [32 * blotch, 72 * blotch, 150 * blotch];
  };
  const INK_DARK: Rgb3 = [40, 30, 22];
  const INK_PALE: Rgb3 = [228, 234, 240];

  /** The largest difference, in luma, between any two ground pixels once toned, and the same for ink. */
  function spread(rgba: Uint8ClampedArray, isInk: boolean[], ink: boolean) {
    const values = isInk.flatMap((v, i) => (v === ink ? [luma(rgba.slice(4 * i, 4 * i + 3))] : []));
    return { min: Math.min(...values), max: Math.max(...values) };
  }

  it('reads paper as dark ink on a pale ground, and turns it to a dark ground with light ink', () => {
    const { rgba, isInk } = sheet(paper, lines(INK_DARK));
    expect(toneScan(rgba, W).ink).toBe('dark');
    const ground = spread(rgba, isInk, false);
    const ink = spread(rgba, isInk, true);
    expect(ground.max - ground.min, 'grain on the paper').toBeLessThanOrEqual(4);
    expect(Math.abs(ground.max - luma(PAPER))).toBeLessThanOrEqual(3);
    expect(Math.abs(ink.min - luma(INK))).toBeLessThanOrEqual(3);
  });

  it('reads a blueprint as pale lines on a dark ground, and keeps its sense: the blotched ground quiet and dark, the lines light', () => {
    const { rgba, isInk } = sheet(blueprint, lines(INK_PALE));
    const before = spread(rgba, isInk, false);
    expect(before.max - before.min, 'the ground varies by a third of the range').toBeGreaterThanOrEqual(85);
    expect(toneScan(rgba, W).ink).toBe('pale');
    const ground = spread(rgba, isInk, false);
    const ink = spread(rgba, isInk, true);
    expect(ground.max - ground.min, `the blotches came out as ${ground.min} to ${ground.max}`).toBeLessThanOrEqual(6);
    expect(Math.abs(ground.max - luma(PAPER))).toBeLessThanOrEqual(8);
    expect(ink.min, 'the faintest line, over the lightest blotch').toBeGreaterThan(luma(PAPER) + 0.6 * (luma(INK) - luma(PAPER)));
    expect(Math.abs(ink.max - luma(INK))).toBeLessThanOrEqual(3);
  });

  it('takes out the ground’s own cast, so a blueprint and a yellowed sheet both come to the same warm gray', () => {
    for (const ground of [paper, blueprint]) {
      const { rgba } = sheet(ground, lines(ground === paper ? INK_DARK : INK_PALE));
      toneScan(rgba, W);
      const [r, g, b] = rgba.slice((5 * W + 5) * 4, (5 * W + 5) * 4 + 3);
      expect(Math.abs(r! - PAPER[0]) + Math.abs(g! - PAPER[1]) + Math.abs(b! - PAPER[2]), `${r} ${g} ${b}`).toBeLessThan(16);
    }
  });

  it('is not turned by a wide dark border around paper, or a pale margin around a blueprint', () => {
    const border = (inside: (x: number, y: number) => Rgb3 | null, color: Rgb3) => (x: number, y: number) =>
      x < W * 0.13 || x >= W * 0.87 || y < H * 0.13 || y >= H * 0.87 ? color : inside(x, y);
    expect(readScan(sheet(paper, border(lines(INK_DARK), [12, 12, 12])).rgba, W).ink).toBe('dark');
    expect(readScan(sheet(blueprint, border(lines(INK_PALE), [245, 245, 245])).rgba, W).ink).toBe('pale');
  });

  it('is not turned by a dense title block of the other color', () => {
    const block = (inside: (x: number, y: number) => Rgb3 | null, fill: Rgb3) => (x: number, y: number) =>
      x > W * 0.45 && x < W * 0.8 && y > H * 0.5 && y < H * 0.8 && (x + y) % 3 !== 0 ? fill : inside(x, y);
    expect(readScan(sheet(paper, block(lines(INK_DARK), INK_DARK)).rgba, W).ink).toBe('dark');
    expect(readScan(sheet(blueprint, block(lines(INK_PALE), INK_PALE)).rgba, W).ink).toBe('pale');
  });

  it('reads a sheet that could go either way as paper', () => {
    const halves = sheet((x) => (x < W / 2 ? [30, 30, 30] : [225, 225, 225]), () => null);
    expect(readScan(halves.rgba, W).ink).toBe('dark');
    const blank = sheet(() => [128, 128, 128], () => null);
    expect(readScan(blank.rgba, W).ink).toBe('dark');
  });

  it('leaves alpha alone', () => {
    const { rgba } = sheet(paper, lines(INK_DARK));
    rgba[3] = 0;
    toneScan(rgba, W);
    expect([rgba[3], rgba[7]]).toEqual([0, 255]);
  });
});

describe('loading an old map’s picture', () => {
  const MANIFEST = 'https://family.example/sky/bundle/manifest.json';
  const size = { w: 10, h: 10 };

  it('never fetches a path outside the bundle', async () => {
    const fetch = vi.fn();
    for (const path of ['https://elsewhere.example/map.webp', '//elsewhere.example/map.webp', '../map.webp', '/map.webp', 'javascript:alert(1)']) {
      expect(await loadScan(fetch, MANIFEST, path, size), path).toBeNull();
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('asks for a bundle path on the same origin with credentials kept to it', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 404 }));
    expect(await loadScan(fetch, MANIFEST, 'media/0123456789ab.webp', size, async () => null)).toBeNull();
    expect(fetch).toHaveBeenCalledWith('https://family.example/sky/bundle/media/0123456789ab.webp', { credentials: 'same-origin' });
  });

  it('hands the bytes over with the size the bundle gives, and is nothing when they are not that picture', async () => {
    const fetch = vi.fn(async () => new Response('not a picture'));
    const prepare = vi.fn(async () => null);
    expect(await loadScan(fetch, MANIFEST, 'media/0123456789ab.webp', size, prepare)).toBeNull();
    expect(prepare).toHaveBeenCalledWith(expect.any(Blob), size);
    expect(await loadScan(fetch, MANIFEST, 'media/0123456789ab.webp', size, () => Promise.reject(new Error('cannot decode')))).toBeNull();
  });

  it('is nothing when the fetch fails', async () => {
    const fetch = vi.fn(async () => Promise.reject(new TypeError('offline')));
    expect(await loadScan(fetch, MANIFEST, 'media/0123456789ab.webp', size)).toBeNull();
  });
});
