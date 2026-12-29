# Kinlight

**A family tree drawn as a night sky.** Each person is a star, brighter the more
of their story has survived. Choose one, and a panel tells their story with the
records, clippings and pictures it rests on, and says plainly what is on record
and what is only told. Under the sky is the land, a map where each life is a
path through its places, over old maps of them if you have any, and a place can
tell its own story with its own pictures and papers.

![A short tour of the Roosevelts' sky: a star is chosen and its story opens beside the sky, a search finds Franklin D. Roosevelt, the stars fall to a map of the family's places, one place and then the path of his life are shown, today's streets are switched on, and the view rises back to the sky.](docs/src/images/tour.gif)

[Using a sky](docs/src/using/sky.md) · [Making a sky](docs/src/guide/quick-start.md) · [Example sky](https://jmoo.github.io/kinlight/) · [Specification](docs/src/spec/index.md)

- **A sky to look round.** Stars gather by family, and a faint one says little
  has survived of that life. Drag, zoom, [search](docs/src/using/find.md), and
  see how anyone is related to you.
- **Stories with their evidence.** Each person has a story in Markdown, with the
  [pictures and documents](docs/src/guide/media.md) it rests on, and a parent
  link can say whether it is on record or only told.
- **[The land](docs/src/using/land.md) under the sky.** A map of the family's
  places, with each life drawn as a path through them. A place can have its own
  story and pictures, and the land it covered.
- **[Today's streets and old maps](docs/src/using/map-layers.md).** Streets are
  saved into your folder from OpenStreetMap ahead of time, and a scanned old map
  can be laid over the ground it shows.
- **[More than one family](docs/src/guide/constellations.md)** in one sky, each
  a constellation with its own land.
- **The living are private by default.** Only their name and place in the tree
  are published, and anyone whose file does not say is treated as living. The
  family can [choose to show more or less](docs/src/guide/living.md). What a
  photograph carries inside it, such as where it was taken, is always removed.
- **Plain files you keep.** A folder of Markdown and YAML that outlives
  Kinlight, and [a check](docs/src/guide/checking.md) that reports a mistake
  instead of dropping it.
- **In and out by GEDCOM.** [`kinlight import`](docs/src/guide/other-software.md)
  starts a folder from the tree you keep in another program, and
  [`kinlight export`](docs/src/guide/keeping.md#taking-it-to-another-program)
  writes one back, without the details of the living unless you ask.
- **No server and no accounts.** The sky is a static site for
  [any web host](docs/src/guide/share-static.md), or for
  [your relatives alone](docs/src/guide/share-private.md) behind a sign-in.
- **[Links](docs/src/using/share.md) to any person or place**, and a sky that
  works [on a phone](docs/src/using/phone.md).
- **[Cards to print](docs/src/guide/print.md)**, with a code drawn in stars
  that opens the sky.
- **[Research with Claude](docs/src/guide/research-with-claude.md).** Two skills
  for finding records and writing a family up.
- **Open source**, so that any family can make a sky of its own and look at it
  together.

## Try it

Kinlight runs through [Nix](https://nixos.org/download/), on Linux and on Macs
with Apple silicon:

```sh
nix run github:jmoo/kinlight                                # the example family, the Roosevelts
nix run github:jmoo/kinlight -- init my-family              # start your own
nix run github:jmoo/kinlight -- serve my-family --open      # look at it as you edit
nix run github:jmoo/kinlight -- import tree.ged my-family   # or start from another program's GEDCOM file
```

On another computer, or without Nix, [build it from
source](docs/src/reference/building.md#without-nix) with Node.js 22 or later.

## A person

A family is a folder of plain files you keep, ideally in a private git
repository. Each person is one Markdown file:

```markdown
---
name: Ellen Marsh
born: 1872-06-03
died: 1950
mother: { id: sarah-carver, evidence: record }
---
Ellen was born a Carver, the eldest of six, at Port Ellis.
```

## Two ways to share

- **A static site.** `kinlight site` writes a folder you can put on GitHub
  Pages, any web host, or a USB stick. Anyone with the address can see it.
  [Share it on the web](docs/src/guide/share-static.md).
- **Behind a sign-in.** Kinlight has no accounts of its own. Put a sign-in in
  front of the same folder, and only the people on your list can open it.
  [Share it privately](docs/src/guide/share-private.md) walks through it with
  Cloudflare Access.

Either way, `kinlight print` makes [cards to hand round](docs/src/guide/print.md):
your family's sky on paper, with a code drawn in stars that opens it on a phone.

## In preview

Kinlight and its file formats are at 0.x, and may change before 1.0. Your folder is
safe: any change to the format comes with [a command that updates
it](docs/src/guide/upgrading.md), and no update will publish more about a living
person than you chose. [The whole promise](docs/src/spec/index.md) is at the top of
the specification.

## Documentation

- [Using a sky](docs/src/using/sky.md), for anyone who was sent a link: moving
  around, [finding people](docs/src/using/find.md),
  [the land](docs/src/using/land.md), [sharing a link](docs/src/using/share.md)
  and [the privacy of the living](docs/src/using/privacy.md).
- [Making a sky](docs/src/guide/quick-start.md): writing people, stories and evidence,
  pictures, places and [their stories](docs/src/guide/place-stories.md),
  [the map](docs/src/guide/ground.md) and
  [old maps](docs/src/guide/old-maps.md), privacy, sharing,
  [keeping your family's data](docs/src/guide/keeping.md),
  [moving to and from other programs](docs/src/guide/other-software.md),
  and [researching with Claude](docs/src/guide/research-with-claude.md).
- [Specification](docs/src/spec/index.md): the
  [source format](docs/src/spec/source-format.md), the
  [bundle format](docs/src/spec/bundle-format.md) and their
  [JSON Schemas](docs/src/spec/schemas.md).
- [Reference](docs/src/reference/commands.md): commands,
  [architecture](docs/src/reference/architecture.md) and
  [building from source](docs/src/reference/building.md).
- [CONTRIBUTING.md](CONTRIBUTING.md): the house rules, and [how to report a
  security problem](SECURITY.md).

## Packages

| Package | What it is |
| --- | --- |
| [`packages/schema`](packages/schema) | The formats as schemas, dates and light |
| [`packages/cli`](packages/cli) | The `kinlight` command |
| [`packages/viewer`](packages/viewer) | The sky, a static web app |
| [`examples/roosevelt`](examples/roosevelt) | The example family |
| [`skills/genealogy-research`](skills/genealogy-research) | A Claude skill for researching a family from records, with any tree program |
| [`skills/kinlight-family`](skills/kinlight-family) | A Claude skill for writing a family up as a Kinlight folder |

## License

Kinlight is free software under the [GNU Affero General Public License](LICENSE),
version 3 or any later version. Copyright © 2026 John Moore.

Your family's folder is yours: its people, stories and pictures are not part of
Kinlight and the license asks nothing of them. If you change Kinlight itself and
put the changed version in front of other people, on the web included, the
license asks you to share your changes with them under the same terms.
[What the license asks of you](docs/src/guide/share-static.md#what-the-license-asks-of-you)
says what that means for a site you publish.

Some things Kinlight ships are other people's work under their own terms: the
base map is from [Natural Earth](https://www.naturalearthdata.com/) (public
domain), and the example family's pictures and street data are credited in
[the example's notes](examples/roosevelt/README.md).
