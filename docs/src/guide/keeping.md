# Keep your data

We recommend keeping your family folder in its own private git repository, with
Kinlight's version written down. Then the work is backed up, every change is recorded
with where it came from, and the sky can be rebuilt years from now.

## The idea

Your family folder is the thing worth keeping. Kinlight is only a tool that reads it. So
the folder lives in **its own private repository**, separate from Kinlight's, and names
the version of Kinlight it was written for. If Kinlight changes or is no longer
developed, your folder is still plain text you can read.

```text
marsh-family/
├── .gitignore
├── flake.nix          which Kinlight to use, and shortcuts for it
├── flake.lock         the exact Kinlight version, written by Nix
├── kinlight.yaml
├── people/
├── places.yaml
├── tags.yaml
├── media/
├── streets/           today's streets around places, from kinlight streets
└── research/          your notes, transcriptions and letters; not part of the sky
```

Kinlight ignores files and folders it does not know, so `research/`, a `README.md` or
anything else you keep there stays out of the sky.

**The exception is a file that something in the tree names.** A place's `story`, a `file`
under `media`, a `backdrop` or an old map's `file` is published wherever it lives. Do not
point one of those into `research/`.

## Setting it up

Start from a new family, or from the folder you have:

```sh
kinlight init marsh-family
cd marsh-family
git init -b main
```

Add a `.gitignore` file so that what Kinlight builds is never committed. It can always be
rebuilt from the folder.

```text
.kinlight/
_site/
result
```

### With Nix

Nix is a tool that installs exact versions of programs. Add this `flake.nix`. It fixes the
version of Kinlight the family uses and gives you short commands for common tasks.

```nix
{
  description = "The Marshes of Thornbury, a Kinlight family";

  inputs = {
    kinlight.url = "github:jmoo/kinlight";
    nixpkgs.follows = "kinlight/nixpkgs";
  };

  outputs =
    { kinlight, nixpkgs, ... }:
    let
      eachSystem =
        f:
        nixpkgs.lib.genAttrs [
          "aarch64-darwin"
          "aarch64-linux"
          "x86_64-linux"
        ] (system: f system nixpkgs.legacyPackages.${system});
    in
    {
      apps = eachSystem (
        system: pkgs:
        let
          run = name: text: {
            program = "${
              pkgs.writeShellApplication {
                inherit name text;
                runtimeInputs = [ kinlight.packages.${system}.default ];
              }
            }/bin/${name}";
            type = "app";
          };
        in
        {
          check = run "check" ''kinlight check . "$@"'';
          default = run "kinlight" ''kinlight "$@"'';
          serve = run "serve" ''kinlight serve . "$@"'';
          site = run "site" ''kinlight site . "$@"'';
        }
      );
    };
}
```

From the top of the family folder you can then run:

```sh
nix run .#check                     # check the folder
nix run .#serve -- --open           # look at it, rebuilding as you edit
nix run .#site -- --out _site       # build the website
```

The first run writes `flake.lock`, which records the exact version of Kinlight down to the
commit. Commit both files. To move to a newer version later, see [Upgrading
Kinlight](#upgrading-kinlight).

### Without Nix

Keep a copy of Kinlight's source at a fixed commit. Write that commit in the family's
`README.md`, so you and others know which one the folder was written for:

```sh
git clone https://github.com/jmoo/kinlight ~/kinlight
cd ~/kinlight && git rev-parse --short HEAD
npm install && npm run build
```

Then, from the family folder:

```sh
node ~/kinlight/packages/cli/dist/kinlight.js check .
node ~/kinlight/packages/cli/dist/kinlight.js serve . --open
```

This needs Node.js 22 or later.

### Store it safely

Create an **empty private repository** on GitHub, GitLab or another git host. Check that it
is private before you push anything. Then follow the host's instructions to push your folder
to it:

```sh
git add .
git commit -m "Start the Marsh family"
git remote add origin <the address your host gives you>
git push -u origin main
```

## The routine

1. **Edit** the files, or take in a correction a relative has sent.
2. **Check**: `kinlight check .` reports anything that does not fit.
3. **Look**: `kinlight serve . --open` shows the result as you save.
4. **Commit**, with a message that says what changed and how you know.
5. **Publish**, if the sky is shared. See [Publishing](#publishing).

### Commit each finding

Commit each finding on its own, and put its source in the message:

```text
Arthur Marsh: died September 1944, not 1945

Source: Commonwealth War Graves Commission casualty record,
seen 2026-12-02. The family had the year wrong.
```

Years later, `git log people/arthur-marsh.md` tells you what you believed about Arthur,
when, and why. That history stays in the repository. It is not published.

### Corrections from relatives

Most relatives will send a message: "Aunt Ivy was born in Port Ellis, not Thornbury." Treat
it like any other finding. Ask how they know, record that in `evidence_note` or `sources`,
and commit it with their name and the date in the message. Relatives who use git can be added
to the private repository and send changes directly.

## Pictures

Pictures go in `media/`, and the person's file points to them. When the sky is built, each
picture is resized and stripped of hidden information such as GPS positions. Originals and
their hidden information are never published, wherever they live. See [Pictures and
documents](media.md).

You can keep the full-size originals in the repository. Or keep them elsewhere, such as an
archive drive, and commit smaller working copies.

Git is made for text. Once `media/` passes a few hundred megabytes, the repository becomes
slow to copy and some hosts start to refuse it. Switch on [Git LFS](https://git-lfs.com/),
which stores large files beside the repository instead of inside its history:

```sh
git lfs install
git lfs track "media/**"
git add .gitattributes
git commit -m "Keep media in Git LFS"
```

From then on, new pictures are stored in LFS. Pictures already committed stay in the history.
Moving them needs `git lfs migrate`, which rewrites history, so read its documentation first.
Hosts limit LFS storage on free plans, so check yours.

Never commit `.kinlight/`. It holds the built sky, which is rebuilt on every run.

Kinlight also keeps resized copies of your pictures, so that it does not have to make them
again on every run. They are in your own account on this computer, outside the family folder.
[`kinlight build`](../reference/commands.md#kinlight-build) says where. You can delete them at
any time. Do so if you remove a family from a computer.

## Who sees what

| Who | What they can see |
| --- | --- |
| People you add to the private repository | Everything: the files, original pictures with their hidden information, research notes, every detail of the living, and the full history of changes. Add only people you would hand the research box to. |
| Anyone with the address of a [site on the web](share-static.md) | What the built sky contains, with the [living-people policy](living.md) applied. |
| People on the list, when the site is [behind a sign-in](share-private.md) | The same. Nobody else sees anything but the sign-in page. |
| The company that hosts the site | The same, with or without a sign-in. |

If the repository ever becomes public, everything in the first row becomes public too,
including its history. Deleting a file later does not remove it from the history.

## Publishing

You can publish by hand after each commit, or let the repository do it for you.

**A public site**: [Share it publicly](share-static.md#github-pages) has a complete GitHub
workflow, a file of steps that GitHub runs for you. The site it publishes is public, even when
the repository is private.

**A site behind a sign-in**:

1. Finish [Share it privately](share-private.md) by hand, so that the sign-in is on and
   `check-door.sh`, `_headers` and `wrangler.jsonc` are in the repository.
2. In Cloudflare's dashboard, create an [API
   token](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/) from
   the **Edit Cloudflare Workers** template, and note your account id.
3. In the repository's settings on GitHub, add them as the secrets `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID`.
4. Add `.github/workflows/publish.yml`:

```yaml
name: Publish the sky
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          lfs: true
      - uses: cachix/install-nix-action@v31
      - run: nix run .#site -- --out _site
      - run: cp _headers _site/
      - run: bash check-door.sh
      - run: nix shell nixpkgs#wrangler -c wrangler deploy
        env:
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
```

Test once that a new upload [removes the earlier
files](share-static.md#publish-again).

If the sign-in is ever off, `check-door.sh` stops the run before anything is uploaded.

A token is a password. Never put it in a file in the repository. If it leaks, delete it in
Cloudflare's dashboard and make a new one.

## Backing up

The repository is the backup. Every copy of it, on your computer and at the host, holds the
whole family and its history. For a second copy you control, clone it to an external drive and
update it now and then:

```sh
git clone --mirror <the repository address> /path/to/drive/marsh-family.git
git -C /path/to/drive/marsh-family.git remote update
```

If you use Git LFS, also run `git lfs fetch --all` in that copy, so it holds the pictures as
well as the text.

The built sky never needs backing up.

## Export to GEDCOM

`kinlight export` writes your family as a GEDCOM file, which nearly every family tree program
and website can read:

```sh
kinlight export marsh-family --out marsh.ged
```

**The file holds no more of a living person than your sky shows.** With the usual settings that
is their name, their sex and who their family are, with no dates and no story. So it is as safe
to hand on as the address of a public sky. See [Living people](living.md) for how
Kinlight decides who is living.

For a full copy for yourself, such as one to load into a program on your own computer, add
`--with-living`. **That file has everything your folder says about the living.** Each of them is
marked as private in it, but other programs may ignore the mark, so do not share or publish it.

A GEDCOM file holds less than your folder does:

- **Comes across:** names, dates, parents, ties between couples, the people who raised someone,
  places, sources, and stories as plain text.
- **Left out:** pictures and documents, taglines, tags, clippings, constellations, how each
  parent is known, and everything about a place but its name and its spot on the map. The command
  counts what it left out.

A person's place is written as a place they are associated with. It is never written as a
birthplace, because your folder does not say it was one. The years someone raised an adopted
child are written in a note, and not as the date of the adoption.

The file is in GEDCOM 5.5.1, the version most programs read. The newer 7.0 may come later. Keep
making changes in your folder, and export again when you need a new file.

## Upgrading Kinlight

1. Move to the newest Kinlight.
   - With Nix, run `nix flake update kinlight` in the family folder. This writes the new version
     in `flake.lock`.
   - Without Nix, run `git pull`, then `npm install && npm run build`, in your copy of Kinlight.
     Write the new commit in the family's `README.md`.
2. Run `kinlight check .` (with the Nix setup above, `nix run .#check`) and look at the sky.
3. Commit the change by itself, so it can be undone without touching anything else.

`kinlight: 2` at the top of `kinlight.yaml` names the version of the file format your folder is
written in. A Kinlight that reads a different version refuses the folder with a message instead of
guessing, so an upgrade can never silently misread your family. When the format changes,
`kinlight migrate` brings your folder up to date. [Upgrade a folder](upgrading.md) says what it
changes.

## Handing it on

Everything you wrote is plain Markdown and YAML, readable in any text editor on any computer, with
or without Kinlight. Pictures are ordinary image files in `media/`. The [source
format](../spec/source-format.md) is described exactly, so someone can write a new program to read
it if they need to.

Before you hand the folder on:

1. Write a short `README.md` at the top of it: what the family is, who has worked on it, and where
   the repository and any published site live.
2. Give a trusted relative access to the repository.
3. If the site is [behind a sign-in](share-private.md), write down whose account holds the list of
   people. Someone must be able to sign in to it.

A static site, one made only of files, keeps working as long as its host keeps it.
