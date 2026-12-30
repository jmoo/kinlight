# Upgrade a folder

When Kinlight's file format changes, you bring your family folder up to date.
You need to do this when Kinlight says:

```text
this folder is written in an older format. Run `kinlight migrate my-family` to bring it up to date.
```

Kinlight never reads an old folder with a new meaning. It stops and tells you.

## Steps

1. Commit your work, or copy the folder, so that you can compare afterward and
   go back.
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
   told which and why. See [When it refuses](#when-it-refuses).
4. Settle the questions printed at the end. The next section explains them.
5. Run `kinlight check my-family`, look at the sky with `kinlight serve my-family
   --open`, and commit.

## Questions it asks

The command changes how things are written. It never decides a fact for you.
Where the old file did not say, it leaves the matter open and lists it:

- **People nobody has said are living or not.** They used to be shown in full.
  Now they are held back as if living until you say. For someone who has died,
  write `living: false` in their file, or a `died` date, even a vague one such as
  `before 1950`. If every living person in your folder is already marked, you can
  write `unmarked: not-living` under `living` in `kinlight.yaml` instead. See
  [When you have not said](living.md#unmarked-people).
- **Ties marked `former`.** They are now marriages with `ended: unknown`. If you
  know how one ended, write `divorce`, `annulment`, `separation` or `death`. If it
  was never a marriage, correct the `kind`.
- **Couples shown as married only because they have a child.** They are now shown
  only as the parents of their child. If they were married, add a
  [`partners`](people.md#partners) entry to either file.
- **Parents marked `published`.** That word used to cover two things. Keep it
  where a printed history or an obituary states the link. Change it to `inferred`
  where you worked the link out from records.
- **People in a constellation's `start` who no longer belong to it.** A marriage
  that has ended is left out for someone who is living, or not marked. So it no
  longer joins them to the constellation. The folder will not build until you
  settle this:
  1. Say who is living.
  2. If `kinlight check` still names someone, do one of these:
     - Take them out of the `start`. That says nothing about them.
     - Write [`constellation:`](constellations.md#who-belongs-where) in their
       file. **That is published.** It seats them there for every visitor, and can
       give away the marriage that is left out.
- **People who had `consent: false`.** It never had any effect, and it is removed.
  If one of them wants to be held back, write `publish: name-only` in their file.
  It holds whatever the rest of the family is shown as. See [One person's own
  choice](living.md#one-persons-choice).
- **Anything it could not convert**, such as a day that never existed or an id
  that is now too long. Each is named with its file, and its line if it has one.
  `kinlight check` finds whatever else the new format does not allow.

Apart from people in a `start`, the sky works before you have answered. Until
then it says less, rather than something wrong.

## When it refuses

Before it writes anything, the command compares every file as it would be with
the old one. If a value, a story or a comment would be lost, it stops and changes
nothing. It names each file and what to do about it. Correct those files and run
it again. It refuses:

- a file that is not valid YAML (the format of Kinlight's settings), or a
  person's file with no front matter (the settings at the top);
- a file that is not saved as UTF-8 text, because its accented letters would be
  lost. Open it in a text editor and save it as UTF-8;
- a file or folder it is not allowed to read or change;
- a symbolic link (a file that points to another) that leads out of the family
  folder, or to nothing;
- a file it would have to change that is a symbolic link, or is in a `people`
  folder that is one. Put the real file or folder there instead. A link that stays
  inside the family folder is fine where nothing in the file needs to change.
  `kinlight check` reads such links too;
- a person's file that is a symbolic link. `kinlight check` does not read these
  either;
- an entry written in an unusual way, such as one that uses YAML anchors (`&name`)
  and aliases (`*name`).

Do not edit the files while it runs. If you save one before the command has
replaced it, the command stops, keeps what you saved and names the file. Run it
again to finish.

If the computer stops partway, no file is left half-written. Run the command
again. It finishes the job and repeats its questions. It cannot list again a
`consent: false` it had already removed, so look for those in your copy.

While it writes, it keeps working files named `.<name>.kinlight-migrate` beside
yours. It removes any it finds.

## Format 2

These are the changes from the first format, `kinlight: 1`.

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
| a year could have three digits, such as `850` | a year has four, `"0850"`, in [quotes when it stands alone](people.md#dates) |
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

New in this format, if you want them:

- `date_style`
- a [place's story for each family](place-stories.md#shared-places)
- the place kinds `worship` and `district`
- `publish` for one person
- keys of your own that begin with `x-`

Bundles (the built form of a sky) changed too, to version 3. You do not upgrade
one. Build it again from the folder.
