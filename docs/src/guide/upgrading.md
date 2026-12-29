# Upgrade a folder

This page shows how to bring a family folder up to date when Kinlight's file
format changes, and lists what each change was. You need it when Kinlight says:

```text
this folder is written in an older format. Run `kinlight migrate my-family` to bring it up to date.
```

Kinlight never reads an old folder with a new meaning. It stops and tells you.

## How to do it

1. Commit your work, or make a copy of the folder, so that you can compare
   afterward and go back.
2. See what would change. This writes nothing:

   ```sh
   kinlight migrate my-family --check
   ```

3. Make the changes:

   ```sh
   kinlight migrate my-family
   ```

   Your files are edited in place. Comments, the order of keys and your stories
   stay as they are. If any file cannot be changed safely, none is, and you are
   told which and why: see [When it refuses](#when-it-refuses).
4. Read the questions printed at the end, and settle them. They are explained
   below.
5. Run `kinlight check my-family`, look at the sky with `kinlight serve my-family
   --open`, and commit.

## What it asks you

The command changes how things are written. It never decides a fact for you.
Where the old file did not say, it leaves the matter open and lists it:

- **People nobody has said are living or not.** They used to be shown in full. Now
  they are held back as if living until you say. For someone who has died, write
  `living: false` in their file, or a `died` date, even a vague one such as `before
  1950`. If every living person in your folder is already marked, you can write
  `unmarked: not-living` under `living` in `kinlight.yaml` instead. See [When you
  have not said](living.md#when-you-have-not-said).
- **Ties marked `former`.** They are now marriages with `ended: unknown`. If you
  know how one ended, write `divorce`, `annulment`, `separation` or `death`. If it
  was never a marriage, correct the `kind`.
- **Couples shown as married only because they have a child.** They are now shown
  as the parents of their child and nothing more. If they were married, add a
  [`partners`](people.md#partners) entry to either file.
- **Parents marked `published`.** That word used to cover two things. Keep it where
  a printed history or an obituary states the link. Change it to `inferred` where
  you worked it out from records.
- **People in a constellation's `start` who no longer belong to it.** A marriage
  that has ended is left out for someone living, or not marked, so it no longer
  joins them to the constellation. The folder will not build until this is
  settled. Say first who is living. If `kinlight check` still names someone, take
  them out of the `start`, which says nothing about them. Or write
  [`constellation:`](constellations.md#who-belongs-where) in their file. That is
  published: it seats them there for every visitor, and can give away the
  marriage that is left out.
- **People who had `consent: false`.** It never had any effect, and it is removed.
  If one of them wants to be held back, write `publish: name-only` in their file. It
  holds whatever the rest of the family is shown as. See [One person's own
  choice](living.md#one-persons-own-choice).
- **Anything it could not convert**, such as a day that never existed or an id
  that is now too long. Each is named with its file, and its line if it has one.
  `kinlight check` finds whatever else the new format does not allow.

Apart from those in a `start`, the sky works before you have answered. Until
then it says less, rather than something wrong.

## When it refuses

Before it writes anything, the command reads back every file as it would be and
compares it with the old one. If a value, a story or a comment would not come
through, it stops, changes nothing, and names each file and what to do about it.
Correct those files and run it again. It refuses:

- a file that is not valid YAML, or a person's file with no front matter;
- a file that is not saved as UTF-8 text, because its accented letters would be
  lost. Open it in a text editor and save it as UTF-8;
- a file or folder it is not allowed to read or change;
- a symbolic link that leads out of the family folder, or to nothing;
- a file it would have to change that is a symbolic link, or is in a `people`
  folder that is one. `kinlight check` reads a link that stays inside the family
  folder, and so does this command where nothing in the file needs to change. Put
  the real file or folder there instead of the link;
- a person's file that is a symbolic link, which `kinlight check` does not read
  either;
- an entry written in an unusual way, such as one that uses YAML anchors (`&name`)
  and aliases (`*name`).

Do not edit the files while it runs. If you save one before the command has
replaced it, the command stops, keeps what you saved and names the file. Run it
again to finish.

If the computer stops part-way, no file is left half-written. Run the command
again: it finishes the job and asks its questions again. It cannot list again a
`consent: false` it had already removed, so look for those in your copy.

While it writes, it keeps files named `.<name>.kinlight-migrate` beside yours.
They are the command's own working files, and it removes any it finds.

## Format 2

This is what changed from the first format, `kinlight: 1`.

| Before | Now |
| --- | --- |
| `kinlight: 1` | `kinlight: 2` |
| `living: name-only` | `living: { show: name-only }`, which now shows less: no other names, no grade for a parent, no kind of care, no ended marriages. For what `name-only` used to show, write `show: tree`. |
| `living: brief` | `living: { show: tagline }` |
| `living: full` | `living: { show: full }` |
| Someone not marked living was shown in full | They are held back until something says they are not living. `living: { unmarked: not-living }` keeps the old way. |
| `consent: true` | `publish: full` |
| `consent: false` | removed, because it had no effect; `publish: name-only` holds one person back |
| `~1868`, `<1880`, `">1912"` | `about 1868`, `before 1880`, `after 1912` |
| a year could have three digits, such as `850` | a year has four, `"0850"`, in [quotes when it stands alone](people.md#dates-you-are-not-sure-of) |
| no way to write a range | `1865..1870` |
| `kind: former` on a partner | the `kind` it was, and how it `ended` |
| a partner with no `kind` was married | nothing is assumed; `migrate` writes `kind: married` |
| two parents of a child were a married couple | nothing is assumed; write a `partners` entry |
| a carer with no `kind` was a guardian | nothing is assumed; `migrate` writes `kind: guardian` |
| a place with no `kind` was a town | nothing is assumed; `migrate` writes `kind: town` |
| `evidence: published`, for print and for reasoning | `published` for print, `inferred` for reasoning |
| `evidence:`, the paragraph about a person | `evidence_note:` |
| `- place: port-ellis` in a person's `places` | `- id: port-ellis` |
| `link:` on a picture or document | `url:` |
| `image:` on an old map | `file:` |
| `backdrop:` and `backdrop_credit:` | `backdrop:` with `file` and `credit` under it, or a path alone |
| `backdrop_credit:` with no `backdrop:` | `x-backdrop_credit:`, which is kept and not read |
| `constellations:` with each id as a key | a list, each with an `id` |
| a person and a place could have the same id | they cannot, and an id is at most 64 characters and does not begin with `x-` |
| a tag group named `Other` was moved to the end | it is a group like any other |

New in this format, for you to use when you like: `date_style`, a
[place's story for each family](place-stories.md#when-two-families-share-a-place),
the place kinds `worship` and `district`, `publish` for one person, and keys of
your own that begin with `x-`.

Bundles changed too, to version 3. There is nothing to upgrade in one: build it
again from the folder.
