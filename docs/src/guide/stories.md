# Stories and evidence

This page shows how to write a person's story, link it to the people and places
in it, and record what it rests on: sources, newspaper clippings, how each
parent is known, and the records you are still looking for. It ends with what a
star's brightness is worked out.

Kinlight is built to show the difference between what is on record and what is
only remembered. Neither is worth less; a reader deserves to know which is which.

## The story

Everything below the second `---` in a person's file is their story. Write it in
paragraphs separated by blank lines.

```markdown
---
name: Arthur Marsh
sex: m
born: 1899-11
died: 1944-09
father: thomas-marsh
mother: ellen-marsh
place: thornbury-farm
line: Marsh
tags: [ww2]
---

Arthur was the only son, and [[thornbury-farm|the farm]] was always going
to be his. He learned to plough at nine and could judge a ewe by the time he
was twelve.

He joined the *Home Guard* in 1940 and the regular army in 1942, which
[[ellen-marsh|his mother]] never forgave. He is buried at
[Bayeux War Cemetery](https://www.cwgc.org/).
```

Within a paragraph you can use `*emphasis*`, `**strong**`, links to web
addresses, written `[text](https://…)`, and links to people and places, below.
Other formatting, such as headings, lists or pictures, is shown as plain text.
HTML is not allowed.

## Links to people and places

To link to someone in the family, write their id in double brackets.
`[[ellen-marsh]]` shows her name, Ellen Marsh. To show other words, put them
after a `|`: `[[ellen-marsh|his mother]]` shows "his mother". A reader who
follows the link goes to her star, across to another
[constellation](constellations.md) if she belongs to one.

A place links the same way, by its id in [places.yaml](places-and-tags.md):
`[[thornbury-farm]]` shows "Thornbury Farm", and `[[thornbury-farm|the farm]]`
shows "the farm". Following it goes down to [the land](ground.md) and flies to
that place. A place that is not on the map shows as its words alone.

The same links work in the `description` of the family, and of each
constellation, in `kinlight.yaml`.

To write two square brackets as text, put a backslash before each: `\[\[`.

### A place in a story is a place in their life

Every place a person's story links to joins their [path](ground.md#paths) on
the land. Thornbury Farm, Arthur's own `place`, is already first on his path,
so linking it adds no stop. If `places.yaml` had Bayeux, linking it would add
the place where he is buried.

So link a place from someone's story only where their own life touched it: where
they lived, worked, married, served or are buried. When Arthur's story mentions
a place his sister moved to, write its name without a link, and link it from her
story instead.

This is true of a person's story only. A link in a
[place's story](place-stories.md#what-its-links-mean) adds to no one's path.

Link a place where the story tells of it. A place that belongs to the life but
that the story has no reason to mention, such as a grave, the church where a
baptism is recorded or land named in a deed, goes in the person's
[`places` list](people.md#places-in-their-life) instead, with a short note on
why. It joins the path too, after the places the story links.

The full rules for links are in the
[source format](../spec/source-format.md#links-to-people-and-places).

## Sources

`sources` lists where the story comes from: a parish or civil register, a
passenger list, a letter, a gravestone. Each has a `title`, and may have a `url`
and a `note`:

```yaml
sources:
  - title: Baptism register, St Michael's, Thornbury, 1899
    note: Entry 212. Seen at the county record office.
  - title: Commonwealth War Graves Commission record
    url: https://www.cwgc.org/
```

## Clippings

A clipping is a short quotation from a newspaper or document, shown as it was
printed. `source` and `quote` are required; `date`, `page` and `url` are
optional.

```yaml
clippings:
  - source: Thornbury Gazette
    date: "1944-10-12"
    page: "3"
    quote: Private A. Marsh, son of Mrs E. Marsh of Thornbury Farm, has died of wounds in France.
```

Quote only as much as the story needs. A few lines are enough to show the
record; a whole article belongs in `media` as a scan, if you have the right to
share it (see [Pictures and documents](media.md)).

## Saying what is known

`evidence_note` is a sentence or two, in plain words, about which parts of the story
are on record and which are told:

```yaml
evidence_note: >
  His birth, enlistment and death are on record. The ploughing and the
  quarrel with his mother are as his sister Ivy told them in 1990.
```

The panel shows this under **How we know**, after the story, so nobody mistakes a
family memory for a document, or the other way round.

![The end of Jacobus Roosevelt's panel. How we know has a paragraph about his dates and two parents labeled family trees only; Still looking for asks for a burial record or death notice; Sources lists two links.](../images/evidence-panel.png)
*How we know, Still looking for and Sources, as written in one person's file.*

### How a parent is known

Each parent link can carry its own `evidence`, one of five words, strongest
first:

| Word | Use it when |
| --- | --- |
| `record` | An original record states it: a register, census, passenger list or gravestone. |
| `published` | A published history or obituary states it. |
| `inferred` | You have worked it out from records, and none of them says it outright. |
| `trees` | Only family trees compiled by other people state it. |
| `family` | It is told in the family, and no document has been found. |

```yaml
father:
  id: thomas-marsh
  evidence: record
  note: Named as father in the 1899 baptism register.
```

Leave `evidence` out until you have looked. The sky then says nothing about the
link either way.

## Records still to find

`wanted` lists what you are still looking for. Each has a `title` and may have a
`note`. It tells relatives where they might help, and reminds you where you
stopped.

```yaml
wanted:
  - title: Arthur's service record
    note: Should be with the Ministry of Defence; needs next-of-kin consent.
  - title: Any photograph of Arthur in uniform
```

## People whose names are lost

Sometimes you know a person existed without knowing who they were: a mother
named only as "Mrs Marsh", a child mentioned once in a letter. Give them a file
with `placeholder: true` and a `name` that says so, so the people around them
connect:

`people/thomas-marsh-mother.md`:

```markdown
---
name: Not yet named
placeholder: true
sex: f
line: Marsh
wanted:
  - title: Thomas Marsh's baptism, about 1868
    note: Would name both parents.
---

Thomas's mother. The 1871 census lists a widow at the cottage, but the
entry is too faded to read the name.
```

Then point to them from the child, as usual: `mother: thomas-marsh-mother`.

## How brightness is worked out

Each star's brightness is its *light*, from 0 (a name and little else) to 4 (a
whole life well recorded). Kinlight works it out from what you have written:

| What you have | Adds |
| --- | --- |
| Every 50 words of story | 1, up to 3 |
| Each source | 1, up to 2 |
| Each clipping | 1, up to 2 |
| Each picture or document with a file | 1, up to 2 |
| A tagline | 1 |

A total of 0 is light 0; 1 or 2 is light 1; 3 or 4 is light 2; 5 to 7 is light
3; 8 or more is light 4.

Light measures how much of a person's story has survived, never the person;
[What brightness means](../using/person.md#what-brightness-means) is how
visitors are told so. Finding something about someone makes them brighter, and
that is the point of the measure: it shows where the gaps are.

If the count misrepresents someone, for example a person with a long story
told from one source, you can set the light yourself with `light: 2`. Use it
sparingly; the computed light is what makes faint stars an honest invitation
to look further.
