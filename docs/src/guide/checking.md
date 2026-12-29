# Check your work

This page explains how Kinlight reports problems in your family folder, and how
to fix each one.

## Running the check

```sh
kinlight check my-family
```

Each problem is printed on its own line, starting with the file and the line
number it was found at:

```text
people/arthur-marsh.md:6: …
```

Open the file at that line, fix it, and run the check again. `kinlight serve`,
`kinlight build` and `kinlight site` run the same check every time they build.

There are two kinds of problem:

- An **error** means Kinlight cannot build the sky as written. Nothing is built
  or published until it is fixed.
- A **warning** means the sky can be built, but something looks wrong. Read
  each one; some are mistakes, and some are what you meant.

When the check finds an error it ends with a failure, which is what stops the
automatic publishing described in [Keep your family's data](keeping.md).

## Errors

Each message names the file and, where it can, the line. The table lists the
problems by kind; the wording on screen is fuller.

| Problem | How to fix it |
| --- | --- |
| `kinlight.yaml` is missing | The folder is not a family. Check you named the right folder, or run `kinlight init` to start one. |
| A file is a link to something outside the family folder | Kinlight reads nothing outside the folder. Replace the link with a copy of the file or folder it leads to. |
| The folder is written in an older format | Run `kinlight migrate` on it. See [Upgrade a folder](upgrading.md). |
| The format version is not one this Kinlight knows | `kinlight:` must be `2`. If the folder was written for a newer Kinlight, [upgrade](keeping.md#upgrading-kinlight). |
| A file is nested too deeply to read | Lists or keys are written inside one another hundreds of times over, which is nearly always a slip, or a file made by a program. Take some of them out. |
| A key is not known | A misspelled key, such as `brn:` for `born:`, or a key in the wrong place. If it is a note of your own, begin it with `x-`. Check the spelling against [Your first people](people.md) or the [source format](../spec/source-format.md). |
| A required key is missing | Every person needs `name`, every place `name`, every tag `label`, every source and media entry `title`, every clipping `source` and `quote`. |
| A date is not a date | Write `1886`, `1886-04` or `1886-04-27`, with `about`, `before` or `after` in front if needed, or a range such as `1865..1870`. Leave one space after the word and none around the date. A year has four digits; one before 1000 starts with a zero and, alone, goes in quotes, as in `"0850"`. The day must be one that existed, and a range must not end before it starts. See [Dates you are not sure of](people.md#dates-you-are-not-sure-of). |
| An id is not valid | Ids are lowercase letters and digits joined by single hyphens, at most 64 characters, and do not begin with `x-`. Rename the file, or fix the reference, so it reads like `ellen-marsh`. |
| A link is not a web address | A `url`, or the address of a link in a story, must start with `http://` or `https://`. |
| No browser can open an address | A `url`, or the address of a link in a story, has a mistake in it, such as a space or a `\` in the site's name, or a number after the site's name that is too large. A `url` also cannot hold `<`, `>` or `"`. Copy the address again from the browser. |
| A value is not one of the allowed words | For example `sex: female` instead of `sex: f`, or `evidence: census` instead of `evidence: record`. |
| An id names nobody | A `father`, `mother`, partner, `raised_by` entry, `anchor`, `home`, `start` entry, `place`, `places` entry, `within` or `constellation` uses an id with no matching person file or place. Fix the spelling, or create the missing file or place. Renaming a file changes its id, so every reference to it must change too. |
| A link in a story leads nowhere | A `[[…]]` link, in a person's or a place's story or a `description`, names an id that is neither a person nor a place. Fix the spelling, or add the person or place. |
| A person and a place have the same id | An id names one thing. Rename the person's file or the place, and correct everything that refers to it. |
| A link is written wrongly | Empty brackets, an id with capitals or spaces, a `\|` with nothing after it, or a link inside another link. Correct it, or write `\[\[` to show two brackets as text. |
| A place is within itself | A `within` names the place itself, or a chain of `within` entries leads back to where it started. The message lists the chain; one of its entries is wrong. |
| A person is their own ancestor | Somewhere a chain of parents loops back on itself. Follow the `father` and `mother` links from the named person until you find the wrong one. |
| Marked living, with a `died` date | One of the two is wrong. Remove it. |
| A person is their own parent, partner or carer | A file names its own id as a parent, a partner or in `raised_by`. |
| One person is both father and mother | `father` and `mother` name the same person. Keep the one that is right. |
| Two people each raised the other | Each lists the other in `raised_by`. Keep the entry on the one who was raised. |
| `to` is earlier than `from` | A tie or a time of care ends before it begins. One date is wrong, or the two are swapped. For a tie that both people list, the two dates may be in different files; the message names both. |
| The same person is listed twice in `raised_by` | Keep one entry for them. If the care changed, say so in its `note` or in the story. |
| The same place is listed twice in `places` | Keep one entry for it, with one note. |
| The same person is listed twice in `start` | Keep one entry. Stories are offered in the order listed. |
| A `places` entry is written wrongly | Each entry is a place id, such as `- port-ellis`, or `id:` with a place id and an optional `note:`. See [Places in their life](people.md#places-in-their-life). |
| A place's note is empty, too long or more than one line | A `note` in `places` is a single line of at most 200 characters. Shorten it and tell the rest in the story, or remove an empty `note:`. |
| Two partner entries disagree | Both people list the tie, with a different `kind`, ending or years. Make them match, or keep the entry on one person only. |
| A tie could be either of two | One person's file lists several ties with the same partner, and the partner's entry could still be more than one of them, going by its dates and what else it says. Give that entry the `from` of the one it means. |
| The same partner is listed twice | If the couple were together more than once, give each entry its own `from`. If not, keep one. |
| `constellations` lists only one | A sky with [constellations](constellations.md) needs at least two. With one family, remove `constellations` and put its settings back at the top level. |
| `anchor`, `home` or `start` beside `constellations` | With constellations, these settings belong inside each one. Move them; see [Moving from one tree to two](constellations.md#moving-from-one-tree-to-two). |
| Two constellations share an anchor | Each constellation needs its own anchor. Choose another person for one of them. |
| A constellation's `start` names someone from another | Everyone in a constellation's `start` must belong to it. Take the person out of it, or move them to the right `start`. You can seat them there with `constellation:` in their file instead, but that is published, and can give away a marriage that is [left out](constellations.md#who-belongs-where). |
| Someone is in the `start` of two constellations | Everyone belongs to one constellation. Take them out of one of the two. |
| Two constellations have the same `id` | Give each its own. |
| `lat` without `lon`, or the other way round | A spot on the map needs both. Add the missing one, or remove the other. |
| `lat` or `lon` is out of range | `lat` runs from -90 to 90 and `lon` from -180 to 180. The two may be swapped. |
| A place's `constellations` names one that does not exist | Use the `id` of a constellation in `kinlight.yaml`. See [When two families share a place](place-stories.md#when-two-families-share-a-place). |
| A picture, area or story file is missing | A `file`, `backdrop`, `area` or a place's `story` names a file that is not there. Check the path and its capital letters, and that the file is inside the family folder. |
| A picture could not be read | What the file holds is not a JPEG, PNG, WebP, GIF, AVIF or TIFF picture, whatever its name says. Photographs straight from an iPhone are often HEIC. Open it in a picture editor and save it again as a JPEG or PNG. |
| A place's story file is the wrong kind | A place's `story` must name a Markdown file ending in `.md`, outside the `people/` folder, with no `---` keys at the top. Put the place's `media` and `sources` in `places.yaml`. See [A place's story](place-stories.md). |
| A place's story links to itself | Write the place's own name as plain text. |
| An area file cannot be read | The file named by `area` is not valid JSON, holds something other than shapes, such as a single point or a line, or has a setting written wrongly, such as `"approximate": "true"` in quotation marks. Save the outline from the map tool again as GeoJSON, drawn as a polygon, or correct the setting. See [The land of a place](ground.md#the-land-of-a-place). |
| A streets file is missing | A place's `streets` names a file that is not there. Run [`kinlight streets`](ground.md#todays-streets) to fetch it, or remove `streets` from the place. If the file is there, check the path and its capital letters, and that it is inside the family folder. |
| A streets file cannot be read | The file named by `streets` is not valid JSON, or does not hold street lines with a `kind` and a `credit`. If `kinlight streets` wrote it, delete it and run `kinlight streets` to fetch it again. If it is a file of another kind, give the streets a file of their own. |
| A place with streets is not on the map | A place has `streets` but neither `lat` and `lon` nor an `area`, so there is no telling where its streets are. Add them, or remove `streets`. |
| An old map's scan is missing or cannot be read | The `file` of a map names a file that is not there, is outside the family folder, or is not a JPEG, PNG, WebP or TIFF picture. Check the path, or save the scan again in one of those. |
| An old map has fewer than three points | A map needs at least three `points` to be laid on the ground, and four or more to be checked. See [Choosing points](old-maps.md#choosing-points). |
| A point is outside its map | A point's `x` or `y` is beyond the edges of the scan. Read it again from the scan, counting from its top left corner as your picture editor shows it. |
| An old map's points lie on one line | The points are all along one line, on the scan or on the ground, so they cannot tell how the map lies on either side of it. Choose points spread over the map. |
| An old map would be turned over | The points would lay the map down as a mirror image. Usually a point has `x` and `y`, or `lat` and `lon`, the wrong way round, or every longitude has lost its minus sign. |
| A place with old maps is not on the map | A place has `maps` but neither `lat` and `lon` nor an `area`. Add them, or move the maps to a place that is on the map. |
| Raw HTML in a story | Stories cannot contain HTML tags such as `<b>` or `<img>`. Use `*emphasis*` and `**strong**`, or remove the tag. |

## Warnings

| Problem | What to do |
| --- | --- |
| Two links go to the same address | Two entries in the family's `links` have one `url`. Usually one was copied and not changed. Correct it, or keep one of the two. |
| A tag has no entry in `tags.yaml` | Add it to [tags.yaml](places-and-tags.md#tags) with a `label`. Until then it is shown by its id. |
| Raised by their own father or mother | A `raised_by` entry names someone already in the person's `father` or `mother`. Remove it; a parent who raised their child needs no entry. If the parent slot is wrong, fix that instead. |
| No constellation's anchor can reach a person | Nothing joins them to any anchor, so they are seated in the first constellation. Connect them, or give them `constellation:` to seat them where they belong. |
| Someone is joined only through a tie that is not published | Their one link to the constellations is a marriage that is over, which the [living settings](living.md) leave out. They are seated in the first constellation, because seating them by the marriage would give it away. Leave them there, or write `constellation:` in their file. Everyone can see where they are seated. |
| An id gives a year that is not published | The file name of someone not shown in full contains the year they were born or died, and [ids are public](people.md#a-person). Rename the file, with a number such as `-2` if two people share a name, and correct every file that names it. Links already sent to that person will no longer open at them. |
| Died before they were born | One of the dates is wrong, or the two are swapped. |
| A parent born after their child | Usually a wrong date, or the wrong person named as parent. |
| A tie ends in the year one of the two died | It has a `to` and no `ended`, so it is shown as over before the death. If it lasted until then, add `ended: death`. If they had parted, say how, or write `ended: unknown`. |
| An engagement has no end, and the two married and parted | With the marriage over, the engagement is the one tie between them still standing, so they are shown as engaged. If it ended when they married, give it a `to`. |
| The order of partners does not agree | Two or more people list their `partners` in orders that cannot all be shown, or that the dates of the ties do not allow. Correct the order in one of the files named. If one of the ties has no `from`, giving it one can settle the order too. |
| A person is not connected to anyone | They have no parents, children, partners or carers in the tree, and raised nobody, so they float alone in the sky. Connect them, or leave them if that is the truth of the record. |
| Marked living, but born more than 110 years ago | The number is the family's `presumed_dead_after`, if you have set it. Check whether they have died, and add `died`. If the date is unknown, use one such as `after 1990`. |
| People are held back as if living | Nothing in their files says whether they are living, so only what the [living settings](living.md) allow is published. For anyone who has died, add `living: false`, or a `died` date, even a vague one such as `before 1950`. For anyone alive, add `living: true`. |
| An old map's points disagree | Once the map is fitted, a point lands farther from its own `lat` and `lon` than a hundredth of the map's longer side, and by more than 10 meters. Check the point named; see [What the check tells you](old-maps.md#what-the-check-tells-you). |
| An old map is stretched | The points make the map more than twice as long one way as the other. A point is probably misread. |
| An old map is far from its place | The map lies more than 50 km from its place, usually because a longitude has lost its minus sign. |
| A place's story names someone not shown in full | A place's story is published whatever the [living settings](living.md), so what it says about the person it links to or names in full is shown to everyone. Take them out of the story, or add `publish: full` to their file if they have agreed. See [The living in a place's story](place-stories.md#the-living-in-a-places-story). |
| A place has `constellations` in a sky with none | There is one family, so nobody is shown what is under it. Move it to the place itself. |
| A file is not read | A `.yaml` file beside `kinlight.yaml`, or something in `people/` that is not a `.md` file, is probably misnamed or in the wrong folder. Rename it, or move it. |

After the problems, the check names the places and tags [left out of the
sky](places-and-tags.md#places-nobody-uses-yet) because nothing shown leads to
them. Then it gives one line for each old map, saying how far
its points miss on average and at most. A map with three points cannot be
checked, and the line says so.

## For automation

`kinlight check my-family --json` prints the same findings as JSON, for scripts
and editors. See the [command reference](../reference/commands.md#kinlight-check).
