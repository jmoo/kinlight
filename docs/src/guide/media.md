# Pictures and documents

This page shows how to attach photographs, scans and other documents to a
person, what Kinlight does to those files before anyone sees them, and how to
credit them.

## Adding a picture

Put the file in your family's `media/` folder, then list it under `media` in the
person's file:

```yaml
media:
  - file: media/arthur-1942.jpg
    kind: photo
    title: Arthur in uniform, 1942
    date: "1942"
    caption: Taken in Salisbury the week he enlisted.
    credit: Marsh family
```

| Key | What it holds |
| --- | --- |
| `title` | Required. A short name for the picture. |
| `file` | Where the file is, starting from the family folder. It must be inside the folder, and be a JPEG, PNG, WebP, GIF, AVIF or TIFF picture. Save a page of a PDF as a picture first. |
| `kind` | `photo`, `document`, `grave`, `object`, `book`, `map` or `other`. |
| `date` | When it was made, as text. Put a bare year in quotes, `"1942"`, so it is read as text. |
| `caption` | A sentence or two about what it shows. |
| `credit` | Who made it or holds it. |
| `url` | A web address where the original can be seen. |

You can organize `media/` however you like, with folders per person or per
branch; only the `file` path has to match.

A card does not need a file. To point to a record you cannot or should not copy,
such as a picture on an archive's website, leave out `file` and give a `url`:

```yaml
media:
  - kind: document
    title: Arthur's grave, Bayeux War Cemetery
    url: https://www.cwgc.org/
```

## What happens to your files

When Kinlight builds the sky, it makes new copies of each picture for sharing
and leaves your files untouched:

- Each picture is resized so its longest side is at most 2400 pixels, and a
  small preview is made beside it.
- Everything hidden inside the file is removed: the camera, the date it was
  taken, and the GPS position. Phone photographs taken at home carry the home's
  location, and this is how that stays out.
- Each copy is renamed after its contents, so its original file name is not
  published.
- A picture attached only to a living person whose details are not published is
  left out entirely; see [Living people and privacy](living.md).

Your originals stay where they are, in full size and with everything they
carried. They are never published.

## Credits and copyright

This section is general guidance, not legal advice.

Being in your family's possession does not mean a picture is yours to publish.
Copyright usually belongs to whoever made the picture, such as a studio
photographer or a newspaper, and how long it lasts depends on the country, on
when the work was made or published, and on who made it. Many very old
photographs are now free to use, and many newspaper pages from the last
hundred years are not.

Some habits that help:

- Write a `credit` for every picture, even if it is only "Marsh family".
- For something from an archive or library, use its own credit line and give
  its `url`. Many say on the item's page how it may be reused.
- If you are not sure you may share a newspaper page, transcribe the part you
  need as a [clipping](stories.md#clippings) and link to where it can be read.
- Think about who will see the sky. A site [behind a
  sign-in](share-private.md) reaches your family; a [public
  site](share-static.md) reaches anyone with its address.

If you need a firm answer about a particular picture, ask the archive that holds
it or someone qualified in the law of your country.

## Pictures of places

A place can have a historic picture as its backdrop. That is set in
`places.yaml`; see [Places and tags](places-and-tags.md). A place can also list
pictures and documents of its own, written as above; see
[A place's story](place-stories.md#pictures-documents-and-sources).

![The Pictures and papers section of Franklin D. Roosevelt's panel: an engraved portrait with its title, caption, date and credit, and below it a card with a dashed edge for a photograph from 1895, with an Open link.](../images/pictures-and-papers.png)
*A picture kept in the family's folder, and a card for one that is only linked to.*

The backdrop heads the place's panel and the story of anyone whose `place` it
is. A place with no backdrop is headed by the first `photo` among its own
pictures, so put the one that best shows the place first. A map, a document or
a gravestone is never used there.
