import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  BackdropPicture,
  CarerLink,
  Clipping,
  FamilyLink,
  ID_MAX,
  Id,
  OWN_KEY_PREFIX,
  ParentLink,
  PartnerLink,
  PlaceLink,
  SOURCE_FORMAT_VERSION,
  SourceConstellation,
  SourceFamily,
  SourceLiving,
  SourceMapPoint,
  SourceMedia,
  SourceOldMap,
  SourcePerson,
  SourcePlace,
  SourcePlaces,
  SourcePlaceWords,
  SourceRef,
  SourceTag,
  SourceTags,
  Wanted,
} from '@kinlight/schema';
import { z } from 'zod';
import type { Diagnostics } from './diagnostics.js';
import { compileMarkdown, type Story, type StoryProblem } from './markdown.js';
import { findInside, inside, isLink } from './paths.js';
import { checkSchema } from './schema-check.js';
import { UnfollowableError, parseYaml, splitFrontMatter, type PathSegment, type YamlFile } from './yaml.js';

export interface PersonSource {
  id: string;
  file: string;
  data: SourcePerson;
  yaml: YamlFile;
  story: Story;
}

export interface ConstellationSource extends Omit<SourceConstellation, 'description'> {
  description: Story;
}

/** A place's story, read from the file its `story` names. */
export interface PlaceStorySource {
  /** The path as written in `places.yaml`, which diagnostics name. */
  file: string;
  /** The constellation whose land alone shows it; absent for the story shown everywhere. */
  constellation?: string;
  story: Story;
}

export interface FamilySource {
  root: string;
  family: SourceFamily;
  familyYaml: YamlFile;
  description: Story;
  /** In the order `kinlight.yaml` declares them; empty for a single tree. */
  constellations: ConstellationSource[];
  people: Map<string, PersonSource>;
  places: SourcePlaces;
  placesYaml: YamlFile | null;
  /** Place id → its stories that could be read: the one shown everywhere first, then each constellation's. */
  placeStories: Map<string, PlaceStorySource[]>;
  tags: SourceTags;
  tagsYaml: YamlFile | null;
}

export const FAMILY_FILE = 'kinlight.yaml';
export const PLACES_FILE = 'places.yaml';
export const TAGS_FILE = 'tags.yaml';
export const PEOPLE_DIR = 'people';

const keysOf = (schema: z.ZodType): string[] => {
  const shape = (schema as unknown as { shape?: Record<string, unknown> }).shape;
  return shape ? Object.keys(shape) : [];
};

const PERSON_NESTED: Record<string, string[]> = {
  father: keysOf(ParentLink),
  mother: keysOf(ParentLink),
  partners: keysOf(PartnerLink),
  raised_by: keysOf(CarerLink),
  places: keysOf(PlaceLink),
  media: keysOf(SourceMedia),
  clippings: keysOf(Clipping),
  sources: keysOf(SourceRef),
  wanted: keysOf(Wanted),
};

function personKeys(path: PathSegment[]): string[] {
  if (path.length === 0) return keysOf(SourcePerson);
  return PERSON_NESTED[String(path[0])] ?? [];
}

function familyKeys(path: PathSegment[]): string[] {
  if (path.length === 0) return keysOf(SourceFamily);
  if (path[0] === 'living') return keysOf(SourceLiving);
  return path[0] === 'constellations' ? keysOf(SourceConstellation) : keysOf(FamilyLink);
}

const PER_CONSTELLATION = ['anchor', 'home', 'start'] as const;

/**
 * Reports `anchor`, `home` or `start` written at the top level beside `constellations`, at
 * its own line, and returns the file without them so the schema reports only other problems.
 */
function withoutTopLevelPerConstellationKeys(raw: Record<string, unknown>, yaml: YamlFile, diagnostics: Diagnostics): Record<string, unknown> {
  if (raw.constellations === undefined) return raw;
  const rest = { ...raw };
  for (const key of PER_CONSTELLATION) {
    if (rest[key] === undefined) continue;
    delete rest[key];
    diagnostics.error(
      FAMILY_FILE,
      yaml.lineOf([key]),
      `\`${key}\` cannot be set at the top of ${FAMILY_FILE} when it has \`constellations\`, because each constellation has its own. Move \`${key}\` into the constellation it belongs to, beside that constellation's \`title\`.`,
    );
  }
  return rest;
}

type Fixed = 'absent' | 'refused' | { path: string };

/** Finds `name`, one of the files and folders Kinlight looks for by name, reporting one that leads outside the family folder or is not what it should be. */
async function findFixed(root: string, name: string, kind: 'file' | 'folder', diagnostics: Diagnostics): Promise<Fixed> {
  const path = join(root, name);
  const found = await findInside(root, path, kind);
  if (found.ok) return { path: found.path };
  if (found.why === 'missing' && !(await isLink(path))) return 'absent';
  diagnostics.error(
    name,
    undefined,
    found.why === 'other'
      ? `\`${name}\` should be a ${kind}.`
      : `\`${name}\` is a link to something ${found.why === 'outside' ? 'outside the family folder' : 'that is not there'}. Put the real ${kind} there instead of the link.`,
  );
  return 'refused';
}

/** `parseYaml`, with aliases that cannot be followed reported like any other mistake. */
function readYaml(text: string, file: string, diagnostics: Diagnostics, firstLine?: number): YamlFile | null {
  try {
    return parseYaml(text, file, diagnostics, firstLine);
  } catch (error) {
    if (!(error instanceof UnfollowableError)) throw error;
    diagnostics.error(file, error.line, error.message);
    return null;
  }
}

/** Reports a story's problems and returns it with its links' lines counted in the whole file. */
function placeStory(story: Story, problems: StoryProblem[], file: string, toFileLine: (line: number | undefined) => number | undefined, diagnostics: Diagnostics): Story {
  for (const problem of problems) diagnostics.error(file, toFileLine(problem.line), problem.message);
  return { ...story, links: story.links.map((link) => ({ ...link, line: toFileLine(link.line) })) };
}

/** Reads and validates every file of a family folder on its own. Cross-file rules are in `validate`. */
export async function readFamily(dir: string, diagnostics: Diagnostics): Promise<FamilySource | null> {
  const root = await realpath(dir).catch(() => null);
  if (!root || !(await stat(root)).isDirectory()) {
    diagnostics.error(dir, undefined, 'this folder does not exist.');
    return null;
  }

  const familyFile = await findFixed(root, FAMILY_FILE, 'file', diagnostics);
  if (familyFile === 'refused') return null;
  if (familyFile === 'absent') {
    diagnostics.error(
      FAMILY_FILE,
      undefined,
      `this folder has no ${FAMILY_FILE}, so it is not a Kinlight family. Run \`kinlight init\` to start one, or point at the folder that holds ${FAMILY_FILE}.`,
    );
    return null;
  }
  const familyYaml = readYaml(await readFile(familyFile.path, 'utf8'), FAMILY_FILE, diagnostics);
  if (!familyYaml) return null;
  const raw = familyYaml.value as Record<string, unknown> | null;
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    diagnostics.error(FAMILY_FILE, 1, `${FAMILY_FILE} should be a set of keys, starting with \`kinlight: ${SOURCE_FORMAT_VERSION}\` and \`title:\`.`);
    return null;
  }
  if (raw.kinlight === undefined) {
    diagnostics.error(FAMILY_FILE, 1, `${FAMILY_FILE} must start with \`kinlight: ${SOURCE_FORMAT_VERSION}\`, the version of the format it is written in.`);
    return null;
  }
  if (raw.kinlight !== SOURCE_FORMAT_VERSION) {
    const version = raw.kinlight;
    let message = `this family is written in source format version ${version}, and this kinlight reads version ${SOURCE_FORMAT_VERSION}. Use the kinlight that matches the folder.`;
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
      message = `\`kinlight\` is ${typeof version === 'number' ? version : JSON.stringify(version)}, which is not a version of the format. This kinlight reads version ${SOURCE_FORMAT_VERSION}, written \`kinlight: ${SOURCE_FORMAT_VERSION}\`.`;
    } else if (version < SOURCE_FORMAT_VERSION) {
      message = `this folder is written in an older format. Run \`kinlight migrate ${/\s/.test(dir) ? `"${dir}"` : dir}\` to bring it up to date.`;
    }
    diagnostics.error(FAMILY_FILE, familyYaml.lineOf(['kinlight']), message);
    return null;
  }
  const peopleDir = await findFixed(root, PEOPLE_DIR, 'folder', diagnostics);
  const peopleAt = typeof peopleDir === 'object' ? peopleDir.path : null;
  await warnUnread(root, peopleAt, diagnostics);
  const checkable = withoutTopLevelPerConstellationKeys(raw, familyYaml, diagnostics);
  const family = checkSchema(SourceFamily, familyYaml, FAMILY_FILE, diagnostics, familyKeys, checkable);

  const describe = (text: string | undefined, path: PathSegment[]): Story => {
    const problems: StoryProblem[] = [];
    const story = compileMarkdown(text ?? '', problems);
    const keyLine = familyYaml.lineOf(path);
    const offset = familyYaml.isBlock(path) ? 1 : 0;
    return placeStory(
      story,
      problems.map((p) => ({ ...p, message: p.message.replace('in a story', 'in the description') })),
      FAMILY_FILE,
      (line) => (keyLine === undefined ? undefined : keyLine + offset + (line ?? 1) - 1),
      diagnostics,
    );
  };
  const description = describe(family?.description, ['description']);
  const constellations: ConstellationSource[] = (family?.constellations ?? []).map((entry, i) => ({
    ...entry,
    description: describe(entry.description, ['constellations', i, 'description']),
  }));

  const places = await readKeyed(root, PLACES_FILE, SourcePlaces, placeKeys, diagnostics);
  const placeStories = await readPlaceStories(root, places.value, constellations, places.yaml, diagnostics);
  const tags = await readKeyed(root, TAGS_FILE, SourceTags, (path) => (path.length === 1 ? keysOf(SourceTag) : []), diagnostics);
  const people = peopleAt === null ? new Map<string, PersonSource>() : await readPeople(peopleAt, diagnostics);

  if (!family) return null;
  return {
    root,
    family,
    familyYaml,
    description,
    constellations,
    people,
    places: places.value,
    placesYaml: places.yaml,
    placeStories,
    tags: tags.value,
    tagsYaml: tags.yaml,
  };
}

const PLACE_LISTS: Record<string, string[]> = {
  maps: keysOf(SourceOldMap),
  media: keysOf(SourceMedia),
  sources: keysOf(SourceRef),
};

/** The keys allowed at a path in `places.yaml`: a place's, an entry's in one of its lists, an old map point's, or those of what one constellation shows. */
function placeKeys(path: PathSegment[]): string[] {
  if (path.length === 1) return keysOf(SourcePlace);
  if (path[1] === 'constellations') {
    if (path.length === 3) return keysOf(SourcePlaceWords);
    return path.length === 5 ? (PLACE_LISTS[String(path[3])] ?? []) : [];
  }
  if (path.length === 2) return path[1] === 'backdrop' ? keysOf(BackdropPicture) : [];
  if (path.length === 3) return PLACE_LISTS[String(path[1])] ?? [];
  return path.length === 5 && path[1] === 'maps' && path[3] === 'points' ? keysOf(SourceMapPoint) : [];
}

const YAML_FILE = /\.ya?ml$/i;

/** Warns about files that look meant for Kinlight and are not read: other YAML beside `kinlight.yaml`, and anything in `people/` that is not a person's file. */
async function warnUnread(root: string, peopleDir: string | null, diagnostics: Diagnostics): Promise<void> {
  const list = async (dir: string) => {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    return entries.filter((e) => !e.name.startsWith('.')).sort((a, b) => (a.name < b.name ? -1 : 1));
  };
  const read = [FAMILY_FILE, PLACES_FILE, TAGS_FILE];
  for (const { name } of await list(root)) {
    if (YAML_FILE.test(name) && !read.includes(name)) {
      diagnostics.warn(name, undefined, `this file is not read. Kinlight reads only ${read.join(', ')} here; check the spelling of the name, or move the file into a folder.`);
    }
  }
  for (const entry of peopleDir === null ? [] : await list(peopleDir)) {
    if (entry.isFile() && entry.name.endsWith('.md')) continue;
    const folder = entry.isDirectory();
    diagnostics.warn(
      `${PEOPLE_DIR}/${entry.name}`,
      undefined,
      `this ${folder ? 'folder' : 'file'} is not read. Each person is a file directly in ${PEOPLE_DIR}/ whose name ends in \`.md\`; ${folder ? 'move any people out of it' : 'rename it, or move it elsewhere'}.`,
    );
  }
}

const MARKDOWN = /\.md$/i;

/** Reads the story files each place names, reporting at its `story` line any file that cannot be one. */
async function readPlaceStories(
  root: string,
  places: SourcePlaces,
  constellations: readonly ConstellationSource[],
  yaml: YamlFile | null,
  diagnostics: Diagnostics,
): Promise<Map<string, PlaceStorySource[]>> {
  const stories = new Map<string, PlaceStorySource[]>();
  for (const id of Object.keys(places).sort()) {
    const place = places[id]!;
    const written = [
      { file: place.story, path: [id, 'story'], constellation: undefined },
      ...constellations.map((c) => ({ file: wordsFor(place, c.id)?.story, path: [id, 'constellations', c.id, 'story'], constellation: c.id })),
    ];
    for (const { file, path, constellation } of written) {
      if (file === undefined) continue;
      const story = await readPlaceStory(root, id, file, yaml?.lineOf(path), diagnostics);
      if (!story) continue;
      const list = stories.get(id) ?? stories.set(id, []).get(id)!;
      list.push(constellation === undefined ? { file, story } : { file, constellation, story });
    }
  }
  return stories;
}

/** What a place shows only in one constellation's land. */
export const wordsFor = (place: SourcePlace, constellation: string): SourcePlaceWords | undefined =>
  place.constellations && Object.hasOwn(place.constellations, constellation) ? place.constellations[constellation] : undefined;

async function readPlaceStory(root: string, id: string, file: string, line: number | undefined, diagnostics: Diagnostics): Promise<Story | null> {
  if (!MARKDOWN.test(file)) {
    diagnostics.error(PLACES_FILE, line, `the story of \`${id}\`, \`${file}\`, is not a Markdown file. A place's story is written like a person's, in a file whose name ends in \`.md\`, such as \`places/${id}.md\`.`);
    return null;
  }
  const resolved = await resolveSourceFile(root, file);
  if (!resolved.ok) {
    diagnostics.error(PLACES_FILE, line, resolved.message);
    return null;
  }
  if (relative(root, resolved.path).startsWith(`${PEOPLE_DIR}${sep}`)) {
    diagnostics.error(PLACES_FILE, line, `the story of \`${id}\`, \`${file}\`, is in ${PEOPLE_DIR}/, where every file is a person. Move it to another folder, such as \`places/${id}.md\`.`);
    return null;
  }
  const text = (await readFile(resolved.path, 'utf8')).replace(/^\uFEFF/, '');
  if (splitFrontMatter(text)) {
    diagnostics.error(
      file,
      1,
      `a place's story file holds only the story, with no front matter. Move its keys under \`${id}\` in ${PLACES_FILE}, where a place's \`media\` and \`sources\` are written.`,
    );
    return null;
  }
  const problems: StoryProblem[] = [];
  return placeStory(compileMarkdown(text, problems), problems, file, (l) => l, diagnostics);
}

async function readKeyed<T>(
  root: string,
  file: string,
  schema: z.ZodType<Record<string, T>>,
  keys: (path: PathSegment[]) => string[],
  diagnostics: Diagnostics,
): Promise<{ value: Record<string, T>; yaml: YamlFile | null }> {
  const found = await findFixed(root, file, 'file', diagnostics);
  if (typeof found === 'string') return { value: {}, yaml: null };
  const yaml = readYaml(await readFile(found.path, 'utf8'), file, diagnostics);
  if (!yaml) return { value: {}, yaml: null };
  if (yaml.value === null || yaml.value === undefined) return { value: {}, yaml };
  const value = checkSchema(schema, yaml, file, diagnostics, keys);
  return { value: value ?? {}, yaml };
}

/** Reads each person's file directly in `dir`. A symbolic link there is not a file, so none is followed. */
async function readPeople(dir: string, diagnostics: Diagnostics): Promise<Map<string, PersonSource>> {
  const people = new Map<string, PersonSource>();
  const entries = await readdir(dir, { withFileTypes: true });
  const names = entries.filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name).sort();
  for (const name of names) {
    const file = `${PEOPLE_DIR}/${name}`;
    const id = name.slice(0, -3);
    if (!Id.safeParse(id).success) {
      diagnostics.error(
        file,
        undefined,
        `\`${id}\` cannot be a person's id. Rename the file using lowercase letters and digits joined by single hyphens, at most ${ID_MAX} characters and not beginning with \`${OWN_KEY_PREFIX}\`, such as \`${suggestId(id)}.md\`.`,
      );
      continue;
    }
    const text = await readFile(join(dir, name), 'utf8');
    const parts = splitFrontMatter(text);
    if (!parts) {
      diagnostics.error(file, 1, 'a person file must start with front matter: a line `---`, the YAML keys such as `name:`, then another `---`.');
      continue;
    }
    const yaml = readYaml(parts.yaml, file, diagnostics, parts.yamlLine);
    if (!yaml) continue;
    if (yaml.value === null || typeof yaml.value !== 'object' || Array.isArray(yaml.value)) {
      diagnostics.error(file, parts.yamlLine, 'the front matter should be a set of keys, starting with `name:`.');
      continue;
    }
    const data = checkSchema(SourcePerson, yaml, file, diagnostics, personKeys);
    const problems: StoryProblem[] = [];
    const story = placeStory(compileMarkdown(parts.body, problems), problems, file, (line) => (line === undefined ? undefined : line + parts.bodyLine - 1), diagnostics);
    if (!data) continue;
    people.set(id, { id, file, data, yaml, story });
  }
  return people;
}

export function suggestId(text: string): string {
  return (
    text
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-*(x-+)+/, '')
      .slice(0, ID_MAX)
      .replace(/^-+|-+$/g, '') || 'someone'
  );
}

/** `missing` is set only when nothing exists at the path. */
export type ResolvedFile = { ok: true; path: string } | { ok: false; message: string; missing?: true };

const UNSUPPORTED: Record<string, string> = {
  '.svg': 'SVG drawings',
  '.svgz': 'SVG drawings',
  '.pdf': 'PDF documents',
};

/** Resolves a path written in the source, refusing anything that leaves the family folder. */
export async function resolveSourceFile(root: string, written: string): Promise<ResolvedFile> {
  if (isAbsolute(written) || /^[a-zA-Z]:[\\/]/.test(written)) {
    return { ok: false, message: `\`${written}\` is an absolute path. Write the path from the family folder, such as \`media/photo.jpg\`.` };
  }
  const target = resolve(root, written);
  if (!inside(root, target)) {
    return { ok: false, message: `\`${written}\` points outside the family folder. Copy the file into the folder, for example into \`media/\`, and write that path.` };
  }
  const found = await findInside(root, target);
  if (!found.ok && found.why === 'missing') {
    return { ok: false, missing: true, message: `\`${written}\` does not exist. Check the spelling, or add the file to the family folder.` };
  }
  if (!found.ok && found.why === 'outside') {
    return { ok: false, message: `\`${written}\` is a link to a file outside the family folder. Copy the file itself into the folder.` };
  }
  if (!found.ok) {
    return { ok: false, message: `\`${written}\` is a folder, not a file.` };
  }
  const extension = /\.[^./\\]+$/.exec(written.toLowerCase())?.[0] ?? '';
  const kind = UNSUPPORTED[extension];
  if (kind) {
    return { ok: false, message: `\`${written}\`: ${kind} cannot be published yet. Save it as a JPEG or PNG picture, or omit \`file\` and give the \`url\` where it can be seen.` };
  }
  return { ok: true, path: found.path };
}
