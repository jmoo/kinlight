import { projectX, projectY } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { type Affine, applyAffine, fitAffine, fitReport, misses, roundAffine, scaleAffine, stretch, thinness, type Xy } from '../src/compile/fit.js';

/** A map 2 km across at 52° N: 4 world units a pixel, turned `degrees` clockwise, its corner at the given world point. */
function turned(degrees: number, scale = 4, at: Xy = [44_000, -6_800_000]): Affine {
  const t = (degrees * Math.PI) / 180;
  return [scale * Math.cos(t), scale * Math.sin(t), -scale * Math.sin(t), scale * Math.cos(t), at[0], at[1]];
}

const PIXELS: Xy[] = [
  [20, 30],
  [480, 10],
  [470, 360],
  [40, 390],
  [250, 200],
];

describe('fitting a map to the ground', () => {
  it('puts each of three points exactly where it lies', () => {
    const world: Xy[] = [
      [1000, -2000],
      [3000, -2100],
      [2900, 400],
    ];
    const fit = fitAffine(PIXELS.slice(0, 3), world)!;
    PIXELS.slice(0, 3).forEach((p, i) => {
      const [x, y] = applyAffine(fit, p);
      expect(x).toBeCloseTo(world[i]![0], 6);
      expect(y).toBeCloseTo(world[i]![1], 6);
    });
  });

  it('recovers the turn and scale a map was drawn at from five points', () => {
    const truth = turned(7, 3.5);
    const fit = fitAffine(PIXELS, PIXELS.map((p) => applyAffine(truth, p)))!;
    fit.forEach((v, i) => expect(v, `term ${i}`).toBeCloseTo(truth[i]!, 6));
    expect((Math.atan2(fit[1], fit[0]) * 180) / Math.PI).toBeCloseTo(7, 9);
    expect(Math.hypot(fit[0], fit[1])).toBeCloseTo(3.5, 9);
  });

  it('fits more than three points by least squares: the misses sum to nothing, along either axis of the picture', () => {
    const truth = turned(-3);
    const world = PIXELS.map((p, i) => {
      const [x, y] = applyAffine(truth, p);
      return [x + [12, -5, 0, 7, -20][i]!, y + [-9, 4, 15, 0, 3][i]!] as const;
    });
    const fit = fitAffine(PIXELS, world)!;
    const residual = PIXELS.map((p, i) => {
      const [x, y] = applyAffine(fit, p);
      return [x - world[i]![0], y - world[i]![1]] as const;
    });
    for (const axis of [0, 1] as const) {
      expect(residual.reduce((s, r) => s + r[axis], 0)).toBeCloseTo(0, 6);
      expect(residual.reduce((s, r, i) => s + r[axis] * PIXELS[i]![0], 0)).toBeCloseTo(0, 3);
      expect(residual.reduce((s, r, i) => s + r[axis] * PIXELS[i]![1], 0)).toBeCloseTo(0, 3);
    }
  });

  it('finds no fit for points on one line', () => {
    expect(fitAffine([[0, 0], [100, 100], [300, 300]], [[0, 0], [1, 0], [0, 1]])).toBeNull();
    expect(thinness([[0, 0], [100, 100], [300, 301]])).toBeLessThan(0.02);
    expect(thinness([[0, 0], [100, 0], [0, 100]])).toBeGreaterThan(0.5);
  });

  it('carries over to the picture resized: a pixel of the smaller picture lands where the same spot did', () => {
    const fit = turned(5);
    const small = scaleAffine(fit, 0.25, 0.25);
    expect(applyAffine(small, [100, 50])).toEqual(applyAffine(fit, [400, 200]).map((v) => expect.closeTo(v, 6)));
  });

  it('rounds the published fit to the centimeter at the offsets', () => {
    expect(roundAffine([1.23456789012345, 0, 0, 1, 44_000.123456, -6_800_000.987654])).toEqual([1.23456789, 0, 0, 1, 44_000.12, -6_800_000.99]);
  });

  it('measures a stretched map against one drawn true', () => {
    expect(stretch(turned(30))).toBeCloseTo(1, 9);
    expect(stretch([3, 0, 0, 1, 0, 0])).toBeCloseTo(3, 9);
  });
});

describe('how far points miss', () => {
  it('is measured in meters of ground, not world units', () => {
    const point = { x: 0, y: 0, lat: 60, lon: 10 };
    const at: Affine = [1, 0, 0, 1, projectX(10) + 200, projectY(60)];
    expect(misses(at, [point])[0]).toBeCloseTo(100, 3);
  });

  it('cannot be told for three points, which a fit always meets', () => {
    const points = [
      { x: 0, y: 0, lat: 52, lon: 0 },
      { x: 100, y: 0, lat: 52, lon: 0.01 },
      { x: 0, y: 100, lat: 51.99, lon: 0 },
    ];
    const fit = fitAffine(points.map((p) => [p.x, p.y]), points.map((p) => [projectX(p.lon), projectY(p.lat)]))!;
    expect(fitReport(fit, points, 100, 100)).toEqual({ points: 3, limit: expect.closeTo(11.13, 1) });
  });
});
