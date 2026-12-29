# Security

Please report a security problem privately, not in a public issue: on GitHub,
open this repository's **Security** tab and choose [Report a
vulnerability](https://github.com/jmoo/kinlight/security/advisories/new). Only
the maintainers can see what you send.

Never include a real family's data. Make the smallest invented family that shows
the problem, and say which commit of Kinlight you used.

## What counts

- Anything that publishes more about a living person than the family's
  [living-people policy](docs/src/guide/living.md) allows.
- Text in a family's files, or in a bundle, that runs as script or is shown as
  HTML in the viewer.
- A path or a link in a family folder or a bundle that reads or writes a file
  outside it, whichever command is run on it.
- A file in a family folder that reaches a built site as anything but a picture
  Kinlight made or data it wrote.
- Another website reading a family from `kinlight serve`.
- An original picture, or the hidden information stored in one, reaching a built
  site.

If you are not sure whether something counts, report it privately anyway.

## Which versions

Fixes go into the newest commit on `master`. There are no older versions to
patch: update to the newest Kinlight and build your site again.
