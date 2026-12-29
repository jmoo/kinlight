import { z } from 'zod';
import { BundleData, BundleDate, BundleDateQualifier, BundleManifest, BundleTie, Light } from './bundle.js';
import { TieEnd } from './common.js';
import { isFuzzyDate } from './dates.js';
import { SiteConfig } from './site.js';
import { BundleStreets } from './streets.js';

/** What a reader takes a word it does not know for, where leaving it out would say something untrue. */
const UNKNOWN = new Map<z.ZodType, unknown>([
  [BundleDateQualifier, 'about'],
  [TieEnd, 'unknown'],
  [Light, 0],
]);

type AnyDef = {
  type: string;
  shape?: Record<string, z.ZodType>;
  innerType?: z.ZodType;
  element?: z.ZodType;
  valueType?: z.ZodType;
  keyType?: z.ZodType;
};
const defOf = (schema: z.ZodType): AnyDef => schema.def as unknown as AnyDef;

const withoutUndefined = (read: object) => Object.fromEntries(Object.entries(read).filter(([, value]) => value !== undefined));

/** An object without its keys whose value is null, which say nothing. Anything else is as given. */
function withoutNulls(read: unknown): unknown {
  if (typeof read !== 'object' || read === null || Array.isArray(read)) return read;
  return Object.fromEntries(Object.entries(read).filter(([, value]) => value !== null));
}

const readableDate = z.lazy(() => convert(BundleDate));

/** A tie with a `to` that cannot be read and no `ended`, given one: without either it would be a tie that never ended. */
function endedIfOver(tie: unknown): unknown {
  if (typeof tie !== 'object' || tie === null) return tie;
  const { to, ended } = tie as Record<string, unknown>;
  return to === undefined || ended !== undefined || readableDate.safeParse(to).success ? tie : { ...tie, ended: 'unknown' };
}

function convert(schema: z.ZodType): z.ZodType {
  // Part of a date would be another date, so one is read whole or not at all.
  if (schema === BundleDate) {
    const { qualifier, to, ...start } = BundleDate.shape;
    const read = z.object({ ...start, qualifier: convert(qualifier) as typeof qualifier, to: z.preprocess(withoutNulls, to) });
    return z.preprocess(withoutNulls, read.refine(isFuzzyDate).transform(withoutUndefined));
  }
  const known = UNKNOWN.get(schema);
  if (known !== undefined) return schema.catch(known);
  const def = defOf(schema);
  switch (def.type) {
    case 'optional':
      return convert(def.innerType!).optional().catch(undefined);
    case 'object': {
      const read = z.object(Object.fromEntries(Object.entries(def.shape!).map(([key, value]) => [key, convert(value)]))).transform(withoutUndefined);
      return z.preprocess((value) => (schema === BundleTie ? endedIfOver(withoutNulls(value)) : withoutNulls(value)), read);
    }
    case 'record': {
      const [key, value] = [def.keyType!, convert(def.valueType!)];
      return z.record(z.string(), z.unknown()).transform((entries) =>
        Object.fromEntries(
          Object.entries(entries).flatMap(([id, entry]) => {
            const read = value.safeParse(entry);
            return key.safeParse(id).success && read.success ? [[id, read.data] as const] : [];
          }),
        ),
      );
    }
    case 'array': {
      // A list of coordinates is one shape: dropping a corner would draw a different one.
      const kind = defOf(def.element!).type;
      if (kind === 'array' || kind === 'tuple') return schema;
      const element = convert(def.element!);
      return z.array(z.unknown()).transform((items) =>
        items.flatMap((item) => {
          const read = element.safeParse(item);
          return read.success ? [read.data] : [];
        }),
      );
    }
    default:
      return schema;
  }
}

/**
 * A reader's form of a bundle schema: it takes a bundle holding things this version does not know.
 * An optional value it cannot read, or a date that is not a real one, is left out, a list or map
 * entry it cannot read is skipped, and a key it does not know is dropped. A tie whose `to` is left
 * out still says that it ended. A null is taken as the value being absent. Only what every bundle must have is still required.
 */
export const tolerant = <T extends z.ZodType>(schema: T): z.ZodType<z.output<T>> => convert(schema) as z.ZodType<z.output<T>>;

export const BundleManifestReader = tolerant(BundleManifest);
export const BundleDataReader = tolerant(BundleData);
export const BundleStreetsReader = tolerant(BundleStreets);
export const SiteConfigReader = tolerant(SiteConfig);
