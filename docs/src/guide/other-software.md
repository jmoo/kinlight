# Coming from other software

This page explains how to bring a tree you have kept in another family tree
program or website into Kinlight. Nearly all of them can export a GEDCOM file, a
file whose name ends in `.ged`, and `kinlight import` starts a family folder from
one. It happens once: from then on you keep the family in Kinlight's own files.
The [design notes](../reference/design.md#why-its-own-format-and-not-gedcom) say
why Kinlight has a format of its own.

To go the other way, see [Taking it to another
program](keeping.md#taking-it-to-another-program).

## Import a file

1. Export your tree as GEDCOM from the program you use. Any of versions 5.5,
   5.5.1 and 7.0 will do. If it asks for a character set, choose **UTF-8**.
2. Name the file and a new folder:

   ```sh
   kinlight import marsh.ged marsh-family --title "The Marsh Family"
   ```

3. Read what it prints, then open `research/import-report.md` in the new folder.

The folder must be new or empty. Import never adds to a family you already have.
Your GEDCOM file is not changed, and a copy of it is kept in `research/`, so
nothing in it is lost. Kinlight ignores that folder when it draws the sky.

If the file cannot be used, the command says why and writes nothing. The usual
reason is an old character set called ANSEL: export the tree again as UTF-8.

## Is importing everyone worth it?

Not always. A Kinlight sky is made for telling stories, and most trees in other
software carry many people with a name, two dates and no story. A sky of thirty
people with stories is better than three hundred names.

You can import the whole tree and remove those you have nothing to say about, or
export only one branch from the other program. You can also start with `kinlight
init`, move people by hand, and use the tables below as a guide. Moving people
one at a time is a chance to decide who belongs in the sky and to note how each
link is known.

## What comes across

GEDCOM writes each person as an `INDI` record and each couple, with their
children, as a `FAM` record. This table shows where each piece goes.

| GEDCOM | Kinlight |
| --- | --- |
| `INDI` | One file in `people/`, with an id made from the name, such as `ellen-marsh`, or `ellen-marsh-2` for a second person of that name. No number in the name goes into the id, since it could be a year of birth. |
| `NAME` | `name`, with the surname also in `line`. Other `NAME` lines, such as a married name, go in `aka`. Someone with no name is written `Not yet named` and marked as a `placeholder`. |
| `SEX` | `sex`, as `f`, `m` or `x`. Left out for `U` (unknown). |
| `BIRT`, `DEAT` | `born` and `died`. See the date table below. A death that your file says happened, with no date to write, is `living: false`. See [when a death or a marriage is taken as said](#when-the-file-says-that-something-happened). |
| `PLAC` | A place in [places.yaml](places-and-tags.md). Its spot on the map comes with it only from an event of someone the file says has died, or of a couple who both have. One that says only `Unknown`, `Private` or the like is not made a place. A birthplace becomes the person's `place`. It and the places of other events go in `places`, with a note such as `Residence, about 1910` or `Occupation: Blacksmith, 1900`. The place of a marriage or divorce goes in the `places` of both partners, but only when the file says that [both have died](#what-does-not-come-across). |
| `FAMC` | The family the person was a child in. Its `HUSB` becomes `father` and its `WIFE` becomes `mother`. |
| `FAMC` with `PEDI adopted`, `ADOP` | `raised_by` with `kind: adoptive`, and the date of the adoption as `from` when the file says that those who adopted have died. If the file says that only one of a couple adopted a child of their family, the other is the parent. If your family counts them as the parents, move them to `father` and `mother`; see [People who raised someone](people.md#people-who-raised-someone). |
| `FAMC` with `PEDI foster` | `raised_by` with `kind: foster`. GEDCOM uses the same word for guardians. |
| `FAMC` with `STAT disproven` | Nothing, whatever else the file says of the same family. A link that is `challenged` is written, and the report names it. |
| `_FREL`, `_MREL` under a `CHIL` | What the child was to the father and to the mother, as some programs write it. `Step`, `Adopted`, `Foster` and `Guardian` put that parent in `raised_by`, with that `kind`. A word import does not know is in the report, and the parent is written. |
| `ASSO` with a word such as guardian or stepfather | `raised_by` with that kind of care, unless they are already the person's `father` or `mother`. |
| `MARR` | An entry in `partners` with `kind: married`, and the date as `from`. A second `MARR` with no divorce between, such as a church wedding after a civil one, goes in the entry's `note`. |
| `ENGA` | An entry with `kind: engaged`, and the date as `from`. If the couple then married, the date of the marriage is its `to`. When either has no date, the engagement goes in the `note` of the marriage instead. |
| `DIV`, `ANUL` | `ended: divorce` or `ended: annulment` on the couple's tie, whatever kind it was, and the date as `to`. The line is enough, even with nothing under it. Other lines [end a tie in the same way](#how-a-marriage-ended). A later `MARR` is a second marriage, with an entry of its own, only when it has a date and certainly began after every ending the file gives the couple. Otherwise it is not written as a second marriage, and the report says so. When the first marriage has no date on which it began, the two cannot both be written, since each of a couple's entries needs a `from` of its own: the later one is written, and the first and how it ended are in the report. For a couple with anything that the file marks as private, the first is kept instead. |
| Several `FAM` records of one couple | One story. Their events are put in order and read together, and an event told of twice is written once. A tie is written as standing only when it certainly began after every ending in any of the records. When two ties cannot both be written, one that stands by that rule and has a date is kept before one that ended and has none, and otherwise the one that ended is kept. The report has the other. |
| `NO MARR` | Nothing about the couple, since it says only that they did not marry. |
| `SOUR` | An entry in `sources`, with the source's title. The page goes in its `note`. The title is shown wherever someone who has died cites the source, so change one that names a living person. Sources of a couple go to both partners, but only when the file says that both have died. Sources of a link to someone else, under `ASSO`, `FAMS`, `FAMC` or `CHIL`, go to nobody. |
| `RESN confidential`, `RESN privacy` | On a person: `publish: name-only`, so that no more than the person's name, sex and family links is shown, living or not. See [Living people and privacy](living.md). On a family: no tie between the two, and nothing else of it but who the children's parents are. On one event: nothing of the event, and no tie that would seem to stand without it. On a second name: that name is not written. The report lists each. |
| `NOTE` on a person | Their story, as plain text. |

### When the file says that something happened

Many files hold a death or a divorce with nothing said of it, or with a word such
as `Living` or `Private` where a date should be. Where a file leaves a thing in
doubt, import takes the reading that shows less.

- **A death** happened when the file says `Y`, or gives a date that is certainly
  past. A day, month or year, exact or `ABT`, is past once it has begun. A span such
  as `BET 2020 AND 2070` or `BEF 2060` is past only when all of it is. `AFT 1990`
  says only that someone was alive then, so a date with no end counts only when it
  is more than 110 years ago. A date certainly before the person was born, such as
  the `1 JAN 1900` that some programs write for one they do not know, does not
  count. Nothing else counts: not
  words where the date should be, nor a place, a cause or an age. And there was no
  death at all when any line for it says `N`, or has a word such as `Living` or
  `still alive` for its date. Everyone left in doubt is in the report, with the
  lines as your file has them, for you to mark.
- **A marriage or an engagement** happened when the file says `Y`, or gives a
  place, an age or a date for it. A date in words counts if it has a year in it, such as
  `1953?`. A date still to come does not count. Nor does `Unknown`, `Private`,
  `n/a`, `-` or the like. It did not happen when any of these says that it did
  not, such as `not married`, whatever the others say.
- **A divorce, or another end of a tie**, happened whenever the file has a line
  for it, unless that line says `N` or `not divorced`. The report lists each that
  the file has nothing more to say of.

### How a marriage ended

Programs write the end of a marriage in many ways. Import knows `DIV`, `DIVF` (a
divorce filing) and `ANUL`, the tags `_DIV`, `_SEPR`, `_SEPARATED` and `_MEND`,
and an `EVEN` or `FACT` whose `TYPE` has a word for a divorce, an annulment, a
separation or a dissolution, in English and a few other languages.

It does not know every word. An end written any other way, such as `Split up`,
does not end the tie, and **a sky then shows the two as together**. The report
lists under the couple each `EVEN`, `FACT` and program's own tag (one that begins
with `_`) that import did not understand, and a `MARR` whose `TYPE` has a word
such as `Divorced`, so read that part of it. If one of them ended the marriage,
add `ended` to the couple's entry in `partners`. An end that is only in a note, or
under a tag of some other kind, is not listed.

When a file gives a tie more than one end with nothing begun between, such as a
separation and then a divorce, it is written with one: a divorce or an annulment
before a separation, that before an end of no kind, and a death last. The rest are in the entry's
`note`.

A sky shows a tie that a death ended as it shows one that stands: the two were
together to the end. So a tie is written as ended by a death only when it certainly
began after every divorce, annulment, separation or other parting that the file
gives the couple. Otherwise it is written as ended by that parting, with the death
in its `note`, and the report says so. When that parting is one the file marks as
private, the tie is not written at all.

### Dates

| GEDCOM | Kinlight |
| --- | --- |
| `3 JUN 1872` | `1872-06-03` |
| `JUN 1872` | `1872-06` |
| `1872` | `1872` |
| `ABT 1868`, `CAL 1868`, `EST 1868` | `about 1868` |
| `BEF 1880` | `before 1880` |
| `AFT 1912` | `after 1912` |
| `BET 1865 AND 1870`, `FROM 1865 TO 1870` | `1865..1870` |

A date that Kinlight cannot write is left out, and the report gives it as your
file had it, whatever event it was on. These are dates in another calendar, dates with two years such as
`11 FEB 1731/32`, dates in words, dates before the year 1, and spans with only
one end. Write the nearest date you can stand behind.

## What does not come across

- **Pictures and documents.** The report lists them for each person. Copy the
  ones you want into `media/` and [add them](media.md) yourself.
- **Couples the file does not say were a couple.** GEDCOM puts any two people who
  had a child together in one record. Kinlight does not take that for a marriage,
  so if the file has no marriage, engagement or divorce for them, no tie is
  written and the report names them.
- **Facts that are also about someone who may be living.** Kinlight shows the
  whole file of someone who has died, and a marriage or an adoption is about more
  than one person. So the places and sources of a couple, and the date, place and
  sources of an adoption, are left out unless the file says that everyone they are
  about has died, and marks none of them as private. The report has them.
- **What does not fit.** A person has at most one father and one mother by birth,
  and nobody can be their own ancestor. A link that would break this is left out,
  and the report says which and why.
- **A death or a marriage the file does not vouch for.** See [when the file says
  that something happened](#when-the-file-says-that-something-happened).
- **The events of a family with only one partner named.** The report lists them.
- **Notes too long to be a story.** When someone's notes come to more than 100,000
  characters, none of them is written, and the report says whose they are.
- **Everything else**: other events that have no place, notes on families and
  events, religious ordinances, and anything your program added for itself. The
  report counts them by their GEDCOM tags.

## What to do next

1. **Check the living.** The report lists everyone with no death in the file, or none
   that it proves. Until you say otherwise, Kinlight takes each of them to be
   living, unless they were born more than 110 years ago, and shows only their
   name, sex and family links. Add `living: true` for those who are living, and `died` or
   `living: false` for those who are not. Read the stories of the dead too:
   Kinlight does not hold back a living person who is named in one. See [Living
   people and privacy](living.md).
2. **Say which couples were married, and which parted.** Go through the couples
   the report names, and add what you know to [`partners`](people.md#partners) in
   either file.
3. **Run `kinlight check`**, then look at the family with
   `kinlight serve . --open`.
4. **Add stories.** Import brings names, dates and links. It cannot write the
   stories or judge the evidence, and it grades no link, because the file does
   not say how each is known. See [Stories and evidence](stories.md).
5. **[Keep the folder safe](keeping.md)**, in a private repository of its own.
