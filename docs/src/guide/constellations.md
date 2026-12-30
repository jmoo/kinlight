# Several families

You can keep two or more families in one sky, each in a *constellation* of its own.
A constellation is one family's part of the sky, with its own title, introduction and
opening stories.

## When to use

Use constellations when one folder holds families that are better read apart:

- your family and your partner's
- two branches that meet only at a marriage
- a household and the family that fostered one of its children

If everyone in your folder belongs to one family, skip this page and keep
`kinlight.yaml` as it is.

**Constellations do not hide anything.** Everyone who can open the sky can travel to
every constellation in it. If two families should not see each other's people, keep
them in two folders and share them separately.

## Set them up

In the example family, Arthur Marsh married Rose Thorne. Her parents Samuel and Hannah
and brother Jack came from the fens. To give the Thornes a constellation of their own,
`kinlight.yaml` lists both families:

```yaml
kinlight: 2
title: Marsh and Thorne
subtitle: two families joined in 1924
description: |
  The Marshes of Thornbury Farm, and the Thornes of the fens,
  joined when Arthur Marsh married Rose Thorne.
living:
  show: name-only
constellations:
  - id: marsh
    title: The Marshes of Thornbury
    subtitle: four generations on one farm
    description: |
      Thomas and Ellen Marsh took on Thornbury Farm in 1891. This sky
      gathers what we know of them and of those who came after.
    anchor: arthur-marsh
    home: thornbury-farm
    start: [thomas-marsh, ellen-marsh]
  - id: thorne
    title: The Thornes
    subtitle: from the fens to the Vale
    description: Rose's people, as far back as the parish registers go.
    anchor: rose-thorne
    start: [samuel-thorne, hannah-thorne]
```

Each constellation is an entry in the list, starting with a dash:

| Key | What it holds |
| --- | --- |
| `id` | Required. A short name in lowercase letters, digits and hyphens. It appears in the addresses you send people. |
| `title` | Required. The constellation's name. |
| `subtitle` | A line under the title. |
| `description` | A few paragraphs shown when the constellation is opened. |
| `anchor` | Required. The person the constellation is arranged around. The anchor decides who belongs to it. |
| `home` | The place shown before anyone is chosen, from [places.yaml](places-and-tags.md). |
| `start` | Stories offered first in this constellation. Everyone listed must belong to it. |

There must be at least two constellations, and no two may share an anchor. They are
offered in the order you write them. The top-level `title`, `subtitle` and
`description` now describe the sky as a whole.

## Who belongs where

Every person belongs to exactly one constellation. Kinlight counts the steps from each
person to each anchor and seats them with the nearest. One step is:

- from a child to a parent
- between partners
- between a person and someone who [raised them](people.md#raised-by)

When two anchors are the same number of steps away, the constellation written first
wins. Only steps the sky shows are counted. A living person's marriage that has ended
is [left out](living.md#choose-what-shows) unless you choose to show it, so
until then it seats nobody.

In the example, the anchors Arthur and Rose are married:

- Thomas and Ellen are one step from Arthur and two from Rose, so they are Marshes. So
  is Arthur's sister Ivy.
- Samuel, Hannah and Jack are one or two steps from Rose and further from Arthur, so
  they are Thornes.
- Arthur and Rose's daughter June is one step from each. The constellation written
  first wins, so she is a Marsh.

To seat someone elsewhere, name the constellation in their own file:

```yaml
constellation: thorne
```

This moves that one person only. If June had children who should follow her, each of
their files would need it too.

Some people have no chain of links to any anchor, or are joined only by a marriage that
is left out. They are seated in the first constellation, and `kinlight check` warns
about them. You can seat them elsewhere with `constellation:`, but everyone can see
where they are.

When the check succeeds, it says how many people sit in each constellation. Use this to
see whether the anchors divide the families as you meant.

## What visitors see

- Each constellation is a sky of its own, with its own threads, its own places and
  family lines to filter by, and its own [land](ground.md).
- Where someone's parent, partner or carer belongs to another constellation, a line
  leaves the sky toward it. Following the line crosses over.
- How two people are related is worked out across all constellations. Samuel Thorne is
  still June's grandfather.
- A place both families knew can tell [each its own
  story](place-stories.md#shared-places).

[Other families](../using/constellations.md) describes this from the visitor's
side.

![Two small groups of stars side by side on a dark blue night sky, with THE WRENFIELDS written under one and THE FENWICKS under the other.](../images/constellations-overview.png)
*Two constellations seen from far out. Choosing a name goes there.*

## Direct links

The first time someone opens the sky at its plain address, they choose a constellation.
The page lists them in the order you wrote them. Each has its title, subtitle, the first
paragraph of its description, how many people are in it and a small picture of its stars.
Their device remembers the choice, even after you publish the sky again.

To skip that page and open one constellation, add `?c=` and its id to the address. You
can send each household its own address:

```text
https://sky.example/?c=thorne
```

An address that points at a person opens the constellation that person belongs to.

A reader who first arrives by either kind of address is not asked to choose later. Their
device remembers the constellation they landed in. This works behind a
[sign-in](share-private.md) too.

## Split one tree

To turn a sky with one tree into two constellations:

1. Under `constellations:`, add an entry for your existing family with an `id` and a
   `title`. Move `anchor`, `home` and `start` into it. If you never set an `anchor`,
   choose one now, because every constellation needs one.
2. Add an entry for the second family, with its own `id`, `title` and `anchor`.
3. Remove `anchor`, `home` and `start` from the top level. Kinlight reports an error if
   they are left there beside `constellations`.
4. Run `kinlight check` and read the count of people in each constellation. Add
   `constellation:` to anyone seated where you did not expect.
