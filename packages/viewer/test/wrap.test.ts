import { describe, expect, it } from 'vitest';
import { projectX, projectY } from '../src/core/geo.js';
import { mapsAt, type OldMap } from '../src/core/oldmaps.js';
import { streetsWanted } from '../src/core/streets.js';
import type { Box } from '../src/core/world.js';
import { copiesOver, holdView, nearestX, overlapsAround, pathBox, turnOf, unwrapPath, widestZoom, WORLD, WORLD_BOTTOM, WORLD_TOP, wrapX } from '../src/core/wrap.js';
import { zoomLimits } from '../src/ground/frame.js';
import { Camera, journey } from '../src/sky/camera.js';

const EAST = projectX(179);
const WEST = projectX(-179);

describe('the world east to west', () => {
  it('is once around the equator, and as tall as it is wide', () => {
    expect(projectX(180) - projectX(-180)).toBeCloseTo(WORLD, 3);
    expect(projectY(-90) - projectY(90)).toBeCloseTo(WORLD, 3);
    expect(WORLD_BOTTOM - WORLD_TOP).toBe(WORLD);
  });

  it('wraps an x into the world centered on 0, however many worlds away', () => {
    expect(wrapX(0)).toBe(0);
    expect(wrapX(EAST)).toBe(EAST);
    expect(wrapX(WEST + WORLD)).toBeCloseTo(WEST, 6);
    expect(wrapX(EAST - 1000 * WORLD)).toBeCloseTo(EAST, 0);
    expect(wrapX(WORLD / 2)).toBe(-WORLD / 2);
    expect(wrapX(-WORLD / 2)).toBe(-WORLD / 2);
    expect(turnOf(EAST + 3 * WORLD)).toBe(3);
    expect(turnOf(WEST - 2 * WORLD)).toBe(-2);
  });

  it('reaches a place the shorter way around', () => {
    // From 179° east, 179° west lies 2° further east, not 358° west.
    expect(nearestX(WEST, EAST) - EAST).toBeCloseTo(projectX(2), 3);
    expect(nearestX(EAST, WEST) - WEST).toBeCloseTo(-projectX(2), 3);
    // Places within half a world of each other are left where they are.
    expect(nearestX(projectX(-100), projectX(70))).toBe(projectX(-100));
    // From a view carried many worlds east, the place in the copy nearest it.
    expect(nearestX(projectX(10), projectX(20) + 5 * WORLD)).toBeCloseTo(projectX(10) + 5 * WORLD, 3);
  });

  it('draws a flight between two places the shorter way around', () => {
    const trip = journey({ x: EAST, y: 0, k: 1e-4 }, { x: nearestX(WEST, EAST), y: 0, k: 1e-4 }, 1000);
    for (let t = 0; t <= 1; t += 0.1) expect(trip.at(t).x).toBeGreaterThanOrEqual(EAST - 1);
    expect(wrapX(trip.at(1).x)).toBeCloseTo(WEST, 3);
  });

  it('names every copy of the world that can show within a view', () => {
    expect(copiesOver(-1000, 1000)).toEqual([-1, 0, 1]);
    // Across the seam, the next world east can show.
    expect(copiesOver(WORLD / 2 - 1000, WORLD / 2 + 1000)).toContain(1);
    expect(copiesOver(2.6 * WORLD, 2.7 * WORLD)).toEqual([2, 3]);
    // A view wider than the world shows copies on both sides.
    expect(copiesOver(-1.4 * WORLD, 1.4 * WORLD)).toEqual([-2, -1, 0, 1, 2]);
  });

  it('names few copies whatever is said to be drawn, and wherever the view is', () => {
    expect(copiesOver(-1000, 1000, { minX: -5e99, maxX: 5e99 }).length).toBeLessThan(12);
    expect(copiesOver(-1000, 1000, { minX: -5e15, maxX: 5e15 })).toContain(0);
    for (const x of [1e24, 1e100, -1e300]) expect(copiesOver(x, x).length, `${x}`).toBeLessThan(65);
    expect(copiesOver(-1e300, 1e300).length).toBeLessThan(65);
    expect(copiesOver(NaN, NaN)).toEqual([]);
  });

  it('finds a box in view in whichever copy of the world it lies', () => {
    const near: Box = { minX: EAST - 1000, minY: -500, maxX: EAST + 1000, maxY: 500 };
    const over: Box = { minX: WEST - 10, minY: -10, maxX: WEST + 10, maxY: 10 };
    expect(overlapsAround(over, { ...near, minX: WORLD / 2 - 1000, maxX: WORLD / 2 + projectX(2) })).toBe(true);
    expect(overlapsAround(over, near)).toBe(false);
    expect(overlapsAround({ ...over, minY: 600, maxY: 700 }, { ...near, maxX: WORLD })).toBe(false);
  });
});

/** A place at a longitude, on the equator, with a level a degree across. */
const stop = (lon: number) => ({ x: projectX(lon), box: { minX: projectX(lon - 0.5), minY: -50_000, maxX: projectX(lon + 0.5), maxY: 50_000 } });

describe('a person’s path around the world', () => {
  it('frames a path across the seam as the narrow span it is drawn across', () => {
    const box = pathBox([stop(179), stop(-179)])!;
    expect(box.maxX - box.minX).toBeCloseTo(projectX(3), 3);
    // Centered on the seam, not on Greenwich.
    expect(Math.abs(wrapX((box.minX + box.maxX) / 2))).toBeCloseTo(WORLD / 2, 3);
  });

  it('frames a path that goes most of the way around the way it is drawn', () => {
    const lons = [0, 100, -160, -100];
    const box = pathBox(lons.map(stop))!;
    expect(box.minX).toBeCloseTo(projectX(-0.5), 3);
    expect(box.maxX).toBeCloseTo(projectX(260.5), 3);
    const xs = unwrapPath(lons.map(projectX));
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThan(0);
  });

  it('frames a path that never crosses the seam as the places stand', () => {
    expect(pathBox([stop(-80), stop(10), stop(-40)])).toEqual({ minX: projectX(-80.5), minY: -50_000, maxX: projectX(10.5), maxY: 50_000 });
    expect(unwrapPath([projectX(-80), projectX(10), projectX(-40)])).toEqual([projectX(-80), projectX(10), projectX(-40)]);
  });

  it('frames nothing for a path with no places', () => {
    expect(pathBox([])).toBeNull();
  });

  it('flies to the copy of a place that was double-clicked, not the one nearest the view', () => {
    // A view centered at 170° east, zoomed out far enough to show the place at 0° in two copies.
    const view = projectX(170);
    const place = stop(0);
    const middle = (place.box.minX + place.box.maxX) / 2;
    const clicked = place.x + WORLD + projectX(0.2);
    expect(nearestX(middle, clicked)).toBeCloseTo(place.x + WORLD, 3);
    expect(nearestX(middle, view)).toBeCloseTo(place.x, 3);
  });
});

describe('the world north to south', () => {
  it('fills the view’s height at the widest zoom', () => {
    expect(widestZoom(800) * WORLD).toBeCloseTo(800, 9);
  });

  it('holds a view inside the top and bottom of the world', () => {
    const k = widestZoom(800) * 4;
    const top = holdView({ x: 0, y: WORLD_TOP, k }, 300, 500);
    expect(top.y - 300 / top.k).toBeCloseTo(WORLD_TOP, 3);
    const bottom = holdView({ x: 0, y: WORLD_BOTTOM + WORLD, k }, 300, 500);
    expect(bottom.y + 500 / bottom.k).toBeCloseTo(WORLD_BOTTOM, 3);
    const inside = { x: 5, y: 0, k };
    expect(holdView(inside, 300, 500)).toBe(inside);
  });

  it('zooms a view in until the world’s height fills it, and no further', () => {
    const held = holdView({ x: 0, y: 12345, k: widestZoom(800) / 3 }, 400, 400);
    expect(held.k).toBeCloseTo(widestZoom(800), 15);
    expect(held.y).toBeCloseTo(0, 3);
  });

  it('never lets the zoom limits go wider than the world’s height', () => {
    const whole: Box = { minX: projectX(-170), minY: projectY(70), maxX: projectX(170), maxY: projectY(-50) };
    // A phone held upright: the narrow side alone would let the map show beyond the poles.
    expect(zoomLimits(whole, 390, 844).min).toBeCloseTo(widestZoom(844), 15);
    expect(zoomLimits(whole, 1400, 800).min).toBeGreaterThanOrEqual(widestZoom(800));
  });
});

describe('the ground’s camera', () => {
  const camera = () => {
    const c = new Camera();
    c.onGround = true;
    c.width = 1000;
    c.height = 800;
    c.limits = { min: widestZoom(800), max: 1 };
    c.current = { x: 0, y: 0, k: 1e-4 };
    c.target = { ...c.current };
    return c;
  };

  it('can be dragged east without end, its x kept within the world', () => {
    const c = camera();
    for (let i = 0; i < 400; i++) c.panBy(-1000, 0);
    expect(Math.abs(c.current.x)).toBeLessThanOrEqual(WORLD / 2);
    expect(c.target.x).toBe(c.current.x);
    expect(c.current.x).toBeCloseTo(wrapX((400 * 1000) / 1e-4), 0);
  });

  it('eases across the seam without turning back', () => {
    const c = camera();
    c.current = { x: WORLD / 2 - 10, y: 0, k: 1e-4 };
    c.target = { x: WORLD / 2 + 50_000, y: 0, k: 1e-4 };
    c.step(1 / 60, 7);
    expect(c.current.x).toBeLessThan(0);
    expect(c.target.x - c.current.x).toBeGreaterThan(0);
    expect(c.target.x - c.current.x).toBeLessThan(50_010);
  });

  it('stops a drag, a fling and a zoom at the top and bottom of the world', () => {
    const c = camera();
    c.panBy(0, 1e9);
    expect(c.current.y - c.centre.y / c.current.k).toBeCloseTo(WORLD_TOP, 3);
    c.velocity = { x: 0, y: 1e12 };
    for (let i = 0; i < 60; i++) c.step(1 / 60, 7);
    expect(c.current.y + (c.height - c.centre.y) / c.current.k).toBeLessThanOrEqual(WORLD_BOTTOM + 1e-6);
    expect(c.velocity.y).toBe(0);
    c.zoomAt(500, 799, 1e-6);
    for (let i = 0; i < 200; i++) c.step(1 / 60, 7);
    expect(c.current.k).toBeCloseTo(widestZoom(800), 15);
    expect(c.current.y).toBeCloseTo(0, 0);
  });

  it('holds a flight’s view inside the world as it is drawn', () => {
    const c = camera();
    c.current = { x: 0, y: WORLD_BOTTOM, k: widestZoom(800) / 2 };
    c.target = { ...c.current };
    c.step(1 / 60, 7);
    expect(c.current.k).toBeCloseTo(widestZoom(800), 15);
    expect(c.current.y).toBeCloseTo(0, 0);
  });

  it('leaves the sky’s camera free', () => {
    const c = camera();
    c.onGround = false;
    c.panBy(0, 1e9);
    expect(c.current.y).toBeLessThan(WORLD_TOP);
  });
});

describe('old maps and streets across the seam', () => {
  it('finds an old map just west of the seam from a view across it', () => {
    const box = { minX: EAST - 50_000, minY: -50_000, maxX: EAST, maxY: 0 };
    const map = { key: 'm', src: 'maps/m.webp', box, side: 50_000 } as unknown as OldMap;
    const view = { minX: -WORLD / 2 - 200_000, minY: -100_000, maxX: -WORLD / 2 + 100_000, maxY: 100_000 };
    const at = mapsAt([map], view, 0.01, null);
    expect([...at.drawn, ...at.outlined].map((d) => d.map.key)).toEqual(['m']);
    expect(mapsAt([map], { ...view, minX: view.minX + WORLD / 4, maxX: view.maxX + WORLD / 4 }, 0.01, null).drawn).toEqual([]);
  });

  it('asks for the streets of a place across the seam', () => {
    const view = { minX: WORLD / 2 - 1000, minY: -1000, maxX: WORLD / 2 + 1000, maxY: 1000 };
    expect(streetsWanted([{ streets: 'streets/w.json', x: -WORLD / 2 + 500, y: 0 }], view, 1, 0)).toEqual(['streets/w.json']);
  });
});

