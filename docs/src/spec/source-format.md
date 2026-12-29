# Source format, version 2

A Kinlight family is a folder of plain text files. People are Markdown files with
YAML front matter, so the folder reads well on its own, diffs cleanly in git, and
opens in any Markdown editor.

This page is normative. The words *must*, *should* and *may* carry their RFC 2119
meanings. The machine-readable form of every structure here is a JSON Schema in
[`schemas/`](schemas.md), generated from `packages/schema`.

## Layout

```text
my-family/
├── kinlight.yaml        required; makes the folder a family
├── people/
│   ├── ellen-marsh.md   one file per person
│   └── …
├── places.yaml          optional
├── places/              optional; places' stories, by any name
├── tags.yaml            optional
└── media/               optional; pictures and documents
```

A compiler *must* ignore files and folders it does not know, so a family folder
can also hold research notes, a README or editor settings. It *should* warn about
two kinds that are probably mistakes: another `.yaml` or `.yml` file beside
`kinlight.yaml`, and anything in `people/` that is not a `.md` file.

Every file is UTF-8. YAML is read as YAML 1.2 with its core schema, in which
`1884-10-11` is text and `1884` is a number; both are accepted wherever a date is
expected. A tool built on a YAML 1.1 library, where an unquoted date becomes a
date object, *must* convert it back or ask for quotes.

## Addresses

An address for a person to open, which is every `url` in these files, must be an
`http` or `https` address that a browser can open. It starts with `http://` or
`https://`, the [URL Standard](https://url.spec.whatwg.org/) can parse it, and it
holds no white space, `<`, `>` or `"`, which are written `%20`, `%3C`, `%3E` and
`%22`. An address with a port above 65535 is one that no browser can open. In the
Markdown of a story or a description those four characters are allowed after the
site's name, where a compiler *must* write them that way for the reader.

## Identifiers

A person's id is the name of their file without `.md`. Place and tag ids are the
keys of `places.yaml` and `tags.yaml`. An id is lowercase ASCII letters and digits
in words joined by single hyphens, at most 64 characters: `ellen-marsh`, `port-ellis`, `ww2`.
It *must not* begin with `x-`, which is kept for [keys of your own](#keys-of-your-own). All of
this holds for the ids of [constellations](#constellations) too.

Ids are how files refer to each other. They are also public: the id of everyone
in the tree is published at every [level](#the-four-levels), as is that of every
place, tag and constellation that is published, and a viewer puts them in its
addresses. So an id *should not* hold anything the family holds back, such as a
living person's year of birth. To tell two people of one name apart, add a
number: `june-marsh-2`.

Renaming a person's file changes their id. Every reference to it *must* change
with it, and an address that used the old id no longer finds them.

People and places share one set of ids: a person and a place *must not* have the
same one, so a [link](#links-to-people-and-places) always names one thing. Tags
have a set of their own.

## Keys of your own

A key that begins with `x-` belongs to the family or to a tool it uses. It may
appear in any mapping, in any YAML file or front matter here, with any value. A
compiler *must* ignore it and *must not* publish it, and no version of this
format will give one a meaning. No [id](#identifiers) begins with `x-`, so a
place or tag is never mistaken for one.

```yaml
name: Ellen Carver Marsh
x-archive-box: 14
```

## Plain text and Markdown

Two things are Markdown: a [story](#the-story), a person's or a place's, and a
`description`. Every other piece of text in these files, titles, taglines,
notes, captions and credits among them, is plain text. A compiler publishes it as
written, and `*`, `[[…]]` and `<…>` in it are only characters.

## `kinlight.yaml`

| Key | Type | Meaning |
| --- | --- | --- |
| `kinlight` | `2` | Required. The source format version. |
| `title` | text | Required. Shown as the name of the sky. |
| `subtitle` | text | A line under the title. |
| `description` | Markdown | A few paragraphs shown when the family is first opened. |
| `anchor` | person id | The household the layout is hung from. Nothing on screen marks it. Defaults to the person with the most ancestors. |
| `home` | place id | The place shown before anyone is selected. |
| `living` | [living settings](#living-people) | Who counts as living, and how much of them is published. |
| `date_style` | `day-month-year` \| `month-day-year` \| `ap` | How dates are written out for readers: "11 October 1884" (the default), "October 11, 1884", or "Oct. 11, 1884" as American newspapers do. It changes nothing about how dates are written in these files. |
| `start` | list of person ids | Stories offered first, in this order. |
| `regions` | list of text | The order regions are offered in as filters. Regions not listed follow by name. |
| `links` | list of `{label, url}` | Links shown with the description. Each `url` is an [address](#addresses). |
| `constellations` | list of [constellations](#constellations) | Several trees in one sky. |

## People

`people/<id>.md` is YAML front matter between `---` lines, then the story.

```markdown
---
name: Anna Eleanor Roosevelt
short: Eleanor Roosevelt
sex: f
born: 1884-10-11
died: 1962-11-07
father: elliott-roosevelt
mother: anna-hall
partners: [franklin-d-roosevelt]
place: hyde-park
line: Roosevelt
tagline: First Lady, diplomat, and niece of one president before she married another.
tags: [first-lady, diplomat]
sources:
  - title: Eleanor Roosevelt Papers Project
    url: https://erpapers.columbian.gwu.edu/
---

Born in New York City to Elliott Roosevelt, the younger brother of Theodore…
```

| Key | Type | Meaning |
| --- | --- | --- |
| `name` | text | Required. The fullest form of the name. |
| `short` | text | A shorter name for the sky label and search results. A reader falls back to `name`. |
| `brief` | text | The briefest form of the name, for crowded lists and a sky with every star labeled. A reader falls back to `short`, then `name`. |
| `aka` | list of text | Other names to find the person by. |
| `sex` | `f` \| `m` \| `x` | Used only to choose words such as *aunt* or *uncle*. Omit when unknown. |
| `born`, `died` | [date](#dates) | |
| `living` | boolean | `true` for someone living, `false` for someone who is not. Leave it out when `died` says so already. See [Who counts as living](#who-counts-as-living). |
| `publish` | `name-only` \| `tree` \| `tagline` \| `full` | How much of this person is published, in place of what the family's settings give. See [One person's own level](#one-persons-own-level). |
| `placeholder` | boolean | Someone known to have existed whose name is not yet known. `name` then describes them: `Not yet named`. |
| `view_as` | boolean | Default `true`. `false` leaves the person out of the list of people a reader can view the sky as. |
| `father`, `mother` | [parent](#parents) | |
| `partners` | list of [partner](#partners) | |
| `raised_by` | list of [carer](#raised-by) | People who brought the person up and are not their father or mother in the tree. |
| `constellation` | constellation id | The [constellation](#constellations) the person is shown in, when the rule would choose wrongly. |
| `place` | place id | The place the person is most associated with. |
| `places` | list of [places in their life](#places-in-their-life) | Places the person's life touched, each with an optional note. |
| `line` | text | The family line they are shown under, usually a surname. |
| `tagline` | text | One sentence. |
| `tags` | list of tag ids | |
| `order` | number | Position among siblings when birth dates cannot order them. |
| `light` | `0`–`4` | Overrides the [computed light](bundle-format.md#light). |
| `evidence_note` | text | In plain words, which parts of the story are on record and which are told. |
| `clippings` | list | `{source, date?, page?, quote, url?}`: a short quotation from a newspaper or document. |
| `media` | list of [media](#media) | |
| `wanted` | list | `{title, note?}`: a record or picture still to be found. |
| `sources` | list | `{title, url?, note?}` |

Unknown keys are an error, except [keys of your own](#keys-of-your-own). A
misspelled key would otherwise be dropped silently.

What a file leaves out, it does not say. A compiler and a viewer *must not* fill it
in: not a marriage between two people who have a child, not the kind of care a
carer gave, not what kind of place a place is.

### Dates

A date is as precise as the record: `1886`, `1886-04` or `1886-04-27`, year first.
A year is always four digits, from `0001` to `9999`, with zeros in front of an early one:
`0850`, `0850-04`. A word before the date, and one space, says how sure it is, and
two dots make a range:

| Written | Means |
| --- | --- |
| `1868` | in 1868 |
| `about 1868` | near 1868 |
| `before 1880` | earlier than 1880 |
| `after 1912` | later than 1912 |
| `1865..1870` | at some time from 1865 to 1870 |
| `"0850"` | in 850 |

A year before 1000 that stands alone *must* be in quotes. YAML reads an unquoted
`0850` as the number 850, or as something else again in a YAML 1.1 library, so a
number is a date only from 1000 to 9999, and a compiler *must* refuse any other. With
anything beside it, as in `0850-04`, `about 0850` or `0800..0850`, it is text and needs none.

Each end of a range is a plain date, and the range *must not* end before it starts.
Nothing else is a date: `850`, `0000`, `abt 1886`, `April 1886`, `about 1865..1870` and a date with
space around it or two spaces in it are errors.
So is a day that does not exist, such as `1900-02-29`. February has 29 days in
every fourth year up to 1752, when the calendar Britain and its colonies used
changed, and after that in the leap years of today's calendar.

A date covers every day it could mean. `1886-04` covers that month, a range every
day from its start to its end, an `about` date ten years either side of what it
names (to February 28 where February 29 falls in a year without one), a `before` date everything earlier than what it names, and an `after` date
everything later. One date is earlier than another only when every day it covers
is. When the days overlap, neither is.

### Parents

`father` and `mother` name the people a person descends from in the tree. Each is
an id, or an id with how the link is known:

```yaml
father: elliott-roosevelt
mother:
  id: anna-hall
  evidence: record
  note: Named in the 1884 birth register.
```

`evidence` is one of:

| Value | Meaning |
| --- | --- |
| `record` | An original record states it: a register, census, manifest or stone. |
| `published` | A published history or obituary states it. |
| `inferred` | No record states it. It is reasoned from records that do not say it outright. |
| `trees` | Only compiled family trees state it. |
| `family` | Told in the family; no document found. |

Omit `evidence` when you have not assessed the link. A viewer then says nothing
about it. The two keys are slots in the tree, not statements about anyone's sex:
a child of two mothers uses both slots.

### Partners

`partners` lists the ties between couples: marriages, engagements and
partnerships.

```yaml
partners:
  - franklin-d-roosevelt
  - { id: walter-pryce, kind: married, ended: divorce, from: 1921, to: 1926 }
  - { id: walter-pryce, kind: married, from: 1931 }
```

Each entry is an id, or an id with:

| Key | Meaning |
| --- | --- |
| `kind` | `married`, `engaged` or `partner`. Without it, nothing says what the tie was. |
| `ended` | `divorce`, `annulment`, `separation`, `death`, or `unknown` when it ended and nobody knows how. Without it, nothing says that the tie ended. |
| `from`, `to` | [Dates](#dates) the tie began and ended. |
| `note` | A sentence on how it is known or how it came about. |

A couple may have several ties: married, divorced and married again. Each then
needs its own `from` in the file that lists them.

An entry with a `to` and no `ended` reads as over before either of them died. A marriage
that lasted until a death has `ended: death`.

A person's partners are shown in the order their file lists them, except that
those with dates are put in order of date among themselves. The date is `from`,
or `to` where there is no `from`, and counts as the first day it could be: `1921`
as January 1, 1921, `about 1900` as January 1, 1890, and `before` anything as
earlier than every dated day. Two that count the same keep the order of the file,
and one with no date keeps its place in the list. This holds where the dates are
[published](#links-between-two-people); the order of any others says nothing. The
orders people's files give can contradict one another: a compiler then settles on
one that is the same at every build, and *should* warn.

A tie may be written on either person or both. If both write it, the two entries
*must* agree: no `kind`, `ended`, `from` or `to` that differs. What one side
leaves out is taken from the other, and two different notes are both kept. Where
the other file lists several ties, an entry is the one it agrees with. It is
never a tie that would then end before it began, and where it agrees with several
and has the `to` of one, it is that one. If more than one is still left, the entry
*must* give the `from` of the tie it means.

Two people who share a child have no tie unless one is written. A viewer *must
not* describe them, or anyone through them, with a word that means marriage.

### Raised by

`raised_by` records who brought a person up when that was someone other than the
`father` and `mother` of the tree: a guardian, adoptive or foster parents, a
step-parent, a grandmother who took the children in.

```yaml
raised_by:
  - walter-marsh
  - { id: ada-thorne, kind: foster, from: 1902, to: 1910, note: After the fire at Thornbury. }
```

Each entry is an id, or an id with:

| Key | Meaning |
| --- | --- |
| `kind` | `guardian`, `adoptive`, `foster` or `step`. Without it, nothing says what the care was. |
| `from`, `to` | [Dates](#dates) the care began and ended. |
| `note` | A sentence on how it is known or how it came about. |

The link is written on the person who was raised, never on the carer. It does not
replace the parents: `father` and `mother` stay the people the person descends
from, and a viewer draws the two kinds of link differently. A family that wants
an adoptive parent in the line of descent puts them in `father` or `mother`
instead, and may then record the birth parents in the story.

### Places in their life

`places` lists places that belong to a person's life, whether or not their story
names them: where they are buried, land they held, a church they joined. Each
entry is a place id, or a mapping with `id`, a place id, and `note`:

```yaml
places:
  - manhattan
  - id: youngs-memorial-cemetery
    note: Buried beside her husband.
```

`note` says in a few words why the place belongs to the life. It is plain text,
not Markdown: a compiler publishes it as written and a viewer shows it as text,
so `*`, `[[…]]` and `<…>` in it are only characters. A compiler trims it, and the
trimmed note *must* be one line of 1 to 200 characters, counted as Unicode code
points. A place appears at most once in a person's list. The person's own `place`
may be listed, to give it a note.

Listed places join the person's [`places`](bundle-format.md#people) after the
places their story links to.

### Media

```yaml
media:
  - file: media/eleanor-1933.jpg
    kind: photo
    title: At the White House, 1933
    caption: Photographed in her first year as First Lady.
    credit: Library of Congress
    url: https://www.loc.gov/item/…
```

`title` is required. `kind` is `photo`, `document`, `grave`, `object`, `book`,
`map` or `other`. `date` is free text saying when the picture was
made, such as `about 1905`; it is shown, never computed with. `file` is a path relative
to the family folder and *must* stay inside it. It names a JPEG, PNG, WebP, GIF,
AVIF or TIFF picture; an SVG or a PDF is an error, and a page of a PDF can be
saved as a picture instead. Omit `file` for a card that only points elsewhere,
with `url`.

### The story

Everything after the front matter is the story, in Markdown. Paragraphs are
separated by blank lines. Within a paragraph, emphasis (`*…*`), strong (`**…**`),
links to `http` and `https` [addresses](#addresses) and
[links to people and places](#links-to-people-and-places) are kept. Raw HTML is
not allowed; a compiler *must* reject it or publish it as literal text, never as
markup. Other Markdown constructs (headings, lists, images, code) are published
as plain paragraphs.

Every `description` in `kinlight.yaml`, the family's and each constellation's,
follows the same rules.

### Links to people and places

`[[id]]` links to the person or place with that id and shows the person's `name`
or the place's `name`. `[[id|text]]` shows `text` instead.

```markdown
Born at [[hyde-park]], the only child of [[james-roosevelt|James]] and
[[sara-delano-roosevelt]].
```

- The id *must* name a person or a place.
- The shown text is plain text. Markdown inside it is shown as written, and
  leading and trailing spaces are dropped. Emphasis or strong around the whole
  link applies to it.
- A link runs from `[[` to the first `]]` after it. A `[[` with no `]]` before
  the next blank line is text.
- These are errors: an empty id or one that is not an [id](#identifiers), a `|`
  with no text after it, a `[[` inside a link, and a link inside the text of a
  `[…](…)` link.
- To write `[[` as text, escape the brackets: `\[\[`. Inside code and in a link's
  address, `[[…]]` is text.

The places a person's story links to, in the order first mentioned, are
published as the person's [`places`](bundle-format.md#people), followed by the
places [listed](#places-in-their-life) for them.

## Constellations

One folder can hold several trees: your family and your partner's, two branches
that only meet at a marriage, a household and the family that fostered one of its
children. Each is a *constellation* with its own name, introduction and anchor. A
viewer lays each out as a sky of its own and lets a person travel between them
along the links that join them.

```yaml
kinlight: 2
title: Marsh and Thorne
constellations:
  - id: marsh
    title: The Marshes of Thornbury
    anchor: ellen-marsh
    home: thornbury
    start: [ellen-marsh, walter-marsh]
  - id: thorne
    title: The Thornes
    subtitle: from the fens to the city
    description: Jack's people, as far back as the parish registers go.
    anchor: jack-thorne
```

| Key | Type | Meaning |
| --- | --- | --- |
| `id` | [id](#identifiers) | Required. No two constellations share one. |
| `title` | text | Required. |
| `subtitle`, `description` | text, Markdown | As for the sky. |
| `anchor` | person id | Required. The household this tree is hung from, and the point membership is reckoned from. |
| `home` | place id | The place shown before anyone is selected. |
| `start` | list of person ids | Stories offered first in this constellation. |

The order constellations are written in the file is the order they are offered
in. There *must* be at least two. With `constellations`, the
top-level `anchor`, `home` and `start` *must not* be set; the top-level `title`,
`subtitle` and `description` describe the sky as a whole.

### Who belongs where

Every person belongs to exactly one constellation:

1. A person whose file names a `constellation` belongs to it.
2. Anyone else belongs to the constellation whose anchor is the fewest links
   away. A link is one step between a child and a parent, between partners
   (including two people who share a child), or between a person and someone who
   raised them. Only a link that is [published](#links-between-two-people)
   counts, so that nobody's constellation gives away a tie that is withheld.
3. At equal distance, the constellation declared earlier wins. Someone no anchor
   can reach by such links belongs to the first.

So a husband and wife who anchor two constellations each keep their own parents
and cousins, and their children fall to whichever is declared first unless the
children's files say otherwise. The links that cross from one constellation to
another are what a viewer offers as the way between them.

## `places.yaml`

```yaml
hyde-park:
  name: Hyde Park, New York
  region: Hudson Valley
  kind: town
  lat: 41.79
  lon: -73.93
  backdrop:
    file: media/hyde-park-1900.jpg
    credit: Library of Congress
  streets: streets/hyde-park.geojson
  maps:
    - file: maps/hyde-park-1867.jpg
      title: Hyde Park, Dutchess County
      year: 1867
      credit: County atlas of Dutchess County, 1867; scan from a public library
      points:
        - { x: 412, y: 380, lat: 41.79578, lon: -73.96058 }
        - { x: 3950, y: 702, lat: 41.79431, lon: -73.90926 }
        - { x: 3777, y: 2610, lat: 41.77368, lon: -73.91031 }
        - { x: 598, y: 2484, lat: 41.77324, lon: -73.95630 }
springwood:
  name: Springwood
  kind: farm
  within: hyde-park
  area: areas/springwood.geojson
  tagline: The Hyde Park estate where Franklin Roosevelt was born and is buried.
  story: places/springwood.md
  sources:
    - title: National Park Service, Franklin D. Roosevelt
      url: https://www.nps.gov/people/franklin-d-roosevelt.htm
```

| Key | Type | Meaning |
| --- | --- | --- |
| `name` | text | Required. |
| `short` | text | A shorter name for the place's label on the map, where its surroundings already say where it is. A reader falls back to `name`. |
| `region` | text | Places sharing a region are offered together as one filter. |
| `kind` | `town` \| `city` \| `farm` \| `worship` \| `church` \| `cemetery` \| `building` \| `district` \| `county` \| `port` \| `sea` \| `other` | Chooses the place's mark on the map, and the drawn skyline when there is no `backdrop`. `worship` is a mosque, synagogue, temple, church or any other place of worship, and `church` is one drawn with a cross. `building` is any other single building or site that is not a farm. `district` is an area known only as a whole, such as a parish, a province or a county; `county` draws the same. Without it the place is only a place. |
| `lat`, `lon` | number | Degrees, -90 to 90 and -180 to 180. Both or neither. |
| `backdrop` | path, or `{file, credit?}` | A historic picture of the place, relative to the family folder, in one of the formats [media](#media) may have. |
| `within` | place id | The place this one sits inside: a house in a town, a farm in a parish. |
| `area` | path | An [area file](#area-files) holding the place's land, relative to the family folder. |
| `streets` | path | A [streets file](#streets-files) holding the modern streets and water around the place, relative to the family folder. The place *must* have `lat` and `lon`, or an `area`. |
| `maps` | list | [Old maps](#old-maps) of the place. The place *must* have `lat` and `lon`, or an `area`. |
| `tagline` | text | One sentence, shown under the place's name. |
| `story` | path | A [place's story](#a-places-story): a Markdown file, relative to the family folder. |
| `media` | list of [media](#media) | Pictures and documents of the place, written as a person's are. |
| `sources` | list | `{title, url?, note?}`, as a person's. |
| `constellations` | map of constellation id to words | What only one constellation is shown of the place. See [Words for one constellation](#words-for-one-constellation). |

`within` *must not* name the place itself, or lead back to it through other
places' `within`.

### A place's story

`story` names a Markdown file holding the place's story. Its path follows the
rules of every other file a family names: relative to the family folder, inside
it, and not in `people/`. Its name *must* end in `.md`. The file holds the story
alone, with no front matter; the place's other keys stay in `places.yaml`.

```markdown
James Roosevelt bought the estate in 1867 and called it Springwood. His son
[[franklin-d-roosevelt|Franklin]] was born here in January 1882.
```

The story is read as [a person's story](#the-story) is, with the same
[links](#links-to-people-and-places). Its links are links only:

- A link to a person does not put the place on that person's path. A person's
  path is made only from their own file.
- A link to a place does not join the two places.
- A link to the place itself is an error.

A place that is [published](#what-nothing-published-reaches) has its story,
`tagline`, `media` and `sources` published whatever the
[living settings](#living-people). A compiler *should* warn when a place's story
links to, or names in full, someone who is not published in full.

### Words for one constellation

Two families can know the same place and tell different stories about it. What a
place holds at the top level is shared: every [constellation](#constellations)
is shown it. Under `constellations`, a place holds what one constellation alone
is shown:

```yaml
port-ellis:
  name: Port Ellis
  tagline: A harbor town on the estuary.
  story: places/port-ellis.md
  constellations:
    marsh:
      tagline: Where the Marshes sold their wool.
      story: places/port-ellis.marsh.md
      sources:
        - title: Wool ledger, 1893
```

Each key is a constellation's id, and each value holds any of `tagline`, `story`,
`media` and `sources`, written as a place's own are and under the same rules. In
that constellation's land a viewer shows:

- the constellation's `tagline` if it has one, and otherwise the shared one;
- the shared story and then the constellation's, as one story;
- the shared pictures and then the constellation's, and the same for sources.

A viewer *must not* show one constellation's words, pictures or sources of a
place in another's land, or find them by a search there. They are still in the
bundle, which holds the whole sky: this arranges what families read, and keeps
no secrets between them.

A link in a constellation's story of a place does not add the linked place to
another constellation's land. In a sky with no constellations the key means
nothing, and a compiler *should* warn.

### Area files

An area file is GeoJSON ([RFC 7946](https://www.rfc-editor.org/rfc/rfc7946))
holding one of:

- a `Polygon` or `MultiPolygon`;
- a `Feature` whose `geometry` is one of those;
- a `FeatureCollection` of one or more such features.

Each polygon is a piece of the place's land: its first ring is the outline and
any further rings are holes. A feature's `properties` may carry:

| Key | Type | Meaning |
| --- | --- | --- |
| `name` | text | What the piece is called, such as `North field`. |
| `approximate` | boolean | `true` when the land lies somewhere within this outline rather than being bounded by it. A viewer draws it as a wash, not a firm line. |

A position is `[longitude, latitude]` in degrees, within range. A third number,
an altitude, is allowed and ignored; more numbers are an error. A ring has at
least four positions, and its last repeats its first. Other members, such as
`bbox`, `id` or other `properties`, are allowed and ignored, so a file exported
from a map tool can be used as it is. A `geometry` that is not a polygon, or is
`null`, is an error.

### Streets files

A streets file holds the modern streets and water around a place, so that a
reader can find their bearings on a map. `kinlight streets` fetches one from
OpenStreetMap; it may also be written by hand or exported from a map tool. It is
a GeoJSON `FeatureCollection` with a `credit` beside its `features`:

```json
{"type":"FeatureCollection","credit":"© OpenStreetMap contributors","features":[
{"type":"Feature","properties":{"kind":"major","name":"Albany Post Road"},"geometry":{"type":"LineString","coordinates":[[-73.9352,41.7629],[-73.9339,41.7845]]}},
{"type":"Feature","properties":{"kind":"water","name":"Hudson River"},"geometry":{"type":"LineString","coordinates":[[-73.9494,41.7601],[-73.9463,41.8003]]}}
]}
```

| Member | Type | Meaning |
| --- | --- | --- |
| `credit` | text | Required, not blank. Whose data the lines are, such as `© OpenStreetMap contributors`. A viewer shows it whenever it draws them. |
| `features` | list | Each a `Feature` whose `geometry` is a `LineString` or `MultiLineString`. The list may be empty. |

A feature's `properties` carry:

| Key | Type | Meaning |
| --- | --- | --- |
| `kind` | `major` \| `minor` \| `track` \| `water` | Required. A through road; a street; an unpaved road or track; a river, stream, canal or the line of a coast or shore. |
| `name` | text | The street's or river's name. |

A position is `[longitude, latitude]` in degrees, within range, with an optional
altitude that is ignored, as in an area file. A line has at least two positions.
Other members are allowed and ignored.

### Old maps

An old map is a scanned map laid on the ground by points that can be found both
on it and on a modern map: a crossroads, a lot corner, a church.

| Key | Type | Meaning |
| --- | --- | --- |
| `file` | path | Required. The scan, relative to the family folder: a JPEG, PNG, WebP or TIFF picture. |
| `title` | text | Required, not blank. Plain text. |
| `year` | integer | The year the map was made or surveyed. |
| `credit` | text | Required, not blank. Who made the map and where the scan is from. |
| `points` | list | Required, at least three. Each has `x` and `y`, the pixel on the image, counted from its top left corner as the image is seen upright, and `lat` and `lon`, where that pixel lies, in degrees within range. |

A compiler fits an affine transformation from the image's pixels to the
[world coordinates](bundle-format.md#old-maps) of the points' `lat` and `lon`:
exactly through three points, and by least squares through more. An image with
an orientation tag is seen upright as that tag turns it.

## `tags.yaml`

```yaml
ww2: { label: World War II, group: Wars, order: 6 }
nurse: { label: Nurses, group: Lives }
```

A tag used by a published person but missing here is still published, labelled with its id,
and a compiler *should* warn.

## Living people

A family tree is shared, and the people most exposed by that are the living.
Kinlight does not lay down one law for every family. It gives a family settings
whose defaults publish least, and a compiler *must* apply them exactly:

```yaml
living:
  show: name-only
  unmarked: living
  presumed_dead_after: 110
```

| Key | Values | Meaning |
| --- | --- | --- |
| `show` | `name-only` \| `tree` \| `tagline` \| `full` | How much of someone who [counts as living](#who-counts-as-living) is published. Default `name-only`. |
| `unmarked` | `living` \| `not-living` | How to treat someone whose file does not settle whether they are living. Default `living`. |
| `presumed_dead_after` | a whole number of years, or `never` | How long after their birth someone is taken to have died. Default `110`. |

Someone who does not count as living is published in full.

### The four levels

Each level is a complete list, and holds everything in the one before it. A field
that is not on a level's list, now or in a later version, *must not* be published
for someone at that level.

| Level | Publishes |
| --- | --- |
| `name-only` | Their id, `name`, `short` and `sex`; their parents, by id and slot only; their current ties, by id and `kind` only; who raised them, by id only; `line`, `order`, and the constellation they are seated in. |
| `tree` | Also `aka` and `brief`; the evidence grade of each parent link; the `kind` of each carer; ties that have ended, and how each ended. |
| `tagline` | Also `tagline`. |
| `full` | Everything. |

Four marks are published at every level. They tell a reader how to treat the
entry and say nothing about the life: `living`, only when the file says
`living: true`; `placeholder`; `view_as: false`; and a `light` of 0, which below
`full` is always 0.

`name`, `short` and `line` are published as they are written. A compiler cannot
tell a birth surname in one of them from any other word, so a family that wants
to hold one back leaves it out of all three, and out of the id.

### One person's own level

`publish` in a person's file gives that person a level of their own, whatever the
family's settings say, and in either direction: a relative may ask for less than
the family shows, or agree to more. It applies to anyone, living or not.

```yaml
name: June Marsh
living: true
publish: full
```

### Links between two people

A link belongs to both its people, so it is published as far as the *stricter* of
their two levels allows, whichever file it is written in:

| Link | `name-only` | `tree`, `tagline` | `full` |
| --- | --- | --- | --- |
| parent | id and slot | also `evidence` | also `note` |
| carer | id | also `kind` | also the dates and `note` |
| tie | `kind`; left out altogether when it is over | also `ended` | also the dates and `note` |

For this, a tie is over when it has an `ended` other than `death`, or a `to` and no
`ended`. A tie with a `to` whose dates are withheld and that says nothing of how
it ended is published at `tree` and `tagline` as `ended: unknown`, so that it is
not taken for a current one.

A tie that is left out leaves no other trace: it does not count toward [who
belongs where](#who-belongs-where). The order of ties whose dates are withheld,
a couple's or one person's, [says nothing of which came
first](bundle-format.md#ties).

### What nothing published reaches

A place or tag that only someone held back names would tell where they live or
what they do. So a compiler *must* publish a place only when it is reached by:

- a `home`, or a link in a `description`;
- the `place`, `places` or story of someone published in full;
- a story of a place that is itself published, shared or for one constellation;
- the `within` of a place that is itself published.

It *must* publish a tag only when someone published in full carries it, and list
a region only when a published place is in it. Fields and files that are not
published *must not* appear anywhere in the bundle, including pictures, old maps
and streets. `kinlight check` names the places and tags left out.

### What a compiler cannot see

The levels govern the fields of people's files. A compiler cannot read prose. A
story about someone who has died, a place's story, a `description`, a picture's
caption, a clipping or a source can still name or describe a living person, and
is published as it is written. Whoever writes it decides what it says about the
living. A compiler *should* warn when a published place's story links to, or
names in full, someone who is not published in full; that catches only the
plainest case.

### Who counts as living

A person's file settles that they are *living* when it says `living: true`, and
that they are *not living* when at least one of these holds:

- they have a `died` date, however vague: `died: before 1950` is enough;
- they are marked `living: false`;
- they were certainly born more than `presumed_dead_after` years before the day
  of the build, in UTC: the last day their `born` [could mean](#dates) is earlier
  than that. An `after` date has no last day, so it never settles this, and with
  `never` no birth date does.

`living: true` comes first: someone marked with it counts as living however long
ago they were born. Someone marked with it who also has a `died` date is an
error.

A compiler that can be told the day of the build *must* refuse one more than a
day later than the real one, which would make the living seem long dead.

Anyone else is *unmarked*, and `unmarked` says how to treat them. With `living`,
the default, they count as living, so forgetting to say withholds and never
publishes. With `not-living` they are published in full, which suits a tree whose
living people are all marked.

A compiler *must not* mark anyone `living` in the bundle whose file does not say
`living: true`. Under `unmarked: living` it *should* list for the family, once,
everyone treated as living only because nothing says either way.

## What a compiler must check

Errors, which stop the build:

- `kinlight.yaml` is missing, or its `kinlight` version is not one the compiler knows.
- A YAML file, or a person's front matter, is nested too deeply for the compiler to read.
- A file fails its schema: an unknown key, a bad date, a bad id, a `url` that is not an [address](#addresses) a browser can open, a coordinate out of range.
- A person and a place have the same id, or two constellations do.
- A `father`, `mother`, partner, carer, `anchor`, `home`, `start` entry, `place`, `places` entry, `within` or `constellation` names an id that does not exist.
- A link in a story, a place's story or a description has an address that is not an `http` or `https` [address](#addresses) a browser can open.
- A link to a person or place, in a story, a place's story or a description, is malformed, or names an id that is neither a person nor a place.
- A place is `within` itself, directly or through other places.
- A person is their own ancestor.
- A person marked `living: true` has a `died` date.
- A person is their own parent, partner or carer, lists the same carer twice, or names one person as both `father` and `mother`.
- Two people each list the other in `raised_by`.
- A tie's or carer's `to` is certainly earlier than its `from`, also when the two people's files each give one of them.
- A person lists the same place twice in `places`.
- A `start`, the family's or a constellation's, lists the same person twice.
- A `places` entry is neither a place id nor a mapping with `id`, or its `note` is empty once trimmed, longer than 200 characters, or more than one line.
- Two constellations share an anchor, or a constellation's `start` names someone who belongs to another.
- Two partner entries for the same couple disagree, or one file lists the same partner more than once without a `from` of its own on each.
- A partner entry could be [more than one](#partners) of the ties the other person's file lists with this person.
- `kinlight.yaml`, `places.yaml`, `tags.yaml` or `people/` is a symbolic link that leads outside the family folder.
- A media `file`, place `backdrop`, place `area`, place `streets` or place `story` is missing, or resolves outside the family folder.
- A media `file` or place `backdrop` is not, by its contents, a JPEG, PNG, WebP, GIF, AVIF or TIFF picture, whoever it is of.
- A place has `lat` without `lon`, or `lon` without `lat`.
- A key under a place's `constellations` is not a constellation's id.
- A place's `story` does not end in `.md`, lies in `people/`, or begins with front matter.
- A place's story links to the place itself.
- An area file is not JSON, or not an [area](#area-files).
- A streets file is not JSON, or not a [streets file](#streets-files).
- A place with `streets` has neither `lat` and `lon` nor an `area`.
- A place with `maps` has neither `lat` and `lon` nor an `area`.
- An old map's `file` is missing, resolves outside the family folder, or is not a JPEG, PNG, WebP or TIFF picture.
- An old map has fewer than three `points`, or a point's `lat` or `lon` is out of range.
- An old map's point lies outside its image.
- An old map's points lie on one line, on the image or on the ground, so no single fit exists. A compiler *may* treat points as on one line when they spread across their line by less than a fiftieth of their spread along it.
- An old map's points would turn it over, as in a mirror: the fit's determinant `a·d − b·c` is not positive.
- Raw HTML in a story or a place's story, if the compiler chooses to reject it.

Warnings, which do not:

- A tag with no entry in `tags.yaml`.
- Two of the family's `links` have the same address.
- A `raised_by` entry names the person's own `father` or `mother`.
- A person no constellation's anchor can reach, who is seated in the first by default. The warning says so when a tie that is not published would have reached them.
- The id of someone not published in full contains the year of their own `born` or `died`.
- `died` earlier than `born`, or a parent born after their child.
- A tie with a `to` in the year either of the two died, and no `ended`.
- The orders people's `partners` give their ties contradict one another.
- A person with no parents, children, partners or care links, who would float free of the sky.
- `living: true` with a `born` date certainly more than `presumed_dead_after` years ago.
- People treated as living only because nothing says whether they [are](#who-counts-as-living), in one warning that lists them all.
- A place has `constellations` in a sky that has none.
- A `.yaml` or `.yml` file beside `kinlight.yaml`, or anything in `people/`, that is not read.
- An old map whose points, beyond the three a fit always meets, miss their `lat` and `lon` under the fit by more than a hundredth of the map's longer side on the ground, and by more than 10 meters.
- An old map whose fit stretches it more than twice as far one way as the other.
- An old map lying more than 50 kilometers from its own place's `lat` and `lon`.
- A published place's story, shared or for one constellation, links to someone not published in full, or holds their `name` as whole words in plain text, both compared in one Unicode normal form.

For each old map that is fitted, `kinlight check` also reports how far its
points miss on average and at most, or, for three points, that the fit cannot
be checked.
