import { z } from 'zod';

export const Lon = z.number().min(-180, 'a longitude is between -180 and 180').max(180, 'a longitude is between -180 and 180');
export const Lat = z.number().min(-90, 'a latitude is between -90 and 90').max(90, 'a latitude is between -90 and 90');

type Position = readonly number[];
const closed = (ring: readonly Position[]) => {
  const first = ring[0];
  const last = ring[ring.length - 1];
  return first !== undefined && last !== undefined && first[0] === last[0] && first[1] === last[1];
};

const ring = <T extends z.ZodType<Position>>(position: T) =>
  z
    .array(position)
    .min(4, 'a ring needs at least four positions, the last the same as the first')
    .refine(closed, 'a ring must end where it starts: repeat the first position at the end');

/** `[lon, lat]` in degrees, or `[lon, lat, altitude]`; the altitude is ignored. */
export const SourcePosition = z
  .tuple([Lon, Lat], z.number())
  .refine((position) => position.length <= 3, 'a position is [longitude, latitude], with at most an altitude after them');

/** The outline first, then any holes. */
const SourcePolygonRings = z.array(ring(SourcePosition)).min(1, 'a polygon needs at least its outline');

const SourcePolygon = z.object({ type: z.literal('Polygon'), coordinates: SourcePolygonRings });
const SourceMultiPolygon = z.object({
  type: z.literal('MultiPolygon'),
  coordinates: z.array(SourcePolygonRings).min(1, 'a MultiPolygon needs at least one polygon'),
});
const SourceAreaGeometry = z.discriminatedUnion('type', [SourcePolygon, SourceMultiPolygon], {
  error: 'the geometry must be a Polygon or a MultiPolygon',
});

const SourceAreaFeature = z.object({
  type: z.literal('Feature'),
  geometry: SourceAreaGeometry,
  properties: z
    .object({
      /** What this piece of land is called, such as "the north field". */
      name: z.string().min(1).optional(),
      /** True when the land lies somewhere within this outline rather than being bounded by it. */
      approximate: z.boolean().optional(),
    })
    .nullable()
    .optional(),
});
export type SourceAreaFeature = z.infer<typeof SourceAreaFeature>;

/**
 * An area file: the land of a place, as GeoJSON. Members not described here, such as
 * `bbox` or other `properties`, are allowed and ignored.
 */
export const SourceArea = z.discriminatedUnion(
  'type',
  [
    SourcePolygon,
    SourceMultiPolygon,
    SourceAreaFeature,
    z.object({
      type: z.literal('FeatureCollection'),
      features: z.array(SourceAreaFeature).min(1, 'a FeatureCollection needs at least one feature'),
    }),
  ],
  { error: 'the `type` must be Polygon, MultiPolygon, Feature or FeatureCollection' },
);
export type SourceArea = z.infer<typeof SourceArea>;

/** `[lon, lat]` in degrees. */
export const BundlePosition = z.tuple([Lon, Lat]);
export type BundlePosition = z.infer<typeof BundlePosition>;

/** One polygon of a place's land. */
export const BundleAreaPiece = z.object({
  /** The outline first, then any holes, rounded to six decimal places. Each ring is closed: its last position repeats its first. */
  rings: z.array(ring(BundlePosition)).min(1),
  name: z.string().optional(),
  /** The land lies somewhere within this outline rather than being bounded by it. */
  approximate: z.literal(true).optional(),
});
export type BundleAreaPiece = z.infer<typeof BundleAreaPiece>;
