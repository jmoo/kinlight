import { z } from 'zod';
import { BundlePosition, SourcePosition } from './area.js';

/**
 * What a street line is: `water` a river, stream, canal or the line of a coast or shore,
 * `track` an unpaved road or track, `minor` a street, `major` a through road. Listed in the
 * order a bundle's lines are sorted in, so drawing them in turn puts through roads on top.
 */
export const StreetKind = z.enum(['water', 'track', 'minor', 'major']);
export type StreetKind = z.infer<typeof StreetKind>;

const SourceLine = z.array(SourcePosition).min(2, 'a line needs at least two positions');

const SourceStreetGeometry = z.discriminatedUnion(
  'type',
  [
    z.object({ type: z.literal('LineString'), coordinates: SourceLine }),
    z.object({ type: z.literal('MultiLineString'), coordinates: z.array(SourceLine).min(1, 'a MultiLineString needs at least one line') }),
  ],
  { error: 'the geometry must be a LineString or a MultiLineString' },
);

const SourceStreetFeature = z.object({
  type: z.literal('Feature'),
  geometry: SourceStreetGeometry,
  properties: z.object({
    kind: StreetKind,
    /** The street's or river's name. */
    name: z.string().min(1).optional(),
  }),
});
export type SourceStreetFeature = z.infer<typeof SourceStreetFeature>;

/**
 * A streets file: the modern streets and water around a place, as a GeoJSON FeatureCollection.
 * Members not described here are allowed and ignored.
 */
export const SourceStreets = z.object({
  type: z.literal('FeatureCollection', { error: 'a streets file is a GeoJSON FeatureCollection' }),
  /** Whose data the lines are, shown whenever they are drawn: `© OpenStreetMap contributors`. */
  credit: z
    .string({ error: 'a streets file needs a `credit` naming whose data the lines are, such as "© OpenStreetMap contributors"' })
    .regex(/\S/, 'a streets file needs a `credit` naming whose data the lines are, such as "© OpenStreetMap contributors"'),
  features: z.array(SourceStreetFeature),
});
export type SourceStreets = z.infer<typeof SourceStreets>;

export const BundleStreetLine = z.object({
  kind: StreetKind,
  name: z.string().optional(),
  /** Rounded to five decimal places, with no position repeated twice in a row. */
  points: z.array(BundlePosition).min(2),
});
export type BundleStreetLine = z.infer<typeof BundleStreetLine>;

/**
 * `streets/<hash>.json`: the modern streets and water around one place. Lines are sorted by
 * kind in the order of `StreetKind`, then by name with unnamed lines first, then by their positions.
 */
export const BundleStreets = z.object({
  kinlight: z.literal('streets'),
  version: z.literal(1),
  /** Whose data the lines are. A reader shows it whenever it draws them. */
  credit: z.string(),
  lines: z.array(BundleStreetLine),
});
export type BundleStreets = z.infer<typeof BundleStreets>;
