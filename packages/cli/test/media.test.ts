import { createHash } from 'node:crypto';
import { readFile, readdir, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { compileFamily } from '../src/compile/index.js';
import { MediaError, processPicture } from '../src/compile/media.js';
import { family, person, picture, tempDir } from './helpers.js';

async function source(bytes: Buffer): Promise<{ file: string; cache: string }> {
  const dir = await tempDir();
  const file = join(dir, 'in.jpg');
  await writeFile(file, bytes);
  return { file, cache: join(dir, 'cache') };
}

describe('media pipeline', () => {
  it('strips every piece of metadata, including GPS', async () => {
    const input = await picture();
    const before = await sharp(input).metadata();
    expect(before.exif).toBeDefined();
    expect(input.includes('SECRET-CAMERA-MAKE')).toBe(true);

    const { file, cache } = await source(input);
    const result = await processPicture(file, cache);
    for (const rendition of [result.full, result.thumb]) {
      const bytes = await readFile(rendition.file);
      const meta = await sharp(bytes).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(meta.icc).toBeUndefined();
      expect(meta.iptc).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
      for (const needle of ['SECRET', 'Exif', 'GPS', 'XMP']) expect(bytes.includes(needle), needle).toBe(false);
    }
  });

  it('turns the picture upright before stripping its orientation', async () => {
    const { file, cache } = await source(await picture(64, 48));
    const { full } = await processPicture(file, cache);
    expect([full.w, full.h]).toEqual([48, 64]);
    const meta = await sharp(await readFile(full.file)).metadata();
    expect([meta.width, meta.height]).toEqual([48, 64]);
  });

  it('limits the full size to 2400 pixels and the thumbnail to 480', async () => {
    const big = await sharp({ create: { width: 3000, height: 1000, channels: 3, background: '#336699' } }).png().toBuffer();
    const { file, cache } = await source(big);
    const { full, thumb } = await processPicture(file, cache);
    expect([full.w, full.h]).toEqual([2400, 800]);
    expect([thumb.w, thumb.h]).toEqual([480, 160]);
  });

  it('never enlarges a small picture', async () => {
    const { file, cache } = await source(await sharp({ create: { width: 20, height: 10, channels: 3, background: '#000' } }).png().toBuffer());
    const { full, thumb } = await processPicture(file, cache);
    expect([full.w, full.h, thumb.w, thumb.h]).toEqual([20, 10, 20, 10]);
  });

  it('names each file by the hash of its own bytes', async () => {
    const { file, cache } = await source(await picture());
    const { full, thumb } = await processPicture(file, cache);
    for (const r of [full, thumb]) {
      const hash = createHash('sha256').update(await readFile(r.file)).digest('hex').slice(0, 12);
      expect(r.path).toMatch(new RegExp(`^media/${hash}(\\.t)?\\.webp$`));
    }
  });

  it('reuses the cache on the next build', async () => {
    const { file, cache } = await source(await picture());
    const first = await processPicture(file, cache);
    const long = new Date('2001-01-01T00:00:00Z');
    await utimes(first.full.file, long, long);
    const second = await processPicture(file, cache);
    expect(second).toEqual(first);
    expect((await stat(second.full.file)).mtime).toEqual(long);
    expect((await readdir(cache)).filter((f) => f.endsWith('.json'))).toHaveLength(1);
  });

  it('makes a picture again when its cached file is not what was written there', async () => {
    const { file, cache } = await source(await picture());
    const first = await processPicture(file, cache);
    const bytes = await readFile(first.full.file);
    await writeFile(first.full.file, '<script>1</script>');
    expect(await processPicture(file, cache)).toEqual(first);
    expect(await readFile(first.full.file)).toEqual(bytes);
  });

  it('reports a picture that cannot be read', async () => {
    const { file, cache } = await source(Buffer.from('not a picture'));
    await expect(processPicture(file, cache)).rejects.toBeInstanceOf(MediaError);
    const dir = await family({ 'people/ann.md': person('name: Ann\nliving: false\nmedia:\n  - file: media/bad.jpg\n    title: Bad'), 'media/bad.jpg': 'garbage' });
    const result = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache') });
    expect(result.bundle).toBeNull();
    expect(result.diagnostics[0]).toMatchObject({ severity: 'error', file: 'media/bad.jpg' });
  });
});
