import { lstat, open } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { showsAtLeast, type SourceMedia } from '@kinlight/schema';
import { countPeople, oneLine, plural } from '../compile/diagnostics.js';
import { modelFamily, type FamilyModel } from '../compile/index.js';
import { writeAtomically } from '../compile/media.js';
import { refuseLinks } from '../compile/paths.js';
import { suggestId } from '../compile/read.js';
import { EXPORT_START, writeGedcom } from '../gedcom/export.js';
import { CommandError, familyDir, parse, printDiagnostics, type Io } from './common.js';

export const EXPORT_HELP = `Usage: kinlight export [dir] [--out <file.ged>] [--with-living] [--force]

Write a GEDCOM 5.5.1 file, which other family tree programs can read. It holds
no more of a living person than the published sky does. Not everything in a
Kinlight family has a place in GEDCOM: what was left out is counted at the end.

Options:
  --out <file.ged>  where to write it (default: the family's title, in this folder)
  --with-living     write everything known of the living too, for your own use
  --force           replace a file that kinlight export did not write

Examples:
  kinlight export
  kinlight export my-family --out marsh.ged`;

/** Whether the file at `path`, itself and not the end of a link, is one this command wrote. */
async function isExport(path: string): Promise<boolean> {
  const file = await open(path, 'r');
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(EXPORT_START.length), 0, EXPORT_START.length, 0);
    return buffer.subarray(0, bytesRead).toString('latin1') === EXPORT_START;
  } finally {
    await file.close();
  }
}

async function requireOurs(path: string, force: boolean): Promise<void> {
  const parent = await lstat(`${dirname(path)}/.`).catch(() => null);
  if (!parent?.isDirectory()) throw new CommandError(`there is no folder ${dirname(path)}. Create it first, or choose another place with --out.`);
  const found = await lstat(path).catch(() => null);
  if (!found) return;
  if (!found.isFile()) throw new CommandError(`${path} is not a file, so kinlight will not replace it. Choose another name with --out.`);
  if (!force && !(await isExport(path))) throw new CommandError(`${path} was not written by kinlight export, so it was left alone. Choose another name with --out, or add --force to replace it.`);
}

/** What a sky shows of the family that GEDCOM was not given, by kind, with how many. */
function leftOut({ source, levels, data }: FamilyModel): string[] {
  const counts = new Map<string, number>();
  const add = (kind: string, n: number) => n > 0 && counts.set(kind, (counts.get(kind) ?? 0) + n);
  const addMedia = (media: readonly SourceMedia[] | undefined) => add('pictures and documents', media?.length ?? 0);
  // Counted from what is published, so that the counts say nothing of what is held back.
  for (const person of data.people) {
    add('taglines', person.tagline ? 1 : 0);
    add('tags', person.tags?.length ?? 0);
    add('clippings', person.clippings?.length ?? 0);
    add('things still wanted', person.wanted?.length ?? 0);
    add('notes on how a story is known', person.evidenceNote ? 1 : 0);
    add('grades and notes on how a parent is known', (person.parents ?? []).filter((parent) => parent.evidence ?? parent.note).length);
    add('shorter names', [person.short, person.brief].filter(Boolean).length);
    add('family lines that are not the end of the name', person.line && person.name !== person.line && !person.name.endsWith(` ${person.line}`) ? 1 : 0);
    // The model has no pictures, so those of a person shown in full are counted in their file.
    if (showsAtLeast(levels.get(person.id)!, 'full')) addMedia(source.people.get(person.id)!.data.media);
  }
  add('constellations', source.constellations.length);

  const written = new Set(data.people.flatMap(({ place, places = [] }) => [...(place === undefined ? [] : [place]), ...places.map(({ id }) => id)]));
  add('places nobody’s life names', Object.keys(data.places).filter((id) => !written.has(id)).length);
  for (const id of Object.keys(data.places)) {
    const place = source.places[id]!;
    const words = [place, ...Object.values(place.constellations ?? {})];
    add('place stories', source.placeStories.get(id)?.length ?? 0);
    add('place taglines', words.filter(({ tagline }) => tagline).length);
    for (const { media } of words) addMedia(media);
    add('sources of places', words.reduce((sum, { sources }) => sum + (sources?.length ?? 0), 0));
    add('pictures and documents', place.backdrop ? 1 : 0);
    add('areas', place.area ? 1 : 0);
    add('street maps', place.streets ? 1 : 0);
    add('old maps', place.maps?.length ?? 0);
  }
  return [...counts].map(([kind, n]) => `${kind} (${n})`);
}

export async function exportFamily(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(args, { out: { type: 'string' }, 'with-living': { type: 'boolean' }, force: { type: 'boolean' } });
  if (values.help) {
    io.out(EXPORT_HELP);
    return 0;
  }
  const dir = familyDir(io, positionals[0]);
  const everything = values['with-living'] ?? false;
  const { diagnostics, model, held } = await modelFamily(dir, { everything });
  if (!model) {
    printDiagnostics(io, diagnostics, false);
    if (!diagnostics.some(({ severity }) => severity === 'error')) io.err('The family could not be read.');
    return 1;
  }

  const out = resolve(io.cwd, values.out ?? `${suggestId(model.source.family.title)}.ged`);
  await refuseLinks(dir, out);
  await requireOurs(out, values.force ?? false);
  const { text, families, sources, cut } = writeGedcom(model, everything ? held : undefined);
  await writeAtomically(out, text).catch((error: Error) => {
    throw new CommandError(`${out} could not be written (${error.message}).`);
  });

  io.out(oneLine(`Wrote ${out}: ${countPeople(model.data.people.length)}, ${plural(families, 'family').replace('familys', 'families')} and ${plural(sources, 'source')}.`));
  if (!everything) io.out('It holds no more of anyone than the published sky shows.');
  else if (held.size > 0) io.out('This file holds the details of living people, or of others you hold back. It is for your own use: do not share or publish it.');
  const left = leftOut(model);
  if (left.length > 0) io.out(`Left out, because GEDCOM has no place for them: ${left.join(', ')}.`);
  if (cut > 0) io.out(`Names or other short text longer than GEDCOM allows, and cut: ${cut}.`);
  return 0;
}
