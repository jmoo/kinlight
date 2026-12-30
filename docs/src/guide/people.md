# Your first people

How to write a person, connect them to their parents and partners, and record
dates you are not sure of. The examples in this part of the book follow one
invented family, the Marshes of Thornbury Farm.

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

| Key | What it does |
| --- | --- |
| `kinlight` | The version of the file format. Leave it as `2`. |
| `title` | Required. The name of the sky. |
| `living` | How much is published about living people. `show: name-only` is the safe choice. See [Living people](living.md). |
| `start` | The stories offered first to someone opening the sky. |
| `date_style` | How the sky writes dates. `day-month-year` gives "3 June 1872" and is used if you leave the key out. `month-day-year` gives "June 3, 1872". `ap` shortens the long months as American newspapers do. |

[The source format](../spec/source-format.md#kinlightyaml) lists every setting.

## A person

Each person is a file in `people/`. The file name, without `.md`, is the
person's *id*: how other files refer to them. An id:

- is lowercase letters and digits, in words joined by hyphens, such as
  `thomas-marsh`
- is at most 64 characters
- does not begin with `x-`
- is not shared with another person or a [place](places-and-tags.md). If two
  people share a name, add a number: `thomas-marsh-2`.

If a name is written in another script, choose any spelling in Latin letters for
the id. `name` can be in any script.

**Ids are public.** Choosing Thomas puts `?p=thomas-marsh` in the address, and
the id of everyone in the tree is in the built sky. Keep anything you would not
publish about a living person, such as the year they were born, out of their
file name. `kinlight check` warns when that year is there.

To change an id, rename the file and correct every file that names it. Links to
that person that you have already sent will no longer open at them.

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

The person's details go between the two `---` lines. Everything below is their
story, in ordinary paragraphs. See [Stories and evidence](stories.md).

| Key | What it holds |
| --- | --- |
| `name` | Required. The fullest form of the name. For a living person, the name they go by: it is [published as you write it](living.md#names-as-written). |
| `short` | A shorter name, if `name` is long. See [Names](#names). |
| `brief` | The briefest form of the name, for crowded spots. See [Names](#names). |
| `aka` | Other names to find the person by: a maiden name, a nickname, another spelling. |
| `sex` | `f`, `m` or `x`. Only used to choose words such as *aunt* or *uncle*. Leave it out when you do not know. |
| `born`, `died` | [Dates](#dates). |
| `place` | The place the person is most associated with, from [places.yaml](places-and-tags.md). It starts their [path](ground.md#paths) on the map. |
| `places` | Other places in their life, each with a short note if you like. See [Places](#places). |
| `line` | The family line to show them under, usually a surname. |
| `tagline` | One sentence about them. |
| `view_as` | `false` keeps them out of the list under **View as**, where a reader [picks someone](../using/find.md#view-as) and every star says how it is related to them. Their star still shows as usual. |

A key that Kinlight does not know, such as the misspelling `brn:`, is an error,
so typing mistakes are never quietly ignored. For notes of your own, begin the
key with `x-`, as in `x-box: 14`. Kinlight never publishes those.

## Names

A person can have three forms of their name. The sky picks one for each spot:

| Key | Where it shows | Ellen, above |
| --- | --- | --- |
| `name` | The title of their story, and when you rest the pointer on their star. | Ellen Margaret Carver Marsh |
| `short` | Beside their star and in search results. | Ellen Carver Marsh, with her birth and married surnames |
| `brief` | Where names crowd together: beside every star when **Names** is set to **all**, on the family buttons in a story, in the lists of people in a place's panel, and for the living in the **View as** list (when the [living settings](living.md#choose-what-shows) publish it, from `tree` up). | Ellen Marsh |

Without `brief`, `short` is used. Without `short`, `name` is used. Search finds
a person by any of these and by `aka`.

## Dates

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
November 1899. Leave one space after the word.

Nothing else is understood as a date, so a date always means one thing.
`abt 1868`, `June 1872` and `3/6/1872` are errors. So is a day that never was,
such as `1900-02-29`.

A year always has four digits. Write a year before 1000 with a zero in front,
and in quotes when it stands alone: `"0850"`. Without the quotes the file would
hold the number 850, and `kinlight check` asks you to add them. `0850-04`,
`about 0850` and `0800..0850` need no quotes. The sky shows the year as 850.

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

[Stories and evidence](stories.md#evidence-for-parents) explains the five kinds
of evidence. If you have not looked into a link yet, leave `evidence` out and
the sky says nothing about it.

The two keys are places in the tree, not statements about anyone's sex. A child
of two mothers uses both. A person with only one parent known has only that key.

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

Kinlight says only what you wrote:

- A partner named by id alone, as in `partners: [harold-dunn]`, is shown as a
  partner, not a husband or wife.
- Two people who share a child, with nothing said about them, are not shown as a
  couple. Each one's panel says "child with" the other. If they were married,
  write it.

**Order.** List partners in the order you want them shown. Those with dates are
put in order of date, and one without a date stays where you listed it. A date
that is not exact counts as the first day it could be, so `1921` goes before
`1921-06`. For the living, whose dates are not published, the order says nothing
of who came first.

**Couples who parted and came together again.** List the partner once for each
time, each with its own `from`.

**Writing it on both people.** You can write a tie on either person or both. If
both write it, the two entries must agree. When one file lists several ties, an
entry in the other must say enough to tell which one it means. Its `from` always
does, and its `to` often does.

**Several ties.** A couple is named by the weightiest tie still standing:
married, then engaged, then partner. An engagement that became a marriage needs
no end while the marriage stands. If the marriage ended other than by a death,
give the engagement a `to`, or the two are shown as engaged.

## Raised by

Use `raised_by` when someone other than a person's father or mother brought them
up: a guardian, adoptive or foster parents, a step-parent, a grandmother who
took the children in. Ellen's nephew Edwin Carver came to Thornbury Farm as a
boy. `people/edwin-carver.md` can say so with ids alone:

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
`from` and `to` are [dates](#dates). `note` is a sentence on how the care came
about or how you know of it.

Write `raised_by` on the person who was raised, never on the person who raised
them. It does not replace `father` and `mother`, which stay the people the
person descends from.

The sky shows the two kinds of link differently:

- Choosing Edwin draws a separate line to Ellen and Thomas.
- His panel lists them under "Raised by" with the kind of care and its years.
  Theirs list him under "Raised".
- In words, Ellen is his aunt, who raised him. Someone not related by blood or
  marriage is described by the kind of care you wrote, or only as someone who
  raised them, and never as a parent.

To choose between the two, ask where the person belongs in the line of descent:

- If your family counts an adoptive parent as the parent, put them in `father`
  or `mother`, and tell of the birth parents in the story.
- If you want the birth parents in the tree and the people who raised the child
  beside them, use `raised_by`.

## Places

`places` lists places that belong to a person's life, each by its id in
[places.yaml](places-and-tags.md). Ellen's could say:

```yaml
places:
  - port-ellis
  - id: st-michaels-thornbury
    note: Married Thomas here in 1891.
```

An entry is a place id alone, or `id:` with a `note:` on why the place belongs
to the life. A note is one line of at most 200 characters, shown just as
written, with no formatting and no links. List each place once. To give the
person's own `place` a note, list it too.

Listed places join the person's [path](ground.md#paths) after the places their
story links to. [Stories and
evidence](stories.md#linking-places) says when to
link a place in the story and when to list it.

## Brothers and sisters

There is nothing to write. Kinlight finds brothers and sisters through their
shared parents and orders them by birth date. When dates cannot order them, give
each an `order` number: `order: 1` for the eldest, `order: 2` for the next.

## Fixing mistakes

Run `kinlight check my-family`, or read the terminal where `kinlight serve` is
running. Kinlight reports the file and line of a parent id with no matching
file, a person listed as their own ancestor, or a date that is not a date.
[Check your work](checking.md) lists every message.
