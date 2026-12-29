import { chmod, copyFile, lstat, mkdir, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { isBundleManifest } from '@kinlight/schema';
import type { BundleFile } from './index.js';
import { RefusedError } from './paths.js';

async function isEmptyOrMissing(dir: string): Promise<boolean> {
  try {
    return (await readdir(dir)).length === 0;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true;
    throw error;
  }
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

/** Whether a folder is at `path` itself, not at the end of a link there. */
async function isFolder(path: string): Promise<boolean> {
  return lstat(path).then(
    (found) => found.isDirectory(),
    () => false,
  );
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

/** Lets this user empty a folder and every folder in it. Follows no link. */
async function openFolders(dir: string): Promise<void> {
  await chmod(dir, 0o700).catch(() => {});
  for (const entry of await readdir(dir, { withFileTypes: true })) if (entry.isDirectory()) await openFolders(join(dir, entry.name));
}

/** Removes a working folder, read-only or not. Returns whether it is gone, and never throws. */
async function removed(path: string): Promise<boolean> {
  try {
    if ((await lstat(path)).isDirectory()) await openFolders(path);
    await rm(path, { recursive: true, force: true });
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT';
  }
}

/** A file whose presence in a working folder marks it as holding the only copy of something. Never left in `out`. */
const KEEP = '.kinlight-keep';

/** Hidden folders beside `out` that earlier runs left, for a person to be told of. */
export interface Leftovers {
  /** Of no use to anyone, but the system would not let them be removed. */
  stuck: string[];
  /** Holding what was at `out` before a run that could not put it back. */
  kept: string[];
}

/** Removes the working folders beside `out` that a process no longer running left behind, but for those that are kept. Passes over `own`, the caller's. */
async function clearAbandoned(out: string, own: string): Promise<Leftovers> {
  const prefix = `.${basename(out)}.`;
  const left: Leftovers = { stuck: [], kept: [] };
  for (const name of (await readdir(dirname(out)).catch(() => [])).sort()) {
    const [, role, pid] = (name.startsWith(prefix) && /^(new|old|kept)-(\d+)-[0-9a-z]+-[0-9a-z]+$/.exec(name.slice(prefix.length))) || [];
    if (role === undefined) continue;
    const path = join(dirname(out), name);
    if (path === own) continue;
    // A marked folder is kept whether or not the run that marked it is still going, as `serve` is.
    const marked = role === 'kept' || (role === 'old' && (await isFolder(path)) && (await exists(join(path, KEEP))));
    if (!marked && isRunning(Number(pid))) continue;
    if (marked || (await isMarked(path))) left.kept.push(path);
    else if (!(await removed(path))) left.stuck.push(path);
  }
  return left;
}

/** Whether `KEEP` is in the abandoned folder at `path`, which is opened to this user if need be. True when there is still no telling. */
async function isMarked(path: string): Promise<boolean> {
  if (!(await isFolder(path))) return false;
  const look = () =>
    lstat(join(path, KEEP)).then(
      () => true,
      (error: NodeJS.ErrnoException) => (error.code === 'ENOENT' ? false : undefined),
    );
  const marked = await look();
  if (marked !== undefined) return marked;
  await chmod(path, 0o700).catch(() => {});
  return (await look()) ?? true;
}

/** Sees that no later run removes `old`, under the name `kept` if it can be given it. Returns where it is, and whether that is so. */
async function keep(old: string, kept: string): Promise<{ at: string; safe: boolean }> {
  try {
    await rename(old, kept);
    return { at: kept, safe: true };
  } catch {
    const safe = await writeFile(join(old, KEEP), '').then(
      () => true,
      () => false,
    );
    return { at: old, safe };
  }
}

async function putBack(old: string, out: string, kept: string, why: Error): Promise<void> {
  try {
    await rename(old, out);
  } catch {
    const { at, safe } = await keep(old, kept);
    const where = safe ? `It is safe in ${at}: rename that folder to ${basename(out)} before you run this again.` : `It is in ${at}, which the next run will remove: rename that folder to ${basename(out)} first.`;
    throw new RefusedError(`the new files could not be put at ${out} (${why.message}), and what was there before could not be put back. ${where}`);
  }
}

/** Removes `folder` and those it is in, up to and with `top`, for as long as each is empty. */
async function removeEmpty(folder: string, top: string): Promise<void> {
  const gone = await rmdir(folder).then(
    () => true,
    () => false,
  );
  if (gone && folder !== resolve(top)) await removeEmpty(dirname(folder), top);
}

/**
 * Fills a fresh sibling folder, then swaps it into place, so `out` always holds either
 * the old contents or the new, never a mix. Refuses to replace a non-empty folder
 * unless `owned` recognises it as one kinlight wrote, or `force` is set. A process killed
 * partway can leave the old contents in a hidden sibling, which the next call removes. Returns the
 * hidden siblings that are still there.
 */
export async function replaceDirectory(
  out: string,
  fill: (dir: string) => Promise<void>,
  owned: (dir: string) => Promise<boolean>,
  force = false,
): Promise<Leftovers> {
  if (!force && !(await isEmptyOrMissing(out)) && !(await owned(out))) {
    throw new RefusedError(`${out} already holds other files, so kinlight will not replace it. Choose an empty folder, or add --force to replace it anyway.`);
  }
  const parent = dirname(out);
  const made = await mkdir(parent, { recursive: true });
  const stamp = `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const temp = join(parent, `.${basename(out)}.new-${stamp}`);
  const old = join(parent, `.${basename(out)}.old-${stamp}`);
  try {
    await mkdir(temp);
    await fill(temp);
    const hadOld = await exists(out);
    // `out` has a mark when a person renamed a kept folder back to it.
    for (const dir of [temp, out]) await rm(join(dir, KEEP), { force: true }).catch(() => {});
    if (hadOld) await rename(out, old);
    await rename(temp, out).catch(async (error: Error) => {
      if (hadOld) await putBack(old, out, join(parent, `.${basename(out)}.kept-${stamp}`), error);
      throw new RefusedError(`the new files could not be put at ${out} (${error.message}). ${hadOld ? 'What was there before is as it was.' : 'Nothing was written.'}`);
    });
    const oldGone = !hadOld || (await removed(old));
    const { stuck, kept } = await clearAbandoned(out, old);
    return { stuck: oldGone ? stuck : [old, ...stuck], kept };
  } catch (error) {
    await removed(temp);
    if (made !== undefined) await removeEmpty(resolve(parent), made);
    throw error;
  }
}

export async function writeFiles(dir: string, files: readonly BundleFile[]): Promise<void> {
  for (const file of files) {
    const target = join(dir, ...file.path.split('/'));
    await mkdir(dirname(target), { recursive: true });
    if (file.bytes) await writeFile(target, file.bytes);
    else if (file.from) await copyFile(file.from, target);
  }
}

/** Whether `dir` holds a bundle, of any version. Another program's `manifest.json` does not make it one. */
export async function holdsBundle(dir: string): Promise<boolean> {
  try {
    return isBundleManifest(JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')));
  } catch {
    return false;
  }
}

export async function writeBundle(out: string, files: readonly BundleFile[], force = false): Promise<Leftovers> {
  return replaceDirectory(out, (dir) => writeFiles(dir, files), holdsBundle, force);
}
