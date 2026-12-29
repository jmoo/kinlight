import { describe, expect, it } from 'vitest';
import { projectX, projectY, worldLength } from '../src/core/geo.js';
import type { Box } from '../src/core/world.js';
import { CLOSE_METERS, CLOSE_PX, contains, edgeMarkers, FAR_METERS, OCEAN_METERS, type PinLabel, PinNames, placeMarkers, zoomLimits } from '../src/ground/frame.js';
import { type Placement, SLOTS } from '../src/sky/labels.js';
import { DOUBLE_TAP_MS, DOUBLE_TAP_PX, isDoubleTap } from '../src/sky/gestures.js';

const boxOf = (west: number, south: number, east: number, north: number): Box => ({
  minX: projectX(west),
  minY: projectY(north),
  maxX: projectX(east),
  maxY: projectY(south),
});

describe('the ground’s zoom limits', () => {
  it('come close enough to show two buildings 50 m apart well clear of each other', () => {
    const { max } = zoomLimits(boxOf(0, 50, 0.1, 50.05), 1000, 800);
    expect(max * worldLength(CLOSE_METERS, 50.025)).toBeCloseTo(CLOSE_PX, 3);
  });

  it('go far enough out to see a small ground in its country', () => {
    const { min } = zoomLimits(boxOf(0, 50, 0.1, 50.05), 1000, 800);
    expect(800 / min).toBeGreaterThanOrEqual(worldLength(FAR_METERS, 50) * 0.99);
  });

  it('go far enough out to see a whole ocean when the ground crosses one', () => {
    const { min } = zoomLimits(boxOf(-64, 44, 1, 51), 1000, 800);
    expect(800 / min).toBeGreaterThanOrEqual(worldLength(OCEAN_METERS, 48) * 0.9);
  });

  it('always leave room around the whole ground', () => {
    const box = boxOf(-10, 40, 10, 55);
    const { min } = zoomLimits(box, 1000, 800);
    expect(800 / min).toBeGreaterThanOrEqual(1.99 * (box.maxY - box.minY));
  });
});

describe('edge markers', () => {
  const free = { x: 0, y: 0, w: 400, h: 300 };

  it('leave out what is on the map', () => {
    expect(edgeMarkers([{ id: 'a', x: 200, y: 150 }], free, 20, 80)).toEqual([]);
  });

  it('sit inside the edge nearest a place off the map and point toward it', () => {
    expect(edgeMarkers([{ id: 'west', x: -500, y: 100 }], free, 20, 80)).toEqual([{ ids: ['west'], x: 20, y: 100, dx: -1, dy: 0 }]);
    expect(edgeMarkers([{ id: 'corner', x: 900, y: 900 }], free, 20, 80)).toEqual([{ ids: ['corner'], x: 380, y: 280, dx: 1, dy: 1 }]);
  });

  it('gather places that would be marked close together', () => {
    const marks = edgeMarkers(
      [
        { id: 'a', x: -500, y: 100 },
        { id: 'b', x: -900, y: 130 },
        { id: 'c', x: -500, y: 260 },
      ],
      free,
      20,
      80,
    );
    expect(marks.map((m) => m.ids)).toEqual([['a', 'b'], ['c']]);
  });
});

describe('placing edge markers', () => {
  const free = { x: 0, y: 0, w: 400, h: 300 };
  const trail = { x: 10, y: 10, w: 150, h: 50 };

  it('centers a marker on its spot when nothing is in the way', () => {
    expect(placeMarkers([{ x: 200, y: 22, w: 60, h: 20 }], free, [], 6)).toEqual([{ x: 170, y: 12, w: 60, h: 20 }]);
  });

  it('keeps a marker inside the free part of the map', () => {
    expect(placeMarkers([{ x: 0, y: 0, w: 60, h: 20 }], free, [], 6)).toEqual([{ x: 6, y: 6, w: 60, h: 20 }]);
  });

  it('moves a marker off the interface to the nearest clear spot', () => {
    expect(placeMarkers([{ x: 22, y: 30, w: 80, h: 20 }], free, [trail], 6)).toEqual([{ x: 6, y: 66, w: 80, h: 20 }]);
  });

  it('keeps markers off each other', () => {
    const [a, b] = placeMarkers(
      [
        { x: 22, y: 150, w: 80, h: 20 },
        { x: 22, y: 155, w: 80, h: 20 },
      ],
      free,
      [],
      6,
    );
    expect(b!.y).toBeGreaterThanOrEqual(a!.y + a!.h + 6);
  });

  it('leaves out a marker with no room', () => {
    expect(placeMarkers([{ x: 200, y: 150, w: 60, h: 20 }], free, [{ x: 0, y: 0, w: 400, h: 300 }], 6)).toEqual([null]);
  });
});

describe('a double tap', () => {
  const first = { x: 100, y: 100, t: 1000 };

  it('is a second tap soon after and close to the first', () => {
    expect(isDoubleTap(first, { x: 110, y: 105, t: 1000 + DOUBLE_TAP_MS })).toBe(true);
  });

  it('is not a first tap, a slow second tap or one far away', () => {
    expect(isDoubleTap(null, first)).toBe(false);
    expect(isDoubleTap(first, { x: 100, y: 100, t: 1001 + DOUBLE_TAP_MS })).toBe(false);
    expect(isDoubleTap(first, { x: 101 + DOUBLE_TAP_PX, y: 100, t: 1100 })).toBe(false);
  });
});

describe('a piece of land', () => {
  const ring = (x0: number, y0: number, side: number) => Float64Array.from([x0, y0, x0 + side, y0, x0 + side, y0 + side, x0, y0 + side, x0, y0]);
  const field = { rings: [ring(0, 0, 100), ring(40, 40, 20)], approximate: false };

  it('holds a point inside its outline', () => {
    expect(contains(field, 10, 10)).toBe(true);
  });

  it('does not hold a point in its hole or beyond its outline', () => {
    expect(contains(field, 50, 50)).toBe(false);
    expect(contains(field, 150, 50)).toBe(false);
  });
});

describe('naming pins', () => {
  const free = { x: 0, y: 0, w: 800, h: 600 };
  const pin = (key: number, x: number, y: number, rank: number): PinLabel => ({ key, x, y, r: 5, w: 60, rank, must: false });
  const slots = (p: Placement) => Object.fromEntries([...p.labels].map(([key, { slot }]) => [key, SLOTS[slot]]));

  it('names a pin of higher rank first', () => {
    expect(slots(new PinNames().place([pin(0, 400, 300, 1), pin(1, 400, 290, 5)], free, 0))).toMatchObject({ 1: 'right' });
  });

  it('keeps a name it showed where it was, ahead of one of higher rank that it did not', () => {
    const names = new PinNames();
    names.place([pin(0, 400, 300, 1)], free, 0);
    const placed = slots(names.place([pin(0, 400, 300, 1), pin(1, 400, 290, 5)], free, 0.02));
    expect(placed[0]).toBe('right');
    expect(placed[1]).not.toBe('right');
  });

  it('names both of two pins on the same point', () => {
    expect(slots(new PinNames().place([pin(0, 400, 300, 2), pin(1, 400, 300, 1)], free, 0))).toEqual({ 0: 'right', 1: 'left' });
  });

  it('leaves out a pin outside the free part of the map, and names one near its edge only away from the edge', () => {
    expect(slots(new PinNames().place([pin(0, 400, 300, 1), pin(1, 820, 300, 9), pin(2, 400, -5, 9), pin(3, 740, 300, 1)], free, 0))).toEqual({ 0: 'right', 3: 'left' });
  });

  it('does not name a pin again soon after it lost its name', () => {
    const names = new PinNames();
    const lone = [pin(1, 470, 300, 1)];
    names.place(lone, free, 0);
    // For a frame the free part of the map is too narrow for the name.
    expect(slots(names.place(lone, { ...free, x: 445, w: 50 }, 0.1))[1]).toBeUndefined();
    expect(slots(names.place(lone, free, 0.2))[1]).toBeUndefined();
    expect(slots(names.place(lone, free, 1))[1]).toBe('right');
  });
});
