# Writing your own tools

This page is for developers who want to read or write Kinlight's formats from
another program or language: validating a family folder, writing an importer,
a compiler or a viewer, or embedding the viewer in another site.

The [specification](../spec/index.md) is the contract. Everything below is
practical advice on top of it.

## The JSON Schemas

Every structure has a JSON Schema (draft 2020-12) in
[`docs/src/spec/schemas/`](../spec/schemas.md), generated from the Zod
definitions in `packages/schema`. Any draft 2020-12 validator works, such as
`jsonschema` for Python or `ajv` for JavaScript.

The schemas describe the input side: a key with a default, such as `date_style`,
is optional in the schema. Source schemas set `additionalProperties: false`,
matching the source format's rule that unknown keys are errors, and allow keys
that begin with `x-`. Each schema's `$id` carries the format's version. The bundle
schemas describe what a compiler writes. A reader must be more forgiving than
they are; see [Compatibility](../spec/bundle-format.md#compatibility).

Some rules cannot be expressed in JSON Schema and are not in the generated
files. A tool that validates with the schemas alone must also check:

- **Dates.** The schema has the shape of a date. A tool must still refuse a day
  that does not exist and a range that ends before it starts; see
  [Dates](../spec/source-format.md#dates).
- **Cross-file rules.** Ids that resolve, no one their own ancestor, partner
  entries that agree, media inside the folder: everything under [What a compiler
  must check](../spec/source-format.md#what-a-compiler-must-check).

### Validating a person file from Python

A person file is YAML front matter followed by Markdown. Split on the first two
`---` lines, parse the YAML, and validate the result against
`source-person.schema.json`:

```python
import json, sys, yaml
from jsonschema import Draft202012Validator

schema = json.load(open("docs/src/spec/schemas/source-person.schema.json"))
validator = Draft202012Validator(schema)

text = open(sys.argv[1], encoding="utf-8").read()
_, front, story = text.split("---\n", 2)
person = yaml.safe_load(front)

for error in validator.iter_errors(person):
    print(f"{sys.argv[1]}: {'.'.join(map(str, error.path))}: {error.message}")
```

YAML 1.1 loaders, PyYAML among them, read an unquoted `1884-10-11` as a date
object rather than a string. Convert those back to `YYYY-MM-DD` strings before
validating, or load with a YAML 1.2 parser.

## Writing a compiler

A compiler turns a source folder into a [bundle](../spec/bundle-format.md). The
reference is `packages/cli`; the rules it follows are all on the spec pages. In
order:

1. Read `kinlight.yaml` and refuse a `kinlight` version you do not know.
2. Read and validate every file, then run the cross-file checks.
3. Apply the [living settings](../spec/source-format.md#living-people) before anything else touches a living
   person's fields, so nothing withheld can leak into light, media or ties.
4. Convert dates to `{year, month?, day?, qualifier?, to?}`, `father` and `mother`
   to `parents`, partner entries to deduplicated `ties`, and `raised_by` to `raisedBy`. With
   constellations, seat every person in one.
5. Rewrite each `[[id]]` in stories and descriptions as a
   [`person:` or `place:` link](../spec/bundle-format.md#stories) with its shown
   text, derive each published person's `places` from the place links in order
   of first mention followed by the listed places the story does not link, each
   with its note from the list, read each place's `area` file into
   [pieces](../spec/bundle-format.md#places-and-tags), each place's
   `streets` file into a [streets file](../spec/bundle-format.md#streets), and
   each old map's points into a [fit](../spec/bundle-format.md#old-maps) in
   world coordinates.
6. Compute `light` from the published fields, unless overridden.
7. Process each published picture: resize, thumbnail, strip all metadata, and
   name it by a hash of its bytes. Resize each old map's scan without a
   thumbnail, and scale its fit to the size published.
8. Write the streets files, `data.<hash>.json`, then `manifest.json` last.

`packages/schema` exports `parseDate`, `computeLight` and
`assignConstellations`. `assignConstellations` implements the
[membership rule](../spec/source-format.md#who-belongs-where) for a family with
constellations; a compiler in another language must reproduce it exactly,
including the tie-break by declaration order. A compiler in TypeScript can use them directly; one in another language
can treat that package's tests as worked examples.

## Writing a viewer

A viewer reads a bundle and shows it. A viewer must:

- check `kinlight` and `version` in the manifest before anything else;
- resolve every path against the manifest's own location, and refuse paths
  with `..` or a leading `/`;
- never fetch a URL found in a bundle; each `url` is for people to follow;
- render stories, descriptions and every other string as text, interpreting
  only the inline Markdown the bundle format allows;
- ignore keys and words it does not know, and skip an entry it cannot read,
  without refusing the bundle;
- call two people who share a child, and have no tie, nothing more than its
  parents.

It should present `light` as how much of the record survives, never as a
rating, and show the living apart from the scale.

## Embedding the viewer

The viewer is a static app. To put a family on a page of your own site, build a
site with `kinlight site`, upload it to a path of its own, such as
`/family/`, and link to it or show it in an `iframe`. A `kinlight.json` beside
its `index.html` can point `bundle` at a bundle stored elsewhere on the same
site.
