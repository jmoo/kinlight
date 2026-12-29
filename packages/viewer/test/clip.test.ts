import { describe, expect, it } from 'vitest';
import { clipCurve, clipLine, clipRing, curveLength } from '../src/core/clip.js';
import type { Box } from '../src/core/world.js';

const view: Box = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
const within = (xy: number[], box: Box) =>
  xy.every((v, i) => (i % 2 === 0 ? v >= box.minX - 1e-9 && v <= box.maxX + 1e-9 : v >= box.minY - 1e-9 && v <= box.maxY + 1e-9));

describe('cutting a curve that lies nowhere', () => {
  it('keeps nothing of it', () => {
    expect(clipCurve({ x0: 0, y0: 50, x1: 50, y1: 50, x2: Infinity, y2: 50 }, view)).toEqual([]);
    expect(clipCurve({ x0: 0, y0: 50, x1: NaN, y1: 50, x2: 100, y2: 50 }, view)).toEqual([]);
  });
});

describe('cutting a line to the view', () => {
  it('keeps the part of a line crossing the view, and says how far along the line it starts', () => {
    expect(clipLine([-50, 50, 150, 50], view)).toEqual([{ xy: [0, 50, 100, 50], from: 50 }]);
  });

  it('keeps nothing of a line wholly outside', () => {
    expect(clipLine([-50, -10, 150, -10], view)).toEqual([]);
  });

  it('keeps a line ending inside from where it enters to its end', () => {
    expect(clipLine([-1e9, 50, 50, 50], view)).toEqual([{ xy: [0, 50, 50, 50], from: 1e9 }]);
  });

  it('keeps a line that leaves and comes back as two runs', () => {
    const runs = clipLine([50, 50, 50, 200, 60, 200, 60, 50], view);
    expect(runs).toEqual([
      { xy: [50, 50, 50, 100], from: 0 },
      { xy: [60, 100, 60, 50], from: 260 },
    ]);
  });

  it('runs a closed line back to its first point', () => {
    expect(clipLine([10, 10, 90, 10, 90, 200], view, true).at(-1)!.xy.slice(-2)).toEqual([10, 10]);
  });
});

describe('cutting a ring to the view', () => {
  it('leaves a ring inside the view as it is', () => {
    expect(clipRing([10, 10, 90, 10, 90, 90, 10, 90], view)).toEqual([10, 10, 90, 10, 90, 90, 10, 90]);
  });

  it('turns a ring far larger than the view into the view itself', () => {
    const ring = clipRing([-1e12, -1e12, 1e12, -1e12, 1e12, 1e12, -1e12, 1e12], view);
    const xs = ring.filter((_, i) => i % 2 === 0);
    const ys = ring.filter((_, i) => i % 2 === 1);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([0, 100, 0, 100]);
  });

  it('is empty when the ring is wholly outside', () => {
    expect(clipRing([200, 200, 300, 200, 300, 300], view)).toEqual([]);
  });
});

describe('cutting a curve to the view', () => {
  const bowed = { x0: -1e10, y0: 50, x1: 0, y1: 50 - 2e9, x2: 1e10, y2: 50 };

  it('measures a straight curve as the distance between its ends', () => {
    const straight = { x0: 0, y0: 0, x1: 150, y1: 200, x2: 300, y2: 400 };
    expect(curveLength(straight, 1)).toBeCloseTo(500, 9);
    expect(curveLength(straight, 0.5)).toBeCloseTo(250, 9);
  });

  it('measures a bowed curve longer than its chord and shorter than its control polygon', () => {
    const c = { x0: 0, y0: 0, x1: 50, y1: 14, x2: 100, y2: 0 };
    const length = curveLength(c, 1);
    expect(length).toBeGreaterThan(100);
    expect(length).toBeLessThan(2 * Math.hypot(50, 14));
  });

  it('keeps only points inside the view, close to the curve, for a curve thousands of times longer than the view', () => {
    const c = { x0: -1e7, y0: 50, x1: 0, y1: 50, x2: 1e7, y2: 50 };
    const runs = clipCurve(c, view);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.xy.slice(0, 2)).toEqual([0, 50]);
    expect(runs[0]!.xy.slice(-2)).toEqual([100, 50]);
    expect(runs[0]!.from).toBeCloseTo(1e7, 3);
  });

  it('follows a bowed curve through the view however far its ends lie', () => {
    const top = { minX: -500, minY: 50 - 1e9 - 500, maxX: 500, maxY: 50 - 1e9 + 500 };
    const runs = clipCurve(bowed, top);
    expect(runs).toHaveLength(1);
    const xy = runs[0]!.xy;
    expect(within(xy, top)).toBe(true);
    for (let i = 0; i < xy.length; i += 2) {
      const t = (xy[i]! + 1e10) / 2e10;
      const y = (1 - t) * (1 - t) * 50 + 2 * (1 - t) * t * (50 - 2e9) + t * t * 50;
      expect(Math.abs(xy[i + 1]! - y)).toBeLessThan(0.3);
    }
  });

  it('starts a run as far along the curve as the curve has come, so a dotted line does not slide when the view moves', () => {
    const top = (dx: number) => ({ minX: -500 + dx, minY: 50 - 1e9 - 500, maxX: 500 + dx, maxY: 50 - 1e9 + 500 });
    const [a] = clipCurve(bowed, top(0));
    const [b] = clipCurve(bowed, top(37));
    const half = curveLength(bowed, 1) / 2;
    expect(Math.abs(half - a!.from - 500)).toBeLessThan(1);
    expect(Math.abs(b!.from - a!.from - 37)).toBeLessThan(0.05);
  });

  it('keeps nothing of a curve that bows past the view', () => {
    expect(clipCurve({ x0: -1e9, y0: 200, x1: 0, y1: 1e9, x2: 1e9, y2: 200 }, view)).toEqual([]);
  });

  it('ends a run at the curve’s end when it ends inside', () => {
    const runs = clipCurve({ x0: -1e9, y0: -1e8, x1: -5e8, y1: 50, x2: 50, y2: 50 }, view);
    expect(runs.at(-1)!.xy.slice(-2)).toEqual([50, 50]);
  });
});
