import { EXTENT_PAD, Lat, Lon, PLACE_SPAN, type BundleAreaPiece, type BundleStreetLine, type PlaceKind, type StreetKind } from '@kinlight/schema';
import { z } from 'zod';
import { compareLines, roundLine } from './compile/streets.js';
import { VERSION } from './version.js';

export const OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';
export const OSM_CREDIT = '© OpenStreetMap contributors';

/** Seconds the server may spend on one query. */
const QUERY_TIMEOUT = 120;
/** Milliseconds between one request's answer and the next request. */
const PAUSE = 5_000;

/** Meters across: the close box of a town, city or port, and the most either box may be. */
const CLOSE_SPAN = 6_000;
const CLOSE_MAX = 12_000;
const WIDE_MAX = 60_000;
/** Douglas-Peucker tolerance, in meters, for a line that reaches the close box and for one that does not. */
export const FINE = 3;
export const COARSE = 15;

const METERS_PER_DEGREE = 111_320;

/** Degrees. A box across the 180° line runs past 180 or -180: `halves` gives it as the world numbers it. */
export interface Box {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface StreetBoxes {
  /** Every road, street and track is taken here, with streams. */
  close: Box;
  /** Only through roads and large water are taken here. Contains `close`. */
  wide: Box;
}

/** A place within the one fetched, at any depth: its kind, and its position or its land. */
export interface PlaceInside {
  kind?: PlaceKind | undefined;
  lat?: number;
  lon?: number;
  area?: readonly BundleAreaPiece[];
}

/** Meters east and north of a center. */
interface Local {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const square = (meters: number): Local => ({ minX: -meters / 2, minY: -meters / 2, maxX: meters / 2, maxY: meters / 2 });
const union = (a: Local, b: Local): Local => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) });
const pad = (box: Local): Local => {
  const margin = EXTENT_PAD * Math.max(box.maxX - box.minX, box.maxY - box.minY);
  return { minX: box.minX - margin, minY: box.minY - margin, maxX: box.maxX + margin, maxY: box.maxY + margin };
};
const cap = (box: Local, meters: number): Local => {
  const half = meters / 2;
  return { minX: Math.max(box.minX, -half), minY: Math.max(box.minY, -half), maxX: Math.min(box.maxX, half), maxY: Math.min(box.maxY, half) };
};

/** The longitude of the same meridian within half a turn of `near`, so it can lie past 180 or -180. */
const beside = (lon: number, near: number) => lon - 360 * Math.round((lon - near) / 360);
const middle = (box: Box) => (box.west + box.east) / 2;
/** The longitude between -180 and 180. */
const wrapped = (lon: number) => (lon > 180 ? lon - 360 : lon < -180 ? lon + 360 : lon);

/** The box with its longitudes between -180 and 180: as it is, or its two parts when it is across the 180° line. */
export function halves(box: Box): Box[] {
  const turn = box.west >= 180 ? -360 : box.east <= -180 ? 360 : 0;
  const west = round4(box.west + turn);
  const east = round4(box.east + turn);
  if (east > 180) return [{ ...box, west, east: 180 }, { ...box, west: -180, east: round4(east - 360) }];
  if (west < -180) return [{ ...box, west: round4(west + 360), east: 180 }, { ...box, west: -180, east }];
  return [{ ...box, west, east }];
}

/** The box around a place's land, on the side of the 180° line that `lon`, or else the land's first position, is on. */
function extentOf(area: readonly BundleAreaPiece[] | undefined, lon: number | undefined): Box | null {
  const outline = (area ?? []).flatMap((piece) => piece.rings[0]!);
  if (!outline.length) return null;
  const near = lon ?? outline[0]![0];
  const lons = outline.map(([x]) => beside(x, near));
  const lats = outline.map(([, lat]) => lat);
  return { south: Math.min(...lats), west: Math.min(...lons), north: Math.max(...lats), east: Math.max(...lons) };
}

/** Meters east and north of a center, and back to degrees. */
interface Frame {
  lat: number;
  lon: number;
  local(box: Box): Local;
  degrees(box: Local): Box;
}

/** Centered on the place's position, or on its land's extent as the viewer places it; null when it has neither. */
function frameOf(lat: number | undefined, lon: number | undefined, extent: Box | null): Frame | null {
  const center = lat !== undefined && lon !== undefined ? { lat, lon } : extent ? { lat: (extent.south + extent.north) / 2, lon: (extent.west + extent.east) / 2 } : null;
  if (!center) return null;
  const xPerDegree = METERS_PER_DEGREE * Math.cos((center.lat * Math.PI) / 180);
  return {
    ...center,
    local: (box) => {
      const turn = beside(middle(box), center.lon) - middle(box);
      return {
        minX: (box.west + turn - center.lon) * xPerDegree,
        maxX: (box.east + turn - center.lon) * xPerDegree,
        minY: (box.south - center.lat) * METERS_PER_DEGREE,
        maxY: (box.north - center.lat) * METERS_PER_DEGREE,
      };
    },
    degrees: (box) => ({
      south: Math.max(-90, center.lat + box.minY / METERS_PER_DEGREE),
      west: center.lon + box.minX / xPerDegree,
      north: Math.min(90, center.lat + box.maxY / METERS_PER_DEGREE),
      east: center.lon + box.maxX / xPerDegree,
    }),
  };
}

/** A place's own land, padded, in its frame; the empty box at its center when it has none. */
function paddedLand(frame: Frame, extent: Box | null): Local {
  return extent ? pad(frame.local(extent)) : square(0);
}

/** The close box a place gets on its own: `CLOSE_SPAN` across, or its kind's span when that is smaller, grown to its padded land. */
function ownClose(kind: PlaceKind, frame: Frame, extent: Box | null): Local {
  return union(square(Math.min(CLOSE_SPAN, PLACE_SPAN[kind])), paddedLand(frame, extent));
}

/**
 * The two boxes fetched around a place. The close box is the union of the close box the place
 * gets on its own and the close box each place inside it would get on its own; the wide box is
 * the place's kind's span, grown to its padded land and the close box. Each is capped about the
 * place's center, so a place inside that lies beyond the cap is left partly or wholly outside.
 */
export function streetBoxes(place: { kind?: PlaceKind | undefined; lat?: number; lon?: number }, area?: readonly BundleAreaPiece[], inside: readonly PlaceInside[] = []): StreetBoxes {
  const extent = extentOf(area, place.lon);
  const frame = frameOf(place.lat, place.lon, extent)!;
  let close = ownClose(place.kind ?? 'other', frame, extent);
  for (const other of inside) {
    const otherExtent = extentOf(other.area, other.lon);
    const otherFrame = frameOf(other.lat, other.lon, otherExtent);
    if (otherFrame) close = union(close, frame.local(otherFrame.degrees(ownClose(other.kind ?? 'other', otherFrame, otherExtent))));
  }
  close = cap(close, CLOSE_MAX);
  const wide = cap(union(union(square(PLACE_SPAN[place.kind ?? 'other']), paddedLand(frame, extent)), close), WIDE_MAX);
  const rounded = (box: Local): Box => {
    const { south, west, north, east } = frame.degrees(box);
    return { south: round4(south), west: round4(west), north: round4(north), east: round4(east) };
  };
  return { close: rounded(close), wide: rounded(wide) };
}

/** The ids of the places within this one, at any depth, sorted. */
export function placesInside(places: Readonly<Record<string, { within?: string }>>, id: string): string[] {
  return Object.keys(places)
    .filter((other) => {
      const seen = new Set<string>([other]);
      for (let up = places[other]!.within; up !== undefined && !seen.has(up); up = places[up]?.within) {
        if (up === id) return true;
        seen.add(up);
      }
      return false;
    })
    .sort();
}

/**
 * The ids of the places within this one, at any depth, whose point lies outside `close`, sorted.
 * A place without a point is left out, and so is one that names its own `streets`, or lies within
 * a place inside this one that does.
 */
export function placesBeyond(
  places: Readonly<Record<string, { within?: string; streets?: string; lat?: number; lon?: number }>>,
  id: string,
  close: Box,
): string[] {
  return placesInside(places, id).filter((other) => {
    const { lat, lon } = places[other]!;
    if (lat === undefined || lon === undefined || inside([beside(lon, middle(close)), lat], close)) return false;
    // `placesInside` guarantees this walk reaches `id`.
    for (let up = other; up !== id; up = places[up]!.within!) if (places[up]!.streets !== undefined) return false;
    return true;
  });
}

const round4 = (degrees: number) => Math.round(degrees * 1e4) / 1e4;

interface Rule {
  /** Every key must have one of its values. */
  tags: Readonly<Record<string, readonly string[]>>;
  kind: StreetKind;
  box: keyof StreetBoxes;
  /** Also take relations, whose member ways are the outline of an area. */
  relations?: true;
}

/** What is fetched, and as what. An element takes the first rule it matches. */
const RULES: readonly Rule[] = [
  { tags: { highway: ['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link'] }, kind: 'major', box: 'wide' },
  { tags: { highway: ['tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'pedestrian'] }, kind: 'minor', box: 'close' },
  { tags: { highway: ['track'] }, kind: 'track', box: 'close' },
  { tags: { waterway: ['river', 'canal', 'riverbank'] }, kind: 'water', box: 'wide' },
  { tags: { natural: ['coastline'] }, kind: 'water', box: 'wide' },
  { tags: { natural: ['water'], water: ['river', 'canal'] }, kind: 'water', box: 'wide', relations: true },
  { tags: { waterway: ['stream'] }, kind: 'water', box: 'close' },
];

const bbox = ({ south, west, north, east }: Box) => `(${south},${west},${north},${east})`;

function selector(tags: Rule['tags']): string {
  return Object.entries(tags)
    .map(([key, values]) => (values.length === 1 ? `["${key}"="${values[0]}"]` : `["${key}"~"^(${values.join('|')})$"]`))
    .join('');
}

/** The Overpass QL query for one place. */
export function overpassQuery(boxes: StreetBoxes): string {
  const lines = RULES.flatMap((rule) =>
    halves(boxes[rule.box]).flatMap((box) => {
      const statement = `${selector(rule.tags)}${bbox(box)};`;
      return rule.relations ? [`way${statement}`, `relation${statement}`] : [`way${statement}`];
    }),
  );
  return `[out:json][timeout:${QUERY_TIMEOUT}];\n(\n${lines.map((line) => `  ${line}`).join('\n')}\n);\nout geom;\n`;
}

const Geometry = z.array(z.object({ lat: Lat, lon: Lon }).nullable());
const OverpassResponse = z.object({
  remark: z.string().optional(),
  elements: z.array(
    z.object({
      type: z.string(),
      id: z.number(),
      tags: z.record(z.string(), z.string()).optional(),
      geometry: Geometry.optional(),
      members: z.array(z.object({ geometry: Geometry.optional() })).optional(),
    }),
  ),
});
type Element = z.infer<typeof OverpassResponse>['elements'][number];

export class OverpassError extends Error {}

type Point = [lon: number, lat: number];

function ruleFor(element: Element): Rule | undefined {
  if (element.type !== 'way' && element.type !== 'relation') return undefined;
  const tags = element.tags ?? {};
  return RULES.find(
    (rule) => (element.type === 'way' || rule.relations) && Object.entries(rule.tags).every(([key, values]) => tags[key] !== undefined && values.includes(tags[key]!)),
  );
}

/** Runs of known positions, on the side of the 180° line that `near` is on; a `null` position, outside what the server returned, breaks a line. */
function runs(geometry: z.infer<typeof Geometry>, near: number): Point[][] {
  const out: Point[][] = [[]];
  for (const position of geometry) {
    if (position) out[out.length - 1]!.push([beside(position.lon, near), position.lat]);
    else out.push([]);
  }
  return out.filter((run) => run.length >= 2);
}

/**
 * The street lines in an Overpass answer to `overpassQuery(boxes)`: joined end to end where
 * they share a kind and a name, cut to their box, simplified, rounded, and sorted as a bundle's.
 */
export function streetLines(body: unknown, boxes: StreetBoxes): BundleStreetLine[] {
  const response = OverpassResponse.safeParse(body);
  if (!response.success) throw new OverpassError('answered with something that is not an Overpass result');
  if (response.data.remark && /error/i.test(response.data.remark)) throw new OverpassError(`could not finish the query (${response.data.remark.trim()})`);

  const groups = new Map<string, { kind: StreetKind; name?: string; box: keyof StreetBoxes; lines: Point[][] }>();
  const elements = [...response.data.elements].sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : a.id - b.id));
  for (const element of elements) {
    const rule = ruleFor(element);
    if (!rule) continue;
    const name = element.tags?.name;
    const key = JSON.stringify([rule.kind, name ?? null, rule.box]);
    const group = groups.get(key) ?? groups.set(key, { kind: rule.kind, ...(name !== undefined && { name }), box: rule.box, lines: [] }).get(key)!;
    const geometries = element.type === 'way' ? [element.geometry ?? []] : (element.members ?? []).map((member) => member.geometry ?? []);
    for (const geometry of geometries) for (const run of runs(geometry, middle(boxes.wide))) group.lines.push(run);
  }

  const out: BundleStreetLine[] = [];
  for (const { kind, name, box, lines } of groups.values()) {
    for (const joined of joinLines(lines)) {
      for (const piece of clip(joined, boxes[box])) {
        const tolerance = piece.some((point) => inside(point, boxes.close)) ? FINE : COARSE;
        const points = roundLine(simplify(piece, tolerance).map(([lon, lat]) => [wrapped(lon), lat]));
        if (points.length >= 2) out.push({ kind, ...(name !== undefined && { name }), points });
      }
    }
  }
  return out.sort(compareLines);
}

const pointKey = ([lon, lat]: Point) => `${lon},${lat}`;

/** Lines joined wherever one ends where another starts or ends, in the order given. */
function joinLines(lines: readonly Point[][]): Point[][] {
  /** The lines that start or end at each point, those before `from` all used. */
  const ends = new Map<string, { lines: number[]; from: number }>();
  lines.forEach((line, i) => {
    for (const point of [line[0]!, line[line.length - 1]!]) (ends.get(pointKey(point)) ?? ends.set(pointKey(point), { lines: [], from: 0 }).get(pointKey(point))!).lines.push(i);
  });
  const used = new Set<number>();
  const next = (point: Point) => {
    const here = ends.get(pointKey(point))!;
    while (here.from < here.lines.length && used.has(here.lines[here.from]!)) here.from++;
    return here.lines[here.from];
  };
  const out: Point[][] = [];
  lines.forEach((line, i) => {
    if (used.has(i)) return;
    used.add(i);
    const joined = [...line];
    for (let side = 0; side < 2; side++) {
      for (let j = next(joined[joined.length - 1]!); j !== undefined; j = next(joined[joined.length - 1]!)) {
        used.add(j);
        const other = lines[j]!;
        const forward = pointKey(other[0]!) === pointKey(joined[joined.length - 1]!);
        for (let k = 1; k < other.length; k++) joined.push(other[forward ? k : other.length - 1 - k]!);
      }
      joined.reverse();
    }
    out.push(joined);
  });
  return out;
}

const inside = ([lon, lat]: Point, box: Box) => lon >= box.west && lon <= box.east && lat >= box.south && lat <= box.north;

const touches = (a: Point, b: Point, box: Box) =>
  Math.max(a[0], b[0]) >= box.west && Math.min(a[0], b[0]) <= box.east && Math.max(a[1], b[1]) >= box.south && Math.min(a[1], b[1]) <= box.north;

/** The runs of a line whose segments reach into the box, each keeping the position just outside it. */
function clip(line: readonly Point[], box: Box): Point[][] {
  const out: Point[][] = [];
  let run: Point[] = [];
  for (let i = 1; i < line.length; i++) {
    if (touches(line[i - 1]!, line[i]!, box)) {
      if (!run.length) run.push(line[i - 1]!);
      run.push(line[i]!);
    } else if (run.length) {
      out.push(run);
      run = [];
    }
  }
  if (run.length) out.push(run);
  return out;
}

/** Douglas-Peucker: the fewest positions that keep the line within `meters` of where it was. */
export function simplify(line: readonly Point[], meters: number): Point[] {
  if (line.length <= 2) return [...line];
  const xScale = METERS_PER_DEGREE * Math.cos((line[0]![1] * Math.PI) / 180);
  const xy = line.map(([lon, lat]) => [lon * xScale, lat * METERS_PER_DEGREE] as const);
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    const [ax, ay] = xy[first]!;
    const [bx, by] = xy[last]!;
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy);
    let farthest = -1;
    let distance = meters;
    for (let i = first + 1; i < last; i++) {
      const [px, py] = xy[i]!;
      const d = length === 0 ? Math.hypot(px - ax, py - ay) : Math.abs(dx * (ay - py) - dy * (ax - px)) / length;
      if (d > distance) {
        distance = d;
        farthest = i;
      }
    }
    if (farthest < 0) continue;
    keep[farthest] = 1;
    stack.push([first, farthest], [farthest, last]);
  }
  return line.filter((_, i) => keep[i]);
}

/** A streets file as written to the family folder: GeoJSON, one feature per line of text. */
export function streetsGeoJson(lines: readonly BundleStreetLine[], credit: string): string {
  const features = lines.map(({ kind, name, points }) =>
    JSON.stringify({ type: 'Feature', properties: { kind, ...(name !== undefined && { name }) }, geometry: { type: 'LineString', coordinates: points } }),
  );
  const body = features.length ? `\n${features.join(',\n')}\n` : '';
  return `{"type":"FeatureCollection","credit":${JSON.stringify(credit)},"features":[${body}]}\n`;
}

/** Sends one query to an Overpass server and returns its parsed answer. Tests substitute a fake. */
export type Overpass = (endpoint: string, query: string) => Promise<unknown>;

/** The most bytes read of one answer. */
const ANSWER_MAX = 64 * 1024 * 1024;

async function readAnswer(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > ANSWER_MAX) throw new OverpassError(`answered with more than ${ANSWER_MAX / 1024 / 1024} MB, too much to be streets`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function refusal(status: number): string {
  if (status >= 300 && status < 400) return `passed the request on to another address, which kinlight does not follow (HTTP ${status})`;
  if (status === 429) return 'has had too many requests (HTTP 429)';
  if (status === 502 || status === 503 || status === 504) return `is busy or ran out of time (HTTP ${status})`;
  return `refused the request (HTTP ${status})`;
}

/** The real client: one request at a time, `PAUSE` apart, identifying itself only as `kinlight/<version>`. */
export function overpassHttp(): Overpass {
  let last = 0;
  return async (endpoint, query) => {
    const wait = last + PAUSE - Date.now();
    if (last && wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          redirect: 'manual',
          headers: { 'User-Agent': `kinlight/${VERSION}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout((QUERY_TIMEOUT + 60) * 1000),
        });
      } catch (error) {
        const timedOut = error instanceof Error && error.name === 'TimeoutError';
        throw new OverpassError(timedOut ? 'did not answer in time' : `could not be reached (${error instanceof Error ? error.message : String(error)})`);
      }
      if (!response.ok) throw new OverpassError(refusal(response.status));
      try {
        return JSON.parse(await readAnswer(response));
      } catch (error) {
        if (error instanceof OverpassError) throw error;
        throw new OverpassError('answered with something that is not JSON');
      }
    } finally {
      last = Date.now();
    }
  };
}
