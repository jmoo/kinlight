/**
 * The base map under the ground: land, lakes, borders, rivers and names from Natural Earth,
 * written by `scripts/basemap.mjs` into `basemap.json`. Change the two together.
 *
 * The file is `{ format, version, source, scale, land, lakes, countryBorders, regionBorders,
 * rivers, names }`. Coordinates are integers on a grid of `scale` units per degree. A path is a
 * flat array `[lon0, lat0, dlon1, dlat1, …]`: the first point absolute, each later one as the
 * difference from the point before it. An area is an array of paths, an outer ring then its
 * holes; rings are stored open, with at least three points. A name is
 * `{ name, kind, rank, at: [lon, lat] }`.
 */

export const BASEMAP_FORMAT = 'kinlight-basemap';
export const BASEMAP_VERSION = 1;

/** Degrees; `west <= east` and `south <= north`. */
export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface Path {
  /** Interleaved longitude and latitude in degrees: `[lon0, lat0, lon1, lat1, …]`. */
  points: Float32Array;
  bounds: Bounds;
}

/** A polygon to fill with the even-odd rule: the outer ring, then its holes, each implicitly closed. */
export interface Area {
  rings: Path[];
  /** The outer ring's bounds. */
  bounds: Bounds;
}

export type NameKind = 'country' | 'region' | 'marine';

export interface BasemapName {
  /** As Natural Earth spells it in English. */
  name: string;
  /** `region` is a first-level division such as a US state. */
  kind: NameKind;
  /**
   * Natural Earth's `min_label`: the web-map zoom level (0 shows the world in 256 pixels) from
   * which the label is worth showing. Lower is more prominent.
   */
  rank: number;
  lon: number;
  lat: number;
}

export interface Basemap {
  /** Credit for the data. */
  source: string;
  land: Area[];
  lakes: Area[];
  countryBorders: Path[];
  regionBorders: Path[];
  rivers: Path[];
  /** Most prominent first. */
  names: BasemapName[];
}

const KINDS: readonly NameKind[] = ['country', 'region', 'marine'];

function fail(where: string, problem: string): never {
  throw new Error(`basemap ${where}: ${problem}`);
}

function list(value: unknown, where: string): unknown[] {
  if (!Array.isArray(value)) fail(where, 'is not a list');
  return value;
}

function degrees(x: unknown, y: unknown, scale: number, where: string): [number, number] {
  if (!Number.isInteger(x) || !Number.isInteger(y)) fail(where, 'holds a coordinate that is not an integer');
  const lon = (x as number) / scale;
  const lat = (y as number) / scale;
  if (Math.abs(lon) > 180 || Math.abs(lat) > 90) fail(where, `leaves the globe at ${lon}, ${lat}`);
  return [lon, lat];
}

function decodePath(value: unknown, scale: number, minPoints: number, where: string): Path {
  const flat = list(value, where);
  if (flat.length % 2 !== 0 || flat.length < minPoints * 2) fail(where, `needs at least ${minPoints} points`);
  const points = new Float32Array(flat.length);
  const bounds = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
  let x = 0;
  let y = 0;
  for (let i = 0; i < flat.length; i += 2) {
    const [dx, dy] = [flat[i], flat[i + 1]];
    if (!Number.isInteger(dx) || !Number.isInteger(dy)) fail(where, 'holds a coordinate that is not an integer');
    x += dx as number;
    y += dy as number;
    const [lon, lat] = degrees(x, y, scale, where).map(Math.fround) as [number, number];
    points[i] = lon;
    points[i + 1] = lat;
    bounds.west = Math.min(bounds.west, lon);
    bounds.east = Math.max(bounds.east, lon);
    bounds.south = Math.min(bounds.south, lat);
    bounds.north = Math.max(bounds.north, lat);
  }
  return { points, bounds };
}

function decodeArea(value: unknown, scale: number, where: string): Area {
  const rings = list(value, where).map((ring, i) => decodePath(ring, scale, 3, `${where} ring ${i}`));
  if (!rings[0]) fail(where, 'has no rings');
  return { rings, bounds: rings[0].bounds };
}

function decodeName(value: unknown, scale: number, where: string): BasemapName {
  if (typeof value !== 'object' || value === null) fail(where, 'is not an object');
  const { name, kind, rank, at } = value as Record<string, unknown>;
  if (typeof name !== 'string' || !name) fail(where, 'has no name');
  if (!KINDS.includes(kind as NameKind)) fail(where, `has an unknown kind ${String(kind)}`);
  if (typeof rank !== 'number' || !Number.isFinite(rank)) fail(where, 'has no rank');
  const point = list(at, where);
  if (point.length !== 2) fail(where, 'needs exactly one point');
  const [lon, lat] = degrees(point[0], point[1], scale, where);
  return { name, kind: kind as NameKind, rank, lon, lat };
}

/** Reads the parsed `basemap.json`. Throws on anything that is not a whole file of this version. */
export function decodeBasemap(value: unknown): Basemap {
  if (typeof value !== 'object' || value === null) fail('file', 'is not an object');
  const file = value as Record<string, unknown>;
  if (file.format !== BASEMAP_FORMAT) fail('file', 'is not a Kinlight base map');
  if (file.version !== BASEMAP_VERSION) fail('file', `has version ${String(file.version)}, not ${BASEMAP_VERSION}`);
  const { scale, source } = file;
  if (typeof scale !== 'number' || !Number.isInteger(scale) || scale <= 0) fail('scale', 'is not a positive integer');
  if (typeof source !== 'string') fail('source', 'is missing');
  const areas = (key: string) => list(file[key], key).map((a, i) => decodeArea(a, scale, `${key} ${i}`));
  const paths = (key: string) => list(file[key], key).map((p, i) => decodePath(p, scale, 2, `${key} ${i}`));
  return {
    source,
    land: areas('land'),
    lakes: areas('lakes'),
    countryBorders: paths('countryBorders'),
    regionBorders: paths('regionBorders'),
    rivers: paths('rivers'),
    names: list(file.names, 'names').map((n, i) => decodeName(n, scale, `names ${i}`)),
  };
}
