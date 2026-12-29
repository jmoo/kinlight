import { projectBounds, projectPoints, projectX, projectY } from '../core/geo.js';
import type { Box } from '../core/world.js';
import { type Area, type Basemap, decodeBasemap, type NameKind, type Path } from './basemap.js';
import url from './basemap.json?url';

/** A line of the base map in world units: interleaved `[x0, y0, x1, y1, …]`. */
export interface LandPath {
  xy: Float32Array;
  box: Box;
}

/** An area of the base map in world units: its outline, then its holes. */
export interface LandArea {
  rings: Float32Array[];
  box: Box;
}

export interface LandName {
  name: string;
  kind: NameKind;
  /** The web-map zoom from which it is worth showing; lower is more prominent. */
  rank: number;
  x: number;
  y: number;
}

/** The base map projected into world units once, for drawing every frame. */
export interface Land {
  source: string;
  land: LandArea[];
  lakes: LandArea[];
  countryBorders: LandPath[];
  regionBorders: LandPath[];
  rivers: LandPath[];
  names: LandName[];
}

const path = (p: Path): LandPath => ({ xy: projectPoints(p.points), box: projectBounds(p.bounds) });
const area = (a: Area): LandArea => ({ rings: a.rings.map((r) => projectPoints(r.points)), box: projectBounds(a.bounds) });

export function projectLand(map: Basemap): Land {
  return {
    source: map.source,
    land: map.land.map(area),
    lakes: map.lakes.map(area),
    countryBorders: map.countryBorders.map(path),
    regionBorders: map.regionBorders.map(path),
    rivers: map.rivers.map(path),
    names: map.names.map((n) => ({ name: n.name, kind: n.kind, rank: n.rank, x: projectX(n.lon), y: projectY(n.lat) })),
  };
}

let loading: Promise<Land> | null = null;

/** Fetches the base map shipped with the viewer, once. A failed fetch may be tried again. */
export function loadLand(): Promise<Land> {
  loading ??= fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`the base map answered ${response.status}`);
      return response.json() as Promise<unknown>;
    })
    .then((json) => projectLand(decodeBasemap(json)))
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}
