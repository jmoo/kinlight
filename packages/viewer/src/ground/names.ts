import type { StreetKind } from '@kinlight/schema';
import { clipLine } from '../core/clip.js';
import { fade, STREET_SCALES, type Streets } from '../core/streets.js';
import type { Box } from '../core/world.js';
import type { Rect } from '../sky/labels.js';

/** A named line that may carry its name: points in world units, with how far along it each lies. */
export interface NamedLine {
  /** Lines with the same key are one road or water, named at most once. */
  key: string;
  text: string;
  xy: ArrayLike<number>;
  along: ArrayLike<number>;
}

/** World to screen: `x · k + tx`, `y · k + ty`. */
export interface Transform {
  k: number;
  tx: number;
  ty: number;
}

export interface PlacedName<L extends NamedLine = NamedLine> {
  line: L;
  /** The center of the name, in screen pixels. */
  x: number;
  y: number;
  /** Radians, within ±π/2, so the name never reads upside down. */
  angle: number;
  /** How far along its line the name is centered, in world units. */
  at: number;
  /** The screen the name takes, as squares along it. */
  boxes: Rect[];
}

export interface NameOptions<L extends NamedLine = NamedLine> {
  /** Where names may go: every part of a name stays inside it. */
  free: Rect;
  /** What names must stay clear of: grows with each name placed. */
  taken: Rect[];
  /** The name's width in pixels. */
  width(line: L): number;
  /** The name's height in pixels. */
  height: number;
  /** How far apart, in pixels, the spots a name is tried at lie along a line. */
  spacing: number;
  /** How far, in pixels, the line may stray from a straight name. */
  bend: number;
  budget: number;
  /** Where each key's name was last centered along its line, tried first so names stay put. */
  previous?: ReadonlyMap<string, number>;
  /** Pixels to spare a name needs to appear or move: along its line, and around it from `taken` and the edge of `free`. It also needs to lie half as far from straight as `bend`. */
  margin?: number;
}

/** The point `s` world units along a line. */
export function pointAlong(line: NamedLine, s: number): [number, number] {
  const { xy, along } = line;
  let low = 0;
  let high = along.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (along[mid]! <= s) low = mid;
    else high = mid;
  }
  const span = along[high]! - along[low]!;
  const t = span > 0 ? Math.min(1, Math.max(0, (s - along[low]!) / span)) : 0;
  return [xy[2 * low]! + (xy[2 * high]! - xy[2 * low]!) * t, xy[2 * low + 1]! + (xy[2 * high + 1]! - xy[2 * low + 1]!) * t];
}

const inside = (r: Rect, free: Rect) => r.x >= free.x && r.y >= free.y && r.x + r.w <= free.x + free.w && r.y + r.h <= free.y + free.h;
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The name of `line` centered `at` along it, or null where it would not lie straight along the line. */
function nameAt<L extends NamedLine>(line: L, at: number, half: number, view: Transform, o: NameOptions<L>): PlacedName<L> | null {
  const { xy, along } = line;
  const screen = ([x, y]: [number, number]): [number, number] => [x * view.k + view.tx, y * view.k + view.ty];
  const [x0, y0] = screen(pointAlong(line, at - half));
  const [x1, y1] = screen(pointAlong(line, at + half));
  const length = Math.hypot(x1 - x0, y1 - y0);
  if (length < 2 * half * view.k * 0.9) return null;
  for (let i = 0; i < along.length; i++) {
    if (along[i]! <= at - half || along[i]! >= at + half) continue;
    const [px, py] = screen([xy[2 * i]!, xy[2 * i + 1]!]);
    if (Math.abs((x1 - x0) * (y0 - py) - (x0 - px) * (y1 - y0)) / length > o.bend) return null;
  }
  let angle = Math.atan2(y1 - y0, x1 - x0);
  if (angle > Math.PI / 2) angle -= Math.PI;
  else if (angle < -Math.PI / 2) angle += Math.PI;
  const x = (x0 + x1) / 2;
  const y = (y0 + y1) / 2;
  const h = o.height;
  const w = o.width(line);
  const n = Math.max(1, Math.ceil(w / h));
  const boxes: Rect[] = [];
  for (let i = 0; i < n; i++) {
    const d = n === 1 ? 0 : -w / 2 + h / 2 + ((w - h) * i) / (n - 1);
    boxes.push({ x: x + Math.cos(angle) * d - h / 2, y: y + Math.sin(angle) * d - h / 2, w: h, h });
  }
  return { line, x, y, angle, at, boxes };
}

/**
 * Where to try a name `2 * half` long: every `step` along the line from half a step in, as far as
 * the ends leave room, wherever the line lies in `box`. Hazard: a line can run around the world, so
 * only the stretches in `box` are walked.
 */
function spotsNear({ xy, along }: NamedLine, box: Box, step: number, half: number): Set<number> {
  const total = along[along.length - 1]!;
  const spots = new Set<number>();
  const add = (i: number) => {
    const s = (i + 0.5) * step;
    if (i >= 0 && s < total) spots.add(Math.min(total - half, Math.max(half, s)));
  };
  add(0);
  for (const run of clipLine(xy, box)) {
    let length = 0;
    for (let i = 2; i < run.xy.length; i += 2) length += Math.hypot(run.xy[i]! - run.xy[i - 2]!, run.xy[i + 1]! - run.xy[i - 1]!);
    const last = Math.ceil((run.from + length) / step);
    for (let i = Math.floor(run.from / step) - 1; i <= last; i++) add(i);
  }
  add(Math.ceil(total / step - 0.5) - 1);
  return spots;
}

/**
 * Names placed along their lines, each key once, none over `taken` or another name, none outside
 * `free`: those named in `previous` first, then the rest, each in the order given. A name is tried
 * where it was first, then at spots `spacing` pixels apart, fixed to the line so they do not slide
 * as the map moves, nearest the middle of `free` first. A name takes a new spot only with `margin`
 * to spare, unless it was shown and has nowhere else to go.
 */
export function placeNames<L extends NamedLine>(lines: readonly L[], view: Transform, o: NameOptions<L>): PlacedName<L>[] {
  const out: PlacedName<L>[] = [];
  const named = new Set<string>();
  const step = 2 ** Math.round(Math.log2(o.spacing / view.k));
  const cx = o.free.x + o.free.w / 2;
  const cy = o.free.y + o.free.h / 2;
  const reach = Math.hypot(o.free.w, o.free.h) / 2;
  const near: Box = {
    minX: (cx - reach - view.tx) / view.k,
    minY: (cy - reach - view.ty) / view.k,
    maxX: (cx + reach - view.tx) / view.k,
    maxY: (cy + reach - view.ty) / view.k,
  };
  const margin = o.margin ?? 0;
  const shown = (line: L) => o.previous?.has(line.key) ?? false;
  const fits = (line: L, at: number, half: number, room: number): PlacedName<L> | null => {
    const total = line.along[line.along.length - 1]!;
    const end = half + room / view.k;
    if (at < end || at > total - end) return null;
    const name = nameAt(line, at, half, view, room ? { ...o, bend: o.bend / 2 } : o);
    if (!name) return null;
    const boxes = name.boxes.map((b) => ({ x: b.x - room, y: b.y - room, w: b.w + 2 * room, h: b.h + 2 * room }));
    return boxes.every((b) => inside(b, o.free)) && !boxes.some((b) => o.taken.some((t) => overlap(t, b))) ? name : null;
  };
  for (const line of [...lines.filter(shown), ...lines.filter((line) => !shown(line))]) {
    if (out.length >= o.budget) break;
    if (named.has(line.key)) continue;
    const total = line.along[line.along.length - 1]!;
    const half = (o.width(line) / 2 + o.height / 2) / view.k;
    if (total < 2 * half) continue;
    const ranked: { at: number; d: number }[] = [];
    for (const at of spotsNear(line, near, step, half)) {
      const [px, py] = pointAlong(line, at);
      const d = Math.hypot(px * view.k + view.tx - cx, py * view.k + view.ty - cy);
      if (d < reach) ranked.push({ at, d });
    }
    const spots = ranked.sort((a, b) => a.d - b.d).map((r) => r.at);
    const last = o.previous?.get(line.key);
    const attempts = [
      ...(last === undefined ? [] : [{ at: last, room: 0 }]),
      ...spots.map((at) => ({ at, room: margin })),
      ...(last === undefined || !margin ? [] : spots.map((at) => ({ at, room: 0 }))),
    ];
    for (const { at, room } of attempts) {
      const name = fits(line, at, half, room);
      if (!name) continue;
      out.push(name);
      o.taken.push(...name.boxes);
      named.add(line.key);
      break;
    }
  }
  return out;
}

/** The order street names are placed in: through roads claim their room first. */
const NAMING: readonly StreetKind[] = ['major', 'water', 'minor', 'track'];

export interface StreetName extends NamedLine {
  water: boolean;
}

/** The names of the roads and waters of `files` drawn at `metersPerPixel` and crossing the view, placed along their lines. */
export function placeStreetNames(
  files: readonly Streets[],
  metersPerPixel: number,
  view: Transform,
  o: Pick<NameOptions<StreetName>, 'free' | 'taken' | 'width' | 'height' | 'previous'>,
): PlacedName<StreetName>[] {
  const { free } = o;
  const crosses = (b: { minX: number; minY: number; maxX: number; maxY: number }) =>
    b.maxX * view.k + view.tx >= free.x && b.minX * view.k + view.tx <= free.x + free.w && b.maxY * view.k + view.ty >= free.y && b.minY * view.k + view.ty <= free.y + free.h;
  const lines: StreetName[] = [];
  for (const kind of NAMING) {
    if (!fade(STREET_SCALES[kind], metersPerPixel)) continue;
    const water = kind === 'water';
    for (const file of files) {
      for (const line of file.lines) {
        if (line.kind === kind && line.name && crosses(line.box)) lines.push({ key: `${water ? 'water' : 'road'}|${line.name}`, text: line.name, xy: line.xy, along: line.along, water });
      }
    }
  }
  return placeNames(lines, view, { ...o, spacing: 320, bend: 3, budget: 40, margin: 8 });
}
