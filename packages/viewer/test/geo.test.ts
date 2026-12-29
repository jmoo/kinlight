import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS, MAX_LATITUDE, project, projectBounds, projectPoints, unproject, unprojectBox, worldLength } from '../src/core/geo.js';

const EDGE = 20037508.342789244;

describe('the ground projection', () => {
  it('puts the equator and the prime meridian at the origin', () => {
    const { x, y } = project(0, 0);
    expect(Math.abs(x) + Math.abs(y)).toBe(0);
  });

  it('puts the antimeridian and the Mercator limit at the edge of the square, north up', () => {
    const corner = project(180, MAX_LATITUDE);
    expect(corner.x).toBeCloseTo(EDGE, 3);
    expect(corner.y).toBeCloseTo(-EDGE, 3);
    expect(project(-180, -MAX_LATITUDE).y).toBeCloseTo(EDGE, 3);
  });

  it('clamps latitudes beyond the Mercator limit', () => {
    expect(project(0, 90).y).toBeCloseTo(-EDGE, 3);
    expect(project(0, -90).y).toBeCloseTo(EDGE, 3);
  });

  it('round-trips a longitude and latitude', () => {
    for (const [lon, lat] of [
      [-73.93, 41.79],
      [151.2, -33.87],
      [0, 0],
      [-179.9, 84],
    ] as const) {
      const p = project(lon, lat);
      const back = unproject(p.x, p.y);
      expect(back.lon).toBeCloseTo(lon, 9);
      expect(back.lat).toBeCloseTo(lat, 9);
    }
  });

  it('keeps shapes: equal ground steps north and east come out the same world length', () => {
    const meters = 100;
    for (const lat of [30, 55]) {
      const dLat = (meters / EARTH_RADIUS) * (180 / Math.PI);
      const dLon = dLat / Math.cos((lat * Math.PI) / 180);
      const up = project(10, lat - dLat / 2).y - project(10, lat + dLat / 2).y;
      const across = project(10 + dLon, lat).x - project(10, lat).x;
      expect(up / across, `at ${lat}°`).toBeCloseTo(1, 5);
      expect(across / worldLength(meters, lat), `at ${lat}°`).toBeCloseTo(1, 5);
    }
  });

  it('projects bounds to a world box with north at the top, and back', () => {
    const bounds = { west: -74, south: 41, east: -73, north: 42 };
    const box = projectBounds(bounds);
    expect(box.minY).toBeLessThan(box.maxY);
    expect(box.minY).toBeCloseTo(project(-74, 42).y, 6);
    expect(box.maxX).toBeCloseTo(project(-73, 41).x, 6);
    const back = unprojectBox(box);
    for (const key of ['west', 'south', 'east', 'north'] as const) expect(back[key], key).toBeCloseTo(bounds[key], 9);
  });

  it('projects interleaved points in one pass', () => {
    const out = projectPoints(new Float32Array([0, 0, 90, 45]));
    expect(out).toHaveLength(4);
    expect(out[0]).toBe(0);
    expect(out[2]).toBeCloseTo(EDGE / 2, -1);
    expect(out[3]).toBeCloseTo(-5621521.486, -1);
  });
});
