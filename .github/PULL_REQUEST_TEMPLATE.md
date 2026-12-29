<!--
Never paste a living person's details or a private family's data here, in words or in a screenshot.
The title becomes the commit: a Conventional Commit such as `fix(viewer): …`. See CONTRIBUTING.md.
-->

## What changes, and why

## Checklist

- [ ] No real private family's data is in the change, its tests, its pictures or this text.
- [ ] I read the final diff, including tests and comments.
- [ ] I checked the malformed, empty, missing-file and failure paths the change touches.
- [ ] For a format change: the specification page, the schema, the generated JSON Schemas and the tests moved together.
- [ ] For a viewer change: it keeps the security rules in CONTRIBUTING.md.
- [ ] `docs/` and `README.md` describe any behavior a user can see.
- [ ] `nix fmt`, `nix develop -c mdbook build docs` and `nix flake check` pass.
