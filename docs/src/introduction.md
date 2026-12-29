# Kinlight

![A night sky over a town skyline. Bright stars carry the names of the Roosevelt family, and faint lines join them.](images/sky.png)
*The example family, the Roosevelts, as a sky.*

Kinlight draws a family tree as a night sky. Each person is a star, brighter the
more of their story has survived. Choose a star and a panel tells that person's
story, with the records, clippings and pictures it rests on, and says plainly
which parts are on record and which are only told in the family. Under the sky
is [the land](using/land.md), a map where each life is a path through its
places.

**Which part is for you?**

- **Someone sent you a link to a sky.** Read [Using a sky](using/sky.md): how to
  move around, find people, and read their stories. It needs nothing but a
  browser.
- **You want to make a sky for your family.** Start at the [Quick
  start](guide/quick-start.md). *Making a sky* is for family historians who have
  used a terminal and git a little.
- **You write software.** The [Specification](spec/index.md) defines the files
  exactly, and the Reference covers [every command](reference/commands.md) and
  [how the pieces fit](reference/architecture.md).

Kinlight is open source, so that any family can make a sky of its own and look at
it together.

> **Living people stay private by default.** For a living person,
> Kinlight publishes only their name and their place in the tree, and it treats
> anyone as living until their file says otherwise. How much to show is your
> family's choice, for everyone or for one person.
> [Living people and privacy](guide/living.md) explains the choices.

## See it in a minute

With [Nix](https://nixos.org/download/) installed, this downloads Kinlight,
builds the example family (the Roosevelts) and opens it in your browser:

```sh
nix run github:jmoo/kinlight
```

The same example is on the web at
[jmoo.github.io/kinlight](https://jmoo.github.io/kinlight/). To start your own
family, follow the [Quick start](guide/quick-start.md).

## What a family looks like

A family is a folder of plain text files that you write and keep. Each person is
one file:

```markdown
---
name: Thomas Marsh
sex: m
born: about 1868
died: 1931-02-14
place: thornbury-farm
line: Marsh
tagline: Farmed Thornbury for forty years and never once left the county.
---

Thomas took on the tenancy of Thornbury Farm in 1891…
```

Kinlight turns the folder into a *bundle*, the compiled form a browser can show,
and writes it out as a website: a folder of plain files. On an ordinary web host,
[anyone with the address can see it](guide/share-static.md). To keep it to the
family, [put a sign-in in front of it](guide/share-private.md) that lets in only
the people on your list.
