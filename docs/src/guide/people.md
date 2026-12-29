# Your first people

This page shows how to write a person, connect them to their parents and
partners, and record dates you are not sure of. The examples follow one invented
family, the Marshes of Thornbury Farm, through the rest of this part of the
book.

## The family file

`kinlight.yaml` names the sky and holds settings for the whole family:

```yaml
kinlight: 2
title: The Marshes of Thornbury
subtitle: four generations on one farm
description: |
  Thomas and Ellen Marsh took on Thornbury Farm in 1891. This sky gathers
  what we know of them and of those who came after.
living:
  show: name-only
start: [thomas-marsh, ellen-marsh]
```

`kinlight: 2` says which version of the file format the folder is written in;
leave it as it is. `title` is required. `living` decides how much is published
about living people, and `show: name-only` is the safe choice; see
[Living people and privacy](living.md). `start` lists the stories offered first
to someone opening the sky. `date_style` chooses how dates are written
out in the sky: `day-month-year` gives "3 June 1872", which is what you get if you
leave it out, `month-day-year` gives "June 3, 1872", and `ap` shortens the long
months as American newspapers do. [The source
format](../spec/source-format.md#kinlightyaml) lists every setting.

## A person

Each person is a file in `people/`. The file name, without `.md`, is the
person's *id*: how other files refer to them. An id is lowercase letters and
digits in words joined by hyphens, such as `thomas-marsh`, no longer than 64
characters and not beginning with `x-`. If two people share a name, add a number: `thomas-marsh-2`. A person and a [place](places-and-tags.md)
cannot have the same one.
If a name is written in another script, choose any spelling in Latin letters for
the id; `name` can be in any script.

**Ids are public.** Choosing Thomas puts `?p=thomas-marsh` in the address, and the
id of everyone in the tree is in the built sky. So keep out of a living person's
file name whatever you would not publish, such as the year they were born.
`kinlight check` warns when that year is there. To change an id, rename the file
and correct every file that names it. Links to that person that you have already
sent will no longer open at them.

`people/ellen-marsh.md`:

```markdown
---
name: Ellen Margaret Carver Marsh
short: Ellen Carver Marsh
brief: Ellen Marsh
aka: [Nell]
sex: f
born: 1872-06-03
died: 1950
place: thornbury-farm
line: Marsh
tagline: Kept the farm's accounts for fifty years in a hand everyone could read.
---

Ellen was born a Carver, the eldest of six, at Port Ellis.
```

The part between the two `---` lines is the person's details. Everything below
it is their story, in ordinary paragraphs; [Stories and evidence](stories.md)
covers that part.

| Key | What it holds |
| --- | --- |
| `name` | Required. The fullest form of the name. For a living person, the name they go by: it is [published as you write it](living.md#names-are-published-as-you-write-them). |
| `short` | A shorter name, shown beside the star and in search results, if `name` is long. |
| `brief` | The briefest form of the name, for places crowded with names. See [Which name shows where](#which-name-shows-where). |
| `aka` | Other names to find the person by: a maiden name, a nickname, another spelling. |
| `sex` | `f`, `m` or `x`. Only used to choose words such as *aunt* or *uncle*. Leave it out when you do not know. |
| `born`, `died` | Dates, as described below. |
| `place` | The place the person is most associated with, from [places.yaml](places-and-tags.md). It starts their [path](ground.md#paths) on the map. |
| `places` | Other places in their life, each with a short note if you like. See [Places in their life](#places-in-their-life). |
| `line` | The family line to show them under, usually a surname. |
| `tagline` | One sentence about them. |
| `view_as` | `false` keeps them out of the list under **View as**, where a reader [picks someone](../using/find.md#see-the-sky-as-someone) and every star says how it is related to them. Their star is shown as anyone else's is. |

A key that Kinlight does not know, such as a misspelling like `brn:`, is an
error, so a typing mistake is never quietly ignored. If you want to keep notes of
your own among the keys, begin the key with `x-`, as in `x-box: 14`. Kinlight
leaves those alone and never publishes them.

## Which name shows where

A person can have three forms of their name, and the sky picks one for each
spot:

- `name`, the full name, is the title of their story, and shows when you rest
  the pointer on their star.
- `short` shows beside their star and in search results.
- `brief` shows wherever names crowd together: beside every star when
  **Names** is set to **all**, for the living in the **View as** list (when
  the [living settings](living.md#choosing-how-much-to-show) publish it, from `tree` up), on the
  family buttons in a story, and in the lists of people in a place's panel.

Leave out what you do not need. Without `brief`, `short` is used, and without
`short`, `name`. Search finds a person by any of these and by `aka`.

Ellen, above, is "Ellen Carver Marsh" beside her star, with the surname she was
born with and the one she married into. In lists she is "Ellen Marsh", and her
story is titled "Ellen Margaret Carver Marsh".

## Dates you are not sure of

Write a date only as precisely as the record gives it:

| You know | Write |
| --- | --- |
| The day | `1872-06-03` |
| The month | `1899-11` |
| The year | `1950` |
| About a year | `about 1868` |
| Before a year | `before 1880` |
| After a year | `after 1912` |
| Between two years | `1865..1870` |

The words and the two dots work with any precision: `about 1899-11` is about
November 1899. Leave one space after the word. Nothing else is understood as a date. `abt 1868`, `June 1872` and
`3/6/1872` are errors, and so is a day that never was, such as `1900-02-29`. So a
date always means one thing.

A year always has four digits. Write a year before 1000 with a zero in front, and in
quotes when it stands alone: `"0850"`. Without the quotes the file would hold the
number 850, and `kinlight check` asks you to add them. `0850-04`, `about 0850` and
`0800..0850` need no quotes. The sky shows the year as 850.

## Parents

`father` and `mother` name a person's parents by id:

```yaml
father: thomas-marsh
mother: ellen-marsh
```

You can also say how each link is known:

```yaml
father:
  id: thomas-marsh
  evidence: record
  note: Named as father in the 1899 baptism register.
mother:
  id: ellen-marsh
  evidence: family
```

The five kinds of evidence are explained in
[Stories and evidence](stories.md#how-a-parent-is-known). If you have not looked
into a link yet, leave `evidence` out and the sky says nothing about it.

The two keys are places in the tree, not statements about anyone's sex. A child
of two mothers uses both. A person with only one parent known has only that
key.

## Partners

`partners` says who was a couple, what kind of tie it was and when. Arthur's
sister Ivy, who married twice, has this in `people/ivy-marsh.md`:

```yaml
partners:
  - { id: walter-pryce, kind: married, ended: divorce, from: 1921, to: 1926 }
  - { id: harold-dunn, kind: married, from: 1928-04-14 }
```

| Key | What it holds |
| --- | --- |
| `kind` | `married`, `engaged` or `partner`. |
| `ended` | How it ended: `divorce`, `annulment`, `separation` or `death`, or `unknown` if it ended and you do not know how. Leave it out if it did not end, or you cannot say. |
| `from`, `to` | When it began and ended. A tie with a `to` and no `ended` is shown as over, so for one that lasted until a death write `ended: death` too. |
| `note` | A sentence on how you know. |

Kinlight says only what you wrote. A partner named by id alone, as in
`partners: [harold-dunn]`, is shown as a partner, not a husband or wife. Two people
who share a child, with nothing said about them, are not shown as a couple at all:
each one's panel says "child with" the other. If they were married, write it.

List someone's partners in the order you want them shown. Those with dates are put
in order of date, and one without a date stays where you listed it. A date that
is not exact counts as the first day it could be, so `1921` goes before `1921-06`.
For the living, whose dates are not published, the order says nothing of who came
first.

If a couple parted and came together again, list the partner once for each time,
each with its own `from`. A tie can be written on either person or both, but if
both write it the two entries must agree. When one file lists several ties, an
entry in the other must say enough to tell which one it means. Its `from` always
does, and its `to` often does.

A couple with several ties is named by the weightiest still standing: married,
then engaged, then partner. An engagement that became a marriage needs no end
while the marriage stands. If the marriage ended otherwise than by a death, give
the engagement a `to`, or the two are shown as engaged.

## People who raised someone

Use `raised_by` when someone other than a person's father or mother brought them
up: a guardian, adoptive or foster parents, a step-parent, a grandmother who
took the children in. Ellen's nephew Edwin Carver came to Thornbury Farm as a
boy, and `people/edwin-carver.md` can say so with ids alone:

```yaml
raised_by: [ellen-marsh, thomas-marsh]
```

or with the kind of care, its years and how it is known:

```yaml
raised_by:
  - { id: ellen-marsh, kind: foster, from: 1903, to: 1911, note: Taken in after his mother died at Port Ellis. }
  - { id: thomas-marsh, kind: foster, from: 1903, to: 1911 }
```

| `kind` | Meaning |
| --- | --- |
| `guardian` | Took charge of them, by a court or by family arrangement. |
| `adoptive` | Adopted them. |
| `foster` | Fostered them. |
| `step` | A parent's partner who raised them. |

Leave `kind` out if you do not know, and the sky says only that they raised them.
`from` and `to` are [dates](#dates-you-are-not-sure-of), and `note` is a
sentence on how the care came about or how you know of it.

Write `raised_by` on the person who was raised, never on the person who raised
them. It does not replace `father` and `mother`, which stay the people the
person descends from. The sky shows the two kinds of link differently: choosing
Edwin draws a separate line to Ellen and Thomas, his panel lists them under
"Raised by" with the kind of care and its years, and theirs list him under
"Raised". In words, Ellen is his aunt, who raised him. Someone who raised a
person without being related to them by blood or marriage is described by the
kind of care you wrote, or only as someone who raised them, and never as a parent.

To choose between the two, ask where the person belongs in the line of descent.
If your family counts an adoptive parent as the parent, put them in `father` or
`mother`, and tell of the birth parents in the story. If you want the birth
parents in the tree and the people who raised the child beside them, use
`raised_by`.

## Places in their life

`places` lists places that belong to a person's life, each by its id in
[places.yaml](places-and-tags.md). Ellen's could say where she was born and
where she married:

```yaml
places:
  - port-ellis
  - id: st-michaels-thornbury
    note: Married Thomas here in 1891.
```

An entry is a place id alone, or `id:` with a `note:`, a few words on why the
place belongs to the life. A note is one line of at most 200 characters, shown
just as written: it is not part of the story, so it holds no formatting and no
links. Each place is listed once. To give the person's own `place` a note, list
it too.

Listed places join the person's [path](ground.md#paths) after the places their
story links to. [Stories and evidence](stories.md#a-place-in-a-story-is-a-place-in-their-life)
says when to link a place in the story and when to list it.

## Brothers and sisters

Brothers and sisters are found through their shared parents, so there is nothing
to write. They are ordered by birth date. When dates cannot order them, give
each an `order` number: `order: 1` for the eldest, `order: 2` for the next.

## When something does not join up

Run `kinlight check my-family`, or read the terminal where `kinlight serve` is
running. A parent id with no matching file, a person listed as their own
ancestor, or a date that is not a date is reported with the file and line.
[Check your work](checking.md) lists every message.
