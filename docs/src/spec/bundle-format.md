# Bundle format, version 3

A bundle is what a viewer loads: one family, compiled from its
[source folder](source-format.md) into a manifest, one data file, its pictures,
the streets around its places and the old maps of them.
Any program may write a bundle and any program may read one; the reference
compiler is `kinlight build` and the reference reader is the Kinlight viewer.

This page is normative. JSON Schemas for its files are in [`schemas/`](schemas.md).

## Layout

```text
bundle/
├── manifest.json               the only file with a fixed name
├── data.4f1a9c2e7b30.json      everyone, in one file
├── media/
│   ├── 9b2e61c04d7a.webp       a picture, or an old map
│   └── c41d07ae95f2.t.webp     a picture's thumbnail
└── streets/
    └── 51c0e2a97d4b.json       the modern streets around a place
```

Every file except `manifest.json` *must* be named by a hash of its contents, so a
file's name changing is the only way its contents change. A server may then cache
everything but the manifest forever.

All paths inside a bundle are relative to the manifest and use `/`. Each segment
is made of ASCII letters, digits, `.`, `_` and `-`, and does not begin with a
dot, which rules out `.`, `..` and hidden files. A reader *must* refuse a path
that breaks these rules.

## `manifest.json`

```json
{
  "kinlight": "bundle",
  "version": 3,
  "generated": "2026-12-09T21:14:03Z",
  "generator": "kinlight 0.1.0",
  "family": {
    "title": "The Roosevelts",
    "subtitle": "two branches, one sky",
    "description": ["Two presidents, fifth cousins, and the niece of one who married the other."],
    "anchor": "franklin-d-roosevelt",
    "home": "hyde-park",
    "start": ["theodore-roosevelt", "eleanor-roosevelt"],
    "regions": ["Hudson Valley", "Long Island"],
    "links": [{ "label": "Source", "url": "https://example.org/" }],
    "dateStyle": "day-month-year"
  },
  "data": "data.4f1a9c2e7b30.json",
  "counts": { "people": 48, "media": 12 }
}
```

A compiler always writes `family.anchor` when the family has anyone in it and no
[constellations](#constellations): the source's, or else the person with the
most ancestors, the lowest id breaking a tie.

`dateStyle` is the source's `date_style`, the way a reader writes dates out:
`day-month-year` for "11 October 1884", `month-day-year` for "October 11, 1884",
or `ap` for "Oct. 11, 1884". Absent means `day-month-year`.

`counts.people` is the number of people in the data file, and `counts.media`
the number of pictures in `media/`, not counting thumbnails.

A reader *must* check `kinlight` and `version` before reading anything else, and
*must* refuse a version it does not know with a message that says so. A new
version number means a reader written for the old one would misread the bundle;
additions that old readers can ignore do not change it. See
[Compatibility](#compatibility).

Every string in a bundle is plain text, which a reader *must* show as written,
except the paragraphs of a `story` and a `description`, which are in the [inline
grammar](#stories).

## The data file

```json
{
  "people": [ … ],
  "ties": [ … ],
  "places": { "hyde-park": { … } },
  "tags": { "ww2": { … } }
}
```

### People

Each person carries the fields of their [source file](source-format.md#people),
with these differences:

- `id` is included.
- `born` and `died` are objects: `{ "year": 1884, "month": 10, "day": 11 }`, with
  `month` and `day` present only when known. `qualifier` is `about`, `before` or
  `after`. In a range the object is its start, and `to` is its end:
  `{ "year": 1865, "to": { "year": 1870 } }`. A year is a whole
  number from 1 to 9999, so 850 is `850`. Every date in a bundle, a carer's and a
  tie's among them, keeps the [source format's rules](source-format.md#dates): a
  day comes with its month and is one that existed, and a range has no
  `qualifier` and *must not* end before it starts. A JSON Schema cannot say all of
  this, and what it leaves out binds all the same.
- `aka` is a list of `{ "name" }`.
- `father` and `mother` become `parents`, a list of
  `{ "id", "slot"?, "evidence"?, "note"? }`. `slot` is the source's key, `father`
  or `mother`, which says nothing about anyone's sex. Each parent has a note of
  their own. A reader *must* accept any number of parents, with or without a slot.
- `partners` is gone; couples are listed in [`ties`](#ties).
- `raised_by` becomes `raisedBy`, a list of `{ "id", "kind"?, "from"?, "to"?, "note"? }`
  with dates as objects. Without `kind` a reader says only that the carer raised
  the person.
- `evidence_note` becomes `evidenceNote`.
- `constellation` is present on every person when the sky has
  [constellations](#constellations), computed by the
  [source format's rule](source-format.md#who-belongs-where), and absent otherwise.
- `living` and `placeholder` are present only when `true`.
- `view_as` becomes `viewAs`, present only when `false`. A reader *must not*
  offer such a person as someone to view the sky as, and treats a remembered
  choice of them as it treats an id it does not know.
- `story` is a list of paragraphs in the [inline grammar](#stories). A reader
  *must* render stories without interpreting HTML.
- `places` lists the places the story links to, in the order first mentioned,
  then the places in the source's [`places`](source-format.md#places-in-their-life)
  that the story does not link, in list order; each once, as `{ "id", "note"? }`.
  It may include `place`. A person's *path* is `place`, then these, without
  repeats. Like `place` and the story, it is published only for a person
  published in full.
- `media` entries have `src` and `thumb` bundle paths in place of `file`, and `w`
  and `h`, the pixel size of `src`. A card that only links out has none of these.
- `light` is always present.
- `publish` does not appear.

Someone who counts as living is published only as far as the family's
[settings](source-format.md#living-people), or their own, allow. The fields withheld are absent,
not blanked. `living` is present only for someone their file calls living, so a
reader *must not* take a missing `died` to mean that a person is alive, or a
missing `living` to mean that they are not.

### Stories

A story paragraph, and a paragraph of a `description`, is inline Markdown read
left to right:

- `\` followed by one of `\ * [ ]` is that character, literally. A `\` before any
  other character is a literal `\`.
- `**` toggles strong; otherwise a single `*` toggles emphasis. A run of three is
  `**` then `*`.
- `[text](address)` is a link. `text` may hold emphasis and strong but no link.
  `address` is one of:
  - an `http` or `https` URL that the [URL Standard](https://url.spec.whatwg.org/)
    can parse, with no whitespace, control characters, parentheses, `<`, `>`,
    `"` or `\`, for a person to open;
  - `person:<id>`, a person in this bundle;
  - `place:<id>`, a place in this bundle.
- Everything else is literal text. There is no HTML.

A compiler keeps emphasis and strong closed at each `[`, at each `]` and at the
end of the paragraph, and writes `person:` and `place:` only with an id present
in the same data file. A reader *should* show a `person:` or `place:` link that
names nothing in the bundle as its text alone.

### Light

`light` is how much of a person's story has come down, from 0 (a name) to 4 (a
whole life). It describes the record, not the person, and a viewer *should not*
present it as a rating. Unless the source overrides it, a compiler computes:

```text
score = min(3, floor(words in story / 50))
      + min(2, sources)
      + min(2, clippings)
      + min(2, media entries with a file)
      + (1 if there is a tagline)

light = 0 if score is 0
        1 if score is 1–2
        2 if score is 3–4
        3 if score is 5–7
        4 if score is 8 or more
```

The inputs are counted from what is published. For someone not
[published in full](source-format.md#living-people) `light` is `0`, and a viewer *should*
show the living apart from the scale altogether.

### Ties

```json
{ "a": "ivy-marsh", "b": "walter-pryce", "kind": "married", "ended": "divorce", "from": { "year": 1921 }, "to": { "year": 1926 } }
```

`a` sorts before `b`. A couple may have several ties.

The list gives the order to show each person's partners in. Among the ties of
two people both [published in full](source-format.md#links-between-two-people),
those of any one person come in the [order of their
file](source-format.md#partners), with the ones that have dates in order of date.
Every other tie stands where the ids of its couple put it, and a couple's own
are listed by `kind` (absent, `partner`, `engaged`, `married`) and then by
`ended` (absent, then in the order below). A compiler *must not* let the place
of such a tie depend on its dates or on the order of a file, and a reader
*must not* take it for the order things happened in.

`kind` is `married`, `engaged` or `partner`, and `ended` is `divorce`,
`annulment`, `separation`, `death` or `unknown`. Each is absent when the source
does not say, and so are the dates and `note`.

A reader that names a couple by one of their several ties *should* take the one of
the weightiest `kind` among those not [over](source-format.md#links-between-two-people):
`married`, then `engaged`, then `partner`, then none; and the last listed where two
are of one `kind`. When all are over, it chooses among them all in the same way.

Two people who share a child and have no tie are only that: a reader *must not*
call them married, or use for them or through them a word that means it, such as
*wife*, *father-in-law* or *stepmother*.

### Constellations

When the source declares constellations, `family.constellations` in the manifest
lists them in order:

```json
"constellations": [
  { "id": "marsh", "title": "The Marshes of Thornbury", "anchor": "ellen-marsh", "home": "thornbury", "start": ["ellen-marsh"] },
  { "id": "thorne", "title": "The Thornes", "description": ["Jack's people…"], "anchor": "jack-thorne" }
]
```

`family.anchor`, `family.home` and `family.start` are then absent. Membership is
on each person; a reader does not recompute it. The links between constellations
are not listed: they are the parent links, ties and `raisedBy` entries whose two
people belong to different constellations.

A reader *should* show each constellation as a sky of its own, open the one it
is asked for, or else the first or one the reader chooses, and offer every link
that crosses to another constellation as a way to travel there. A reader that knows nothing of
constellations ignores the key and shows one sky, which is still correct.

### Places and tags

As in the source, keyed by id, and only those that [something published
reaches](source-format.md#what-nothing-published-reaches). A place's `backdrop` is
`{ "src", "w", "h", "credit"? }`, a picture as in `media`, and `within` is the id
of a place in the same data file. `lat` is from -90 to 90 and `lon` from -180 to 180. `kind` is absent when the source gives none. `area` is the place's land, read from its
[area file](source-format.md#area-files), as a list of pieces, one per polygon:

```json
"area": [
  { "name": "Home field", "rings": [[[-73.936, 41.769], [-73.93, 41.769], [-73.93, 41.773], [-73.936, 41.769]]] },
  { "approximate": true, "rings": [[[-73.95, 41.76], [-73.94, 41.76], [-73.94, 41.77], [-73.95, 41.76]]] }
]
```

Each piece has `rings`, the outline first and any holes after it. A ring is at
least four `[longitude, latitude]` positions in degrees, rounded to six decimal
places, and its last position repeats its first. `name` is present when the
source names the piece, and `approximate` only when `true`: the land lies
somewhere within the outline rather than being bounded by it. `streets` is the
bundle path of a [streets file](#streets). `maps` lists the place's
[old maps](#old-maps).

`tagline` and `sources` are as in the source. `story` is the place's
[story](source-format.md#a-places-story), a list of paragraphs in the
[inline grammar](#stories), and `media` lists its pictures and documents in the
form a person's take. A reader
*must not* treat a person a place's story links to as one whose path touches
the place.

`constellations` maps a constellation's id to the `tagline`, `story`, `media` and
`sources` that only its land shows, by the rules in [Words for one
constellation](source-format.md#words-for-one-constellation). It is absent in a
sky with no constellations.

### References

An id in a bundle normally names something in the same data file. A reader *must*
drop one that does not, a parent, carer, tie, place, `within`, tag, `start` entry
or constellation among them, and show the rest as if it were not there.

## Old maps

An old map is a scanned map of a place, published as a picture with the
numbers that lay it on the ground. A place's `maps` lists them in the order the
source does:

```json
"maps": [
  {
    "src": "media/7c1e93ab20d4.webp",
    "w": 3200,
    "h": 2214,
    "title": "Hyde Park, Dutchess County",
    "year": 1867,
    "credit": "County atlas of Dutchess County, 1867; scan from a public library",
    "fit": [2.209783196, -0.11580983, 0.11580983, 2.209783196, -8233947.94, -5131013.78]
  }
]
```

| Key | Meaning |
| --- | --- |
| `src` | The picture, a bundle path. |
| `w`, `h` | Its size in pixels, each a whole number from 1 to 8192. |
| `title` | Plain text. |
| `year` | A whole number, present when the source gives one. |
| `credit` | Who made the map and where the scan is from, as the source gives it. A reader shows it, with the title and year, whenever it draws the map. |
| `fit` | Six numbers `[a, b, c, d, e, f]` placing each pixel of `src` in the world: the point `px` pixels from the picture's left edge and `py` from its top lies at `x = a·px + c·py + e`, `y = b·px + d·py + f`. |

World coordinates are Web Mercator meters, EPSG:3857, with `y` negated so that
it grows southward as a picture's does: a position at longitude λ and latitude
φ is at `x = R·λ`, `y = −R·atanh(sin φ)`, with λ and φ in radians and
`R = 6378137`. A fit is computed for the picture as published, so a compiler
that resizes a scan scales the fit with it. A map across the 180° line is laid
down whole, so its `x` runs past the edge of the world, `±R·π`, on one side. A compiler *should* round `a` to `d`
to ten significant figures and `e` and `f` to the centimeter.

The map covers the four points the fit gives for the picture's corners, `(0, 0)`,
`(w, 0)`, `(w, h)` and `(0, h)`, so a reader knows where it lies without
fetching the picture. A reader *must* ignore a map whose fit does not give a
finite area, *may* ignore one more than twice as wide or as tall as the world,
and *should* fetch a map's picture only when a person asks to see
old maps and the map is in view.

## Media

A picture is a WebP, JPEG or PNG file, whether it is a `src`, a `thumb`, a
`backdrop` or an old map, and its name ends in `.webp`, `.jpg`, `.jpeg` or
`.png` to match. The reference compiler writes WebP. A reader *should*
leave out a picture it cannot show, and *must not* open or link to a bundle file
whose name ends in anything else: a host would serve an HTML or SVG file as a
page of the site, free to run script there.

A compiler *must* tell what a source picture is from its contents, not its name,
and *must not* copy any source file into a bundle unchanged.

A compiler *should* publish each picture as a full-size file no wider or taller
than 2400 pixels and a thumbnail no larger than 480, and each old map as one
file no wider or taller than 3200 pixels, with no thumbnail. It *must* strip
embedded metadata (EXIF, GPS, XMP) from every one. Family photographs often
carry the coordinates of a home.

A media file is published only if a published field refers to it. A picture
attached only to someone not published in full is left out of the bundle.

## Streets

A streets file holds the modern streets and water around a place, read from its
[source streets file](source-format.md#streets-files). It is published under
`streets/`, named by a hash of its bytes, and only if a place's `streets` names it:

```json
{
  "kinlight": "streets",
  "version": 1,
  "credit": "© OpenStreetMap contributors",
  "lines": [
    { "kind": "water", "name": "Hudson River", "points": [[-73.9494, 41.7601], [-73.9463, 41.8003]] },
    { "kind": "major", "name": "Albany Post Road", "points": [[-73.9352, 41.7629], [-73.9339, 41.7845]] }
  ]
}
```

| Key | Meaning |
| --- | --- |
| `kinlight`, `version` | `"streets"` and `1`. A reader *must* ignore a streets file whose version it does not know. |
| `credit` | Whose data the lines are, as the source gives it. |
| `lines` | Each `{kind, name?, points}`. `kind` is `water`, `track`, `minor` or `major`, as in the source. `points` are at least two `[longitude, latitude]` positions in degrees, rounded to five decimal places, with no position repeated twice in a row. |

A compiler publishes one line for each `LineString` and one for each part of a
`MultiLineString`, drops altitudes, and drops a line left with fewer than two
positions after rounding. Lines are sorted by `kind` in the order `water`,
`track`, `minor`, `major`, so a reader drawing them in turn puts through roads on
top; then by `name`, unnamed lines first, comparing code units; then by their
positions, longitude before latitude.

A reader fetches a streets file only as a bundle path, and only when a person
asks to see streets. Whenever it draws a file's lines, it shows that file's
`credit`.

## Where a viewer looks

A viewer loads `bundle/manifest.json` relative to its own `index.html`. That is
the whole of a deployment: the viewer's files and a `bundle/` folder on any web
host.

A viewer also looks for an optional `kinlight.json` beside `index.html`:

| Key | Meaning |
| --- | --- |
| `bundle` | Where the bundle lives, relative to the viewer. Default `bundle/`. It *must* be on the viewer's own origin. |
| `demo` | `true` on the public example site: the viewer introduces Kinlight itself alongside the family. |
| `docs` | A link to the documentation, shown with that introduction. |
| `repo` | The viewer's source code, linked from "Made with Kinlight" on every site and from that introduction. |

A missing or unreadable `kinlight.json` is the same as an empty one.

A bundle carries no access control. A host that serves one privately *must*
refuse every file under `bundle/`, not only the page, to a visitor who has not
signed in. A viewer sends the site's own cookies with each request, so a sign-in
that uses them works without the viewer knowing of it.

## Compatibility

- A reader of this page reads version 3 and refuses any other.
- A reader *must not* refuse a bundle for anything else it does not know, so that
  a compiler can add to the format within a version:
  - It ignores object keys it does not know.
  - A word it does not know in a closed list, such as a place's or a tie's `kind`,
    an `evidence` grade or a `dateStyle`, is as if it were absent. A `qualifier` it
    does not know is `about`, and an `ended` it does not know is `unknown`.
  - It skips an entry of a list, or of `places` or `tags`, that lacks what the
    entry cannot do without, such as a person with no `name`, and drops an
    optional value it cannot read, such as a link that is not `http` or `https`.
  - It drops a date that breaks [the rules for dates](#people) whole, rather than
    show the part it can read, and still shows whoever it belongs to.
  - What it drops never brings back what is over. A tie that loses its `to` and has
    no `ended` reads as one with `ended` `unknown`, and a person who loses their
    `died` is not shown as living because of it.
  - It takes `null` for an optional value as the value being absent: a tie with
    `"ended": null` and no `to` has not ended.
- A reader *must not* fetch any URL from a bundle except bundle paths resolved
  against the manifest's own location. Links (`url`) are for a person to
  follow, never for the viewer to load.
