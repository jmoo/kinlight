import { groundScale, projectX, projectY, type SourceOldMap } from '@kinlight/schema';
import sharp from 'sharp';
import type { Diagnostics } from './diagnostics.js';
import {
  type Affine,
  fitAffine,
  fitReport,
  type FitReport,
  footprint,
  LINE_THINNESS,
  STRAY_METERS,
  stretch,
  STRETCH_LIMIT,
  thinness,
  WORLD,
  worldOf,
} from './fit.js';
import { PLACES_FILE, resolveSourceFile, type FamilySource } from './read.js';

/** An old map whose scan was read and whose points were fitted. */
export interface CheckedMap {
  /** Its index in the place's `maps`. */
  index: number;
  map: SourceOldMap;
  /** The scan's real path. */
  file: string;
  /** The scan's size upright, in pixels. */
  w: number;
  h: number;
  /** From the scan's pixels, upright and at full size, to the world. */
  fit: Affine;
  report: FitReport;
  line: number | undefined;
}

/** What `check` says of a fit, as a sentence without its map's name. */
export function describeFit(report: FitReport): string {
  if (report.worst === undefined) return 'three points, so the fit cannot be checked. A fourth point would show how well the others agree.';
  return `${report.points} points, off by ${meters(report.mean!)} on average and ${meters(report.worst)} at most, at point ${report.worstPoint}.`;
}

export const meters = (m: number) => (m >= 10_000 ? `${(m / 1000).toFixed(0)} km` : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

/** The name a map goes by in messages: its title, and its year when it has one. */
export const mapName = (map: Pick<SourceOldMap, 'title' | 'year'>) => `"${map.title.trim()}"${map.year === undefined ? '' : ` (${map.year})`}`;

const READABLE = new Set(['jpeg', 'png', 'webp', 'tiff']);

export type ScanSize = { ok: true; w: number; h: number } | { ok: false; message: string };

/** The width and height of a picture as it is seen upright, or why it is not a picture Kinlight reads. */
export async function scanSize(path: string, written: string): Promise<ScanSize> {
  const refuse = { ok: false, message: `\`${written}\` is not a picture Kinlight can read. Save the scan as a JPEG, PNG, WebP or TIFF.` } as const;
  try {
    const meta = await sharp(path).metadata();
    if (!READABLE.has(meta.format ?? '') || !meta.width || !meta.height) return refuse;
    const turned = (meta.orientation ?? 1) >= 5;
    return { ok: true, w: turned ? meta.height : meta.width, h: turned ? meta.width : meta.height };
  } catch {
    return refuse;
  }
}

/** Reads every place's old maps: each scan's size, and the fit through its points. Reports what keeps a map from being fitted, and warns of fits that look wrong. */
export async function readAllMaps(source: FamilySource, diagnostics: Diagnostics): Promise<Map<string, CheckedMap[]>> {
  const out = new Map<string, CheckedMap[]>();
  for (const id of Object.keys(source.places).sort()) {
    const place = source.places[id]!;
    if (!place.maps?.length) continue;
    const at = (...path: (string | number)[]) => source.placesYaml?.lineOf([id, 'maps', ...path]);
    if ((place.lat === undefined || place.lon === undefined) && place.area === undefined) {
      diagnostics.error(PLACES_FILE, at(), `\`${id}\` has \`maps\` but no \`lat\` and \`lon\` or \`area\`, so it is not on the map and its old maps would never be shown. Add them, or move the maps to a place that is on the map.`);
      continue;
    }
    const checked: CheckedMap[] = [];
    for (const [index, map] of place.maps.entries()) {
      const read = await readMap(source, id, index, map, diagnostics);
      if (read) checked.push(read);
    }
    if (checked.length) out.set(id, checked);
  }
  return out;
}

async function readMap(source: FamilySource, id: string, index: number, map: SourceOldMap, diagnostics: Diagnostics): Promise<CheckedMap | null> {
  const at = (...path: (string | number)[]) => source.placesYaml?.lineOf([id, 'maps', index, ...path]);
  const name = mapName(map);
  const resolved = await resolveSourceFile(source.root, map.file);
  if (!resolved.ok) {
    diagnostics.error(PLACES_FILE, at('file'), resolved.message);
    return null;
  }
  const size = await scanSize(resolved.path, map.file);
  if (!size.ok) {
    diagnostics.error(PLACES_FILE, at('file'), size.message);
    return null;
  }
  const { w, h } = size;
  let outside = false;
  map.points.forEach((point, i) => {
    if (point.x >= 0 && point.x <= w && point.y >= 0 && point.y <= h) return;
    outside = true;
    diagnostics.error(
      PLACES_FILE,
      at('points', i),
      `point ${i + 1} of ${name}, at x ${point.x} and y ${point.y}, is outside its image, which is ${w} pixels across and ${h} down. Read the point again from the image as your picture editor shows it, the right way up.`,
    );
  });
  if (outside) return null;
  const pixels = map.points.map((p) => [p.x, p.y] as const);
  const ground = worldOf(map.points);
  const fit = fitAffine(pixels, ground);
  if (!fit || thinness(ground) < LINE_THINNESS) {
    diagnostics.error(
      PLACES_FILE,
      at('points'),
      `the points of ${name} lie on one line, ${fit ? 'on the ground' : 'on the image'}, so they cannot tell how the map turns or stretches across it. Choose points spread over the map, such as three of its corners.`,
    );
    return null;
  }
  if (fit[0] * fit[3] - fit[1] * fit[2] <= 0) {
    diagnostics.error(
      PLACES_FILE,
      at('points'),
      `the points of ${name} would turn the map over, as in a mirror. Check that no point has its \`x\` and \`y\`, or its \`lat\` and \`lon\`, the wrong way round, and that a longitude west of Greenwich has its minus sign.`,
    );
    return null;
  }
  const report = fitReport(fit, map.points, w, h);
  if (report.worst !== undefined && report.worst > report.limit) {
    diagnostics.warn(
      PLACES_FILE,
      at('points', report.worstPoint! - 1),
      `the points of ${name} disagree: the map is off by ${meters(report.mean!)} on average and ${meters(report.worst)} at point ${report.worstPoint}, more than the ${meters(report.limit)} a map this size should hold. Check that point, or add more points.`,
    );
  }
  const stretched = stretch(fit);
  if (stretched > STRETCH_LIMIT) {
    diagnostics.warn(
      PLACES_FILE,
      at('points'),
      `the points of ${name} stretch the map to ${stretched.toFixed(1)} times as long one way as the other. A printed map is not stretched like that, so a point is probably misread.`,
    );
  }
  const place = source.places[id]!;
  if (place.lat !== undefined && place.lon !== undefined) {
    const away = distanceTo(footprint(fit, w, h), projectX(place.lon), projectY(place.lat));
    if (away > STRAY_METERS) {
      diagnostics.warn(PLACES_FILE, at(), `${name} lies ${meters(away)} from \`${id}\`. Check the points' \`lat\` and \`lon\`, and that a longitude west of Greenwich has its minus sign.`);
    }
  }
  return { index, map, file: resolved.path, w, h, fit, report, line: at() };
}

/** Meters of ground from a world point, the shorter way around, to the nearest edge of a world box; 0 inside it. */
function distanceTo(box: { minX: number; minY: number; maxX: number; maxY: number }, x: number, y: number): number {
  const beside = x + WORLD * Math.round(((box.minX + box.maxX) / 2 - x) / WORLD);
  const dx = Math.max(box.minX - beside, 0, beside - box.maxX);
  const dy = Math.max(box.minY - y, 0, y - box.maxY);
  return Math.hypot(dx, dy) * groundScale(y);
}
