import { unproject, worldLength } from '../core/geo.js';
import type { Ground, GroundArea } from '../core/ground.js';
import { oldMapsOf } from '../core/oldmaps.js';
import type { Box } from '../core/world.js';
import { nearestX, type Span, widestZoom, WORLD, WORLD_SPAN } from '../core/wrap.js';
import { type LabelRequest, type Placement, placeLabels, type Rect } from '../sky/labels.js';

/** At the closest zoom, this many screen pixels show `CLOSE_METERS` of ground: two buildings that far apart stand clear. */
export const CLOSE_PX = 60;
export const CLOSE_METERS = 50;
/** The least ground, in meters across, the farthest zoom shows. */
export const FAR_METERS = 600_000;
/** A ground wider than this many meters spans an ocean, and the farthest zoom shows at least `OCEAN_METERS`. */
export const WIDE_METERS = 2_000_000;
export const OCEAN_METERS = 9_000_000;

/** Zoom limits, in screen pixels per world unit, for a ground fitting `box` on a map `width` by `height` pixels. The map never zooms out past the world's height filling its own. */
export function zoomLimits(box: Box, width: number, height: number): { min: number; max: number } {
  const x = (box.minX + box.maxX) / 2;
  const y = (box.minY + box.maxY) / 2;
  const { lat } = unproject(x, y);
  const across = Math.max(box.maxX - box.minX, box.maxY - box.minY);
  const least = worldLength(across > worldLength(WIDE_METERS, lat) ? OCEAN_METERS : FAR_METERS, lat);
  const far = Math.min(WORLD, Math.max(2 * across, least));
  return { min: Math.max(Math.min(width, height) / far, widestZoom(height)), max: CLOSE_PX / worldLength(CLOSE_METERS, lat) };
}

/** How far east and west anything of a ground is drawn in one copy of the world: the base map, each place with its land and old maps, and the lines that leave it, none longer than half a world. */
export function drawnSpan(ground: Ground): Span {
  const spans: Span[] = [
    WORLD_SPAN,
    ...ground.places.flatMap(({ x, level }) => [level, { minX: x - WORLD / 2, maxX: x + WORLD / 2 }]),
    ...oldMapsOf(ground).map((map) => map.box),
  ];
  return spans.reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX) }));
}

/** Places off the map gathered at its edge: where to point from, and which way. */
export interface EdgeMarker {
  ids: string[];
  /** The marker's center, inside the free rectangle. */
  x: number;
  y: number;
  /** The way to the places: -1, 0 or 1 on each axis. */
  dx: number;
  dy: number;
}

/**
 * Markers for the points outside `free`, each pinned to the nearest spot `inset` pixels inside its
 * edge. A point whose spot lies within `merge` pixels of an earlier marker's joins that marker.
 */
export function edgeMarkers(points: readonly { id: string; x: number; y: number }[], free: Rect, inset: number, merge: number): EdgeMarker[] {
  const out: EdgeMarker[] = [];
  const x0 = free.x + inset;
  const x1 = free.x + free.w - inset;
  const y0 = free.y + inset;
  const y1 = free.y + free.h - inset;
  for (const p of points) {
    if (p.x >= free.x && p.x <= free.x + free.w && p.y >= free.y && p.y <= free.y + free.h) continue;
    const x = Math.min(x1, Math.max(x0, p.x));
    const y = Math.min(y1, Math.max(y0, p.y));
    const near = out.find((m) => Math.hypot(m.x - x, m.y - y) < merge);
    if (near) near.ids.push(p.id);
    else out.push({ ids: [p.id], x, y, dx: Math.sign(p.x - x), dy: Math.sign(p.y - y) });
  }
  return out;
}

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/**
 * Boxes for markers of the given sizes, each placed as near its center as it can be while it stays
 * `pad` pixels inside `free` and clear of `keepClear` and of the markers placed before it. A
 * marker with no such place is null.
 */
export function placeMarkers(markers: readonly { x: number; y: number; w: number; h: number }[], free: Rect, keepClear: readonly Rect[], pad: number): (Rect | null)[] {
  const taken = keepClear.map((r) => ({ x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad }));
  return markers.map(({ x, y, w, h }) => {
    const lowX = free.x + pad;
    const highX = free.x + free.w - w - pad;
    const lowY = free.y + pad;
    const highY = free.y + free.h - h - pad;
    if (highX < lowX || highY < lowY) return null;
    const fit = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
    const x0 = fit(x - w / 2, lowX, highX);
    const y0 = fit(y - h / 2, lowY, highY);
    const xs = [x0, ...taken.flatMap((t) => [t.x - w, t.x + t.w])].map((v) => fit(v, lowX, highX));
    const ys = [y0, ...taken.flatMap((t) => [t.y - h, t.y + t.h])].map((v) => fit(v, lowY, highY));
    let best: Rect | null = null;
    let bestD = Infinity;
    for (const bx of xs) {
      for (const by of ys) {
        const box = { x: bx, y: by, w, h };
        const d = Math.hypot(bx - x0, by - y0);
        if (d < bestD && !taken.some((t) => overlaps(t, box))) {
          best = box;
          bestD = d;
        }
      }
    }
    if (best) taken.push({ x: best.x - pad, y: best.y - pad, w: best.w + 2 * pad, h: best.h + 2 * pad });
    return best;
  });
}

/** How large a place's pin is, in CSS pixels, by how many lives touch it. */
export const pinRadius = (lives: number) => Math.min(13, 3.2 + 1.9 * Math.sqrt(lives));

/** A pin's mark first shows once the place's level spans this many screen pixels, and shows fully from `MARK_FULL`. */
export const MARK_FROM = 40;
export const MARK_FULL = 64;

/** How far a pin has turned from its dot to its kind's mark, from 0 to 1, when its place's level spans `levelPx` screen pixels. */
export const markShare = (levelPx: number) => Math.min(1, Math.max(0, (levelPx - MARK_FROM) / (MARK_FULL - MARK_FROM)));

/** A mark's size in whole CSS pixels for a pin of radius `r`: 10 for the smallest pin to 14 for the largest. */
export const markSize = (r: number) => Math.round(10 + (4 * (Math.min(13, Math.max(3.2, r)) - 3.2)) / (13 - 3.2));

/** A pin's name to place beside it, in screen pixels. */
export interface PinLabel {
  /** The place's index on its ground: the same from frame to frame. */
  key: number;
  x: number;
  y: number;
  /** The pin's radius. */
  r: number;
  /** The name's width. */
  w: number;
  /** How strongly it claims a name: the lives that touch it, and more for a place that is told. */
  rank: number;
  /** Chosen, hovered or on the chosen path: always named, wherever it overlaps least. */
  must: boolean;
}

export const PIN_LABEL_HEIGHT = 15;
/** At most this many names of pins that are not a must. */
const PIN_LABELS = 40;
/** Pixels of clear space a pin's name needs to move to or appear in a new spot. */
const PIN_LABEL_MARGIN = 6;
/** Pixels, beyond the margin, between the edge of the free map and a pin's name in a new spot: the map zooming carries names toward its edge. */
const PIN_EDGE = 32;
/** Seconds after losing its name before a pin may gain one again. */
const PIN_RETURN = 0.5;

/**
 * The names of pins, placed each frame from the last frame's answer: the musts first, then those
 * named last frame, then the rest, each group by rank. Each tries where it was first; a must that is
 * `held` stays there. A name takes a new spot only with room around it and from the edge of `free`, and a pin
 * does not gain a name soon after losing one.
 */
export class PinNames {
  private placement: Placement | null = null;
  /** When, in seconds, each name went while its pin stayed on the map. */
  private readonly gone = new Map<number, number>();

  clear(): void {
    this.placement = null;
    this.gone.clear();
  }

  place(pins: readonly PinLabel[], free: Rect, time: number, held?: (key: number) => boolean): Placement {
    const previous = this.placement;
    const named = (p: PinLabel) => Number(previous?.labels.has(p.key) ?? false);
    const seen = pins.filter((p) => p.x >= free.x && p.x <= free.x + free.w && p.y >= free.y && p.y <= free.y + free.h);
    const order = seen.sort((a, b) => Number(b.must) - Number(a.must) || named(b) - named(a) || b.rank - a.rank || a.key - b.key);
    // A pin that just lost its name is soon crowded again.
    const rested = (p: PinLabel) => !(time - (this.gone.get(p.key) ?? -Infinity) < PIN_RETURN);
    const requests: LabelRequest[] = order
      .filter((p) => p.must || named(p) || rested(p))
      .map((p) => ({ kind: 'label', star: p.key, x: p.x, y: p.y, w: p.w, h: PIN_LABEL_HEIGHT, off: p.r + 5, keep: p.must, optional: !p.must }));
    const placement = placeLabels(requests, { view: free, budget: PIN_LABELS, quietMarkers: 0, previous, margin: PIN_LABEL_MARGIN, edge: PIN_EDGE, ...(held && { hold: held }) });
    for (const [key, at] of this.gone) if (placement.labels.has(key) || time - at >= PIN_RETURN) this.gone.delete(key);
    for (const p of seen) if (previous?.labels.has(p.key) && !placement.labels.has(p.key)) this.gone.set(p.key, time);
    this.placement = placement;
    return placement;
  }
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** How far the map has risen and the sky gone, from 0 to 1, when the view is `descent` of the way down. */
export const riseOf = (descent: number) => ease(Math.min(1, Math.max(0, descent / 0.6)));

/** Whether a world point, in any copy of the world, lies in a place's piece of land. */
export const containsAround = (area: GroundArea, x: number, y: number): boolean => {
  const near = nearestX(x, area.rings[0]![0]!);
  return [near - WORLD, near, near + WORLD].some((at) => contains(area, at, y));
};

/** Whether a world point lies in a place's piece of land: inside its outline and outside its holes. */
export function contains(area: GroundArea, x: number, y: number): boolean {
  let inside = false;
  for (const ring of area.rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const xi = ring[i]!;
      const yi = ring[i + 1]!;
      const xj = ring[j]!;
      const yj = ring[j + 1]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
