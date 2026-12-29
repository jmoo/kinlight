import { EARTH_RADIUS, MAX_LATITUDE, projectX, projectY, unprojectY } from '@kinlight/schema';
import type { Bounds } from '../ground/basemap.js';
import type { Box } from './world.js';

export { EARTH_RADIUS, MAX_LATITUDE, projectX, projectY };

/** A point in the ground's world coordinates, Web Mercator meters with y negated; see `projectX` and `projectY` in the schema. */
export interface Point {
  x: number;
  y: number;
}

const RAD = Math.PI / 180;

export function project(lon: number, lat: number): Point {
  return { x: projectX(lon), y: projectY(lat) };
}

/** Longitude and latitude in degrees. */
export function unproject(x: number, y: number): { lon: number; lat: number } {
  return { lon: x / EARTH_RADIUS / RAD, lat: unprojectY(y) };
}

/** The world length of `meters` of ground at latitude `lat`, east-west or north-south alike. */
export function worldLength(meters: number, lat: number): number {
  return meters / Math.cos(Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat)) * RAD);
}

export function projectBounds(b: Bounds): Box {
  return { minX: projectX(b.west), minY: projectY(b.north), maxX: projectX(b.east), maxY: projectY(b.south) };
}

export function unprojectBox(box: Box): Bounds {
  const sw = unproject(box.minX, box.maxY);
  const ne = unproject(box.maxX, box.minY);
  return { west: sw.lon, south: sw.lat, east: ne.lon, north: ne.lat };
}

/**
 * Interleaved `[lon0, lat0, lon1, lat1, …]` in degrees to interleaved `[x0, y0, x1, y1, …]` world
 * units. Float32 keeps world units only to about two meters far from the origin.
 */
export function projectPoints(points: Float32Array): Float32Array {
  const out = new Float32Array(points.length);
  for (let i = 0; i < points.length; i += 2) {
    out[i] = projectX(points[i]!);
    out[i + 1] = projectY(points[i + 1]!);
  }
  return out;
}
