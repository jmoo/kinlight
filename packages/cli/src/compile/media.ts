import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

// The decoder is chosen by a file's bytes, never its name, so an SVG named `.png` finds none here.
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({
  operation: ['VipsForeignLoadJpeg', 'VipsForeignLoadPng', 'VipsForeignLoadWebp', 'VipsForeignLoadNsgif', 'VipsForeignLoadHeif', 'VipsForeignLoadTiff'],
});

export const FULL_SIZE = 2400;
export const THUMB_SIZE = 480;
/** The longest side of an old map as published, in pixels: enough for the lot numbers of a township survey to stay legible. */
export const MAP_SIZE = 3200;

export const HASH_LENGTH = 12;

export function contentHash(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex').slice(0, HASH_LENGTH);
}

export interface Rendition {
  /** Bundle path, such as `media/9b2e61c04d7a.webp`. */
  path: string;
  /** Where the bytes are on disk. */
  file: string;
  w: number;
  h: number;
}

export interface Picture {
  full: Rendition;
  thumb: Rendition;
}

export class MediaError extends Error {}

interface Spec {
  size: number;
  quality: number;
  /** Ends the file name: `.webp`, `.t.webp`. */
  suffix: string;
}

const PICTURE = { full: { size: FULL_SIZE, quality: 82, suffix: '.webp' }, thumb: { size: THUMB_SIZE, quality: 75, suffix: '.t.webp' } };
const SCAN = { full: { size: MAP_SIZE, quality: 80, suffix: '.webp' } };

async function render(input: Buffer, { size, quality }: Spec) {
  const { data, info } = await sharp(input, { failOn: 'error' })
    .rotate()
    .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
    .webp({ quality, effort: 4 })
    .toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

/**
 * Why a file cannot be published as a picture, or null when it can. It is told by what the file
 * holds, not its name, and from the start of it alone: a picture cut short is found only on publishing it.
 */
export async function pictureProblem(file: string): Promise<string | null> {
  const format = await sharp(file)
    .metadata()
    .then(
      // HEIC shares a container with AVIF, and there is no decoder for it.
      ({ format, compression }) => (format === 'heif' && compression !== 'av1' ? null : format),
      () => null,
    );
  return format ? null : 'this picture could not be read as a JPEG, PNG, WebP, GIF, AVIF or TIFF. Save it again as a JPEG or PNG.';
}

const isWebp = (bytes: Buffer) => bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP';

/** Whether `r` is still what `publish` wrote: a WebP named by the hash of its bytes. */
async function intact(r: Rendition, { suffix }: Spec): Promise<boolean> {
  const bytes = await readFile(r.file);
  return r.path === `media/${contentHash(bytes)}${suffix}` && isWebp(bytes);
}

/**
 * Publishes a picture in each of `specs` as a WebP, oriented upright and with every piece of
 * embedded metadata removed. Each file is named by the hash of its own bytes. Results are cached
 * in `cacheDir` by the hash of the input and the settings.
 *
 * Hazard: whoever can write to `cacheDir` chooses what is published for a picture, so it must
 * never be a folder that came with the family.
 */
async function publish<K extends string>(input: string, cacheDir: string, specs: Record<K, Spec>): Promise<Record<K, Rendition>> {
  const names = Object.keys(specs).sort() as K[];
  const settings = `v1 ${names.map((n) => `${n}=${specs[n].size}@${specs[n].quality}`).join(' ')} sharp=${sharp.versions.sharp} vips=${sharp.versions.vips}`;
  const bytes = await readFile(input);
  const key = createHash('sha256').update(settings).update('\0').update(bytes).digest('hex');
  const index = join(cacheDir, `${key}.json`);
  const withFile = (r: Omit<Rendition, 'file'>): Rendition => ({ ...r, file: join(cacheDir, r.path.replace(/^media\//, '')) });
  try {
    const cached = JSON.parse(await readFile(index, 'utf8')) as Record<K, Omit<Rendition, 'file'>>;
    const out = Object.fromEntries(names.map((n) => [n, withFile(cached[n])])) as Record<K, Rendition>;
    if ((await Promise.all(names.map((n) => intact(out[n], specs[n])))).every(Boolean)) return out;
  } catch {
    // not cached yet, or not readable
  }

  const rendered: [K, Awaited<ReturnType<typeof render>>][] = [];
  try {
    for (const n of names) rendered.push([n, await render(bytes, specs[n])]);
  } catch (error) {
    throw new MediaError(`this picture could not be read (${(error as Error).message}). Save it again as a JPEG or PNG.`);
  }
  await mkdir(cacheDir, { recursive: true });
  const out = {} as Record<K, Rendition>;
  for (const [n, { data, w, h }] of rendered) {
    const name = `${contentHash(data)}${specs[n].suffix}`;
    const file = join(cacheDir, name);
    await writeAtomically(file, data);
    out[n] = { path: `media/${name}`, file, w, h };
  }
  const strip = ({ file: _file, ...rest }: Rendition) => rest;
  await writeAtomically(index, JSON.stringify(Object.fromEntries(names.map((n) => [n, strip(out[n])]))));
  return out;
}

/** Publishes a picture as a full-size WebP and a thumbnail. */
export function processPicture(input: string, cacheDir: string): Promise<Picture> {
  return publish(input, cacheDir, PICTURE);
}

/** Publishes an old map's scan as one WebP at most `MAP_SIZE` pixels on its longer side. */
export async function processScan(input: string, cacheDir: string): Promise<Rendition> {
  return (await publish(input, cacheDir, SCAN)).full;
}

/** Writes `path` whole or not at all. A symbolic link at `path` is replaced, never followed. */
export async function writeAtomically(path: string, data: string | Buffer): Promise<void> {
  const temp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  try {
    await writeFile(temp, data, { flag: 'wx' });
    await rename(temp, path);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}
