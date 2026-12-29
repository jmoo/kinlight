# Architecture

This page describes Kinlight's packages and how a family travels from a folder
of files to a sky in a browser.

## Data flow

```text
  family folder                      bundle                         browser
 ┌──────────────────┐   kinlight   ┌────────────────────┐        ┌────────────────┐
 │ kinlight.yaml    │    build     │ manifest.json      │ fetch  │ viewer         │
 │ people/*.md      │ ───────────▶ │ data.<hash>.json   │ ─────▶ │  src/core      │
 │ places.yaml      │  check,      │ media/<hash>.webp  │        │  renderer      │
 │ tags.yaml        │  policy,     │ media/<hash>.t.webp│        │  panel, search │
 │ media/           │  links,      │ streets/<hash>.json│        │  ground        │
 │ areas, streets   │  pictures    └─────────┬──────────┘        └───────▲────────┘
 └──────────────────┘                        │                           │
                                             │                           │
                       kinlight site ────────┴──▶ any static host ───────┘
                                                  index.html, bundle/
```

The source folder is what people write. The bundle is what the viewer reads.
The compiler between them is the only place the source format is interpreted,
so the viewer never sees a source file, an unpublished field or an original
picture.

## Packages

| Package | What it is |
| --- | --- |
| `packages/schema` | The source and bundle formats as Zod schemas, which are the single source of truth for the [JSON Schemas](../spec/schemas.md). Also date parsing and the [light](../spec/bundle-format.md#light) computation. Every other package depends on it. |
| `packages/cli` | The `kinlight` command: init, check, migrate, streets, build, serve, site, print, import and export. The reference compiler. |
| `packages/viewer` | The viewer: one static Svelte 5 app built with Vite, which loads a bundle at runtime. |
| `examples/roosevelt` | The example family, the Roosevelts, shown by the public example site and a bare `nix run`. |
| `docs/` | This book, an mdBook. |

## The viewer

The viewer is built once and is the same for every family. It holds no family
data; at startup it reads the optional `kinlight.json` beside its `index.html`
and loads the bundle from where that says, by default `bundle/`
([Where a viewer looks](../spec/bundle-format.md#where-a-viewer-looks)).

Inside the viewer, `src/core` holds the pure logic: kinship (how two people are
related, in words), layout (where each star sits), search, and the ground
(`ground.ts`: each constellation's places, paths, levels and regions;
`geo.ts`, the Web Mercator projection; `streets.ts`, reading streets files
and choosing which ones a view needs; `oldmaps.ts`, placing each old map by its
fit and choosing which a view draws whole, which as an outline, and in what
order; and `tone.ts`, which finds which side a scan's ink is on from the bulk
of its middle, the ground under each part of it from coarse cells, and turns
that ground dark and the ink light). It has no DOM and no rendering, so it is
tested directly. The sky is drawn with Canvas 2D behind a small renderer
interface, so the drawing can change without touching layout or kinship. The
panel, search box and filters are Svelte components.

The [land](../guide/ground.md) is a second view, under the sky. Its code and
its files call it the ground; its address is `v=land`, and `v=ground` works too. Its
renderer and view are in `src/ground`, and `src/ground/index.ts` gathers them with the
components only the ground uses into a separate chunk, loaded the first time a
reader goes down, so a reader who never does pays nothing for it. A ground that
fails to load leaves the sky working. The base map, `src/ground/basemap.json`,
is land, lakes, rivers, borders and names from Natural Earth, packed by
`scripts/basemap.mjs` (see [Generated files](building.md#generated-files)). It
ships with the viewer and is fetched from the viewer's own origin; no map
service is contacted. Streets files are bundle files like any other: while a
reader has streets switched on and the map is close to a place that names one,
the ground fetches it as a bundle path resolved against the manifest, keeps it
for the visit, and draws it between the base map's land and the family's own
marks. Old maps work the same way and are drawn under the streets: while they
are switched on, a map's picture is fetched once it is in view and large enough
on screen, decoded and toned once in a worker with an offscreen canvas (on the
page itself where there is no worker), halved into smaller copies for drawing
far out, and drawn through the canvas transform its fit gives, clipped
to its own outline and to the parts no later map covers. With old maps off the
ground does no work for them.

`print.html` is a second page, for [`kinlight print`](commands.md#kinlight-print).
It loads a bundle through the same loader, lays one card out in HTML and SVG at
its real size, sets `@page` to match, and has the sky's own renderer draw one
constellation once, without words, onto a canvas at 300 pixels an inch or more.
Its address says which card: `w`, `h` and `bleed` in inches, `c`, `url`, `title`
and `subtitle`. The measures are in `src/core/card.ts` and the star code in
`src/core/starcode.ts`. When the card is drawn the page sets `data-card` on its
root element to `ready`, or to `failed` with the reason in its alert. The
command serves the page on `127.0.0.1` and drives an installed Chromium-family
browser over a pipe to write the files. The page is built apart from the viewer,
into `print/`. `kinlight site` leaves that folder out and `kinlight serve` does
not serve it: neither may offer a page that puts any title and address on a card.

Bundle text is rendered as text. Stories are inline Markdown limited to
emphasis, strong, `http(s)` links and links to people and places in the bundle,
parsed by the viewer and never handed to the browser as HTML. A link to a person
or a place is a button that goes to their star or flies to the place on the
land, not an address. The viewer fetches nothing from a bundle except bundle
paths resolved against the manifest.

## The compiler

`kinlight build` reads the folder, validates every file against
`packages/schema`, resolves ids, runs the cross-file checks, applies the
living settings, computes light, processes pictures, and writes the bundle.
`serve` and `site` both start with the same build.

Links to people and places are resolved at compile time. The compiler parses
each story and description, checks that every `[[id]]` names a person
or place, and writes it in the bundle as a Markdown link to `person:<id>` or
`place:<id>` with the shown text filled in. From the same parse it derives each
person's `places`: the places their story links to in order of first mention,
then the places in their `places` list that the story does not link, published
only with the story, each with the note from the list. It reads each place's `area` file, validates it
as GeoJSON polygons, and writes it as rounded rings. It reads each place's
`streets` file the same way and writes it as its own hashed bundle file of
rounded lines. For each old map it reads the scan's size, fits an affine
transformation from the scan's pixels to Web Mercator through the map's points,
reports how far the points miss, publishes the scan like any picture but larger
and without a thumbnail, and scales the fit to the size published. The viewer
never parses `[[…]]` or GeoJSON, and never fits a map.

`kinlight streets` is the one command that uses the network: it asks an
Overpass server for the roads and water around the places an author chose, and
saves them in the family folder, where they are kept in git like any other
source file. The build reads only those files, so it stays offline and
repeatable, and a reader's browser never contacts a map service.

A family with [constellations](../spec/source-format.md#constellations) is still
one bundle. The compiler seats every person in one constellation at build time,
using `assignConstellations` from `packages/schema` so that every compiler
applies the same rule, and writes the result on each person; the viewer reads
membership and never recomputes it. Care links (`raisedBy`) are a third kind of
edge beside parent links and ties: they count as one step for membership, and the
viewer draws and words them apart from parentage.

Because every bundle file except the manifest is named by its contents, a host
can cache them forever.

## Privacy and sign-in

Kinlight has no server, accounts or access control. A deployment is static
files, and who may fetch them is up to the host.
[Share it privately](../guide/share-private.md) sets up Cloudflare Access in
front of a static deployment. A host's sign-in must cover the bundle as well as
the page. The viewer requests everything from its own origin with that origin's
cookies, so it works unchanged behind one. When a sign-in expires while the page
is open, further fetches fail; reloading the page brings the visitor back to it.
