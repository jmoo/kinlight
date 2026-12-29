# Living people and privacy

This page explains what Kinlight publishes about living people, how to change
it, and how to check what a sky will show before you share it. For relatives who
ask what is shown about them, there is [a page of their
own](../using/privacy.md).

## The rule

**For a living person, Kinlight publishes only their name and their place in the
tree, unless you choose otherwise.** Their dates, story, pictures, sources and
everything else stay in your folder and never reach the shared sky.

A family tree shared with relatives is still shared. Dates of birth, places
and photographs of the living are what others can misuse, and the living did not
choose to be in your research. That is why the default is careful. It is a
default, not a law: how much to show is your family's to decide, and the settings
on this page are the tools for it.

## Marking someone as living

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

## Choosing how much to show

The `living` settings in `kinlight.yaml` apply to every living person. These are
the ones you have if you write nothing:

```yaml
living:
  show: name-only
  unmarked: living
  presumed_dead_after: 110
```

`show` takes one of four levels. Each shows everything the one before it does,
and more:

| `show` | A living person's entry holds |
| --- | --- |
| `name-only` (the default) | Their name and `short` name, sex, parents, current partners, who raised them, family line, sibling order and constellation. Nothing else. |
| `tree` | Also their other names and the `brief` form of their name, how each parent is known, the kind of care they were given, and partnerships that have ended. Still no dates, places, story or pictures. |
| `tagline` | Also their tagline. |
| `full` | Everything in their file. |

With `name-only`, June above appears as a star named June Marsh, Arthur's
daughter, and nothing else: no birth date, no place, no tagline, no story. The
other names in someone's `aka` are left out, and so is a marriage that has ended.

Who can open the sky is a good reason to choose one level or another. If the
sky is on the open web, keep `name-only`. If a [sign-in stands in front of
it](share-private.md) and the family has agreed, `tree` or even `full` may suit
you better. Remember that everyone who can sign in sees all of it, and that what
people can see they can copy.

## Names are published as you write them

`name`, `short` and `line`, and the file name that is a person's
[id](people.md#a-person), are published at every level, exactly as written.
Kinlight does not know which word in a name is the surname someone was born with,
and that is a common security question.

If you want to keep a living person's birth surname back, write the name they go
by, `name: June Pryce` and not `name: June Marsh Pryce`, and leave the other out of
`short`, `line` and the file name too. It can go in `aka`, which `name-only` does
not publish. Remember that their parents are in the sky under their own names,
which may tell the same thing.

## One person's own choice

`publish` in someone's file sets the level for that person alone, whatever the
family's setting. It works both ways. June has agreed to a full entry in a family
that shows names only:

```yaml
publish: full
```

and a cousin who would rather not be told about, in a family that shows
everything, has:

```yaml
publish: name-only
```

Ask people, and show them what will be published. Keep a note of when and how
they agreed; `publish` records only the answer.

`publish` also works for someone who has died. The sky does not say that anything
is held back: their panel reads as it would for someone of whom little is known,
"Only a name has reached us so far."

A link belongs to both the people it joins. When was a marriage, how do you know
who someone's father is: details like these are shown only as far as the more
private of the two allows, even in the file of someone who has died.

## When you have not said

If a file does not say whether someone is living, Kinlight treats them as if they
were. Any one of these settles that they are not:

- a `died` date, even a vague one, such as `died: before 1950`;
- `living: false`, for someone you know has died but cannot date;
- a `born` date more than 110 years ago.

`kinlight check` lists everyone held back only because nothing says either way.
Go through the list once and settle each person. Until you do, the sky shows
no more of them than `show` allows, and does not say that they are living.

You can change both parts of this:

- `unmarked: not-living` shows everyone in full unless their file says
  `living: true`. Choose it only if you mark every living person, because one you
  forget is published in full, with no warning.
- `presumed_dead_after` is the number of years after a birth when Kinlight takes
  someone to have died. The 110 it starts with is longer than almost anyone
  lives. Write `never` to take nothing from a birth date.

If someone in your family is older than that, mark them `living: true`, and they
are protected like everyone else.

## What is left out

A detail that is not published is absent from what Kinlight builds, not hidden
in it. Nobody can find it by looking at the page's source. Pictures attached
only to someone who is not shown in full are left out too. Their star is not
brightened by anything in their file, so its light reveals nothing about how much
you have written.

Someone who is not shown in full is not on [the land](ground.md), the map under
the sky: their `place`, their story and their `places` list are withheld, so they
have no path. A place or tag that only they use is left out of the sky
altogether, and `kinlight check` names the ones it left out. A place still
appears if someone else's life touches it.

A marriage that is left out decides nothing else either. In a sky with several
[constellations](constellations.md#who-belongs-where), nobody is seated in one
because of it.

## What Kinlight cannot check

Kinlight holds back a living person's own file. It cannot read what you write in
sentences. These are published just as they are, whatever the settings:

- the story of someone who has died, and their clippings and sources;
- a [place's story](place-stories.md#the-living-in-a-places-story);
- the title and caption of every picture shown;
- the description of the family.

Any of them can still name a living person, or say where they live now, so decide
what to say there with the same care. `kinlight check` warns when a place's story
links to someone who is not shown in full or gives their full name, but it cannot
see "her granddaughter in the blue house", and it does not look in the others.

## What a name still says

What *is* published about them can still say something. A name and two parents
place a person in a family, and that may be all someone needs. If a living
person asks not to be in the sky at all, take their file out.

Taking something out changes the next sky you build. If the sky is already on the
web, [replace the whole site](share-static.md#when-you-publish-again), or what you
took out may stay there.

## Checking before you share

Look first. Run `kinlight serve my-family --open` and choose each living person.
What the panel shows is what is published.

To be thorough, build the sky and search what was built:

```sh
kinlight build my-family
```

This writes the shared form of your family to `my-family/.kinlight/bundle/`.
Open the file there whose name starts with `data.` in a text editor and search
for each living person's name or a detail you want kept private, such as a date
of birth or a street. Anything you find there will be published. The pictures to
be published are the files in `.kinlight/bundle/media/`.

## Privacy and sign-in

Where you share the sky matters as much as what is in it. Kinlight has no
accounts or passwords of its own. A [site on an ordinary web
host](share-static.md) can be seen by anyone with its address. To keep it to the
family, [put a sign-in in front of it](share-private.md), so that only people on
your list can open it. Everyone who can open a sky sees all of it, so the
settings on this page matter behind a sign-in too.
