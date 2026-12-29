import { BundleStreetsReader, type StreetKind } from '@kinlight/schema';
import { projectX, projectY, worldLength } from './geo.js';
import { bundleUrl } from './paths.js';
import type { Box } from './world.js';
import { nearestX } from './wrap.js';

/** A street line in world units, projected once when its file is read. */
export interface StreetLine {
  kind: StreetKind;
  name?: string;
  /** Interleaved `[x0, y0, x1, y1, …]`. */
  xy: Float64Array;
  /** How far along the line each point lies, in world units: `along[0]` is 0. */
  along: Float64Array;
  box: Box;
}

/** One streets file, ready to draw. Lines keep the file's order: by kind, water first. */
export interface Streets {
  credit: string;
  lines: StreetLine[];
  box: Box;
}

/** Scales, in meters of ground per screen pixel, between which something fades in: none at `from` and coarser, all of it at `to` and finer. */
export interface FadeScales {
  from: number;
  to: number;
}

export const STREET_SCALES: Record<StreetKind, FadeScales> = {
  water: { from: 150, to: 90 },
  major: { from: 150, to: 90 },
  minor: { from: 15, to: 8 },
  track: { from: 15, to: 8 },
};

export const NAME_SCALES: FadeScales = { from: 8, to: 5 };

/** How far from its place a streets file's lines can reach, in meters: half its wide box. */
export const STREETS_REACH = 30_000;

/** How much of something is drawn at `metersPerPixel`, from 0 to 1. */
export function fade({ from, to }: FadeScales, metersPerPixel: number): number {
  return Math.min(1, Math.max(0, (from - metersPerPixel) / (from - to)));
}

/** A line's points side by side, each the shorter way around the world from the one before. */
function lineOf(kind: StreetKind, name: string | undefined, points: readonly (readonly [number, number])[]): StreetLine {
  const xy = new Float64Array(points.length * 2);
  const along = new Float64Array(points.length);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  points.forEach(([lon, lat], i) => {
    const x = (xy[2 * i] = i ? nearestX(projectX(lon), xy[2 * i - 2]!) : projectX(lon));
    const y = (xy[2 * i + 1] = projectY(lat));
    if (i) along[i] = along[i - 1]! + Math.hypot(x - xy[2 * i - 2]!, y - xy[2 * i - 1]!);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  });
  return { kind, ...(name && { name }), xy, along, box: { minX, minY, maxX, maxY } };
}

/** The same streets with each line moved by whole worlds to where it is nearest world x `near`. */
export function streetsBeside(streets: Streets, near: number): Streets {
  const lines = streets.lines.map((line) => {
    const middle = (line.box.minX + line.box.maxX) / 2;
    const dx = nearestX(middle, near) - middle;
    if (!dx) return line;
    return { ...line, xy: line.xy.map((v, i) => (i % 2 ? v : v + dx)), box: { ...line.box, minX: line.box.minX + dx, maxX: line.box.maxX + dx } };
  });
  return lines.every((line, i) => line === streets.lines[i]) ? streets : { ...streets, lines, box: boxOf(lines) };
}

const boxOf = (lines: readonly StreetLine[]): Box =>
  lines.reduce<Box>(
    (b, l) => ({ minX: Math.min(b.minX, l.box.minX), minY: Math.min(b.minY, l.box.minY), maxX: Math.max(b.maxX, l.box.maxX), maxY: Math.max(b.maxY, l.box.maxY) }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  );

/** A streets file read from its JSON, or null when it is not a streets file this viewer knows. */
export function readStreets(json: unknown): Streets | null {
  const parsed = BundleStreetsReader.safeParse(json);
  if (!parsed.success || !parsed.data.lines.length) return null;
  const lines = parsed.data.lines.map((line) => lineOf(line.kind, line.name, line.points));
  return { credit: parsed.data.credit, lines, box: boxOf(lines) };
}

/** Fetches the streets file at a bundle path. Null, without fetching, for a path outside the bundle; null for any failure. */
export async function loadStreets(fetch: typeof globalThis.fetch, manifestUrl: string, path: string): Promise<Streets | null> {
  const url = bundleUrl(manifestUrl, path);
  if (!url) return null;
  try {
    const response = await fetch(url, { credentials: 'same-origin' });
    return response.ok ? readStreets(await response.json()) : null;
  } catch {
    return null;
  }
}

/** A place on the ground with a streets file, at its world position. */
export interface StreetsSite {
  streets: string;
  x: number;
  y: number;
}

/**
 * The streets files a view calls for: those of places within `STREETS_REACH` of `view`, a world
 * box at latitude `lat`, in the copy of the world nearest it, when the map is close enough for
 * through roads to show. Each once, in the order given.
 */
export function streetsWanted(sites: readonly StreetsSite[], view: Box, metersPerPixel: number, lat: number): string[] {
  if (metersPerPixel >= STREET_SCALES.major.from) return [];
  const reach = worldLength(STREETS_REACH, lat);
  const middle = (view.minX + view.maxX) / 2;
  const near = (s: StreetsSite) => {
    const x = nearestX(s.x, middle);
    return x >= view.minX - reach && x <= view.maxX + reach && s.y >= view.minY - reach && s.y <= view.maxY + reach;
  };
  return [...new Set(sites.filter(near).map((s) => s.streets))];
}

/** The credits of the files drawn, each once, sorted, leaving out blank ones. */
export function creditsOf(drawn: readonly Streets[]): string[] {
  return [...new Set(drawn.map((s) => s.credit.trim()).filter(Boolean))].sort();
}
