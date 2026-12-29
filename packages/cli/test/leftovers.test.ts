import { spawnSync } from 'node:child_process';
import { chmod, cp, mkdir, readFile, readdir, rename, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { replaceDirectory } from '../src/compile/write.js';
import { main } from '../src/main.js';
import { VIEWER, family, io, person, readAll, tempDir } from './helpers.js';

/** A folder the system will not remove, whoever runs the tests. */
const STUCK = '-stuck-abc';

/** What the system refuses to do, by the paths it is asked to do it with. */
const refuses = vi.hoisted(() => ({ rename: (_from: string, _to: string): boolean => false, writeFile: (_path: string): boolean => false, rm: (_path: string): boolean => false }));

vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof import('node:fs/promises')>();
  const rm: typeof fs.rm = async (path, options) => {
    if (String(path).endsWith(STUCK) || refuses.rm(String(path))) throw Object.assign(new Error(`EACCES: permission denied, rmdir '${String(path)}'`), { code: 'EACCES' });
    return fs.rm(path, options);
  };
  const denied = () => Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
  const rename: typeof fs.rename = async (from, to) => {
    if (refuses.rename(String(from), String(to))) throw denied();
    return fs.rename(from, to);
  };
  const writeFile: typeof fs.writeFile = async (path, ...rest) => {
    if (refuses.writeFile(String(path))) throw denied();
    return fs.writeFile(path, ...rest);
  };
  return { ...fs, rm, rename, writeFile };
});

const ended = spawnSync(process.execPath, ['-e', '']).pid;
const env = { KINLIGHT_VIEWER: VIEWER };
const ANN = { 'people/ann.md': person('name: Ann\nborn: 1850\ndied: 1920') };

describe('what a killed build left behind', () => {
  it('is removed by the next one though it holds read-only folders, and no link in it is followed', async () => {
    const dir = await family(ANN);
    const parent = await tempDir();
    const outside = await tempDir();
    await chmod(outside, 0o755);
    const left = join(parent, `.public.new-${ended}-abc-def`);
    const inner = join(left, 'print', 'assets');
    await mkdir(inner, { recursive: true });
    await writeFile(join(inner, 'app.js'), 'x', { mode: 0o444 });
    await symlink(outside, join(left, 'link'));
    for (const path of [inner, join(left, 'print'), left]) await chmod(path, 0o555);

    const out = io('/', { env });
    expect(await main(['site', dir, '--out', join(parent, 'public')], out)).toBe(0);
    expect(await readdir(parent)).toEqual(['public']);
    expect(out.text()).not.toMatch(/warning/);
    await expect(writeFile(join(outside, 'still-there'), '')).resolves.toBeUndefined();
  });

  it('is named in one line when it cannot be removed, and the build still succeeds', async () => {
    const dir = await family(ANN);
    const parent = await tempDir();
    const left = join(parent, `.public.old-${ended}${STUCK}`);
    await mkdir(left);
    for (const command of ['site', 'build']) {
      const out = io('/', { env });
      expect(await main([command, dir, '--out', join(parent, 'public'), '--force'], out), command).toBe(0);
      expect(out.stderr, command).toEqual([]);
      expect(out.stdout.filter((line) => line.includes(left)), command).toEqual([`warning: ${left} is left over from a build and could not be removed. Nothing uses it; delete that folder by hand.`]);
    }
  });
});

const keptLine = (folder: string) => `warning: an earlier run that failed left what was there before in ${folder}. Look inside before you remove it: it may hold the only copy.`;

describe('a folder a failed build left that cannot be read', () => {
  /** Builds beside an unreadable folder holding `files`, and returns it, what was said and what is beside the bundle after. */
  async function buildBeside(files: string[]) {
    const dir = await family(ANN);
    const parent = await tempDir();
    const left = join(parent, `.public.old-${ended}-abc-def`);
    await mkdir(left);
    for (const file of files) await writeFile(join(left, file), 'x');
    await chmod(left, 0);
    const out = io('/');
    expect(await main(['build', dir, '--out', join(parent, 'public')], out)).toBe(0);
    if (await stat(left).catch(() => null)) await chmod(left, 0o700);
    return { left, warnings: out.stdout.filter((line) => line.startsWith('warning:')), beside: await readdir(parent) };
  }

  it('is opened and removed when nothing marks it as kept', async () => {
    expect(await buildBeside(['manifest.json'])).toMatchObject({ warnings: [], beside: ['public'] });
  });

  it('is named and left alone when it is marked as kept', async () => {
    const { left, warnings, beside } = await buildBeside(['manifest.json', '.kinlight-keep']);
    expect(warnings).toEqual([keptLine(left)]);
    expect(beside).toHaveLength(2);
  });
});

describe('a link named like a folder a build left', () => {
  it('is removed once that build has ended, though it leads to a folder marked as kept', async () => {
    const dir = await family(ANN);
    const parent = await tempDir();
    const elsewhere = await tempDir();
    await writeFile(join(elsewhere, '.kinlight-keep'), '');
    await symlink(elsewhere, join(parent, `.public.old-${ended}-abc-def`));
    const out = io('/');
    expect(await main(['build', dir, '--out', join(parent, 'public')], out)).toBe(0);
    expect(out.text()).not.toMatch(/warning/);
    expect(await readdir(parent)).toEqual(['public']);
    expect(await readdir(elsewhere)).toEqual(['.kinlight-keep']);
  });
});

describe('a folder marked as kept by a run that is still going', () => {
  it('is named by a build all the same, and left alone', async () => {
    const dir = await family(ANN);
    const parent = await tempDir();
    const left = join(parent, `.public.old-${process.pid}-abc-def`);
    await mkdir(left);
    await writeFile(join(left, '.kinlight-keep'), '');
    await writeFile(join(left, 'index.html'), 'the only copy');
    const out = io('/');
    expect(await main(['build', dir, '--out', join(parent, 'public')], out)).toBe(0);
    expect(out.stdout.filter((line) => line.startsWith('warning:'))).toEqual([keptLine(left)]);
    expect(await readFile(join(left, 'index.html'), 'utf8')).toBe('the only copy');
  });
});

describe('a folder that could not be put back', () => {
  afterEach(() => {
    Object.assign(refuses, { rename: () => false, writeFile: () => false, rm: () => false });
    vi.restoreAllMocks();
  });

  /** Builds over an earlier build while the system refuses what `refused` says, and returns what was said, the earlier files, and the folder they are now in. */
  async function failedBuild(refused: Partial<typeof refuses>) {
    const dir = await family(ANN);
    const parent = await tempDir();
    const out = join(parent, 'public');
    expect(await main(['build', dir, '--out', out], io('/'))).toBe(0);
    const before = await readAll(out);
    Object.assign(refuses, refused);
    const failed = io('/');
    expect(await main(['build', dir, '--out', out], failed)).toBe(1);
    Object.assign(refuses, { rename: () => false, writeFile: () => false, rm: () => false });
    const held = (await readdir(parent)).map((name) => join(parent, name));
    expect(held).toHaveLength(1);
    /** The next build, run once the failed one's process has ended. */
    const again = async () => {
      vi.spyOn(process, 'kill').mockImplementation(() => {
        throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' });
      });
      const next = io('/');
      expect(await main(['build', dir, '--out', out], next)).toBe(0);
      return next.stdout.filter((line) => line.startsWith('warning:'));
    };
    return { said: failed.stderr.join('\n'), parent, out, before, held: held[0]!, again };
  }

  it('is named, and every later build names it and leaves it', async () => {
    const { said, before, held, again } = await failedBuild({ rename: (_from, to) => to.endsWith('/public') });
    expect(said).toContain(`It is safe in ${held}: rename that folder to public before you run this again.`);
    for (let i = 0; i < 2; i++) expect(await again()).toEqual([keptLine(held)]);
    expect(await readAll(held)).toEqual(before);
  });

  it('is kept by later builds though it could not be given another name either', async () => {
    const { said, before, held, again } = await failedBuild({ rename: (from) => !from.endsWith('/public') });
    expect(said).toContain(`It is safe in ${held}: rename that folder to public before you run this again.`);
    expect(await again()).toEqual([keptLine(held)]);
    const kept = await readAll(held);
    for (const [path, bytes] of before) expect(kept.get(path), path).toEqual(bytes);
  });

  it('is an ordinary bundle again once it is renamed back, and what replaces it is not marked as kept', async () => {
    const { parent, out, held, again } = await failedBuild({ rename: (from) => !from.endsWith('/public') });
    await rename(held, out);
    refuses.rm = (path) => path.includes('.old-');
    expect(await again()).toEqual([expect.stringMatching(/is left over from a build and could not be removed/)]);
    expect(await readdir(out)).not.toContain('.kinlight-keep');
    refuses.rm = () => false;
    expect(await again()).toEqual([]);
    expect(await readdir(parent)).toEqual(['public']);
  });

  it('is named once, as of no use, when it was renamed back and neither its mark nor what it held can be removed', async () => {
    const dir = await family(ANN);
    const parent = await tempDir();
    const out = join(parent, 'public');
    expect(await main(['build', dir, '--out', out], io('/'))).toBe(0);
    await writeFile(join(out, '.kinlight-keep'), '');
    refuses.rm = (path) => path.endsWith('.kinlight-keep') || path.includes('.old-');
    const next = io('/');
    expect(await main(['build', dir, '--out', out], next)).toBe(0);
    expect(next.stdout.filter((line) => line.startsWith('warning:'))).toEqual([expect.stringMatching(/is left over from a build and could not be removed\. Nothing uses it/)]);
  });

  it('leaves no mark in a site made with a viewer that has one', async () => {
    const viewer = await tempDir();
    await cp(VIEWER, viewer, { recursive: true });
    await writeFile(join(viewer, '.kinlight-keep'), '');
    const out = join(await tempDir(), 'public');
    expect(await main(['site', await family(ANN), '--viewer', viewer, '--out', out], io('/'))).toBe(0);
    expect(await readdir(out)).not.toContain('.kinlight-keep');
  });

  it('is not called safe when nothing could be done to keep it', async () => {
    const { said, held } = await failedBuild({ rename: (from) => !from.endsWith('/public'), writeFile: (path) => /\.old-[^/]*\/[^/]*$/.test(path) });
    expect(said).toContain(`It is in ${held}, which the next run will remove: rename that folder to public first.`);
    expect(said).not.toMatch(/safe/);
  });
});

describe('a folder that could not be filled', () => {
  const fails = (out: string, fill: (dir: string) => Promise<void> = async () => {}) =>
    replaceDirectory(out, async (dir) => {
      await fill(dir);
      throw new Error('no');
    }, async () => false);

  it('leaves none of the folders made to hold it', async () => {
    const parent = await tempDir();
    await mkdir(join(parent, 'mine'));
    await expect(fails(join(parent, 'mine', 'a', 'b', 'fam'))).rejects.toThrow('no');
    expect(await readdir(parent, { recursive: true })).toEqual(['mine']);
  });

  it('leaves a folder made to hold it that something else has since used', async () => {
    const parent = await tempDir();
    await expect(fails(join(parent, 'a', 'b', 'fam'), () => writeFile(join(parent, 'a', 'mine.txt'), 'mine'))).rejects.toThrow('no');
    expect((await readdir(parent, { recursive: true })).sort()).toEqual(['a', 'a/mine.txt']);
  });
});
