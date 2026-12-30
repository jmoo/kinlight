# Design notes

This page records why Kinlight is shaped the way it is, for anyone changing it.
Each note is a decision the code depends on; a change that undoes one should do
so on purpose.

## Why a sky

Family trees are usually drawn as charts: boxes, lines and generations in rows.
A chart is good for checking a relationship and poor for gathering round. A sky
invites looking before reading. Stars cluster by family, faint ones prompt the
question of who they were, and choosing one tells a story. The goal is a thing a
family looks at together, not a research tool; the research tools already exist.

## No center

**Nobody is the center.** Most tree software is drawn from one person outward, which makes everyone else
"my aunt" or "my great-grandfather". A family shared among many households has
no single viewer. The sky has no center and no "you are here". `anchor` chooses
the household the layout hangs from so that the arrangement is stable, but
nothing on screen marks it. Kinship is computed between any two people, not
from a fixed root.

## No visible geometry

The layout uses parent and partner links to place stars, but does not draw them
as a diagram. Lines between every parent and child turn a sky back into a chart
and become unreadable past a few dozen people. Relationships are shown for the
person chosen, in words, rather than all at once.

## One sky

**Constellations are one sky.** Several families in one folder are arranged as constellations of one bundle, not
published as separate bundles that link to each other. Kinship, search and the
links between families then work without fetching or reconciling anything, and a
person is written once however many families claim them. The cost is access:
whoever can open a sky can open all of it, so there is no separate access per
constellation, and families who must not see each other need two folders and two
sites.

## Care

**Care is its own link.** Who raised a person is recorded in `raised_by`, not as another kind of parent.
`father` and `mother` stay the line of descent, which ancestry, kinship and the
layout depend on, and a guardian or foster parent never becomes an ancestor by
accident. A separate link lets the viewer draw it and name it for what it was,
and lets a family that does count an adoptive parent as the parent say so by
putting them in the parent slot.

## Brightness

**Brightness is the record, not the person.** `light` measures how much of a life has survived in the record: story, sources,
clippings, pictures. It is computed from counts so that it cannot become a
judgment. It is never shown as a score or rating. A faint star is an honest
statement that little is known, and an invitation to find more. Interface text
must never imply that a brighter person mattered more.

Living people under a limited policy are shown apart from the scale, so their
light reveals nothing about what is withheld.

## Evidence

**Evidence is part of the story.** Family history mixes documents with memory, and both are worth keeping. What
does harm is presenting one as the other. The source format records, per parent
link, how it is known, and lets each story say in plain words what is on record
and what is told. The viewer shows that alongside the story, not in a footnote.

## A drawn map

**The map is drawn, not fetched.** The land could have been a slippy map over a tile service. Every tile request
would tell a third party which places a family looks at, and how closely, and
the viewer's Content Security Policy allows no origin but its own. So the base
map is data the viewer ships, packed from Natural Earth, and Kinlight draws it.
The cost is detail: the coast is coarse up close. A family's own detail, the
land of a farm or a house, comes from the family as an `area`, not from the base
map.

## Paths

**A path is the places a life is known by.** A person's path on the land is their `place`, then the places their story
links to, in the order it names them, then the places listed for them. It is
not a dated itinerary. Most lives in a family history are known by a handful of
places and few dates, and a dated sequence of residences is often more than the
record supports. A link or a list entry is something an author can write
honestly from what they know; the path shows no more than that.

Linking a place in a story is how an author says a life touched it, so the same
act that writes the story draws the map. Research also turns up ties a story
has no reason to tell: a grave, a land patent, a church joined. Writing a
sentence into the story for each would bend the story to carry an index, so
they go in a list beside it, each with a short note. A note is plain text, not
the story's inline grammar: it labels one tie, sits beside a name, and needs no
links of its own.

## Why plain files

A family's research outlives software. Markdown and YAML in a folder can be
read in any editor, diffed and reviewed in git, and kept for decades without
Kinlight. Strict validation, with unknown keys as errors, makes the plain files
safe to hand-edit: a typing mistake is reported, never silently dropped.

## Why not GEDCOM

GEDCOM is the format genealogy programs exchange trees in, and reading it
directly would have been the obvious choice. Kinlight has a format of its own
because the two do different work. GEDCOM carries a research database from one
program to another. A Kinlight folder is what a family writes and keeps by hand,
and what a sky is drawn from.

GEDCOM is written by programs, for programs. A file is one long list of numbered
lines, and its people and families are joined by ids such as `@I42@` that the
exporting program makes up and that mean something only inside that file. A
change to one person cannot be reviewed as a change to one file, and an id that
may differ at the next export cannot stand in a link someone was sent last year.
Kinlight wants one readable file per person, under an id the family chose and
that stays put, because [ids are public](../guide/people.md#a-person).

The story is the main thing here and a note there. A Kinlight story is Markdown
that links to people and places, with pictures and documents beside it. GEDCOM
has a place for notes, but what survives the trip between two programs is
plain text.

Much of what a sky shows has no place in GEDCOM. It groups parents and children
into a family record whether or not the parents were ever a couple, where
Kinlight keeps a couple and two people who share a child apart. A place there is
a line of text on an event, with at most a point on the map; here a place is a
thing of its own, with a story, an area, an old map and a place it lies within.
Constellations do not exist at all. Each of these could ride along as an
extension tag, and every other program would be free to drop it. A file that
needs private tags to be read in full is GEDCOM in name only.

The two also pull opposite ways on mistakes. A GEDCOM reader is meant to pass
over what it does not know, which is right for exchange between programs. A
hand-edited file needs the opposite: Kinlight reports an unknown key as an
error, so a typing mistake is never silently dropped. Privacy is the same story.
GEDCOM can mark a record as restricted, and each program decides what that
means. Kinlight's format states the family's rule for the living, and the
compiler holds what it publishes to that rule.

The gap runs the other way too. GEDCOM holds far more than a sky needs: events
of every kind, citations down to the repository, and the working state of a
research program. Kinlight leaves that to the research tools, as [Why a
sky](#why-a-sky) says, and mirroring it would make the files as hard to write
by hand as GEDCOM is.

The cost is real. No other program opens a Kinlight folder, so a tree has to be
converted on its way in and on its way out. [`kinlight
import`](../guide/other-software.md) starts a folder from a GEDCOM file, and
[`kinlight export`](../guide/keeping.md#export-to-gedcom) writes one
from a folder. The parts that match, such as inexact dates, map one to one.
Neither carries everything, and both say what they left behind. The folder stays
the source: import runs once, into a new folder, and what export writes is a copy
to hand on. Making GEDCOM the source would undo the decision.

## Runtime loading

The viewer is one static app that fetches a bundle when it starts. It is never
rebuilt for a family. One build serves every family, a static site is the viewer
plus a folder. It also keeps family data out of the viewer's code, so the viewer can be public while
the data is not.

## No server

Most families need no server. A laptop at a gathering, or a static host, is
enough, and costs nothing to keep running. A family that wants the sky on the web
but not public needs a sign-in, and that is better left to a host that does it
for a living than kept as security code here. The viewer and the bundle are
identical either way, so a family can add a sign-in or drop it without changing a
file.

## Privacy by default

**Privacy is a default, not a setting to find.** Living people's details are withheld unless the family opts in, and photo
metadata is stripped unconditionally. The safe outcome happens when nobody
thinks about it.
