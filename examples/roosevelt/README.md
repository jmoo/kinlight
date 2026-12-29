# The Roosevelts: an example family

This folder is a complete Kinlight family in the [source format](../../docs/src/spec/source-format.md).
It is the example shown on Kinlight's public landing page, and a working model for anyone
writing their own family: plain Markdown people, a `places.yaml` with an outline of land
in `areas/`, today's streets around Hyde Park in `streets/` and the stories of two houses
in `places/`, a `tags.yaml` and a `kinlight.yaml`.

It draws two branches of one Dutch colonial family as a night sky. Nicholas Roosevelt
(1658–1742) and Heyltje Jans Kunst had two sons who began the Oyster Bay line, which
produced Theodore Roosevelt, and the Hyde Park line, which produced Franklin. Eleanor
Roosevelt, Theodore's niece and Franklin's wife and fifth cousin once removed, belongs to
both. The Bullochs of Georgia, the Halls of Tivoli and the Delanos of the Hudson come in
through the mothers.

## Viewing it

```sh
kinlight serve examples/roosevelt
```

## What is in it

- 86 people in `people/`, from the immigrant Claes van Rosenvelt (arrived about 1649) to
  grandchildren of the two presidents who died in the twentieth century.
- **Every person shown has died.** Living descendants are deliberately left out, and
  where it was unclear whether someone is still alive, they were left out too. No file
  here sets `living: true`, and the one person whose dates are not known sets
  `living: false`.
- Stories vary in length with what is known, from a full page for the central dozen to a
  name and a line for the earliest generations. That variation is what drives each star's
  brightness.

## How it was sourced

This is an example compiled from public sources, not original research. Every person lists
the sources their dates and parent links rest on, each with a link that was opened while
writing it. The main ones are:

- the National Park Service (Sagamore Hill, Home of FDR, Eleanor Roosevelt NHS);
- the Franklin D. Roosevelt Presidential Library, through its biography on the NPS site;
- the Theodore Roosevelt Center at Dickinson State University;
- the Eleanor Roosevelt Papers Project at George Washington University;
- the White House Historical Association, the National Archives, the New Georgia
  Encyclopedia and the New Netherland Institute;
- Charles B. Whittelsey, *The Roosevelt Genealogy, 1649–1902* (1902), for the colonial
  generations;
- Wikipedia and Wikidata, as a cross-check and for dates the sources above do not give.

Parent links say how they are known. Most are `published`; the seventeenth- and
early-eighteenth-century links rest on compiled genealogies and are marked `trees`. Where
sources disagree on a date, the `evidence_note` says so and names them, and approximate
dates say `about`, `before` or `after`. The few `wanted` entries mark records that were looked for and
not found.

Place coordinates are approximate, to about a kilometer. Youngs Memorial Cemetery's are
from [its Wikipedia article](https://en.wikipedia.org/wiki/Youngs_Memorial_Cemetery), and
St. James churchyard's from [Wikidata](https://www.wikidata.org/wiki/Q106703795). The outline of Sagamore Hill in
`areas/sagamore-hill.geojson` is simplified from the National Park Service's boundary of
Sagamore Hill National Historic Site, in its dataset [Administrative Boundaries of National
Park System Units](https://irma.nps.gov/DataStore/Reference/Profile/2225713), a federal work
in the public domain. It is marked approximate: it shows the historic site's land today, not
a survey of the Roosevelts' estate.

Springwood and Sagamore Hill each have a short story in `places/`. Each fact in them is
also told, with its source, in the file of someone who lived there, except that the house
is now a national historic site, which rests on the National Park Service's page for it.
Each place lists its sources with a note saying which fact each one carries.

The modern streets and water around Hyde Park in `streets/hyde-park.geojson` were fetched
from [OpenStreetMap](https://www.openstreetmap.org) with `kinlight streets`. They are ©
OpenStreetMap contributors, available under the [Open Database
License](https://opendatacommons.org/licenses/odbl/).

The stories are written fresh from those sources. Quotations are kept to a few short
lines from public-domain documents. The six newspaper `clippings` come from pre-1929
papers in the Library of Congress's Chronicling America and were checked against the
scanned page text.

## Pictures

The nineteen portraits in `media/` are all given as public domain in the United States by
Wikimedia Commons, and each one's basis is visible: it was printed in a book or periodical
before 1931 (nine come from Theodore Roosevelt's 1913 autobiography and Corinne Roosevelt
Robinson's 1921 memoir of him), it carries a copyright notice dated before 1931, it is a
work of the federal government (the Bureau of Engraving and Printing's presidential
portraits), or it is an eighteenth-century painting. Other countries' rules may differ, and
the museum's photograph of one painting, Archibald Bulloch's, carries a notice that it may
be protected by international copyright laws. Each was taken from Wikimedia Commons at a
reduced size.
[`media/CREDITS.md`](media/CREDITS.md) lists, for every file, the person, the title, the
author, the date, the item page it came from and the exact rights statement given there.

Other people have link-only cards instead, pointing at a picture's page without copying
it. These are used wherever the public-domain status was less clear: Library of Congress
photographs whose rights field reads only "No known restrictions on publication", and
family snapshots that a catalog labels as government works.

## Corrections

Genealogy is never finished. If you find a wrong date, a misattributed parent, a broken
link or a better source, please open an issue or a pull request. Corrections that cite a
source are especially welcome.
