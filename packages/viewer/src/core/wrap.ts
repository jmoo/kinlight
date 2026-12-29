import { EARTH_RADIUS } from './geo.js';
import type { Box } from './world.js';

/** The ground's world across and down, in world units: once around the equator, and from `MAX_LATITUDE` north to south. */
export const WORLD = 2 * Math.PI * EARTH_RADIUS;

/** The world's top and bottom, in world units. Nothing is shown above the one or below the other. */
export const WORLD_TOP = -WORLD / 2;
export const WORLD_BOTTOM = WORLD / 2;

/** How many whole worlds east of the world centered on 0 a world x lies, west negative. */
export const turnOf = (x: number): number => Math.floor(x / WORLD + 0.5);

/** A world x moved by whole worlds into `[-WORLD / 2, WORLD / 2)`. */
export const wrapX = (x: number): number => x - turnOf(x) * WORLD;

/** Half a world and a meter, so that rounding never decides which way around a place on the far side of the world lies. */
const HALF = WORLD / 2 + 1;

/** How many whole worlds a world x moves east to lie within half a world of `near`. None when it is there already, so two places exactly half a world apart are joined the same way from either. */
const turnsTo = (x: number, near: number): number => (Math.abs(x - near) <= HALF ? 0 : -turnOf(x - near));

/** A world x moved by whole worlds to lie within half a world of `near`: where it is reached from `near` the shorter way around. */
export const nearestX = (x: number, near: number): number => x + turnsTo(x, near) * WORLD;

/** The world xs of a path's places in order, each after the first moved by whole worlds to lie within half a world of the one before: the path as drawn, every leg the shorter way around. */
export function unwrapPath(xs: readonly number[]): number[] {
  let turns = 0;
  return xs.map((x, i) => {
    if (i) turns += turnsTo(x, xs[i - 1]!);
    return x + turns * WORLD;
  });
}

/** The box that holds the box of every stop on a path, each stop moved by whole worlds to where `unwrapPath` puts its `x`. Null for no stops. */
export function pathBox(stops: readonly { x: number; box: Box }[]): Box | null {
  if (!stops.length) return null;
  const xs = unwrapPath(stops.map((s) => s.x));
  const out: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  stops.forEach(({ x, box }, i) => {
    const dx = xs[i]! - x;
    out.minX = Math.min(out.minX, box.minX + dx);
    out.minY = Math.min(out.minY, box.minY);
    out.maxX = Math.max(out.maxX, box.maxX + dx);
    out.maxY = Math.max(out.maxY, box.maxY);
  });
  return out;
}

/** A stretch of the world east to west, in world units. */
export type Span = Pick<Box, 'minX' | 'maxX'>;

/** The world centered on 0 and half a world to either side of it: all that is drawn of the base map, and of places standing at their own longitudes. */
export const WORLD_SPAN: Span = { minX: -WORLD, maxX: WORLD };

/** Nothing drawn in one copy of the world is looked for farther than this from the middle of that copy. */
const FARTHEST = 4 * WORLD;
/** More copies of the world than any window is wide enough to show. */
const MOST_COPIES = 64;

/**
 * The copies of the world, by how many worlds each lies east of the one centered on 0, that can
 * show anything between world x `minX` and `maxX`, where everything drawn in the copy centered on
 * 0 lies within `drawn`. Never more than `MOST_COPIES`.
 */
export function copiesOver(minX: number, maxX: number, drawn: Span = WORLD_SPAN): number[] {
  const first = Math.ceil((minX - Math.min(drawn.maxX, FARTHEST)) / WORLD);
  const last = Math.floor((maxX - Math.max(drawn.minX, -FARTHEST)) / WORLD);
  const count = Math.min(last - first + 1, MOST_COPIES);
  return Array.from({ length: count > 0 ? count : 0 }, (_, i) => first + i);
}

/** Whether a world box, in any copy of the world, overlaps `view`. */
export function overlapsAround(box: Box, view: Box): boolean {
  if (box.maxY <= view.minY || box.minY >= view.maxY) return false;
  const shift = turnOf((view.minX + view.maxX) / 2 - (box.minX + box.maxX) / 2) * WORLD;
  return [shift - WORLD, shift, shift + WORLD].some((s) => box.maxX + s > view.minX && box.minX + s < view.maxX);
}

/** The zoom, in screen pixels per world unit, at which the world's height fills a view `height` pixels tall. */
export const widestZoom = (height: number): number => height / WORLD;

/**
 * A view moved and zoomed in as little as it takes to show nothing above the world's top or below
 * its bottom, for a view with `above` screen pixels above its center and `below` beneath it.
 */
export function holdView<V extends { y: number; k: number }>(view: V, above: number, below: number): V {
  const k = Math.max(view.k, widestZoom(above + below));
  const y = Math.min(WORLD_BOTTOM - below / k, Math.max(WORLD_TOP + above / k, view.y));
  return y === view.y && k === view.k ? view : { ...view, y, k };
}
