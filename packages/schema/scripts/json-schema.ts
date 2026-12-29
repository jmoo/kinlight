import { z } from 'zod';
import * as schema from '../src/index.js';

/** Each file's schema, with the version of the format it describes. */
const files: Record<string, [z.ZodType, number]> = {
  'source-family': [schema.SourceFamily, schema.SOURCE_FORMAT_VERSION],
  'source-person': [schema.SourcePerson, schema.SOURCE_FORMAT_VERSION],
  'source-places': [schema.SourcePlaces, schema.SOURCE_FORMAT_VERSION],
  'source-tags': [schema.SourceTags, schema.SOURCE_FORMAT_VERSION],
  'source-area': [schema.SourceArea, schema.SOURCE_FORMAT_VERSION],
  'source-streets': [schema.SourceStreets, schema.SOURCE_FORMAT_VERSION],
  'bundle-manifest': [schema.BundleManifest, schema.BUNDLE_FORMAT_VERSION],
  'bundle-data': [schema.BundleData, schema.BUNDLE_FORMAT_VERSION],
  'bundle-streets': [schema.BundleStreets, 1],
  'site-config': [schema.SiteConfig, 1],
};

const OWN_KEYS = `^${schema.OWN_KEY_PREFIX}`;

/** Lets a family's own `x-` keys stand in an object that refuses keys it does not know, or in a map of ids. */
function allowOwnKeys(json: Record<string, unknown>): void {
  if (json.additionalProperties === false) json.patternProperties = { [OWN_KEYS]: {} };
  if (json.propertyNames !== undefined) {
    json.patternProperties = { [OWN_KEYS]: {} };
    json.propertyNames = { anyOf: [{ pattern: OWN_KEYS }, json.propertyNames] };
  }
}

export const names = Object.keys(files);

/** The JSON Schema of one file of either format, by its name without `.schema.json`. */
export function jsonSchema(name: string): Record<string, unknown> {
  const [type, version] = files[name]!;
  const json = z.toJSONSchema(type, {
    io: 'input',
    unrepresentable: 'any',
    override: (context) => {
      if (context.zodSchema === schema.DateString) context.jsonSchema.pattern = schema.DATE_PATTERN;
      if (context.zodSchema === schema.DateYear) Object.assign(context.jsonSchema, { minimum: schema.FIRST_YEAR_AS_NUMBER, maximum: schema.LAST_YEAR });
      if (context.zodSchema === schema.PlaceNote) context.jsonSchema.pattern = schema.PLACE_NOTE_PATTERN;
      if (context.zodSchema === schema.BundleCalendarDate || context.zodSchema === schema.BundleDate) context.jsonSchema.dependentRequired = { day: ['month'] };
      if (context.zodSchema === schema.BundleDate) context.jsonSchema.not = { required: ['to', 'qualifier'] };
      if (name.startsWith('source-')) allowOwnKeys(context.jsonSchema);
    },
  });
  const { $schema, ...rest } = json;
  return { $schema, $id: `urn:kinlight:schema:${name}:${version}`, title: name, ...rest };
}
