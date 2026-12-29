# A place's story

This page shows how to give a place its own words and papers: what the farm
was, when the church was built, the deed to the land and a photograph of the
house. A visitor reads them in the place's panel on [the land](ground.md).

## Writing it

A place's story is a Markdown file of its own, written like a person's
[story](stories.md#the-story) but with nothing above it: no `---` and no keys.
Keep these files in a `places/` folder, named after the place's id, and name the
file in the place's entry in `places.yaml`:

```yaml
thornbury-farm:
  name: Thornbury Farm
  region: The Vale
  kind: farm
  lat: 50.705
  lon: -2.52
  tagline: Sheep and barley on the chalk, farmed by the Marshes for three generations.
  story: places/thornbury-farm.md
```

`places/thornbury-farm.md`:

```markdown
The farmhouse was built in 1781, and the barn beside it in 1840. The tithe map
of 1842 shows forty acres, most of it down to sheep.

[[thomas-marsh|Thomas Marsh]] took the tenancy in 1880 and bought the freehold
in 1911. The flock was sold in 1946, two years after [[arthur-marsh|Arthur]]
was killed in Normandy.
```

The story uses the same formatting and the same
[links to people and places](stories.md#links-to-people-and-places) as a
person's. `tagline` is one sentence, shown under the place's name.

## Pictures, documents and sources

A place lists its pictures, documents and sources in `places.yaml`, in the same
form a person's file uses; see [Pictures and documents](media.md) and
[Sources](stories.md#sources).

```yaml
thornbury-farm:
  name: Thornbury Farm
  story: places/thornbury-farm.md
  media:
    - file: media/places/thornbury-1910.jpg
      kind: photo
      title: The farmhouse from the lane
      date: about 1910
      credit: Postcard, Marsh family
    - file: media/places/thornbury-deed-1911.jpg
      kind: document
      title: Deed of sale, 1911
      caption: Thomas Marsh buys the freehold from the Thornbury estate.
      credit: Marsh family
  sources:
    - title: Tithe apportionment and map, 1842
      note: The county record office holds the original.
```

The pictures are prepared for sharing as a person's are: resized, and stripped
of everything hidden inside the file.

## What its links mean

A link in a place's story is only a link. It helps a reader along, and it adds
nothing to anyone's life on the map:

- Linking a person does not put the place on their [path](ground.md#paths), and
  does not list them among the lives that touch the place. Their own file says
  which places belong to their life.
- Linking another place does not join the two places.
- A place's story cannot link to the place itself. Write its name as plain
  text.

So when Thomas Marsh's link above is the only thing tying him to the farm, the
farm is not on his path. Give him `place: thornbury-farm`, or add it to his
[`places` list](people.md#places-in-their-life), to put it there.

## When two families share a place

In a sky with [more than one family](constellations.md), both may have known the
same town. What you write under a place itself is shared: every family reads it.
What only one family should read goes under `constellations`, by the
constellation's id. The Marshes and the Thornes both went to Port Ellis:

```yaml
port-ellis:
  name: Port Ellis
  kind: port
  lat: 50.62
  lon: -2.45
  tagline: A harbor town on the estuary.
  story: places/port-ellis.md
  constellations:
    marsh:
      tagline: Where the Marshes sold their wool.
      story: places/port-ellis.marsh.md
    thorne:
      story: places/port-ellis.thorne.md
      sources:
        - title: Harbor dues book, 1898
```

Each family can have a `tagline`, a `story`, `media` and `sources` of its own. In
the Marshes' land, Port Ellis then shows:

- their own tagline, because they have one. The Thornes, who have none, read the
  shared one;
- the shared story, followed by theirs, as one story;
- the shared pictures and sources, followed by theirs.

Nobody reading in the Marshes' land sees the Thornes' words there, and a search
does not find them. This keeps each family's story to the point. It does not keep
a secret: anyone who can open the sky can cross to the other family and read
theirs.

You can leave out the shared story, or the separate ones, or both. If only one
family has anything to say about a place, write it under that family, and the
other sees the place with its name alone.

## The living in a place's story

The [living people](living.md) settings read people's files, not places. A
place's story, tagline, pictures and sources, shared or for one family, are
published whatever the settings, to everyone who can see the sky. So think before
you write about living people there: who lives in the house now, who sold it last
year.

[`kinlight check`](checking.md#warnings) warns when a place's story links to
someone who is not shown in full, or writes their full name, as it is in their
`name`, as plain text. It cannot catch a first name alone, a nickname or "her
granddaughter", so read the story with the living in mind.
