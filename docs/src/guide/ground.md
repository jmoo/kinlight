# The land

The land is the map under the sky. This page shows how to put people and places
on it, say which place lies inside which, draw a farm's bounds and add today's
streets. For what visitors do with the map, see [The land](../using/land.md).

## On the map

A place can be [put on the map](places-and-tags.md#on-the-map)
when it has `lat` and `lon`, or an [`area`](#a-places-land). It must also belong to
someone's [path](#paths), or hold a place that does. Visitors can go down to the
land once at least one person in the sky has such a place.

A place with neither is shown by name in people's panels, marked "known by name
only". The land lists it under **Known by name only**. Add `lat` and `lon` to
bring it onto the map.

Each [constellation](constellations.md) has its own land, with only its people's
places and paths. A family without constellations has one land.

A person is on the land only through what is published about them, so living
people are usually not on it. See [Living people and
privacy](living.md#what-stays-out).

The map comes with Kinlight: land, lakes, rivers, borders and the names of
countries, regions and seas. You do not need an account with a map service, and
nobody's browser asks one for anything. The map is made for a view of whole
countries, so close in, the coastline can be off by a few kilometers.

![A map with a large shape outlined in a firm gold line and named Brannoc Down. Inside it are a farm with its own firm outline, a church, a churchyard and a dotted shape marked The sheepwalk. Its panel, on the right, lists the places inside it.](../images/land-nesting.png)
*Brannoc Down up close, with the places inside it. The farm's firm outline is known land; the dotted one is approximate.*

## Paths

Every person with a place on the map has a *path*. It is drawn as a dotted line
when a visitor chooses them. It holds these places in order, each once:

1. their own `place`
2. each place [their story links
   to](stories.md#linking-places), in the order the
   story first names them
3. the places [listed for them](people.md#places)

The path does not follow dates. If a story mentions a person's grave before their
birthplace, the path is drawn that way.

The more lives touch a place, the larger its point. A person named only in the
place's own [story](place-stories.md#links) is not counted.

## Places inside places

`within` says that one place lies inside another, such as a house in a town or a
farm in a parish. In the example family, the Roosevelts' house at Hyde Park is
inside the town:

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

From far away, the map shows only Hyde Park, with a small frame to show that there
is more inside. Springwood appears when the map is close enough to show both, or
reaches Hyde Park's [level](#zoom-levels).

A town no one's life touches is still on the map when a place inside it is
someone's. A place cannot be within itself, either directly or through a chain of
other places.

## Shorter names

`short` gives a place a shorter label. It is used on the map, in the trail of
places at the top of the map, and in the list of places inside the place it lies
within:

```yaml
springwood:
  name: Springwood, Hyde Park, New York
  short: Springwood
  kind: farm
  within: hyde-park
```

The place's own panel, other lists of places, search results and links keep
`name`. Without `short`, the map shows `name`.

## A place's land

`area` names a file that draws the place's land as a shape on the map, such as the
fields of a farm, the grounds of a house or the bounds of a parish.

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

The file is GeoJSON, a common text format for map shapes. You do not need to write
it by hand:

1. Open a free map tool such as [geojson.io](https://geojson.io) and find the
   place.
2. Draw its outline with the polygon tool.
3. Save the result as GeoJSON in your family folder, for example in an `areas/`
   folder.
4. Give its path in `area`.

A file with several shapes, such as a farm's separate fields, gives the place
several pieces of land.

Each shape can have two settings, in the `properties` of the file. Open the saved
file in a text editor to add them:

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

- `name` is what the piece of land is called.
- `approximate: true` means the land lies somewhere inside the outline and does not
  fill it. Write `true` without quotation marks.

Use `approximate` when the record gives a larger boundary than the land itself. A
deed for "50 acres in the south part of lot 12" says the land was inside lot 12,
not where its edges ran. So draw lot 12 and mark it approximate. Where land had no
numbered lots, the larger boundary may be a parish, an estate, or a named field on
a tithe or land-registry map.

The map shows an approximate shape as a faint wash with a dotted edge. Other shapes
have a firm edge, so keep that for land whose bounds you know.

For a complete file, see the example family's
[`areas/sagamore-hill.geojson`](https://github.com/jmoo/kinlight/blob/master/examples/roosevelt/areas/sagamore-hill.geojson).

## Today's streets

`streets` names a file of the roads, streets and rivers around a place as they are
today. It helps readers see where an old farm lies among roads they know. Kinlight
makes these files from [OpenStreetMap](https://www.openstreetmap.org), a free map
of the world made by volunteers.

First, add `streets` to each place you want streets around, naming a file in your
family folder. The place needs `lat` and `lon`, or an `area`.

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

This fetches each file that is not there yet and leaves the others alone.

- **A town's file** holds every street within about 3 km, and the main roads and
  rivers within about 12 km.
- **Places [within](#places-inside-places) the town** get the same streets around
  them as if they had their own file, as far as about 6 km from the town.
- **Places within it that lie farther out** get only the main roads, unless they
  name their own `streets`. `kinlight streets` lists them when it fetches the town.
- **Footpaths and steps** are left out, so an old quarter of narrow lanes may look
  emptier than it is.

To fetch one place again, for example after correcting its `lat` and `lon`, name it
and add `--refresh`:

```sh
kinlight streets . thornbury-farm --refresh
```

`--refresh` replaces the file that `streets` names, but only if it holds streets.
The command stops, before it asks for anything, when that file:

- holds something else, cannot be read, or is too large to be a streets file
- is some place's `area`
- is also named by another place's `streets`

Two names count as one if they differ only in capitals or in how a letter is
written, such as `ß` and `ss`, or an accent typed two ways. Many computers keep such
names as one file.

The command looks at the file again just before it writes. If a file appeared in the
meantime, it leaves it alone unless you asked for `--refresh`. It writes only to a
name ending in `.geojson` or `.json`.

Commit the files with the rest of your family folder. When you build the sky they
are packed into it, and visitors get a [**Streets**
switch](../using/map-layers.md#streets).

`kinlight streets` is the only Kinlight command that uses the internet. It sends
OpenStreetMap's server two boxes on the map around each place you chose, and prints
them first. It sends nothing else: no names, no people, nothing else from your
folder. The boxes show where your places are, so the people who run the server can
see which parts of the map were asked about, as with any online map.

`kinlight check`, `build`, `serve` and `site` never use the internet, and nobody
looking at your sky contacts a map service.

The streets are © OpenStreetMap contributors, under the [Open Database
License](https://www.openstreetmap.org/copyright). Each file records that credit,
and the map shows it with the streets.

OpenStreetMap's server is shared and sometimes busy. If it turns a request away,
`kinlight streets` says which place it was fetching, keeps the files it already
wrote, and stops. Run it again later to carry on from there.

## Zoom levels

Choosing a place flies the map to its *level*, a view that fits the place. The
first of these that applies sets the level:

1. A place with an `area` fits its land.
2. A place with other places on the map within it is wide enough to show them all.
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

A place within another comes at least close enough to show it apart from the place
around it. Without an `area`, it also comes at least twice as close as that place,
whatever its `kind`. Choose the `kind` that matches the place's size, so that a farm
is not shown from as far away as a city.
