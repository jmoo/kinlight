import { readFile } from 'node:fs/promises';
import { SourceArea, type BundleAreaPiece, type BundlePosition, type SourceAreaFeature } from '@kinlight/schema';

export type AreaResult = { ok: true; pieces: BundleAreaPiece[] } | { ok: false; message: string };

const KINDS = 'An area file is GeoJSON holding a Polygon or MultiPolygon, a Feature of one, or a FeatureCollection of such features.';

/** Reads the area file at `path`, a real path already checked to be inside the family folder. */
export async function readArea(path: string, written: string): Promise<AreaResult> {
  let json: unknown;
  try {
    json = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { ok: false, message: `\`${written}\` is not valid JSON (${error.message}). Export the area from the map tool again as GeoJSON.` };
  }
  const area = SourceArea.safeParse(json);
  if (!area.success) {
    const issue = area.error.issues[0]!;
    const at = issue.path.map((key) => (typeof key === 'number' ? `[${key}]` : `.${String(key)}`)).join('').replace(/^\./, '');
    return { ok: false, message: `\`${written}\` is not an area: ${at ? `at \`${at}\`, ` : ''}${issue.message}. ${KINDS}` };
  }
  return { ok: true, pieces: areaPieces(area.data) };
}

/** One piece per polygon, coordinates rounded to six decimal places and altitudes dropped. */
export function areaPieces(area: SourceArea): BundleAreaPiece[] {
  switch (area.type) {
    case 'Polygon':
    case 'MultiPolygon':
      return featurePieces({ type: 'Feature', geometry: area });
    case 'Feature':
      return featurePieces(area);
    case 'FeatureCollection':
      return area.features.flatMap(featurePieces);
  }
}

function featurePieces({ geometry, properties }: SourceAreaFeature): BundleAreaPiece[] {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.map((rings) => ({
    rings: rings.map((ring) => ring.map(([lon, lat]): BundlePosition => [round(lon), round(lat)])),
    name: properties?.name,
    approximate: properties?.approximate ? true : undefined,
  }));
}

const round = (degrees: number) => Math.round(degrees * 1e6) / 1e6;
