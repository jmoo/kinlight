# Living people

This page explains what Kinlight publishes about living people, how to change it, and
how to check a sky before you share it. For relatives who ask what is shown about them,
there is [a page of their own](../using/privacy.md).

## The rule

**For a living person, Kinlight publishes only their name and their place in the tree,
unless you choose otherwise.** Their dates, story, pictures, sources and everything else
stay in your folder and never reach the shared sky.

Others can misuse the birth dates, places and photographs of living people, even in a
tree shared only with relatives. And the living did not choose to be in your research.
How much to show is still your family's decision, and the settings on this page let you
change it.

## Mark someone living

Add `living: true` to their file:

```markdown
---
name: June Marsh
sex: f
born: 1938-05-02
father: arthur-marsh
living: true
place: thornbury-farm
tagline: Kept every letter her grandmother ever wrote.
---

June still lives in the Vale…
```

## Choose what shows

The `living` settings in `kinlight.yaml` apply to every living person. If you write
nothing, you have these:

```yaml
living:
  show: name-only
  unmarked: living
  presumed_dead_after: 110
```

`show` takes one of four levels. Each shows everything the one before it does, and more:

| `show` | A living person's entry holds |
| --- | --- |
| `name-only` (the default) | Their name and `short` name, sex, parents, current partners, who raised them, family line, sibling order and constellation. Nothing else. |
| `tree` | Also their other names and the `brief` form of their name, how each parent is known, the kind of care they were given, and partnerships that have ended. Still no dates, places, story or pictures. |
| `tagline` | Also their tagline. |
| `full` | Everything in their file. |

With `name-only`, June above is a star named June Marsh, Arthur's daughter, and nothing
else: no birth date, place, tagline or story. The other names in someone's `aka` are
left out, and so is a marriage that has ended.

Choose a level by who can open the sky. If it is on the open web, keep `name-only`. If a
[sign-in stands in front of it](share-private.md) and the family has agreed, `tree` or
even `full` may suit you better. Everyone who can sign in sees all of it, and what people
can see they can copy.

## Names as written

`name`, `short` and `line` are published at every level, exactly as written. So is the
file name, which is a person's [id](people.md#a-person).

Kinlight does not know which word in a name is the surname someone was born with, and
that is a common security question. To keep a living person's birth surname back:

- Write the name they go by: `name: June Pryce` and not `name: June Marsh Pryce`.
- Leave the birth surname out of `short`, `line` and the file name too.
- If you want to record it, put it in `aka`, which `name-only` does not publish.

Their parents are in the sky under their own names, which may tell the same thing.

## One person's choice

`publish` in someone's file sets the level for that person alone, whatever the family's
setting. It works both ways. June has agreed to a full entry in a family that shows names
only:

```yaml
publish: full
```

A cousin would rather not be told about, in a family that shows everything:

```yaml
publish: name-only
```

Ask people, and show them what will be published. Keep a note of when and how they
agreed, because `publish` records only the answer.

`publish` also works for someone who has died. The sky does not say that anything is held
back. Their panel reads as it would for someone of whom little is known: "Only a name has
reached us so far."

A link belongs to both the people it joins. Details such as when a marriage was, or how
you know who someone's father is, are shown only as far as the more private of the two
allows. This is so even in the file of someone who has died.

## Unmarked people

If a file does not say whether someone is living, Kinlight treats them as living. Any one
of these settles that they are not:

- a `died` date, even a vague one, such as `died: before 1950`
- `living: false`, for someone you know has died but cannot date
- a `born` date more than 110 years ago

`kinlight check` lists everyone held back only because nothing says either way. Go through
the list once and settle each person. Until you do, the sky shows no more of them than
`show` allows, and does not say that they are living.

You can change both parts of this:

- `unmarked: not-living` shows everyone in full unless their file says `living: true`.
  Choose it only if you mark every living person. Anyone you forget is published in full,
  with no warning.
- `presumed_dead_after` is the number of years after a birth when Kinlight takes someone
  to have died. The default, 110, is longer than almost anyone lives. Write `never` to
  take nothing from a birth date.

If someone living is older than that, mark them `living: true`, and they are protected
like everyone else.

## What stays out

A detail that is not published is absent from what Kinlight builds, not hidden in it.
Nobody can find it by looking at the page's source.

For someone who is not shown in full:

- Pictures attached only to them are left out.
- Nothing in their file makes their star brighter, so its light does not show how much you
  have written.
- They are not on [the land](ground.md), the map under the sky. Their `place`, story and
  `places` list are withheld, so they have no path.
- A place or tag that only they use is left out of the sky, and `kinlight check` names the
  ones it left out. A place still appears if someone else's life touches it.

A marriage that is left out decides nothing else either. In a sky with several
[constellations](constellations.md#who-belongs-where), nobody is seated in one because of
it.

## What Kinlight misses

Kinlight holds back a living person's own file. It cannot read what you write in
sentences. These are published just as they are, whatever the settings:

- the story of someone who has died, and their clippings and sources
- a [place's story](place-stories.md#living-people)
- the title and caption of every picture shown
- the description of the family

Any of them can name a living person, or say where they live now, so take the same care
with them. `kinlight check` warns when a place's story links to someone who is not shown in
full or gives their full name. It cannot see "her granddaughter in the blue house", and it
does not look in the others.

## What names reveal

A name and two parents place a person in a family, and that may be all someone needs. If a
living person asks not to be in the sky at all, take their file out.

This changes the next sky you build. If the sky is already on the web, [replace the whole
site](share-static.md#publish-again), or what you took out may stay there.

## Check before sharing

Run `kinlight serve my-family --open` and choose each living person. What the panel shows is
what is published.

To be thorough, build the sky and search what was built:

```sh
kinlight build my-family
```

This writes the shared form of your family to `my-family/.kinlight/bundle/`. In a text
editor, open the file there whose name starts with `data.`. Search for each living person's
name or a detail you want kept private, such as a date of birth or a street. Anything you
find there will be published. The pictures to be published are the files in
`.kinlight/bundle/media/`.

## Privacy and sign-in

Kinlight has no accounts or passwords of its own. Anyone with the address of a [site on an
ordinary web host](share-static.md) can see it. To keep it to the family, [put a sign-in in
front of it](share-private.md), so that only people on your list can open it. Everyone who
can open a sky sees all of it, so the settings on this page matter behind a sign-in too.
