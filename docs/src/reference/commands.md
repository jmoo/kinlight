# Commands

This page lists every `kinlight` command and option, with an example of each.
[Making a sky](../guide/quick-start.md) shows them in the order a family historian
meets them.

Where a command takes a family folder as `[dir]`, it defaults to the current
directory, except `serve`, which serves the example family when no folder is
given.

Kinlight treats a family folder as something another person may have sent. No
command reads a file outside it, whatever the folder's files or links say, and a
command that would write through a symbolic link in the folder, or to a `--out`
that is itself a symbolic link, stops and names the link. Control characters in
the family's files are left out of what is printed.

## Running it

| How | Command |
| --- | --- |
| Nix, once | `nix run github:jmoo/kinlight -- <command> …` |
| Nix, in a shell | `nix shell github:jmoo/kinlight`, then `kinlight <command> …` |
| A family repository's flake | `nix run . -- <command> …` (see [Keep your family's data](../guide/keeping.md#with-nix)) |
| A checkout, without Nix | `node packages/cli/dist/kinlight.js <command> …` after `npm run build` |

`nix run github:jmoo/kinlight` with no command runs `kinlight serve --open` on
the example family.

## Help and version

`kinlight --help`, `-h` or `help` lists the commands. `kinlight <command> --help`,
or `kinlight help <command>`, shows one command's options and examples.
`kinlight --version`, `-v` or `version` prints the version.

## Environment variables

| Variable | Meaning |
| --- | --- |
| `KINLIGHT_VIEWER` | A folder holding another build of the viewer, for `serve`, `site` and `print`. `--viewer` comes before it. |
| `KINLIGHT_EXAMPLE` | The family `serve` shows when no folder is given. |
| `SOURCE_DATE_EPOCH` | The time of the build, in seconds since 1970, in place of the clock, so that the same folder always builds the same bytes. It also decides [who counts as living](../spec/source-format.md#who-counts-as-living), so one more than a day ahead is refused. |

`print` also reads [`CHROME`](#kinlight-print), and the pictures kept between
builds follow [`XDG_CACHE_HOME`](#kinlight-build).

## `kinlight init`

```text
kinlight init <dir> [--force]
```

Creates `<dir>` as a new family folder: `kinlight.yaml`, `people/` with three
placeholder people, `places.yaml`, `tags.yaml` and `media/`. It refuses to write
into a folder that already has files in it unless `--force` is given.

```sh
kinlight init marsh-family
```

## `kinlight import`

```text
kinlight import <file.ged> <dir> [--title <text>]
```

Creates `<dir>` as a new family folder from a GEDCOM file, version 5.5, 5.5.1 or
7.0. [Coming from other software](../guide/other-software.md) has what comes
across and what does not.

`<dir>` must not exist, or be empty, and must not be the folder you are in. It is
written whole or not at all, and always passes `kinlight check` with no errors.
A person is written as having died only when the file says `Y` or gives a date
that is certainly past, and the report lists everyone else. The same file gives the
same folder, unless a date in it that could have been still to come has since
passed. The day is today, or that of `SOURCE_DATE_EPOCH` where it is set. The new
folder also holds:

- `research/<name>.ged`, a copy of the file, byte for byte;
- `research/import-report.md`, with everything that was not brought across, and why.

The file is taken to be something another person may have sent. Nothing in it is
opened, fetched or used as a path, and its text is written so that none of it is
read as Markdown or as a link. It may be in UTF-8, in UTF-16 with a byte order
mark, in Windows-1252 (`CHAR ANSI`) or in ASCII, and at most 256 MB. A line that
is not GEDCOM is passed over and reported. What import writes is at most 200 MB, the
copy of the file aside, and a file that would make more is refused. Notes on one
person of more than 100,000 characters are left out whole and reported.

| Option | Meaning |
| --- | --- |
| `--title <text>` | The family's title. The default is the file's name. |

```sh
kinlight import marsh.ged marsh-family --title "The Marsh Family"
```

## `kinlight export`

```text
kinlight export [dir] [--out <file.ged>] [--with-living] [--force]
```

Writes the family as a GEDCOM 5.5.1 file in UTF-8, for other family tree
programs. The folder must have no errors. The file holds no more than the
[bundle](../spec/bundle-format.md) would: what the [living
settings](../spec/source-format.md#living-people) hold back is not in it.

| Option | Meaning |
| --- | --- |
| `--out <file.ged>` | Where to write it. The default is a file named from the family's title, in the current folder. |
| `--with-living` | Write everything in the folder, with `RESN privacy` on the record of each person taken to be living or held back. For your own use: do not share it. |
| `--force` | Replace a file that `kinlight export` did not write. Without it, such a file is left alone. |

The same folder always gives the same file, except that people come to be [taken
to have died](../spec/source-format.md#who-counts-as-living) as time passes. The
command prints how many of each thing it left out, counting nothing that is held
back. It prints the checker's warnings only when it cannot write the file.

Where 5.5.1 has no tag of its own for something, the file says it in words that
`kinlight import` knows again:

| Kinlight | GEDCOM 5.5.1 |
| --- | --- |
| `place` | `EVEN` with `TYPE Associated place`, never a `BIRT` `PLAC` |
| `places`, and places a story links | `EVEN` with `TYPE Place in their life` |
| A tie of `kind: partner`, or with no `kind` | `EVEN` in the couple's `FAM`, with `TYPE Partnership` or `TYPE Couple` |
| A tie that ended other than by a marriage's divorce or annulment | `EVEN` with a `TYPE` such as `Separation` or `Ended by death` |
| `raised_by` of `kind: adoptive` or `foster` | `FAMC` with `PEDI adopted` or `PEDI foster`, and an `ADOP` with no date for an adoption |
| `raised_by` of any other kind, or none | `ASSO` with a `RELA` such as `guardian`, `step-parent` or `carer` |
| Two people who share a child and have no tie | A `FAM` with no event |
| `sex: x` | `SEX X`, which 5.5.1 does not define and 7.0 does |
| `placeholder` | `TYPE not known` on the `NAME` |

The years someone cared for a child are written in a note, whatever the kind of
care, since they are not the date of an adoption. Two carers are in one `FAM` only
when they have a tie or a child in common. Otherwise each has one of their own.

A folder that is exported with `--with-living` and imported again comes back with
the same people, dates, parents, carers and ties, but for what `export` leaves out
and these:

- ids are made anew from names, and `kinlight.yaml` with them;
- a story is plain text, with no emphasis, links or headings;
- a place's name takes in those of the places around it;
- each person marked `RESN privacy` has `publish: name-only`;
- the `from` and `to` of a carer are in the `note`, and that note is left out for
  adoption and fostering when a carer may be living or is held back;
- a place has no position when only people who may be living have it;
- a carer who is also the person's `father` or `mother` is only the parent;
- a tie that stands beside another is ended by whatever ends the other, or is in
  the note of one of its kind that ended, unless the end has a date and the tie
  certainly began after it, and two marriages or two engagements with no end between
  them come back as one;
- an engagement with no end, followed by a marriage, ends at the date of the
  marriage, or is in its note when either has no date;
- a tie that a death ended comes back as ended by a divorce, a separation or
  another parting of the same couple, unless that parting has a date and the tie
  certainly began after it;
- a marriage or an engagement dated in the future, a death whose date is not
  certainly past, such as `after 1990`, and one dated certainly before the birth are [not taken to have
  happened](../guide/other-software.md#when-the-file-says-that-something-happened).

```sh
kinlight export marsh-family --out marsh.ged
```

## `kinlight check`

```text
kinlight check [dir] [--json]
```

Validates a family folder against the [source
format](../spec/source-format.md#what-a-compiler-must-check) without building
it. Each finding is printed as `path:line: message`. After them come the places
and tags left out of the bundle because [nothing published reaches
them](../spec/source-format.md#what-nothing-published-reaches). Then each
[old map](../guide/old-maps.md) that could be fitted gets a line saying how far
its points miss on average and at most, in meters, and at which point. Exits
with status 1 if there is any error, and 0 if there are only warnings or
nothing.

`--json` prints the findings as JSON instead, for editors and scripts, with the
old maps' fits under `maps` and the ids left out under `unpublished`, as `places`
and `tags`.

```sh
kinlight check marsh-family
kinlight check --json > findings.json
```

## `kinlight migrate`

```text
kinlight migrate [dir] [--check]
```

Brings a folder written in an older [source format](../spec/source-format.md) up
to the current one, in place. It rewrites only what the new format changed, and
keeps comments, blank lines, the order of keys and the text of stories. It never
settles a question of fact: after the changes it lists what a person must decide.

Nothing is written until every file has been converted and read back: its values
must be the old ones converted, its story the same bytes, and its comments all
there. If any file fails, or is not UTF-8, cannot be read, or is a symbolic link,
the command names it, changes nothing and exits with status 1. Each file is then
replaced whole, by a new file renamed over it, `kinlight.yaml` last, so an
interrupted run can be made again.

On a folder already in the current format it does nothing. [Upgrade a
folder](../guide/upgrading.md) explains each change.

`check`, `build`, `serve` and `site` refuse an older folder with a message that
names this command.

| Option | Meaning |
| --- | --- |
| `--check` | Print each change as `path:line: change`, and the questions, and write nothing. |

```sh
kinlight migrate marsh-family --check
kinlight migrate marsh-family
```

## `kinlight streets`

```text
kinlight streets [dir] [place…] [--refresh] [--endpoint <url>]
```

Fetches the modern streets and water around places from OpenStreetMap and saves
each as the [streets file](../spec/source-format.md#streets-files) its place
names. A place is fetched only if its entry in `places.yaml` has `streets:`, and
only if that file does not exist yet. Name place ids after the folder to fetch
only those. The file's folder is created if needed. The command stops at a file
that appeared where it was about to write while the server was asked, unless
`--refresh` is given.

| Option | Meaning |
| --- | --- |
| `--refresh` | Fetch again, replacing streets files that already exist. |
| `--endpoint <url>` | The Overpass server to ask. Default `https://overpass-api.de/api/interpreter`. |

This is the only command that uses the network; `check`, `build`, `serve`
and `site` never contact a map service. Before its first request it prints, for
each place, its name, its two boxes and the server. Then it sends
one request per place, a few seconds apart, as `kinlight/<version>`: an
[Overpass QL](https://wiki.openstreetmap.org/wiki/Overpass_API/Overpass_QL)
query holding the two boxes and the kinds of way it wants, and nothing else
about the family or the person running it. For Hyde Park:

```text
[out:json][timeout:120];
(
  way["highway"~"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link)$"](41.6727,-74.0836,41.8973,-73.7824);
  way["highway"~"^(tertiary|tertiary_link|unclassified|residential|living_street|pedestrian)$"](41.7361,-73.9691,41.8119,-73.8629);
  way["highway"="track"](41.7361,-73.9691,41.8119,-73.8629);
  way["waterway"~"^(river|canal|riverbank)$"](41.6727,-74.0836,41.8973,-73.7824);
  way["natural"="coastline"](41.6727,-74.0836,41.8973,-73.7824);
  way["natural"="water"]["water"~"^(river|canal)$"](41.6727,-74.0836,41.8973,-73.7824);
  relation["natural"="water"]["water"~"^(river|canal)$"](41.6727,-74.0836,41.8973,-73.7824);
  way["waterway"="stream"](41.7361,-73.9691,41.8119,-73.8629);
);
out geom;
```

A place's own close box is 6 km across for a town, city, port or county, or the place's
[span](../guide/ground.md#how-close-the-map-comes) when that is smaller, as for a farm, church, cemetery or building,
grown to take in the place's `area` with a margin on each side of a fifth of its
larger side. The *close* box fetched is the union of the place's own close box
and the own close box of every place `within` it at any depth, each around its
own point or land. It is at most 12 km across, centered on the place, so a place
within that lies farther out than about 6 km is covered only in part, or not at
all. The command names each place within whose point lies outside the close box,
leaving out any that names its own `streets` or lies within one that does inside
the place fetched. Every street, track and stream in it is taken. The *wide* box is the
place's span, grown to take in its area and the close box, and at most 60 km
across; only through roads and rivers, canals, coasts and river shores are taken
from it. A place with an `area` and no `lat` and `lon` is centered on its land.
A box across the 180° line is printed and asked for as two parts, one on each side.

| OpenStreetMap | Kind |
| --- | --- |
| `highway` = `motorway`, `trunk`, `primary`, `secondary` and their `_link`s | `major` |
| `highway` = `tertiary`, `tertiary_link`, `unclassified`, `residential`, `living_street`, `pedestrian` | `minor` |
| `highway` = `track` | `track` |
| `waterway` = `river`, `canal`, `riverbank`, `stream`; `natural` = `coastline`; the outline of `natural` = `water` with `water` = `river` or `canal` | `water` |

Service roads, driveways, footpaths, cycleways, railways, lakes and ponds are
left out. A line keeps the way's `name` when it has one. Ways of one kind and
name are joined end to end, cut to their box, simplified to within 3 m when they
reach the close box and 15 m otherwise, and rounded to five decimal places;
lines are sorted as in the [bundle](../spec/bundle-format.md#streets), so the
same data always writes the same bytes. The file holds one feature per line of
text, so a change reads well in a diff. Its `credit` is
`© OpenStreetMap contributors`.

If the server refuses, does not answer (busy servers answer HTTP 429 or 504),
passes the request on to another address or answers with more than 64 MB,
the command names the place, keeps the files already written and exits with
status 1. Run it again later; places whose file exists are skipped.

```sh
kinlight streets marsh-family
kinlight streets marsh-family thornbury-farm --refresh
```

## `kinlight build`

```text
kinlight build [dir] [--out <dir>] [--force]
```

Checks the folder and compiles it to a [bundle](../spec/bundle-format.md). The
default output is `<dir>/.kinlight/bundle`; `--out`, or `-o`, names another. Building:

- applies the family's [living settings](../spec/source-format.md#living-people);
- resizes pictures to at most 2400 pixels on the longest side and makes
  thumbnails of at most 480, and old maps to at most 3200;
- strips embedded metadata (EXIF, GPS, XMP) from every published picture;
- packs each place's streets file, named by a hash of its contents;
- names every file except `manifest.json` by a hash of its contents;
- leaves out media that no published field refers to.

Building never uses the network.

The resized pictures are kept between builds in `kinlight/pictures/` under your
own cache folder, with a folder for each family: `$XDG_CACHE_HOME` if it is set,
else `~/Library/Caches` on macOS, `%LOCALAPPDATA%` on Windows and `~/.cache`
elsewhere. Nothing in a family folder is ever taken for a picture already
resized. Delete the cache at any time; the next build fills it again.

Exits with status 1 and writes nothing if the check finds an error. If `--out`
already holds files that are not a bundle, it is left alone unless `--force` is
given. The default output is Kinlight's own folder, and is replaced whatever it
holds.

When a build can neither put the new files in place nor put back what was there
before, it keeps the old files in a hidden folder beside the output and names it.
Every later `build`, `serve` or `site` with the same output warns of that folder
until you move or remove it. Look inside first: it may hold the only copy.

```sh
kinlight build marsh-family --out /tmp/marsh-bundle
```

## `kinlight serve`

```text
kinlight serve [dir] [--port 4747] [--host 127.0.0.1] [--open]
```

Builds the family, serves the viewer with it, and watches the folder: every
save rebuilds the bundle and reloads open pages. Problems found on a rebuild are
printed in the terminal, and the page keeps the last good build. Until the family
has built once since the command started, nothing of it is served. The page that
[`kinlight print`](#kinlight-print) draws cards with is not served. With no `dir`,
serves the example family.

It answers only requests addressed to `localhost` or a name that ends in
`.localhost`, to a loopback address such as `127.0.0.1` or `[::1]`, to the
address it listens on or to the name given with `--host`. Others get HTTP 421, so
that a website open in the same browser cannot read the family. With `--host
0.0.0.0` or `--host ::` it also answers to this computer's name, in full or only
the part before the first dot, to that part with `.local`, and to any address
written in numbers. The port in the request does not matter, so a forwarded port
works.

| Option | Default | Meaning |
| --- | --- | --- |
| `--port`, `-p` | `4747` | The port to listen on. |
| `--host` | `127.0.0.1` | The address to listen on. `0.0.0.0` makes the sky reachable from other devices on the network. |
| `--open` | off | Opens the sky in the default browser once it is ready. |
| `--viewer` | the built-in viewer | A folder holding another build of the viewer. |

```sh
kinlight serve marsh-family --open
kinlight serve marsh-family --host 0.0.0.0 --port 8080
```

## `kinlight site`

```text
kinlight site [dir] --out <dir> [--demo] [--docs <url>] [--repo <url>]
```

Builds the family and writes a complete static site to `--out`: the viewer, the
bundle in `bundle/`, and a [`kinlight.json`](../spec/bundle-format.md#where-a-viewer-looks)
site configuration. Upload the output folder's contents to any static host, [in
place of the last site](../guide/share-static.md#when-you-publish-again) and not
on top of it.

| Option | Meaning |
| --- | --- |
| `--out`, `-o` | Required. The folder to write. |
| `--demo` | Marks the site as Kinlight's public example: the viewer introduces Kinlight itself alongside the family. |
| `--docs` | A link to the documentation, shown with that introduction. Default `https://jmoo.github.io/kinlight/docs/` with `--demo`, and none without it. Like `--repo`, an `http` or `https` address that a browser can open. |
| `--repo` | The source code the site links to, from "Made with Kinlight" and from that introduction. Default `https://github.com/jmoo/kinlight`. If you publish a changed viewer, give the address of your version. |
| `--viewer` | A folder holding another build of the viewer, in place of the built-in one. |
| `--force` | Replace `--out` even if it holds files that are not a site. |

```sh
kinlight site marsh-family --out _site
kinlight site examples/roosevelt --out _site --demo \
  --docs https://jmoo.github.io/kinlight/docs/ --repo https://github.com/jmoo/kinlight
```

## `kinlight print`

```text
kinlight print [dir] --url <address> [--size <size>…] [--bleed <length>] [options]
```

Writes [cards to hand round](../guide/print.md): the sky of each constellation,
or of the whole family when it has none, with its title and a code that opens
the site. Each card is written as `<id>-<size>.pdf`, to print, and
`<id>-<size>.png`, to look at. In a family without constellations the id is
`sky`.

| Option | Meaning |
| --- | --- |
| `--url` | The site's address, `http://` or `https://`, without `?` or `#`. Required unless `--no-code`. The code holds this address, with `?c=<id>` after it for a constellation, and nothing else. |
| `--size` | `a5` (the default), `a6`, `half-letter` (8.5 × 5.5 in), `quarter-letter` (5.5 × 4.25 in), `postcard` (6 × 4 in), or a measure such as `7x5in` or `180x120mm`, from 5 × 3.5 in to 24 in wide. Always landscape. May be repeated. |
| `--bleed` | Also writes `<id>-<size>-bleed.pdf` and its `.png`, with this much more paper on every side: `0.125in`, `3mm`, up to 1 in. |
| `--constellation` | Print only the constellation with this id. May be repeated. |
| `--title`, `--subtitle` | Words to use in place of the family's own, when one card is being made. `--subtitle ""` leaves the line off. |
| `--no-code` | Leave off the code and the address under it. |
| `--out`, `-o` | The folder to write to. The default is `print/` in the family folder. Cards of the same name are replaced. |
| `--browser` | The Chrome, Chromium, Edge or Brave that writes the files. The default is the one named by the `CHROME` environment variable, then the first found in the usual places. A name without a slash is looked for on `PATH` only. |
| `--open` | Write no files. Serve the cards on this computer and open the first in your default browser, to print from there. |
| `--viewer` | A folder holding another build of the viewer, in place of the built-in one. |

With no such browser installed, it serves the cards as `--open` does and prints
the address of each. It stops at Ctrl+C.

```sh
kinlight print marsh-family --url https://sky.example.org
kinlight print marsh-family --url https://sky.example.org \
  --constellation thorne --size postcard --size 7x5in --bleed 0.125in
```
