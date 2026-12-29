# JSON Schemas

Each structure in the specification has a JSON Schema, generated from the Zod
definitions in `packages/schema` by `npm run schemas`. Use them to validate a
family folder or a bundle from any language.

| Schema | Describes |
| --- | --- |
| [source-family](schemas/source-family.schema.json) | `kinlight.yaml` |
| [source-person](schemas/source-person.schema.json) | the front matter of `people/<id>.md` |
| [source-places](schemas/source-places.schema.json) | `places.yaml` |
| [source-tags](schemas/source-tags.schema.json) | `tags.yaml` |
| [source-area](schemas/source-area.schema.json) | an [area file](source-format.md#area-files) |
| [source-streets](schemas/source-streets.schema.json) | a [streets file](source-format.md#streets-files) in the family folder |
| [bundle-manifest](schemas/bundle-manifest.schema.json) | `manifest.json` |
| [bundle-data](schemas/bundle-data.schema.json) | `data.<hash>.json` |
| [bundle-streets](schemas/bundle-streets.schema.json) | `streets/<hash>.json` |
| [site-config](schemas/site-config.schema.json) | `kinlight.json`, beside the viewer |

Each schema's `$id` names the format and its version, such as
`urn:kinlight:schema:source-person:2`, so a tool can tell which one it holds. The
source schemas allow [keys that begin with `x-`](source-format.md#keys-of-your-own)
in every mapping and refuse any other key they do not know.

The generated files are committed. A change to `packages/schema` that alters them
must commit the regenerated files with it.
