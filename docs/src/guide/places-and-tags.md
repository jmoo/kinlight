# Places and tags

This page shows how to describe the places your family lived and put them on the
map. It ends with the labels that let readers filter the sky, such as everyone
who served in a war. To give a place its own story, pictures and documents, see
[A place's story](place-stories.md). To say which place lies inside which, draw
its land or add streets around it, see [The land](ground.md).

## Places

Places live in `places.yaml`. Each entry starts with the place's id, which
people's files use in `place:` and stories use in
[links](stories.md#links-to-people-and-places).

```yaml
thornbury-farm:
  name: Thornbury Farm
  region: The Vale
  kind: farm
  lat: 50.705
  lon: -2.52
  backdrop:
    file: media/places/thornbury-1910.jpg
    credit: Postcard, about 1910, Marsh family

port-ellis:
  name: Port Ellis
  region: The Coast
  kind: port
  lat: 50.62
  lon: -2.45
```

| Key | What it holds |
| --- | --- |
| `name` | Required. The name as readers should see it. |
| `short` | A shorter name for the place's label on the map. See [Shorter names on the map](ground.md#shorter-names-on-the-map). |
| `region` | A wider area. Places in the same region are offered together as one filter. |
| `kind` | What sort of place it is; see [Kinds of place](#kinds-of-place). Chooses the skyline drawn when the place has no backdrop and no photograph of its own, the place's mark on the map, and how close the map comes. |
| `lat`, `lon` | Where it is, in decimal degrees: latitude north, longitude east, negative for south and west. Write both or neither. |
| `within` | The id of the place this one lies inside, such as the town a house is in. See [Places inside places](ground.md#places-inside-places). |
| `area` | A file holding the outline of the place's land. See [The land of a place](ground.md#the-land-of-a-place). |
| `streets` | A file holding today's streets and rivers around the place. See [Today's streets](ground.md#todays-streets). |
| `maps` | Scanned old maps of the place, drawn on the land; see [Old maps](old-maps.md). |
| `backdrop` | A picture of the place, shown behind the sky: its `file`, from your `media/` folder, and a `credit` saying who made it. With nothing to credit, the path alone will do. |
| `tagline` | One sentence about the place, shown under its name. |
| `story` | A Markdown file telling the place's story; see [A place's story](place-stories.md). |
| `media`, `sources` | The place's pictures, documents and sources, written as a person's are. With no `backdrop`, the first photograph heads the place's panel. |
| `constellations` | What one family alone should read about the place, in a sky with several. See [When two families share a place](place-stories.md#when-two-families-share-a-place). |

### Kinds of place

Each kind has its own mark on the map, and visitors can [choose which kinds to
see](../using/map-layers.md#kinds-of-place).

| Kind | Use it for |
| --- | --- |
| `town` | A town or village. |
| `city` | A city. |
| `port` | A harbor town. |
| `farm` | A farm, an estate or a plot of land. |
| `worship` | A mosque, synagogue, temple, church or any other place of worship. |
| `church` | A church or chapel, marked with a cross. |
| `cemetery` | A cemetery, churchyard or burial ground. |
| `building` | A single building or site that is not a farm or a place of worship: a house, a store, a mill, a school, a courthouse, a hospital. |
| `district` | A parish, province, county or other area known only as a whole. |
| `county` | The same, under the name *County*. |
| `sea` | An ocean or a stretch of sea. |
| `other` | Anything else, such as a whole country or a mountain range. |

Leave `kind` out if you are not sure. The place is then drawn as `other` is.

A backdrop is treated like any other picture: it is resized and stripped of
hidden information before it is shared. The [credits and
copyright](media.md#credits-and-copyright) advice applies to it too.

### Putting a place on the map

A place is on [the land](ground.md), the map under the sky, only if Kinlight
knows where it is: it needs `lat` and `lon`, or an `area`. A place with neither
is still shown by name in people's panels, marked "known by name only".

Most online maps show a point's latitude and longitude when you click or press
on it. Copy both, with the minus sign if there is one. Two decimal places are
enough for a town; a farmhouse or a church needs three.

### Places nobody uses yet

A place appears in the sky only once something shown leads to it: someone's
`place`, `places` or story, another place's story, a `home`, or a place inside
it. Until then it stays in your folder, and `kinlight check` names it. This also
keeps a place private when only a [living person](living.md) uses it.

### Regions and the family's home

Two settings in `kinlight.yaml` use places:

```yaml
home: thornbury-farm
regions: [The Vale, The Coast]
```

`home` is the place shown before anyone is chosen: its name at the bottom left
of the sky, and its skyline. A chosen person's own `place` replaces it, with a
year in their life, such as "about 1912", under the name of someone who has
died. `regions` sets the order regions are offered in as filters; regions you
leave out follow after.

## Tags

A tag is a label shared by several people, such as a war they served in or the
work they did. Readers can [filter the sky by tag](../using/find.md#threads-to-follow). Give people tags by id:

```yaml
tags: [ww2, farmer]
```

and describe each tag in `tags.yaml`:

```yaml
ww2: { label: World War II, group: Wars, order: 2 }
ww1: { label: World War I, group: Wars, order: 1 }
farmer: { label: Farmers, group: Lives }
emigrant: { label: Emigrants, group: Lives }
```

`label` is required and is what readers see. `group` gathers tags under a
heading, so readers see "Wars" and "Lives" rather than one long list. `order`
sets their order within the group.

A tag that a person uses but `tags.yaml` does not describe still works. It is
shown by its id, and `kinlight check` reminds you to describe it.
