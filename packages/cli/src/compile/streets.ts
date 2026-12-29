import { readFile } from 'node:fs/promises';
import { BundleStreets, SourceStreets, StreetKind, type BundlePosition, type BundleStreetLine } from '@kinlight/schema';
import { contentHash } from './media.js';

export interface StreetsFile {
  /** Bundle path: `streets/<hash>.json`. */
  path: string;
  bytes: Buffer;
}

export type StreetsResult = { ok: true; file: StreetsFile } | { ok: false; message: string };

const WHAT = 'A streets file is a GeoJSON FeatureCollection of LineString or MultiLineString features, each with a `kind`, and a `credit`.';

/** Reads the streets file of place `id` at `path`, a real path already checked to be inside the family folder. */
export async function readStreets(path: string, written: string, id: string): Promise<StreetsResult> {
  let json: unknown;
  try {
    json = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { ok: false, message: `\`${written}\` is not valid JSON (${error.message}). If \`kinlight streets\` wrote it, delete it and run \`kinlight streets <folder> ${id}\` to fetch it again.` };
  }
  const streets = SourceStreets.safeParse(json);
  if (!streets.success) {
    const issue = streets.error.issues[0]!;
    const at = issue.path.map((key) => (typeof key === 'number' ? `[${key}]` : `.${String(key)}`)).join('').replace(/^\./, '');
    return { ok: false, message: `\`${written}\` is not a streets file: ${at ? `at \`${at}\`, ` : ''}${issue.message}. ${WHAT}` };
  }
  return { ok: true, file: streetsFile(bundleStreets(streets.data)) };
}

function streetsFile(streets: BundleStreets): StreetsFile {
  const bytes = Buffer.from(JSON.stringify(BundleStreets.parse(streets)));
  return { path: `streets/${contentHash(bytes)}.json`, bytes };
}

/** One line per LineString or MultiLineString part, rounded, with repeats and collapsed lines dropped, in bundle order. */
export function bundleStreets(source: SourceStreets): BundleStreets {
  const lines: BundleStreetLine[] = [];
  for (const { geometry, properties } of source.features) {
    const parts = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
    for (const part of parts) {
      const points = roundLine(part);
      if (points.length >= 2) lines.push({ kind: properties.kind, ...(properties.name !== undefined && { name: properties.name }), points });
    }
  }
  return { kinlight: 'streets', version: 1, credit: source.credit, lines: lines.sort(compareLines) };
}

/** Positions rounded to five decimal places, altitudes dropped, consecutive repeats merged. */
export function roundLine(line: readonly (readonly number[])[]): BundlePosition[] {
  const out: BundlePosition[] = [];
  for (const [lon, lat] of line) {
    const point: BundlePosition = [round(lon!), round(lat!)];
    const last = out[out.length - 1];
    if (!last || last[0] !== point[0] || last[1] !== point[1]) out.push(point);
  }
  return out;
}

const round = (degrees: number) => Math.round(degrees * 1e5) / 1e5;

const KIND_RANK = new Map(StreetKind.options.map((kind, i) => [kind, i]));

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** By kind in the order of `StreetKind`, then by name with unnamed lines first, then by positions. */
export function compareLines(a: BundleStreetLine, b: BundleStreetLine): number {
  const byKind = KIND_RANK.get(a.kind)! - KIND_RANK.get(b.kind)!;
  if (byKind) return byKind;
  if (a.name !== b.name) return a.name === undefined ? -1 : b.name === undefined ? 1 : compareText(a.name, b.name);
  const n = Math.min(a.points.length, b.points.length);
  for (let i = 0; i < n; i++) {
    const d = a.points[i]![0] - b.points[i]![0] || a.points[i]![1] - b.points[i]![1];
    if (d) return d;
  }
  return a.points.length - b.points.length;
}
