import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { refuseLinks } from '../compile/paths.js';
import { REPO_URL } from '../version.js';
import { CommandError, UsageError, parse, type Io } from './common.js';

export const INIT_HELP = `Usage: kinlight init <dir> [--force]

Start a new family folder with three example people to replace.

Options:
  --force    write into a folder that already has files in it

Examples:
  kinlight init my-family
  kinlight init . --force`;

const FILES: Record<string, string> = {
  'kinlight.yaml': `# This file makes the folder a Kinlight family.
kinlight: 2
title: The Example Family
subtitle: replace this with a line about your family
description: |
  A few sentences shown when the family is first opened. You can use *emphasis*,
  **strong** and [links](https://example.org/).

# How much of a living person is published: name-only, tree, tagline or full.
living:
  show: name-only
home: millbrook
start: [june-example]
`,
  'people/mira-example.md': `---
name: Mira Example
sex: f
born: 1894-03-12
died: 1968
place: millbrook
line: Example
tagline: A placeholder person. Rename this file and replace everything in it.
partners:
  - { id: tomas-example, kind: married, from: 1919 }
---

Everything below the front matter is the story, in Markdown. Write what is known,
and say how it is known.
`,
  'people/tomas-example.md': `---
name: Tomas Example
sex: m
born: about 1891
died: 1959-11
place: millbrook
line: Example
tagline: Another placeholder, to show how two parents are written.
---

Partners are written on either person. Mira's file says that these two married.
`,
  'people/june-example.md': `---
name: June Example
sex: f
born: 1921-06
died: 2001
father: tomas-example
mother: mira-example
place: millbrook
line: Example
tags: [teacher]
tagline: The placeholder child of the two placeholders.
sources:
  - title: Where this story comes from
    url: https://example.org/
---

A person's file name is their id: \`june-example.md\` is \`june-example\`, and that is
how others refer to her as \`father\` or \`mother\`.
`,
  'places.yaml': `millbrook:
  name: Millbrook
  region: Example Valley
  kind: town
  # To put it on the map, remove the two # marks and use the town's own numbers,
  # which most online maps show when you click on it.
  # lat: 50.705
  # lon: -2.52
`,
  'tags.yaml': `teacher: { label: Teachers, group: Lives }
`,
  'media/.gitkeep': '',
  '.gitignore': `.kinlight/
`,
  'README.md': `# The Example Family

A family tree for [Kinlight](${REPO_URL}), written as plain text.

- \`kinlight.yaml\`: the family's title and settings.
- \`people/\`: one Markdown file per person.
- \`places.yaml\` and \`tags.yaml\`: places and tags people refer to.
- \`media/\`: pictures and documents.

Check the folder with \`kinlight check\`, and see it as a sky with \`kinlight serve .\`.
`,
};

export async function init(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(args, { force: { type: 'boolean' } });
  if (values.help) {
    io.out(INIT_HELP);
    return 0;
  }
  if (!positionals[0]) throw new UsageError('say which folder to create, for example: kinlight init my-family');
  const dir = resolve(io.cwd, positionals[0]);
  const existing = await readdir(dir).catch(() => [] as string[]);
  if (existing.length > 0 && !values.force) {
    throw new CommandError(`${dir} already has files in it. Choose a new folder, or add --force to write the example files into it anyway.`);
  }
  const files = Object.entries(FILES).map(([path, content]) => ({ target: join(dir, ...path.split('/')), content }));
  for (const { target } of files) await refuseLinks(dir, target);
  for (const { target, content } of files) {
    await mkdir(join(target, '..'), { recursive: true });
    await writeFile(target, content);
  }
  io.out(`Created a family in ${dir}.`);
  io.out('Replace the three example people, then run `kinlight check` and `kinlight serve .` there.');
  return 0;
}
