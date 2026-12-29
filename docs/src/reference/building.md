# Building from source

This page shows how to build, run and test Kinlight from a checkout, with Nix or
without it, and which checks a change must pass.

## With Nix

Nix supplies every tool, so a checkout needs nothing else installed.

```sh
git clone https://github.com/jmoo/kinlight && cd kinlight
nix run                          # serve the example family and open it
nix run . -- serve ../my-family --open
nix build .#site                 # the public site: example sky and this book
nix flake check                  # what CI runs
nix fmt                          # format flake.nix
```

For work on the code, enter the development shell. It provides Node 22, npm
and mdBook.

```sh
nix develop
npm install
npm test                         # every package's tests
npm run typecheck                # TypeScript, every package
npm run schemas                  # regenerate docs/src/spec/schemas/
npm run dev -w @kinlight/viewer  # the viewer with hot reload
mdbook serve docs                # this book, with live reload
```

`nix build .#site` writes the public site to `result/`: the example family
built with `kinlight site --demo` at the root, and this book under `docs/`.

## Without Nix

This path is supported, but Nix is what CI uses and what the documentation
assumes. You need Node.js 22 or later and npm.

```sh
git clone https://github.com/jmoo/kinlight && cd kinlight
npm install
npm run build
node packages/cli/dist/kinlight.js serve --open
```

`npm test` and `npm run typecheck` work the same as in the Nix shell. To build
this book you also need [mdBook](https://rust-lang.github.io/mdBook/) 0.5.

## Generated files

`docs/src/spec/schemas/*.json` are generated from `packages/schema` by
`npm run schemas` and committed. A change to the schema package that changes
them commits the regenerated files with it.

`packages/viewer/src/ground/basemap.json`, the ground's base map, is generated
from Natural Earth 1:50m by `nix develop -c node packages/viewer/scripts/basemap.mjs`
and committed. The script downloads a pinned Natural Earth release and checks
each file's SHA-256; to move to another release, change the tag and hashes at
its top.

The development family's two old maps, in `packages/viewer/dev/public/bundle`,
are drawn by `nix develop -c node packages/viewer/scripts/oldmaps.mjs`, which
also writes their `maps` into the development data file. Both are invented.

## Checks

Before a change is done:

- `nix fmt` formats `flake.nix`. Nothing formats the TypeScript; match the code around yours.
- `npm test` and `npm run typecheck` pass in the development shell.
- `npm run schemas` leaves no change in `docs/src/spec/schemas/`.
- `nix develop -c mdbook build docs` builds this book without warnings.
- `nix flake check` passes. It is what CI runs.
