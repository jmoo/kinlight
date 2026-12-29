import { BUNDLE_FORMAT_VERSION, BundleData, BundleManifest, lifeStatus, type SourcePerson } from '@kinlight/schema';
import { VERSION } from '../version.js';
import { Diagnostics, sortDiagnostics, type Diagnostic } from './diagnostics.js';
import { MediaError, contentHash, processPicture, processScan, type Picture, type Rendition } from './media.js';
import type { FitReport } from './fit.js';
import { buildModel } from './model.js';
import { describeFit, mapName, type CheckedMap } from './oldmaps.js';
import type { Levels } from './links.js';
import { reachable, type Published } from './reach.js';
import { PLACES_FILE, readFamily, type FamilySource } from './read.js';
import { validateFamily } from './validate.js';
import { RefusedError } from './paths.js';

export interface BundleFile {
  /** Bundle path, relative to the manifest. */
  path: string;
  bytes?: Buffer;
  /** A file on disk to copy, when `bytes` is absent. */
  from?: string;
}

/** How many people sit in one constellation. */
export interface Seated {
  title: string;
  people: number;
}

export interface CompiledBundle {
  manifest: BundleManifest;
  files: BundleFile[];
  /** In declaration order; empty when the sky has no constellations. */
  seated: Seated[];
}

export interface CompileResult {
  diagnostics: Diagnostic[];
  bundle: CompiledBundle | null;
}

export interface CompileOptions {
  cacheDir: string;
  /** The time used for age warnings and for `generated`. Defaults to `SOURCE_DATE_EPOCH`, else now. */
  now?: Date;
}

const DAY = 86_400_000;

/** `SOURCE_DATE_EPOCH`, or else `clock`. Refuses one more than a day after `clock`: a build dated in the future would take the living to have died. */
export function buildTime(env: NodeJS.ProcessEnv = process.env, clock: Date = new Date()): Date {
  const epoch = env.SOURCE_DATE_EPOCH?.trim();
  if (epoch === undefined || !/^\d+$/.test(epoch)) return clock;
  const time = Number(epoch) * 1000;
  if (time > clock.getTime() + DAY) {
    throw new RefusedError(`SOURCE_DATE_EPOCH is ${epoch}, which is later than today. The day of the build decides who may still be living, so it cannot be in the future. Give it in seconds since 1970, not milliseconds, or leave it unset.`);
  }
  return new Date(time);
}

export function rfc3339(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** How well an old map's points agree, as `check` reports it. */
export interface MapFit extends FitReport {
  file: string;
  line?: number;
  title: string;
  year?: number;
  /** The report in words, starting with the map's name. */
  text: string;
}

export interface CheckResult {
  diagnostics: Diagnostic[];
  /** Empty when the sky has no constellations or the family has errors. */
  seated: Seated[];
  /** The ids of places and tags that nothing published reaches, sorted. Empty when the family has errors. */
  unpublished: { places: string[]; tags: string[] };
  /** Every old map that could be fitted, by place id, then in the order the place lists them. */
  maps: MapFit[];
}

function mapFits(maps: Map<string, CheckedMap[]>): MapFit[] {
  return [...maps.keys()].sort().flatMap((id) =>
    maps.get(id)!.map(({ map, report, line }) => ({
      file: PLACES_FILE,
      ...(line !== undefined && { line }),
      title: map.title.trim(),
      ...(map.year !== undefined && { year: map.year }),
      ...report,
      text: `old map ${mapName(map)}: ${describeFit(report)}`,
    })),
  );
}

function seated(source: FamilySource, seats: Map<string, string>): Seated[] {
  const counts = new Map<string, number>();
  for (const id of seats.values()) counts.set(id, (counts.get(id) ?? 0) + 1);
  return source.constellations.map((c) => ({ title: c.title, people: counts.get(c.id) ?? 0 }));
}

function unpublished(source: FamilySource, published: Published): CheckResult['unpublished'] {
  const left = (all: object, kept: ReadonlySet<string>) => Object.keys(all).filter((id) => !kept.has(id)).sort();
  return { places: left(source.places, published.places), tags: left(source.tags, published.tags) };
}

/** Validates a family folder without publishing pictures. */
export async function checkFamily(dir: string, now: Date = buildTime()): Promise<CheckResult> {
  const diagnostics = new Diagnostics();
  const source = await readFamily(dir, diagnostics);
  const checked = source ? await validateFamily(source, diagnostics, now) : null;
  const ok = source && checked && !diagnostics.hasErrors();
  return {
    diagnostics: sortDiagnostics(diagnostics.list),
    seated: ok ? seated(source, checked.seats) : [],
    unpublished: ok ? unpublished(source, checked.published) : { places: [], tags: [] },
    maps: checked ? mapFits(checked.maps) : [],
  };
}

export interface FamilyModel {
  source: FamilySource;
  levels: Levels;
  /** The bundle's people, ties and places, without the pictures. */
  data: BundleData;
}

/** What a bundle of the family says in words, or with `everything` what it would if it held nobody back. The model is null when there are errors. `held` has the ids of those taken to be living and those a bundle holds anything back of. */
export async function modelFamily(dir: string, { everything = false, now = buildTime() } = {}): Promise<{ diagnostics: Diagnostic[]; model: FamilyModel | null; held: ReadonlySet<string> }> {
  const diagnostics = new Diagnostics();
  const source = await readFamily(dir, diagnostics);
  const checked = source ? await validateFamily(source, diagnostics, now) : null;
  const list = sortDiagnostics(diagnostics.list);
  if (!source || !checked || diagnostics.hasErrors()) return { diagnostics: list, model: null, held: new Set() };
  const levels: Levels = everything ? new Map([...source.people.keys()].map((id) => [id, 'full'])) : checked.levels;
  const { data } = await buildModel(source, { ...checked, levels, published: reachable(source, levels) }, async () => null);
  const { living } = source.family;
  const isLiving = (person: SourcePerson) => {
    const status = lifeStatus(person, living.presumed_dead_after, now);
    return status === 'living' || (status === 'unmarked' && living.unmarked === 'living');
  };
  const held = [...source.people.values()].filter(({ id, data: person }) => checked.levels.get(id) !== 'full' || isLiving(person)).map(({ id }) => id);
  return { diagnostics: list, model: { source, levels, data }, held: new Set(held) };
}

const PLACEHOLDER: Picture = {
  full: { path: 'media/pending.webp', file: '', w: 1, h: 1 },
  thumb: { path: 'media/pending.t.webp', file: '', w: 1, h: 1 },
};

async function inPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

export async function compileFamily(dir: string, options: CompileOptions): Promise<CompileResult> {
  const now = options.now ?? buildTime();
  const diagnostics = new Diagnostics();
  const done = (): CompileResult => ({ diagnostics: sortDiagnostics(diagnostics.list), bundle: null });

  const source = await readFamily(dir, diagnostics);
  if (!source) return done();
  const checked = await validateFamily(source, diagnostics, now);
  if (diagnostics.hasErrors()) return done();

  const wanted = new Set<string>();
  await buildModel(source, checked, async (written) => {
    wanted.add(written);
    return PLACEHOLDER;
  });

  const pictures = new Map<string, Picture>();
  await inPool([...wanted].sort(), 4, async (written) => {
    const real = checked.files.get(written);
    if (!real) return;
    try {
      pictures.set(written, await processPicture(real, options.cacheDir));
    } catch (error) {
      if (!(error instanceof MediaError)) throw error;
      diagnostics.error(written, undefined, error.message);
    }
  });
  const scans = new Map<string, Rendition>();
  const maps = [...checked.maps].flatMap(([id, list]) => (checked.published.places.has(id) ? list : []));
  const scanFiles = [...new Set(maps.map((m) => m.file))].sort();
  await inPool(scanFiles, 2, async (file) => {
    try {
      scans.set(file, await processScan(file, options.cacheDir));
    } catch (error) {
      if (!(error instanceof MediaError)) throw error;
      const written = maps.find((m) => m.file === file)!.map.file;
      diagnostics.error(written, undefined, error.message);
    }
  });
  if (diagnostics.hasErrors()) return done();

  const model = await buildModel(source, checked, async (written) => pictures.get(written) ?? null, scans);

  const data = BundleData.safeParse(model.data);
  if (!data.success) throw new Error(`kinlight wrote a data file that does not match the bundle format; this is a bug in kinlight:\n${data.error.message}`);
  const dataBytes = Buffer.from(JSON.stringify(data.data));
  const dataPath = `data.${contentHash(dataBytes)}.json`;

  const media = new Map<string, string>();
  for (const picture of pictures.values()) {
    media.set(picture.full.path, picture.full.file);
    media.set(picture.thumb.path, picture.thumb.file);
  }
  for (const scan of scans.values()) media.set(scan.path, scan.file);
  const used = new Set<string>();
  const shown = Object.values(model.data.places);
  for (const { media: list } of [...model.data.people, ...shown, ...shown.flatMap((place) => Object.values(place.constellations ?? {}))]) {
    for (const m of list ?? []) {
      if (m.src) used.add(m.src);
      if (m.thumb) used.add(m.thumb);
    }
  }
  for (const place of shown) {
    if (place.backdrop) used.add(place.backdrop.src);
    for (const map of place.maps ?? []) used.add(map.src);
  }

  const manifest = BundleManifest.safeParse({
    kinlight: 'bundle',
    version: BUNDLE_FORMAT_VERSION,
    generated: rfc3339(now),
    generator: `kinlight ${VERSION}`,
    family: model.family,
    data: dataPath,
    counts: { people: model.data.people.length, media: [...used].filter((p) => !p.endsWith('.t.webp')).length },
  });
  if (!manifest.success) throw new Error(`kinlight wrote a manifest that does not match the bundle format; this is a bug in kinlight:\n${manifest.error.message}`);

  const streetBytes = new Map([...checked.streets.values()].map((file) => [file.path, file.bytes]));
  const streets = [...new Set(Object.values(model.data.places).flatMap((place) => place.streets ?? []))].sort();
  const files: BundleFile[] = [
    ...[...used].sort().map((path) => ({ path, from: media.get(path)! })),
    ...streets.map((path) => ({ path, bytes: streetBytes.get(path)! })),
    { path: dataPath, bytes: dataBytes },
    { path: 'manifest.json', bytes: Buffer.from(`${JSON.stringify(manifest.data, null, 2)}\n`) },
  ];
  return { diagnostics: sortDiagnostics(diagnostics.list), bundle: { manifest: manifest.data, files, seated: seated(source, checked.seats) } };
}

export { Diagnostics, formatDiagnostic, sortDiagnostics, summarize, type Diagnostic } from './diagnostics.js';
export { compileMarkdown } from './markdown.js';
export { parseInline, serializeInline } from './inline.js';
export { writeBundle } from './write.js';
