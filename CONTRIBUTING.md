# Contributing

This repository contains Kinlight, which draws a family tree as a night sky:

- `packages/schema` defines the source and bundle formats as Zod schemas, and
  holds date parsing and the light computation. It is the single source of truth
  for the formats.
- `packages/cli` is the `kinlight` command and the reference compiler.
- `packages/viewer` is the viewer, a Svelte 5 and Vite app that loads a bundle
  at runtime. Its pure logic (kinship, layout, search) lives in `src/core`; the
  sky is drawn with Canvas 2D behind a small renderer interface.
- `examples/roosevelt` is the example family.
- `docs/` is the book: *Using a sky*, *Making a sky*, the Specification
  and the Reference.

This file is also `AGENTS.md` and `CLAUDE.md`. It applies to human and AI
contributors alike.

## This is a public repository

Never add a real family's private data, photographs, the details of living
people, secrets, hosting account ids or API tokens, or private notes. This
includes test fixtures, screenshots, examples in documentation, issue
text and commit messages.

Fixtures are either fictional or long-dead public figures, with sources. The
Roosevelts are the example family because their lives are thoroughly and
publicly documented; every fact in `examples/roosevelt` cites a public source,
and every picture is in the public domain or credited under a license that
permits it. A fictional fixture uses invented names that do not belong to a
private person you know of.

If a fact is needed to understand public code, state the fact in the public
repository. Do not point at a private note or a private family.

## The specification is normative

`docs/src/spec/` defines the source format and the bundle format. Where the code
and the specification disagree, one of them has a bug, and the specification wins
until it is changed on purpose.

`packages/schema` is the only definition of the formats in code. Other packages
import it; none redefines a field, an enumeration or a rule. A format change
touches four things in one pull request:

1. the specification page,
2. the schema in `packages/schema`,
3. the generated JSON Schemas in `docs/src/spec/schemas/`, from `npm run schemas`,
4. the tests that specify the new behavior.

A change that would make a reader written for the current version misread a
file is breaking. It bumps the format version (`kinlight: 2` in the source,
`version` in the manifest) and teaches `kinlight migrate` to bring an older folder
across, and the compiler and viewer refuse versions they do
not know rather than guessing. Additions that old readers can ignore keep the
version, and the viewer must open a bundle that holds a word or a key it does not
know.

## Security

A bundle is untrusted input to the viewer.

The viewer:

- never renders bundle text as HTML. No `{@html}`, no `innerHTML`, no
  `insertAdjacentHTML`, and no Markdown library that emits HTML. Stories are
  parsed into emphasis, strong and links, and rendered as nodes;
- never fetches a URL found in a bundle. It fetches only bundle paths resolved
  against the manifest's location, and refuses any path with `..` or a leading
  `/`. A `url` is opened only by a person clicking it, with
  `rel="noopener noreferrer"`;
- keeps its Content Security Policy strict: no inline script, no `eval`, no
  third-party origins. A change that needs a looser policy needs a different
  design.

The compiler strips all embedded metadata from every published picture, applies
the living settings before any other step reads a living person's fields,
and never copies an original file into a bundle.

## Interface text

Kinlight shows people's families to them. Words in the interface, the example
family and the documentation follow these rules:

- Never review a person. No ranking, scoring or judgment of anyone's life;
  `light` describes the surviving record and is never presented as a rating.
- Living people are handled by the family's `living` settings, never by
  special-case text and never by a rule of ours: the defaults publish least, and a
  family may choose looser ones. Someone whose file does not settle whether they
  are living is treated as `unmarked` says, as living unless the family chose
  otherwise, and `presumed_dead_after` is the only thing read from a birth date.
  Nothing ever tells a reader that someone is alive or dead because of either.
- Say what is known and how. Distinguish what is on record from what is told,
  without implying that either is worth less.
- Plain, warm language. Short sentences, no marketing words, no exclamation
  marks, no emoji.

## What good code looks like here

Correctness starts at the boundary. Validate a file or a bundle where it
enters, with the schemas in `packages/schema`, and work with typed values after
that. Do not re-check what a type already guarantees, and do not trust what it
does not.

Prefer code whose shape states the rule directly:

- one schema or table over repeated conditionals;
- exhaustive `switch` statements over enumerations, checked by the compiler;
- one name for each concept, the same in every package and in the
  specification;
- pure functions for kinship, layout, search, dates and light, kept apart from
  I/O and rendering;
- an error over a silent fallback, truncation or partial success.

Keep cyclomatic complexity low. Every branch is another state that must be
understood and tested. Split a function when its parts have distinct contracts,
not to reduce its line count. Prefer early returns for invalid states and keep
the successful path visible. Delete duplication before inventing an
abstraction, and delete flexibility no caller uses.

Consistency is a feature. Follow the vocabulary, error behavior and ordering
already used by the package you are changing. Output that people compare, such
as bundles and check results, must be deterministic: never dependent on object
key order, file system listing order or the time of day, except the manifest's
`generated` field. The one rule that depends on the day of the build is which
people are [treated as living](docs/src/spec/source-format.md#living-people).

Avoid speculative machinery. A dependency, abstraction, cache or option must
solve a current problem. Prefer the platform and existing dependencies. The
viewer ships to every relative's phone; every kilobyte is theirs.

## Language

Write American English everywhere a person reads: comments, documentation,
interface text, messages, test names and identifiers. Quote third-party text as
its authors wrote it, including the people in a family's records.

## Comments are liabilities

A comment consumes attention, can become false, and can stop the reader from
checking the code. Code must carry as much of its own explanation as its types,
names and structure can bear. A comment earns its place only when removing it
would hide a contract, invariant, encoding or hazard.

The default is no comment. The usual exception is one or two lines. A long
comment inside implementation code is a request to simplify the code first.

Good comments state:

- a contract a caller relies on: what a value is, its range and units;
- an invariant the type system cannot express;
- a non-obvious encoding: `// Partner ties are stored once, with a < b.`
- a correct-looking operation that is unsafe in a particular state, prefixed
  with `Hazard:`.

Delete comments that:

- restate the next line or narrate the function;
- describe a previous implementation, a bug that was fixed, or work recently done;
- justify the design by comparing it with discarded designs;
- announce a section that names and structure already make clear;
- repeat a test name or translate an assertion into prose;
- contain counts, measurements or dates that will silently age;
- use emphasis, metaphor or conversational filler in place of a fact.

Git records history, and `docs/src/reference/design.md` records why Kinlight is
shaped as it is. Neither belongs inline as a story about the current code.

Use `/** … */` for a contract a caller can rely on without reading the body.
On a schema field it is for people reading the code: the generated JSON Schemas
leave it out, so what a family or a tool must know goes in the specification. Use `//` for a surprise encountered while reading the body. Do not
turn an internal essay into API documentation to preserve it.

Review comments as code. Ask whether each one is current, actionable, more
precise than the implementation, and worth the context it occupies. Delete it
when the answer is no.

## Tests specify behavior

Apply the toilet test: a failure read in isolation should say what user-visible
behavior, invariant or external contract broke. If the only diagnosis is
"output changed", followed by inspecting a large diff and updating it, the test
is a change detector rather than a specification.

Do not add snapshots of rendered components, whole bundles, generated JSON or
other broad serializations of the present implementation. Such tests resist
harmless refactors, approve accidental changes wholesale, and rarely identify a
bug.

Prefer:

- compact input and output examples for an externally meaningful behavior;
- one test per rule in [What a compiler must
  check](docs/src/spec/source-format.md#what-a-compiler-must-check), with the
  smallest folder that breaks it;
- boundary and malformed-input tests for every parser: dates, ids, paths and
  front matter;
- properties: `parseDate(formatDate(d))` returns `d`; a bundle validates
  against its schema; no field outside someone's level appears for them,
  anywhere in the bundle;
- tests that the viewer renders hostile story text (`<script>`, `<img
  onerror>`, `javascript:` links) as inert text.

Exact values are appropriate when the value is the contract: a date's parsed
form, the light of a given set of counts. Do not compute an expected value with
the same code being tested.

Test names state behavior. Assertions report the relevant value. Helpers
clarify setup but must not hide the claim.

## Documentation

`docs/` is the book and `README.md` is the shop window. A pull request that
changes what a user sees, or adds a feature, updates both in the same change.
Review the pages that describe the touched behavior even when nothing seems to
need editing; stale text is a bug.

- **The audience split is strict.** *Using a sky* (`docs/src/using/`) is for a
  relative who was sent a link. It describes only what is on their screen and
  never mentions files, commands or how a sky is made. *Making a sky*
  (`docs/src/guide/`) is for a family historian who has used a terminal and git
  a little, and links to *Using a sky* for what visitors see. Neither part
  assumes programming knowledge or mentions implementation details such as Zod,
  Svelte or storage keys. Specification pages define formats for implementers.
  Reference pages are for developers and may say anything.
- Each page opens with a sentence or two saying what the reader will be able to
  do after it.
- Describe the current state. Readers do not need a feature's history or the
  designs that were rejected.
- State each fact once, where it belongs, and link to it from elsewhere.
- Every YAML and Markdown example must be valid against the schemas. Examples
  use the Roosevelts or the invented Marsh family of *Making a sky*, never a real
  private person.
- Be concise and plain. Short sentences. No marketing words, no "simply",
  "just" or "easy", no exclamation marks, no emoji. If a page can lose a
  paragraph without losing a fact a reader needs, lose it.
- Do not document behavior that does not exist yet.

## Tooling and checks

This is a Nix-native project. Do not assume a tool is installed globally;
`nix develop` provides Node 22, npm and mdBook. Without Nix, follow
[Building from source](docs/src/reference/building.md#without-nix).

Before a change is done:

- `nix fmt` formats `flake.nix`. Nothing formats the TypeScript; match the code around
  yours.
- `nix develop -c npm test` runs every package's tests.
- `nix develop -c npm run typecheck` typechecks every package.
- `nix develop -c npm run schemas` leaves `docs/src/spec/schemas/` unchanged,
  or its changes are committed with the schema change.
- `nix develop -c mdbook build docs` builds the book with no warnings.
- `nix flake check` passes. It is what CI runs.

Nix style is two spaces and alphabetized attribute-set keys. Use a dotted path
for one child (`a.b.c = v`) and braces for two or more children, decided per
attribute-set literal.

## Change discipline

Keep a change as small as correctness permits. Separate behavior changes from
mechanical cleanup when that makes either easier to review.

Before declaring a change done:

1. Read the final diff, including tests and comments.
2. Check the malformed, empty, missing-file and failure paths relevant to the
   change.
3. For a format change, check that the spec page, schema, JSON Schemas and tests
   all moved together.
4. For a viewer change, re-read the [security](#security) rules against the
   diff.
5. Run the narrowest useful tests while working, then the full checks above.
6. Remove dead code, redundant tests, stale comments and temporary diagnostics.
7. Update `docs/` and `README.md` for any behavior a user can see.

Refactors preserve behavior; the test suite is the proof. Make small logical
commits on a branch, not on `master`.

## RFCs

An RFC records a decision that is hard to reverse, crosses packages, or has real
alternatives worth keeping: a change to a format, to what is published about the
living, or to how a sky is shared. Anything else is an issue or a pull request.
When in doubt, it is not an RFC.

RFCs live in `rfc/`, one Markdown file each, named `NNNN-short-title.md`. The
number is the number of the pull request that proposes the RFC, padded to four
digits. Copy [`rfc/0000-template.md`](rfc/0000-template.md), open the pull
request, then name the file and fill in its header. A number never changes and is
never reused. The template's sections follow the Rust project's RFC template.

The pull request is the discussion, and the maintainer decides. A merged RFC is
accepted. A closed one was rejected or withdrawn, and its pull request keeps the
record; the closing comment says which. Pull requests that propose an RFC carry
the `rfc` label.

A merged RFC records a decision. The code, the [specification](docs/src/spec/index.md)
and `docs/` describe the current state. A merged RFC is not edited, with one
exception: the pull request that supersedes it adds `Superseded by RFC-NNNN`
under its title. The tracking issue in an RFC's header says how far it is
implemented.

An RFC carries its own evidence, and like everything else here it holds no real
private family's data: its examples are fictional or from the Roosevelt family.

Issues and pull requests that implement an RFC cite it in their titles, such as
`feat(cli): rfc-0042 …`. Code and comments do not cite RFC numbers.

## Issues

Report a security problem privately, as [SECURITY.md](SECURITY.md) describes, not
in a public issue.

Title an issue as a pull request is titled, so its scope names the package.
Never paste a real family's data or a bundle into an issue; make the smallest
fictional example that shows the problem.

Every issue has a Type: Bug, Feature, or Task. Every open issue carries exactly
one state label, which the maintainer gives it when it is first read:

- `ready`: the next step is clear and waits on no decision. That step may be a
  diagnosis.
- `needs-design`: a decision, scoping, or an RFC comes first.
- `blocked`: it waits on something outside the repository, such as a browser or
  a web host.

`small` marks work that fits one pull request in one package, and `large` work
that takes several pull requests or an RFC. An issue with neither is in between.

An issue that waits on another issue is its sub-issue, or is marked as blocked by
it. A milestone, where there is one, names the release an issue belongs to.

Pull requests carry none of these labels. The title states the type and the
package, and the only label a pull request takes is `rfc`.

## Pull requests

Pull requests are squash-merged to `master`, so history stays linear and the
title becomes the commit that lands. Every title is a Conventional Commit:

```text
<type>(<optional scope>): description
```

- Allowed types are `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`,
  `build`, `ci`, `chore`, `revert`.
- The scope is usually a package name: `schema`, `cli`, `viewer`, `example`,
  `docs`. Leave it out when a change crosses packages.
- `!` before the colon, or a `BREAKING CHANGE:` footer, marks a breaking change.
  A format version bump is always one.
- In a `feat`, `fix` or `perf` title, describe what a user notices, not how the
  code changed.

Only the title is checked. The commits on a branch are squashed away, so write
them for the reviewer: small, logical, and saying what each one does.

### Checks on a pull request

Two checks run on every pull request, from a fork included, and both pass before
it merges:

- `commits` tests the title against the rule above. It runs again whenever the
  title is edited.
- `check` runs `nix flake check`: every package's typecheck and tests, the book
  built with no warnings, and the whole site built.

Neither runs `nix fmt` or `npm run schemas` for you; do both before you push, as
[Tooling and checks](#tooling-and-checks) says. Nothing is published from a pull
request. A push to `master` runs `check` again, then builds the site and deploys
it to GitHub Pages.
