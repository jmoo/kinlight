import { lstat, readdir } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { stringify } from 'yaml';
import { buildTime, checkFamily, formatDiagnostic } from '../compile/index.js';
import { inside, refuseLinks } from '../compile/paths.js';
import { replaceDirectory, writeFiles } from '../compile/write.js';
import { FOLDER_MOST, importGedcom, tooLarge, type Imported } from '../gedcom/import.js';
import { GedcomError, parseGedcom, readGedcomBytes, type Gedcom } from '../gedcom/read.js';
import { countLines, writeReport } from '../gedcom/report.js';
import { oneLineOf } from '../gedcom/text.js';
import { CommandError, UsageError, parse, warnLeftovers, type Io } from './common.js';

export const IMPORT_HELP = `Usage: kinlight import <file.ged> <dir> [--title <text>]

Start a family folder from a GEDCOM file, the format other family tree programs
export. Reads GEDCOM 5.5, 5.5.1 and 7.0. The folder must be new or empty.
A copy of the file is kept in research/, beside import-report.md, which lists
everything that could not be brought across.

Options:
  --title <text>    the family's title (default: the file's name)

Examples:
  kinlight import marsh.ged marsh-family
  kinlight import marsh.ged marsh-family --title "The Marsh Family"`;

const REPORT = 'research/import-report.md';

/** Throws unless `dir` is missing or an empty folder that nobody is standing in. */
async function requireEmpty(io: Io, dir: string): Promise<void> {
  await refuseLinks(dir, dir);
  const found = await lstat(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null;
    throw new CommandError(`${dir} cannot be used (${error.message}). Choose another folder.`);
  });
  if (dir === io.cwd || inside(dir, io.cwd)) throw new CommandError('name a new folder for the family, not the one you are in, for example: kinlight import marsh.ged marsh-family');
  if (!found) return;
  if (!found.isDirectory()) throw new CommandError(`${dir} is a file. Name a new folder.`);
  if ((await readdir(dir)).length > 0) throw new CommandError(`${dir} already has files in it. Import starts a new family, so name a new folder.`);
}

/** The name the copy of the file is kept under: the file's own, but for characters that not every system allows in one. */
function copyName(file: string): string {
  const name = basename(file, extname(file))
    .replace(/[^\p{L}\p{M}\p{N} ._-]+/gu, '-')
    .replace(/^[ .-]+|[ .-]+$/g, '');
  const short = [...name].slice(0, 60).join('').replace(/[ .]+$/, '');
  return `${short === '' || /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(short) ? `family-${short}`.replace(/-$/, '') : short}.ged`;
}

const yaml = (value: unknown): string => stringify(value, { lineWidth: 0 });

/** Every file of the new folder but the copy of the GEDCOM file. Throws `GedcomError` when they are too large together. */
function familyFiles(imported: Imported, title: string, name: string, gedcom: Gedcom): { path: string; bytes: Buffer }[] {
  const { people, places, start, counts, report } = imported;
  const files: { path: string; bytes: Buffer }[] = [];
  let size = 0;
  const add = (path: string, text: string) => {
    const bytes = Buffer.from(text);
    size += bytes.length;
    if (size > FOLDER_MOST) throw tooLarge();
    files.push({ path, bytes });
  };
  add('kinlight.yaml', yaml({ kinlight: 2, title, living: { show: 'name-only' }, start: [start] }));
  add('.gitignore', '.kinlight/\n');
  for (const { id, data, story } of people) add(`people/${id}.md`, `---\n${yaml(data)}---\n${story === '' ? '' : `\n${story}\n`}`);
  if (places.size > 0) add('places.yaml', yaml(places));
  add(REPORT, writeReport(name, gedcom, counts, report));
  return files;
}

/** Throws when the family just written has an error in it, which only a mistake in import could put there. */
async function requireClean(dir: string, now: Date): Promise<void> {
  const { diagnostics } = await checkFamily(dir, now).catch((error: unknown) => {
    // The checker follows parents by recursion, so a line of descent of many thousands of people is more than it can hold.
    if (error instanceof RangeError) throw new CommandError('the family in this file is too large, or its longest line of descent too long, for Kinlight to check. Nothing was written.');
    throw error;
  });
  const errors = diagnostics.filter(({ severity }) => severity === 'error');
  if (errors.length === 0) return;
  throw new CommandError(`the family it made has mistakes in it, which is a bug in kinlight import and not in your file. Nothing was written.\n${errors.slice(0, 5).map(formatDiagnostic).join('\n')}`);
}

export async function importFamily(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(args, { title: { type: 'string' } }, 2);
  if (values.help) {
    io.out(IMPORT_HELP);
    return 0;
  }
  const [from, to] = positionals;
  if (!from || !to) throw new UsageError('say which GEDCOM file to read and which folder to create, for example: kinlight import marsh.ged marsh-family');
  const file = resolve(io.cwd, from);
  const dir = resolve(io.cwd, to);
  const title = oneLineOf(values.title ?? basename(file, extname(file)));
  if (title === '' && values.title !== undefined) throw new UsageError('the title is empty');
  await requireEmpty(io, dir);
  const now = buildTime(io.env);

  const { gedcom, bytes, imported, files } = await readGedcomBytes(file)
    .then((bytes) => {
      const gedcom = parseGedcom(bytes);
      const imported = importGedcom(gedcom, now);
      return { gedcom, bytes, imported, files: imported ? familyFiles(imported, title || 'A family', oneLineOf(basename(file)), gedcom) : [] };
    })
    .catch((error: Error) => {
      if (error instanceof GedcomError) throw new CommandError(error.message);
      if ('code' in error) throw new CommandError(`${file} cannot be read (${error.message}).`);
      throw error;
    });
  if (!imported) throw new CommandError('there are no people in this file. Nothing was written.');

  const { counts, report } = imported;
  const leftovers = await replaceDirectory(
    dir,
    async (working) => {
      await writeFiles(working, [...files, { path: `research/${copyName(file)}`, bytes }]);
      await requireClean(working, now);
      await requireEmpty(io, dir);
    },
    async () => false,
  );
  warnLeftovers(io, leftovers);

  io.out(`Created a family in ${dir}.`);
  for (const line of countLines(counts, report)) io.out(line);
  if (gedcom.skippedCount > 0) io.out(`Lines of the file that could not be read: ${gedcom.skippedCount}.`);
  io.out(`What was left behind, and why: ${join(dir, ...REPORT.split('/'))}`);
  io.out(`Next, read that report, mark the living, then run \`kinlight check\` and \`kinlight serve .\` in ${basename(dir) || dirname(dir)}.`);
  return 0;
}
