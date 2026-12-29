import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterEach } from 'vitest';
import type { Io } from '../src/commands/common.js';

export const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const VIEWER = join(FIXTURES, 'viewer');

const made: string[] = [];
afterEach(async () => {
  for (const dir of made.splice(0)) await rm(dir, { recursive: true, force: true });
});

export async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'kinlight-test-'));
  made.push(dir);
  return dir;
}

export const BASE_FAMILY = 'kinlight: 2\ntitle: The Testers\n';

/** `kinlight.yaml` lines that make `id` the home, so the place is published. */
export const homeAt = (id: string) => `${BASE_FAMILY}home: ${id}\n`;

/** A family folder in a temp dir. Keys are paths; `kinlight.yaml` defaults to a minimal one. */
export async function family(files: Record<string, string>): Promise<string> {
  const dir = await tempDir();
  const all = { 'kinlight.yaml': BASE_FAMILY, ...files };
  for (const [path, content] of Object.entries(all)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), content);
  }
  return dir;
}

export function person(front: string, story = ''): string {
  return `---\n${front.trim()}\n---\n${story}`;
}

/** A small PNG carrying EXIF, including a GPS position, and an orientation tag. */
export async function picture(width = 64, height = 48, color = { r: 200, g: 120, b: 40 }): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: color } })
    .withMetadata({ orientation: 6 })
    .withExif({
      IFD0: { Make: 'SECRET-CAMERA-MAKE', Artist: 'SECRET-ARTIST' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '0/1 7/1 0/1' },
    })
    .jpeg()
    .toBuffer();
}

/** A plain PNG with no metadata, as a scanned map might be. */
export async function scan(width = 120, height = 90): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 236, g: 226, b: 200 } } }).png().toBuffer();
}

/** A copy of the Ashdown fixture with its pictures generated. */
export async function ashdown(): Promise<string> {
  const dir = await tempDir();
  await cp(join(FIXTURES, 'ashdown'), dir, { recursive: true });
  await writeFile(join(dir, 'media', 'harriet.png'), await picture(64, 48));
  await writeFile(join(dir, 'media', 'clara.png'), await picture(40, 40, { r: 10, g: 200, b: 90 }));
  await writeFile(join(dir, 'media', 'wexley.png'), await picture(80, 30, { r: 30, g: 30, b: 160 }));
  await writeFile(join(dir, 'media', 'corran.png'), await picture(60, 30, { r: 120, g: 90, b: 60 }));
  await writeFile(join(dir, 'media', 'wexley-1902.png'), await scan(120, 90));
  return dir;
}

export interface Captured extends Io {
  stdout: string[];
  stderr: string[];
  text(): string;
}

export function io(cwd: string, extra: Partial<Io> = {}): Captured {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    out: (t) => stdout.push(t),
    err: (t) => stderr.push(t),
    env: {},
    cwd,
    stdout,
    stderr,
    text: () => [...stdout, ...stderr].join('\n'),
    ...extra,
  };
}

export async function listFiles(dir: string, prefix = ''): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await listFiles(join(dir, entry.name), rel)));
    else out.push(rel);
  }
  return out.sort();
}

export async function readAll(dir: string): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>();
  for (const path of await listFiles(dir)) files.set(path, await readFile(join(dir, path)));
  return files;
}
