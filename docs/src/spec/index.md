# About the specification

> **The formats are in preview (0.x).** They may change before 1.0. We promise:
>
> - **Your folder is safe.** Any change to the source format comes with a command
>   that updates your folder, and release notes that say what it changed. Kinlight
>   never reads an old folder with a new meaning: it stops and tells you.
> - **Privacy only tightens.** No update will publish more about a living person
>   than you chose, unless you change a setting.
> - **Bundles are disposable.** Rebuild them from the folder. A bundle and a viewer
>   from the same release always work together; other pairs may refuse, with a
>   message.
> - **Tools:** pin a release. Keys beginning `x-` are yours and will never be taken.

These pages define Kinlight's formats exactly, so that a family folder and a
bundle can be read or written by any program, not only by Kinlight's own.

| Page | Defines | For |
| --- | --- | --- |
| [Source format](source-format.md) | The family folder: `kinlight.yaml` and its constellations, person files, places and tags, and what a compiler must check. | Anyone writing a family by hand who wants every rule in one place, and anyone writing an importer, editor or compiler. |
| [Bundle format](bundle-format.md) | The compiled family a viewer loads: the manifest, the data file and pictures. | Anyone writing a compiler or a viewer. |
| [JSON Schemas](schemas.md) | Every structure above, machine-readable. | Anyone validating files from another language. |

These pages are normative: where they and the code disagree, the code has a
bug. *Must*, *should* and *may* carry their [RFC
2119](https://www.rfc-editor.org/rfc/rfc2119) meanings. The JSON Schemas are
generated from the same definitions Kinlight itself validates with, so they
cannot drift from the code.

## Versions

Each format carries its own version: `kinlight: 2` in `kinlight.yaml`, and
`"version": 3` in a bundle's `manifest.json`.

- A version changes only when a program written for the old one would misread
  the new. A reader refuses a version it does not know, with a message that
  says so, rather than guessing.
- Additions that an old reader can safely ignore keep the version. A bundle
  reader must ignore keys it does not know, and must go on when it meets a word
  it does not know ([Compatibility](bundle-format.md#compatibility)).
- The source format is stricter: an unknown key in a family folder is an error,
  because it is almost always a typing mistake. A new optional source key is
  therefore an addition that older compilers reject.
- [`kinlight migrate`](../reference/commands.md#kinlight-migrate) brings a folder
  in an older source format up to the current one, and [Upgrade a
  folder](../guide/upgrading.md) lists what each version changed. The old
  version's pages stay available in the repository's history.

How these pages, the schemas and the code change together is set out in
[CONTRIBUTING.md](https://github.com/jmoo/kinlight/blob/master/CONTRIBUTING.md).
