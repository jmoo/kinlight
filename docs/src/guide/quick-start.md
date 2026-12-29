# Quick start

By the end of this page you will have looked around the example sky, made a
folder for your own family, and seen it drawn in your browser.

## What you need

Kinlight runs through [Nix](https://nixos.org/download/), a tool that fetches
the exact programs Kinlight needs without installing them across your system. It
is the supported way to run Kinlight, and the commands in this guide use it.
Install Nix once, following the instructions on its site for your computer. The
commands below use Nix's *flakes*; if your Nix reports that they are an
experimental feature, add this line to `~/.config/nix/nix.conf` and open a new
terminal:

```text
experimental-features = nix-command flakes
```

This works on Linux and on Macs with Apple silicon. On Windows, install Nix
inside the [Windows Subsystem for
Linux](https://learn.microsoft.com/windows/wsl/) and run the commands there. On
an older Mac with an Intel processor, or if you would rather not use Nix, [build
Kinlight from source](../reference/building.md#without-nix) with Node.js.

## Look at the example

```sh
nix run github:jmoo/kinlight
```

The first run takes a few minutes while Nix fetches and builds Kinlight; later
runs start at once. Your browser opens on the Roosevelts, the example family:
Theodore's branch and Franklin's, two presidents who were fifth cousins.

Choose any star to read that person's story. [Look around the
sky](../using/sky.md) shows the rest of what you can do there, and it is the page
to send relatives who ask. Press Ctrl+C in the terminal when you are done.

## Make your own family

To keep the commands short, open a shell that has the `kinlight` command in it:

```sh
nix shell github:jmoo/kinlight
```

Then, in that shell, choose where your family's folder will live and create it:

```sh
kinlight init my-family
```

This makes a folder called `my-family` with the files every family needs and
three placeholder people to show the shape of a person file. Now look at it:

```sh
kinlight serve my-family --open
```

Your browser opens on a small sky of three stars.

![A night sky over a town skyline with three stars joined in a triangle by faint lines, titled The Example Family.](../images/first-sky.png)
*The sky that `kinlight init` makes: two parents and their daughter.*

Leave the command running.
Open `my-family/people/` in any text editor, change a name, and save: the sky
rebuilds and the page reloads by itself. If something you wrote is not
understood, the terminal says which file and which line.

Every command also works without `nix shell`, by putting
`nix run github:jmoo/kinlight --` in front of it, for example
`nix run github:jmoo/kinlight -- serve my-family --open`.

## What is in the folder

```text
my-family/
├── kinlight.yaml     the family's title and settings
├── people/           one file per person
├── places.yaml       places people are associated with
├── tags.yaml         labels for grouping people
└── media/            pictures and documents
```

The next page, [Your first people](people.md), shows how to write a person file
and connect people to their parents and partners. Before you put real names in
the folder, read [Keep your family's data](keeping.md): it explains how to keep
this folder private, backed up and in git.
