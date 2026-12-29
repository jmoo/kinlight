/**
 * The ground's world coordinates are Web Mercator meters (EPSG:3857) with y negated, so north
 * is up on a canvas whose y grows downward: x = R·λ, y = −R·atanh(sin φ). One world unit is
 * one meter of ground on the equator and cos φ meters at latitude φ.
 */

/** The sphere's radius, in meters. */
export const EARTH_RADIUS = 6378137;
/** Where the Mercator square ends, in degrees. Latitudes beyond it are clamped to it. */
export const MAX_LATITUDE = 85.0511287798066;

const RAD = Math.PI / 180;

export function projectX(lon: number): number {
  return EARTH_RADIUS * lon * RAD;
}

export function projectY(lat: number): number {
  const phi = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat)) * RAD;
  return -EARTH_RADIUS * Math.atanh(Math.sin(phi));
}

/** Latitude in degrees of a world y. */
export function unprojectY(y: number): number {
  return (2 * Math.atan(Math.exp(-y / EARTH_RADIUS)) - Math.PI / 2) / RAD;
}

/** Meters of ground in one world unit at world y. */
export function groundScale(y: number): number {
  return Math.cos(unprojectY(y) * RAD);
}
