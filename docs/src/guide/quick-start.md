# Quick start

Look around the example sky, then make a folder for your own family and see it
in your browser.

## What you need

You need [Nix](https://nixos.org/download/), the supported way to run Kinlight.
It fetches the exact programs Kinlight needs without installing them across your
system. Install it once, following the instructions on its site.

The commands below use a part of Nix called *flakes*. If Nix says they are an
experimental feature, add this line to `~/.config/nix/nix.conf` and open a new
terminal:

```text
experimental-features = nix-command flakes
```

| Your computer | What to do |
| --- | --- |
| Linux, or a Mac with Apple silicon | Use Nix as above. |
| Windows | Install Nix inside the [Windows Subsystem for Linux](https://learn.microsoft.com/windows/wsl/) and run the commands there. |
| An older Mac with an Intel processor, or any computer if you would rather not use Nix | [Build Kinlight from source](../reference/building.md#without-nix) with Node.js. |

## See the example

```sh
nix run github:jmoo/kinlight
```

The first run takes a few minutes to fetch and build Kinlight. Later runs start
at once. Your browser opens on the example family, the Roosevelts: the branches
of Theodore and Franklin, two presidents who were fifth cousins.

Choose any star to read that person's story. [The sky](../using/sky.md) shows what else you can do, and is the page to send
relatives who ask. Press Ctrl+C in the terminal when you are done.

## Your own family

Open a shell (a terminal session) that has the `kinlight` command in it:

```sh
nix shell github:jmoo/kinlight
```

In that shell, go to where you want your family's folder and create it:

```sh
kinlight init my-family
```

This makes a folder called `my-family` with the files every family needs and
three placeholder people as examples. Now look at it:

```sh
kinlight serve my-family --open
```

Your browser opens on a small sky of three stars.

![A night sky over a town skyline with three stars joined in a triangle by faint lines, titled The Example Family.](../images/first-sky.png)
*The sky that `kinlight init` makes: two parents and their daughter.*

Leave the command running. Open `my-family/people/` in any text editor, change a
name and save. The sky rebuilds and the page reloads by itself. If Kinlight does
not understand something you wrote, the terminal names the file and the line.

To run a command without `nix shell`, put `nix run github:jmoo/kinlight --` in
front of it. For example:
`nix run github:jmoo/kinlight -- serve my-family --open`.

## The family folder

```text
my-family/
├── kinlight.yaml     the family's title and settings
├── people/           one file per person
├── places.yaml       places people are associated with
├── tags.yaml         labels for grouping people
└── media/            pictures and documents
```

Before you put real names in the folder, read [Keep your data](keeping.md). It explains how to keep the folder private, backed up and in
git.

Next: [Your first people](people.md), on writing person files and connecting
people to their parents and partners.
