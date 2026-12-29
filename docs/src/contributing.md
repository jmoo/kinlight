# Contributing

[CONTRIBUTING.md](https://github.com/jmoo/kinlight/blob/master/CONTRIBUTING.md) is
the authority on the packages, security rules, style, tests, documentation and
tooling. Issues and pull requests are on
[GitHub](https://github.com/jmoo/kinlight/issues).

Two rules bear repeating. This is a public repository: never add a real family's
private data, photographs, living people's details or secrets.
Fixtures are fictional or long-dead public figures with sources. And the
[specification](spec/index.md) is normative: a change to a format changes its
spec page, `packages/schema`, the generated JSON Schemas and the tests together.

## This book

This book is an [mdBook](https://rust-lang.github.io/mdBook/) under `docs/`.
`nix develop -c mdbook serve docs` previews it with live reload, and
`nix develop -c mdbook build docs` builds it. `nix build .#site` builds it into
the public site. *Using a sky* is for relatives who were sent a link, and never
mentions files or a terminal. *Making a sky* is for family historians and never
assumes programming knowledge. Engineering detail belongs in Reference.
