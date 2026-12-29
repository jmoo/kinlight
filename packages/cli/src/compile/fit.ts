import { groundScale, projectX, projectY, type SourceMapPoint } from '@kinlight/schema';

/**
 * An affine map from picture pixels to world coordinates, as `[a, b, c, d, e, f]`: pixel
 * `(px, py)` lies at world `x = a·px + c·py + e`, `y = b·px + d·py + f`. World coordinates are
 * the schema's Web Mercator meters with y negated, so north is up and both axes grow the way a
 * picture's do.
 */
export type Affine = [a: number, b: number, c: number, d: number, e: number, f: number];

export type Xy = readonly [x: number, y: number];

export function applyAffine([a, b, c, d, e, f]: Affine, [px, py]: Xy): [number, number] {
  return [a * px + c * py + e, b * px + d * py + f];
}

/** How thin a set of points is: the spread across its main line over the spread along it, from 0 (on one line) to 1. */
export function thinness(points: readonly Xy[]): number {
  const n = points.length;
  const mx = points.reduce((s, p) => s + p[0], 0) / n;
  const my = points.reduce((s, p) => s + p[1], 0) / n;
  let suu = 0;
  let suv = 0;
  let svv = 0;
  for (const [x, y] of points) {
    suu += (x - mx) ** 2;
    suv += (x - mx) * (y - my);
    svv += (y - my) ** 2;
  }
  const half = (suu + svv) / 2;
  const spread = Math.hypot((suu - svv) / 2, suv);
  const most = half + spread;
  return most > 0 ? Math.sqrt(Math.max(0, half - spread) / most) : 0;
}

/** Below this `thinness`, points are taken to lie on one line, and no fit is drawn through them. */
export const LINE_THINNESS = 0.02;

/**
 * The affine taking each pixel to its world point exactly for three points, and by least squares
 * for more. Null when the pixels lie on one line, so that no single fit exists.
 */
export function fitAffine(pixels: readonly Xy[], world: readonly Xy[]): Affine | null {
  if (pixels.length < 3 || pixels.length !== world.length || thinness(pixels) < LINE_THINNESS) return null;
  const n = pixels.length;
  const mean = (list: readonly Xy[], i: 0 | 1) => list.reduce((s, p) => s + p[i], 0) / n;
  const [mu, mv, mx, my] = [mean(pixels, 0), mean(pixels, 1), mean(world, 0), mean(world, 1)];
  let suu = 0;
  let suv = 0;
  let svv = 0;
  let sux = 0;
  let svx = 0;
  let suy = 0;
  let svy = 0;
  pixels.forEach(([px, py], i) => {
    const u = px - mu;
    const v = py - mv;
    const x = world[i]![0] - mx;
    const y = world[i]![1] - my;
    suu += u * u;
    suv += u * v;
    svv += v * v;
    sux += u * x;
    svx += v * x;
    suy += u * y;
    svy += v * y;
  });
  const det = suu * svv - suv * suv;
  const a = (sux * svv - svx * suv) / det;
  const c = (svx * suu - sux * suv) / det;
  const b = (suy * svv - svy * suv) / det;
  const d = (svy * suu - suy * suv) / det;
  return [a, b, c, d, mx - a * mu - c * mv, my - b * mu - d * mv];
}

/** The same fit for the picture resized to `sx` and `sy` times its width and height. */
export function scaleAffine([a, b, c, d, e, f]: Affine, sx: number, sy: number): Affine {
  return [a / sx, b / sx, c / sy, d / sy, e, f];
}

/** The fit as published: the scale terms to ten significant figures, the offsets to the centimeter. */
export function roundAffine(fit: Affine): Affine {
  const sig = (v: number) => Number(v.toPrecision(10));
  const cm = (v: number) => Math.round(v * 100) / 100;
  return [sig(fit[0]), sig(fit[1]), sig(fit[2]), sig(fit[3]), cm(fit[4]), cm(fit[5])];
}

/** Once around the world, in world units. */
export const WORLD = projectX(360);

/** The points' world positions, on one side of the 180° line: each within half a world of the first, so an `x` can lie past the line. */
export function worldOf(points: readonly SourceMapPoint[]): Xy[] {
  const near = projectX(points[0]!.lon);
  return points.map(({ lat, lon }) => [projectX(lon) - WORLD * Math.round((projectX(lon) - near) / WORLD), projectY(lat)]);
}

/** How far each point's pixel lands from its own `lat` and `lon` under the fit, in meters of ground. */
export function misses(fit: Affine, points: readonly SourceMapPoint[]): number[] {
  const ground = worldOf(points);
  return points.map((point, i) => {
    const [x, y] = applyAffine(fit, [point.x, point.y]);
    const [wx, wy] = ground[i]!;
    return Math.hypot(x - wx, y - wy) * groundScale(wy);
  });
}

/** How far the fit stretches the picture: its longest stretch over its shortest, 1 for a map drawn true. */
export function stretch([a, b, c, d]: Affine): number {
  const half = (a * a + b * b + c * c + d * d) / 2;
  const root = Math.hypot((a * a + b * b - c * c - d * d) / 2, a * c + b * d);
  return Math.sqrt((half + root) / Math.max(half - root, Number.MIN_VALUE));
}

/** The meters of ground a picture of `w` by `h` pixels covers across and down under the fit, at its middle. */
export function groundSize(fit: Affine, w: number, h: number): { across: number; down: number } {
  const [, my] = applyAffine(fit, [w / 2, h / 2]);
  const scale = groundScale(my);
  return { across: Math.hypot(fit[0], fit[1]) * w * scale, down: Math.hypot(fit[2], fit[3]) * h * scale };
}

/** The world box the picture covers under the fit. */
export function footprint(fit: Affine, w: number, h: number): { minX: number; minY: number; maxX: number; maxY: number } {
  const corners = ([[0, 0], [w, 0], [w, h], [0, h]] as const).map((p) => applyAffine(fit, p));
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/**
 * A fit is worth a warning when its worst point misses by more than this share of the map's
 * longer side on the ground: a quarter of a forty-acre lot on a township map, half a town lot
 * on a village plat. Below that the miss is within what a printed map and a point read by eye
 * can be expected to hold.
 */
export const MISS_SHARE = 0.01;
/** No fit is warned about for a miss under this many meters, about the width of a street. */
export const MISS_FLOOR = 10;
/** A fit stretching the picture more than this many times one way than the other is warned about. */
export const STRETCH_LIMIT = 2;
/** A map farther than this many meters from its own place is warned about. */
export const STRAY_METERS = 50_000;

/** How well a map's points agree with one another under its fit. */
export interface FitReport {
  points: number;
  /** Meters; absent for three points, which a fit always meets exactly. */
  mean?: number;
  worst?: number;
  /** The point, counted from 1, that misses most. */
  worstPoint?: number;
  /** The worst miss the map can carry before it is warned about, in meters. */
  limit: number;
}

export function fitReport(fit: Affine, points: readonly SourceMapPoint[], w: number, h: number): FitReport {
  const { across, down } = groundSize(fit, w, h);
  const limit = Math.max(MISS_FLOOR, MISS_SHARE * Math.max(across, down));
  if (points.length === 3) return { points: 3, limit };
  const missed = misses(fit, points);
  const worst = Math.max(...missed);
  return { points: points.length, mean: missed.reduce((s, m) => s + m, 0) / missed.length, worst, worstPoint: missed.indexOf(worst) + 1, limit };
}
