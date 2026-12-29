# More than one family

This page shows how to keep two or more families in one sky, each arranged as a
constellation of its own, and how to send someone straight to theirs.

## When to use constellations

A *constellation* is one family's part of the sky, with its own title,
introduction and opening stories. Use them when one folder holds families that
are better read apart:

- your family and your partner's;
- two branches that meet only at a marriage;
- a household and the family that fostered one of its children.

One tree does not need them. If everyone in your folder belongs to one family,
leave this page and keep `kinlight.yaml` as it is.

Constellations are a way of arranging one sky, not a way of hiding part of it.
Everyone who can open the sky can travel to every constellation in it. If two
families should not see each other's people, keep them in two folders and share
them separately.

## Declaring them

The Marshes of Thornbury have been the example so far. Arthur Marsh
married Rose Thorne, whose parents Samuel and Hannah and brother Jack came from
the fens. To give the Thornes a constellation of their own, `kinlight.yaml`
lists both:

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
| `anchor` | Required. One person the constellation is arranged around, and the person who decides who belongs to it. |
| `home` | The place shown before anyone is chosen, from [places.yaml](places-and-tags.md). |
| `start` | Stories offered first in this constellation. Everyone listed must belong to it. |

There must be at least two, and no two may share an anchor. The order you write
them in is the order they are offered. The top-level `title`, `subtitle` and `description` now
describe the sky as a whole.

## Who belongs where

Every person belongs to exactly one constellation. You do not have to say which:
Kinlight counts the steps from each person to each anchor and seats them with
the nearest. One step is from a child to a parent, between partners, or between
a person and someone who [raised them](people.md#people-who-raised-someone).
When two anchors are the same number of steps away, the constellation written
first wins. Only steps the sky shows are counted. A living person's marriage that
has ended is [left out](living.md#choosing-how-much-to-show) unless you choose to
show it, so until then it seats nobody.

In the example, Arthur and Rose are the anchors, and they are married:

- Thomas and Ellen are one step from Arthur and two from Rose, so they are
  Marshes. Arthur's sister Ivy is too.
- Samuel, Hannah and Jack are one or two steps from Rose and further from
  Arthur, so they are Thornes.
- Arthur and Rose's daughter June is one step from each. The constellation
  written first wins, so she is a Marsh.

To seat someone elsewhere, name the constellation in their own file:

```yaml
constellation: thorne
```

This moves that one person only. If June had children of her own who should
follow her, each of their files says so too.

A person no anchor can reach, because no chain of links joins them to one, is
seated in the first constellation, and `kinlight check` warns about them. The same
goes for someone joined only by a marriage that is left out. You can seat them
elsewhere with `constellation:`, but everyone can see where they are. When
the check succeeds it says how many people sit in each constellation, which is a
quick way to see whether the anchors divide the families as you meant.

## What visitors see

Each constellation is laid out as a sky of its own, with its own threads, places
and family lines to filter by, and its own [land](ground.md). Where someone's
parent, partner or carer belongs to another constellation, a line leaves the sky
toward it, and following the line crosses over. How two people are related is
worked out across all of them: Samuel Thorne is still June's grandfather. A place both families knew can tell
[each its own story](place-stories.md#when-two-families-share-a-place). [Move
between families](../using/constellations.md) describes it from the visitor's
side.

![Two small groups of stars side by side on a dark blue night sky, with THE WRENFIELDS written under one and THE FENWICKS under the other.](../images/constellations-overview.png)
*Two constellations seen from far out. Choosing a name goes there.*

## Opening at a particular constellation

The first time someone opens the sky at its plain address, they see a page that
offers each constellation in the order you wrote them, with its title, subtitle,
the first paragraph of its description, how many people are in it and a small
picture of its stars. Their device remembers what they choose, even after you
publish the sky again.

Adding `?c=` and a constellation's id to the address skips that page and opens
that constellation:

```text
https://sky.example/?c=thorne
```

An address that points at a person opens the constellation that person belongs
to. A reader who first arrives by either kind of address is not asked to choose
later: the constellation they landed in becomes the one their device remembers.

So you can send each household an address that opens at its own constellation.
This works behind a [sign-in](share-private.md) too.

## Moving from one tree to two

If your folder already has a sky with one tree, its `anchor`, `home` and `start`
settings move into the first constellation, and you add a second:

1. Under `constellations:`, add an entry for your existing family with an `id`
   and a `title`, and move `anchor`, `home` and `start` into it. If you never set an `anchor`,
   choose one now; every constellation needs one.
2. Add an entry for the second family, with its own `id`, `title` and `anchor`.
3. Remove `anchor`, `home` and `start` from the top level. Kinlight reports an
   error if they are left there beside `constellations`.
4. Run `kinlight check` and read the count of people in each constellation.
   Add `constellation:` to anyone seated where you did not expect.
