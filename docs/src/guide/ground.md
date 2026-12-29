# The land

This page shows how to build the map under the sky: what puts a person and a
place on it, and how to say which place lies inside which, draw a farm's bounds
and add today's streets. To see what visitors do with the map, read [Go down to
the land](../using/land.md).

## What puts a place on the map

The way down to the land appears once at least one person in the sky has a place
that can be [put on the map](places-and-tags.md#putting-a-place-on-the-map): one
with `lat` and `lon`, or an [`area`](#the-land-of-a-place). The place must belong
to someone's [path](#paths), or hold a place that does.

A place with neither is shown by name in people's panels, marked "known by name
only", and listed on the land under **Known by name only**. Add `lat` and `lon`
to bring it onto the map.

Each [constellation](constellations.md) has its own land, with only its people's
places and paths. A family without constellations has one land.

A person is on the land only through what is published about them, so living
people are usually not on it; see [Living people and
privacy](living.md#what-is-left-out).

The map itself comes with Kinlight: land, lakes, rivers, borders and the names of
countries, regions and seas. You do not need an account with a map service, and
nobody's browser asks one for anything. The data is made for a view of whole
countries, so close in the coastline can be off by a few kilometers.

![A map with a large shape outlined in a firm gold line and named Brannoc Down. Inside it are a farm with its own firm outline, a church, a churchyard and a dotted shape marked The sheepwalk. Its panel, on the right, lists the places inside it.](../images/land-nesting.png)
*Brannoc Down up close, with the places inside it. The farm's firm outline is known land; the dotted one is approximate.*

## Paths

Every person with a place on the map has a *path*, drawn as a dotted line when a
visitor chooses them. It holds, in order and each once:

1. their own `place`;
2. each place [their story links
   to](stories.md#a-place-in-a-story-is-a-place-in-their-life), in the order the
   story first names them;
3. the places [listed for them](people.md#places-in-their-life).

It is not a dated journey: a story that mentions a person's grave before their
birthplace draws the path that way.

The more lives touch a place, the larger its point. A person named only in the
place's own [story](place-stories.md#what-its-links-mean) is not counted.

## Places inside places

`within` says that one place lies inside another: a house in a town, a farm in
a parish, a church in a village. In the example family, the Roosevelts' house at
Hyde Park sits inside the town:

```yaml
hyde-park:
  name: Hyde Park, New York
  region: Hudson Valley
  kind: town
  lat: 41.785
  lon: -73.933

springwood:
  name: Springwood, Hyde Park, New York
  region: Hudson Valley
  kind: farm
  lat: 41.767
  lon: -73.936
  within: hyde-park
```

On the map, Hyde Park stands for Springwood, with a small frame to show that
there is more inside, until the map comes close enough to show both, or comes to
Hyde Park's [level](#how-close-the-map-comes). A town no one's life touches is on
the map too when a place inside it is someone's. A place cannot be within itself,
either directly or through a chain of other places.

## Shorter names on the map

A full name such as "Springwood, Hyde Park, New York" says where the place is,
which the map already shows. `short` gives the place a shorter label on the map,
in the trail of places at the top of it, and in the list of places inside the
place it lies within:

```yaml
springwood:
  name: Springwood, Hyde Park, New York
  short: Springwood
  kind: farm
  within: hyde-park
```

The place's own panel, other lists of places, search results and links keep
`name`. Without `short`, the map shows `name`.

## The land of a place

`area` names a file that draws the place's land as a shape on the map: the
fields of a farm, the grounds of a house, the bounds of a parish.

```yaml
sagamore-hill:
  name: Sagamore Hill, Oyster Bay, New York
  region: Long Island
  kind: farm
  lat: 40.886
  lon: -73.498
  within: oyster-bay
  area: areas/sagamore-hill.geojson
```

The file is GeoJSON, a common text format for shapes on a map, which most map
tools can save. You do not need to write it by hand. In a free map tool such as
[geojson.io](https://geojson.io), find the place, draw its outline with the
polygon tool, and save the result as GeoJSON into your family folder, for
example in an `areas/` folder. Then give its path in `area`. A file with several
shapes, such as a farm's separate fields, gives the place several pieces of
land.

Each shape can carry two settings, in the `properties` of the file. Open the
saved file in a text editor to add them:

```json
{
  "type": "Feature",
  "properties": { "name": "Lot 12", "approximate": true },
  "geometry": {
    "type": "Polygon",
    "coordinates": [[[-2.525, 50.703], [-2.515, 50.703], [-2.515, 50.708], [-2.525, 50.708], [-2.525, 50.703]]]
  }
}
```

`name` is what the piece of land is called. `approximate: true` means the land
lies somewhere inside the outline, rather than filling it; write `true`
without quotation marks. Use it when the
record gives a larger boundary than the land itself: a deed for "50 acres in the
south part of lot 12" tells you the land was inside lot 12, not where its edges
ran, so draw lot 12 and mark it approximate. Where land was not surveyed into
numbered lots, the larger boundary may be a parish, an estate, or a named field
on a tithe or land-registry map. The map shows an approximate shape
as a faint wash with a dotted edge, and a shape without it with a firm edge, so
keep the firm edge for land whose bounds you know.

The example family's
[`areas/sagamore-hill.geojson`](https://github.com/jmoo/kinlight/blob/master/examples/roosevelt/areas/sagamore-hill.geojson)
is a complete file of this kind.

## Today's streets

`streets` names a file holding the roads, streets and rivers around a place as
they are today, so that readers can get their bearings: where the old farm lies
against roads they know. Kinlight makes these files for you from
[OpenStreetMap](https://www.openstreetmap.org), a free map of the world made by
volunteers.

First, add `streets` to each place you want streets around, naming a file in
your family folder. The place needs `lat` and `lon`, or an `area`.

```yaml
thornbury-farm:
  name: Thornbury Farm
  region: The Vale
  kind: farm
  lat: 50.705
  lon: -2.52
  streets: streets/thornbury-farm.geojson
```

Then, in your family folder, run:

```sh
kinlight streets
```

It fetches the file for every place that names one not there yet, and leaves
the others alone. For a town, the file holds every street within about 3 km and
the main roads and rivers within about 12 km. Each place
[within](#places-inside-places) it gets the same streets around it as if it had
its own file, as far as about 6 km from the town. A place within that lies
farther out gets only the main roads, unless it names its own `streets`;
`kinlight streets` lists such places when it fetches the town. Footpaths and
steps are left out, so an old quarter of narrow lanes may look emptier than it
is. To fetch one
place again, for example after correcting its `lat` and `lon`, name it and add
`--refresh`:

```sh
kinlight streets . thornbury-farm --refresh
```

`--refresh` replaces the file that `streets` names, but only if it holds streets.
The command stops, before it asks for anything, when that file holds something
else, cannot be read or is too large to be a streets file. It also stops when the
file is some place's `area`, or is named by another place's `streets` too. Two
names that differ only in capitals, or in how a letter is written, count as one,
since many computers keep them as one file: `ß` and `ss`, or an accent typed two
ways. It looks at the file again just before it writes, and leaves alone
one that appeared in the meantime unless you asked for `--refresh`. It writes only
to a name ending in `.geojson` or `.json`.

The files belong to your family folder: commit them with the rest of it. When
you build the sky they are packed into it, and visitors get a
[**Streets** switch](../using/map-layers.md#streets).

`kinlight streets` is the only Kinlight command that uses the internet. It
sends OpenStreetMap's server two boxes on the map around each place you chose,
and nothing else: no names, no people, nothing else from your folder. It prints
the boxes before it sends them. The boxes show where your places are, so the
server's operators can see which parts of the map were asked about, as with any
online map. `kinlight check`, `build`, `serve` and `site` never use the
internet, and nobody looking at your sky contacts a map service.

The streets are © OpenStreetMap contributors, under the [Open Database
License](https://www.openstreetmap.org/copyright). Each file records that
credit, and the map shows it with the streets.

OpenStreetMap's server is shared and sometimes busy. If it turns a request away,
`kinlight streets` says which place it was fetching, keeps the files it already
wrote, and stops. Run it again later; it carries on where it stopped.

## How close the map comes

Choosing a place flies the map to its *level*, a view that fits the place. The
level comes from the first of these that applies:

1. A place with an `area` fits its land.
2. A place with other places on the map within it is wide enough to show them
   all.
3. Otherwise, its `kind` decides:

| Kind | Shown across about |
| --- | --- |
| `city` | 40 km |
| `town`, `port` | 25 km |
| `farm` | 4 km |
| `church`, `worship` | 2 km |
| `cemetery`, `building` | 1 km |
| `county`, `district` | 60 km |
| `other`, or no `kind` | 150 km |
| `sea` | 600 km |

A place within another comes at least close enough to show it apart from the
place around it. Without an `area`, it also comes at least twice as close as
that place, whatever its `kind`. Choose the `kind` that matches the place's size, so that a
farm is not shown from as far away as a city.
