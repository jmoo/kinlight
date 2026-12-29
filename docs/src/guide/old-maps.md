# Old maps

This page shows how to lay a scanned old map, such as a county survey, a town
plat or a tithe map, under the family's places on the land, so that relatives
can see them on the map of their own time. After it you will know how to choose
a map, tie it to the ground with a few points, and read what `kinlight check`
says about the fit.

## What you need

- A scan of the map, as a JPEG, PNG, WebP or TIFF picture. Libraries and archives
  publish many old maps whose copyright has run out; use one you are free to
  share, and note where it came from. A blueprint or a photostat, pale lines on
  a dark ground, works as well as a paper map; scan it as it is, without
  inverting it.
- A place in `places.yaml` that the map shows. The place must be
  [on the map](places-and-tags.md#putting-a-place-on-the-map), with `lat` and
  `lon` or an `area`.
- Three or more spots that are on the old map and can still be found today: a
  crossroads, the corner of a lot or a field, a church, a bridge, the end of a
  pier.

Kinlight shrinks the scan to at most 3200 pixels on its longer side when it
builds the sky. That keeps the lot or field numbers of a land survey readable,
and a typical scan of that size weighs between a few hundred kilobytes and a
megabyte. Keep your original scan at whatever size you have; Kinlight never
publishes it as it is, and strips everything stored inside the file, such as
the scanner's details.

## Adding a map

Copy the scan into your family folder, for example into a `maps/` folder, and
add `maps` to the place:

```yaml
thornbury:
  name: Thornbury
  region: The Vale
  kind: town
  lat: 50.708
  lon: -2.515
  maps:
    - file: maps/thornbury-tithe-1841.jpg
      title: Tithe map of Thornbury
      year: 1841
      credit: Tithe map of the parish of Thornbury, 1841; scan from the parish chest
      points:
        - { x: 214, y: 377, lat: 50.71402, lon: -2.52871 }
        - { x: 3120, y: 512, lat: 50.71311, lon: -2.49702 }
        - { x: 2989, y: 2410, lat: 50.70127, lon: -2.49873 }
        - { x: 388, y: 2236, lat: 50.70233, lon: -2.52682 }
```

| Key | Meaning |
| --- | --- |
| `file` | The scan, from your family folder. |
| `title` | What the map is called, such as the name printed on it. |
| `year` | The year it was made or surveyed, if you know it. |
| `credit` | Who made the map and where your scan comes from. It is shown whenever the map is drawn. |
| `points` | Three or more spots, each with where it is on the scan and where it is on the ground. |

A place can have more than one map: list each under `maps`.

## Choosing points

Each point ties one spot on the scan to the same spot on the ground. Kinlight
turns, stretches and moves the scan until the points line up, so choose them
with care:

- Spread them out, ideally one near each corner of the map. Points bunched in
  one part of the map, or along one road, cannot tell how the rest of it lies.
- Choose things that have not moved: crossroads, church towers, bridges, the
  corners of old walls and lots. A riverbank or a coastline may have shifted.
- Use four or more. Three points always fit exactly, so nothing can show
  whether one of them is wrong. With four or more, Kinlight can tell you how
  well they agree.

For each point, find two things.

**Where it is on the scan.** Open the scan in any picture editor and hold the
pointer over the spot. Most editors show the pointer's position in pixels at
the bottom or the side of the window. Write the number across as `x` and the
number down as `y`, both counted from the top left corner of the picture as
the editor shows it.

**Where it is on the ground.** Find the same spot on a modern online map.
Right-clicking it, or pressing and holding on a phone, usually shows its
latitude and longitude, latitude first. Write them as `lat` and `lon`. A place
west of Greenwich or south of the equator has a minus sign.

## What the check tells you

`kinlight check` says how well each map's points agree:

```text
places.yaml:8: old map "Tithe map of Thornbury" (1841): 4 points, off by 6 m on average and 9 m at most, at point 2.
```

Each figure is how far a point's spot on the scan lands from its own `lat` and
`lon` once the map is fitted, on the ground, in meters. A few meters is as good
as an old map and a careful reading allow. A map with only three points says so
instead, since three points always fit exactly.

The check warns when something looks wrong:

- **The points disagree.** The worst point is off by more than a hundredth of
  the map's longer side, and by more than 10 meters. A hundredth is about a quarter of a forty-acre lot on a township
  map, half a town lot on a village plat, or the width of a small field on a
  parish or estate map. Check the point it names: a digit
  may be wrong, or the spot may be a different crossroads. Old maps were not
  always drawn true, so if every point is right, add more points to spread the
  error.
- **The map is stretched.** The points make the map more than twice as long one
  way as the other. A point is probably misread.
- **The map is far from its place.** It lies more than 50 km from its place's
  `lat` and `lon`, usually because a minus sign is missing.

Errors stop the build: a missing scan, fewer than three points, a point outside
the scan, points in one line, or points that would turn the map over like a
mirror image. See [Check your work](checking.md).

## What relatives see

The map gets an **Old maps** switch, which starts off. Turned on, it draws the
scans under the family's places and paths, toned to sit on the night map: the
ground dark and the lines light, whichever way round they are on the scan. Where
two maps overlap, the later `year` is drawn on top until the visitor chooses
otherwise. [Old maps](../using/map-layers.md#old-maps) in the visitor's part
describes the rest.

![An old survey map drawn in pale lines on the dark land, its field numbers and parish boundary showing. Today's roads, with their names, run across it, and the Strength slider is set low.](../images/old-map-fitted.png)
*A fitted map up close, at a low Strength, with today's roads over it.*
