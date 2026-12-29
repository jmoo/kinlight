// Writes src/ground/basemap.json from Natural Earth 1:50m. Run by hand from the repository root:
//   nix develop -c node packages/viewer/scripts/basemap.mjs
// The encoding is described, and read, in src/ground/basemap.ts; change both together.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TAG = 'v5.1.2';
const SOURCE = `Natural Earth 1:50m ${TAG}, public domain`;
const FILES = {
  land: ['ne_50m_land.geojson', 'e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b'],
  lakes: ['ne_50m_lakes.geojson', 'd350b75978b26fe839b797c2c529b2fb8f47fb3983c03f4964e36d5df9378a52'],
  countryBorders: [
    'ne_50m_admin_0_boundary_lines_land.geojson',
    '2faac4f6b34386f3d21b6e018cf151f241f00e5c936d44dd17d7d9bfb147fa48',
  ],
  regionBorders: [
    'ne_50m_admin_1_states_provinces_lines.geojson',
    '72cca93c850d412628a5da4bc5ebfe21ba4d376eb34611bde6b623ee73f0fdcf',
  ],
  rivers: ['ne_50m_rivers_lake_centerlines.geojson', 'f286e0ce978fde999ca2d7a78c764be08542e19b63cded52b05c12d5173ccc51'],
  countries: ['ne_50m_admin_0_countries.geojson', '3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb'],
  regions: ['ne_50m_admin_1_states_provinces.geojson', '69a0e06e640b2d505858ae1cb63034e4677f3000b35a98e16312932b98c426b9'],
  marine: ['ne_50m_geography_marine_polys.geojson', '6fe58083e0cc5c7fad9e396970e28a8580bbd8770cfa4d1d7b5a34423e912f97'],
};

/** Grid units per degree. */
const SCALE = 100;
/** Douglas–Peucker tolerance, km. */
const TOLERANCE = 2;
/** Smaller land and lake polygons are dropped, km². */
const MIN_LAND = 30;
const MIN_LAKE = 400;
/** Region names the source data garbles, corrected. */
const REGION_NAMES = { 'Maga Buryatdan': 'Magadan' };
const MARINE_SKIPPED = new Set(['river', 'reef']);

const KM_PER_DEGREE = 111.2;
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ground', 'basemap.json');
const cache = join(tmpdir(), 'kinlight-basemap', TAG);

async function source(key) {
  const [name, sha256] = FILES[key];
  const path = join(cache, name);
  const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
  let bytes = await readFile(path).catch(() => null);
  if (!bytes || digest(bytes) !== sha256) {
    const url = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${TAG}/geojson/${name}`;
    const response = await fetch(url, { headers: { 'User-Agent': 'kinlight-basemap' } });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
    if (digest(bytes) !== sha256) throw new Error(`${name}: SHA-256 is ${digest(bytes)}, expected ${sha256}`);
    await mkdir(cache, { recursive: true });
    await writeFile(path, bytes);
  }
  return JSON.parse(bytes.toString('utf8')).features;
}

const polygonsOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
const linesOf = (g) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);

/** Distance in km from p to the segment a–b, degrees in, flat Earth at the segment's latitude. */
function offset(p, a, b) {
  const k = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  const [px, py] = [(p[0] - a[0]) * k, p[1] - a[1]];
  const [dx, dy] = [(b[0] - a[0]) * k, b[1] - a[1]];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
  return Math.hypot(px - t * dx, py - t * dy) * KM_PER_DEGREE;
}

function simplify(points) {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let worst = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = offset(points[i], points[first], points[last]);
      if (d > worst) [worst, index] = [d, i];
    }
    if (worst <= TOLERANCE) continue;
    keep[index] = 1;
    stack.push([first, index], [index, last]);
  }
  return points.filter((_, i) => keep[i]);
}

function quantize(points) {
  const grid = [];
  for (const [lon, lat] of points) {
    const q = [Math.round(lon * SCALE), Math.round(lat * SCALE)];
    const prev = grid[grid.length - 1];
    if (!prev || prev[0] !== q[0] || prev[1] !== q[1]) grid.push(q);
  }
  return grid;
}

/** Signed area in km² of a ring of grid points, open or closed. */
function area(grid) {
  let sum = 0;
  for (let i = 0; i < grid.length; i++) {
    const [a, b] = [grid[i], grid[(i + 1) % grid.length]];
    const k = Math.cos((((a[1] + b[1]) / 2 / SCALE) * Math.PI) / 180);
    sum += (a[0] * b[1] - b[0] * a[1]) * k;
  }
  return (sum / 2) * (KM_PER_DEGREE / SCALE) ** 2;
}

/** An open ring of at least three grid points enclosing some area, or null. */
function ring(coordinates) {
  const grid = quantize(simplify(coordinates));
  const [first, last] = [grid[0], grid[grid.length - 1]];
  if (grid.length > 1 && first[0] === last[0] && first[1] === last[1]) grid.pop();
  return grid.length >= 3 && area(grid) !== 0 ? grid : null;
}

function line(coordinates) {
  const grid = quantize(simplify(coordinates));
  return grid.length >= 2 ? grid : null;
}

function delta(grid) {
  const flat = [grid[0][0], grid[0][1]];
  for (let i = 1; i < grid.length; i++) flat.push(grid[i][0] - grid[i - 1][0], grid[i][1] - grid[i - 1][1]);
  return flat;
}

function areas(features, minArea) {
  const kept = [];
  for (const feature of features) {
    for (const polygon of polygonsOf(feature.geometry)) {
      const [outer, ...holes] = polygon.map(ring);
      if (!outer || Math.abs(area(outer)) < minArea) continue;
      kept.push([outer, ...holes.filter((h) => h && Math.abs(area(h)) >= minArea)].map(delta));
    }
  }
  return kept;
}

function paths(features) {
  return features.flatMap((f) => linesOf(f.geometry).map(line).filter(Boolean).map(delta));
}

/**
 * The point of a marine polygon's largest part farthest from its shores, among the middles of
 * the spans where evenly spaced parallels cross it.
 */
function labelPoint(geometry) {
  const rings = polygonsOf(geometry).sort((a, b) => Math.abs(area(quantize(b[0]))) - Math.abs(area(quantize(a[0]))))[0];
  const lats = rings[0].map((p) => p[1]);
  const [south, north] = [Math.min(...lats), Math.max(...lats)];
  const rows = 64;
  let best = null;
  let bestClearance = -1;
  for (let row = 0; row < rows; row++) {
    const y = south + ((north - south) * (row + 0.5)) / rows;
    const crossings = [];
    for (const r of rings) {
      for (let i = 1; i < r.length; i++) {
        const [a, b] = [r[i - 1], r[i]];
        if (a[1] > y !== b[1] > y) crossings.push(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const p = [(crossings[i] + crossings[i + 1]) / 2, y];
      let clearance = Infinity;
      for (const r of rings) for (let k = 1; k < r.length; k++) clearance = Math.min(clearance, offset(p, r[k - 1], r[k]));
      if (clearance > bestClearance) [best, bestClearance] = [p, clearance];
    }
  }
  if (!best) throw new Error('no label point inside a marine polygon');
  return at(best[0], best[1]);
}

const KIND_ORDER = ['marine', 'country', 'region'];
const at = (lon, lat) => [Math.round(lon * SCALE), Math.round(lat * SCALE)];

function names(countries, regions, marine) {
  const list = [
    ...countries.map(({ properties: p }) => ({
      name: p.NAME,
      kind: 'country',
      rank: p.MIN_LABEL,
      at: at(p.LABEL_X, p.LABEL_Y),
    })),
    ...regions.map(({ properties: p }) => ({
      name: REGION_NAMES[p.name] ?? p.name,
      kind: 'region',
      rank: p.min_label,
      at: at(p.longitude, p.latitude),
    })),
    ...marine
      .filter((f) => !MARINE_SKIPPED.has(f.properties.featurecla))
      .map((f) => ({
        name: f.properties.name_en,
        kind: 'marine',
        rank: f.properties.min_label,
        at: labelPoint(f.geometry),
      })),
  ];
  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return list.sort(
    (a, b) =>
      a.rank - b.rank ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      compare(a.name, b.name) ||
      a.at[0] - b.at[0] ||
      a.at[1] - b.at[1],
  );
}

/** One feature per line, so a regenerated file diffs by feature. */
function serialize(basemap) {
  const entries = Object.entries(basemap).map(([key, value]) => {
    const body = Array.isArray(value) ? `[\n${value.map((v) => JSON.stringify(v)).join(',\n')}\n]` : JSON.stringify(value);
    return `${JSON.stringify(key)}: ${body}`;
  });
  return `{\n${entries.join(',\n')}\n}\n`;
}

const sources = Object.fromEntries(await Promise.all(Object.keys(FILES).map(async (k) => [k, await source(k)])));
const basemap = {
  format: 'kinlight-basemap',
  version: 1,
  source: SOURCE,
  scale: SCALE,
  land: areas(sources.land, MIN_LAND),
  lakes: areas(sources.lakes, MIN_LAKE),
  countryBorders: paths(sources.countryBorders),
  regionBorders: paths(sources.regionBorders),
  rivers: paths(sources.rivers.filter((f) => f.properties.featurecla === 'River')),
  names: names(sources.countries, sources.regions, sources.marine),
};
await mkdir(dirname(out), { recursive: true });
await writeFile(out, serialize(basemap));

const count = (list) => `${list.length} paths, ${list.flat(2).length / 2} points`;
for (const key of ['land', 'lakes', 'countryBorders', 'regionBorders', 'rivers']) console.log(key, count(basemap[key]));
console.log('names', basemap.names.length);
