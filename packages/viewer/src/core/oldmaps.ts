import type { BundleOldMap } from '@kinlight/schema';
import type { Ground, GroundPlace } from './ground.js';
import type { Box } from './world.js';
import { nearestX, overlapsAround, WORLD } from './wrap.js';

/** An old map on the ground, placed in world units from its fit, ready to draw. */
export interface OldMap {
  /** `<place id>/<index in its maps>`: unique on a ground. */
  key: string;
  place: string;
  src: string;
  w: number;
  h: number;
  title: string;
  year?: number;
  credit: string;
  /** From a pixel of `src` to the world: `x = a·px + c·py + e`, `y = b·px + d·py + f`. */
  fit: readonly [a: number, b: number, c: number, d: number, e: number, f: number];
  /** The picture's corners in the world, top left first and clockwise: interleaved `[x0, y0, … x3, y3]`. */
  corners: Float64Array;
  box: Box;
  /** The longest edge of the picture in world units. */
  side: number;
}

/**
 * A map's longest edge, in screen pixels, from which it is drawn whole. Below it the map fades
 * toward its outline and title, which take its place entirely at `MAP_STAMP_PX`.
 */
export const MAP_READ_PX = 260;
export const MAP_STAMP_PX = 150;
/** A map whose longest edge would be shorter than this many pixels is not drawn, not even as an outline. */
export const MAP_LEAST_PX = 10;
/** A map's picture is fetched once its longest edge reaches this many pixels, a little before it starts to show. */
export const MAP_FETCH_PX = 110;

/** The widest and tallest a map can be laid down, in world units: a map of the whole world with room for its margins. */
const MOST_ACROSS = 2 * WORLD;

/**
 * The old maps of a ground's places, in the order they are drawn: by year, those with none
 * first, then by title and key. A map whose fit does not give the picture a finite area that
 * reads the right way round is left out, and so is one laid wider or taller than `MOST_ACROSS`. Each lies beside its place, wherever `GroundPlace.x` puts it.
 */
export function oldMapsOf(ground: Ground): OldMap[] {
  return ground.places.flatMap((gp) => mapsOfPlace(gp).map((map) => beside(map, gp.x))).sort(byYear);
}

/** A map moved by whole worlds to where it is nearest world x `near`. */
function beside(map: OldMap, near: number): OldMap {
  const { box, corners, fit } = map;
  const middle = (box.minX + box.maxX) / 2;
  const dx = nearestX(middle, near) - middle;
  if (!dx) return map;
  const [a, b, c, d, e, f] = fit;
  return { ...map, fit: [a, b, c, d, e + dx, f], corners: corners.map((v, i) => (i % 2 ? v : v + dx)), box: { ...box, minX: box.minX + dx, maxX: box.maxX + dx } };
}

/** The old maps of one place that can be drawn, at their own longitudes, in the order the place lists them. */
export function mapsOfPlace(gp: Pick<GroundPlace, 'id' | 'place'>): OldMap[] {
  return (gp.place.maps ?? []).flatMap((map, i) => placeMap(`${gp.id}/${i}`, gp.id, map) ?? []);
}

function placeMap(key: string, place: string, map: BundleOldMap): OldMap | null {
  const [a, b, c, d, e, f] = map.fit;
  const area = (a * d - b * c) * map.w * map.h;
  if (!map.fit.every(Number.isFinite) || !(area > 0) || !Number.isFinite(area)) return null;
  const at = (px: number, py: number) => [a * px + c * py + e, b * px + d * py + f];
  const corners = Float64Array.from([...at(0, 0), ...at(map.w, 0), ...at(map.w, map.h), ...at(0, map.h)]);
  const xs = [corners[0]!, corners[2]!, corners[4]!, corners[6]!];
  const ys = [corners[1]!, corners[3]!, corners[5]!, corners[7]!];
  const box = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
  if (!(box.maxX - box.minX <= MOST_ACROSS && box.maxY - box.minY <= MOST_ACROSS)) return null;
  return {
    key,
    place,
    src: map.src,
    w: map.w,
    h: map.h,
    title: map.title,
    ...(map.year !== undefined && { year: map.year }),
    credit: map.credit,
    fit: [a, b, c, d, e, f],
    corners,
    box,
    side: Math.max(Math.hypot(a, b) * map.w, Math.hypot(c, d) * map.h),
  };
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function byYear(a: OldMap, b: OldMap): number {
  return (a.year ?? -Infinity) - (b.year ?? -Infinity) || compareText(a.title, b.title) || compareText(a.key, b.key);
}

export const overlaps = (a: Box, b: Box) => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;

/** How much of a map shows as its picture rather than its outline at zoom `k`, from 0 to 1. */
export function readable(map: OldMap, k: number): number {
  return Math.min(1, Math.max(0, (map.side * k - MAP_STAMP_PX) / (MAP_READ_PX - MAP_STAMP_PX)));
}

/** What the old maps in view call for at zoom `k`: which to fetch, which to draw and how much of each, and which to show as an outline. */
export interface MapsAt {
  /** Pictures wanted, each once. */
  fetch: string[];
  /** In drawing order, the one picked last. Each with how much of it shows, from 0 to 1. */
  drawn: { map: OldMap; amount: number }[];
  /** Outlines with titles, each with how much of it shows. */
  outlined: { map: OldMap; amount: number }[];
  /** The maps drawn that overlap another drawn map, in drawing order: the ones a visitor can choose between. Empty when none overlap. */
  choices: OldMap[];
}

/** The maps in `view`, a world box, in any copy of the world, at zoom `k`; `picked`, when in view, is drawn over the others. */
export function mapsAt(maps: readonly OldMap[], view: Box, k: number, picked: string | null): MapsAt {
  const fetch: string[] = [];
  const drawn: { map: OldMap; amount: number }[] = [];
  const outlined: { map: OldMap; amount: number }[] = [];
  for (const map of maps) {
    if (!overlapsAround(map.box, view) || map.side * k < MAP_LEAST_PX) continue;
    if (map.side * k >= MAP_FETCH_PX && !fetch.includes(map.src)) fetch.push(map.src);
    const amount = readable(map, k);
    if (amount > 0) drawn.push({ map, amount });
    if (amount < 1) outlined.push({ map, amount: 1 - amount });
  }
  const top = drawn.findIndex((d) => d.map.key === picked);
  if (top >= 0) drawn.push(...drawn.splice(top, 1));
  const choices = drawn.filter((d) => drawn.some((o) => o !== d && overlaps(o.map.box, d.map.box))).map((d) => d.map);
  return { fetch, drawn, outlined, choices };
}

/** What shows beside a drawn map: its title and year, then its credit. */
export function creditOf(map: Pick<OldMap, 'title' | 'year' | 'credit'>): string {
  return `${map.title.trim()}${map.year === undefined ? '' : `, ${map.year}`}. ${map.credit.trim()}`;
}
