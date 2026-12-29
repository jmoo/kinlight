import { lstat, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, relative, sep } from 'node:path';

/** Kinlight will not read or write somewhere. The message is one sentence naming the path. */
export class RefusedError extends Error {}

/** Whether `target` is below `root`, going by the paths as written. A folder is not inside itself. */
export function inside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

export type Found = { ok: true; path: string } | { ok: false; why: 'missing' | 'outside' | 'other' };

/**
 * The real path of the file or folder at `path`, once every link on the way is followed and it is
 * known to be inside `root`, itself a real path. `other` means something of another kind is there.
 */
export async function findInside(root: string, path: string, kind: 'file' | 'folder' = 'file'): Promise<Found> {
  const real = await realpath(path).catch(() => null);
  if (real === null) return { ok: false, why: 'missing' };
  if (!inside(root, real)) return { ok: false, why: 'outside' };
  const found = await stat(real);
  return (kind === 'file' ? found.isFile() : found.isDirectory()) ? { ok: true, path: real } : { ok: false, why: 'other' };
}

export const isLink = (path: string): Promise<boolean> =>
  lstat(path).then(
    (found) => found.isSymbolicLink(),
    () => false,
  );

/**
 * Throws `RefusedError` when `target`, which need not exist, is a symbolic link, or when a link kept
 * in the family folder `dir` leads to it. Call it before creating, replacing or writing `target`.
 */
export async function refuseLinks(dir: string, target: string): Promise<void> {
  const root = await realpath(dir).catch(() => dir);
  for (let at = target; ; at = dirname(at)) {
    if ((await isLink(at)) && (at === target || (await isIn(root, dirname(at))))) {
      throw new RefusedError(`${at} is a symbolic link, so kinlight will not write there.`);
    }
    if (dirname(at) === at) return;
  }
}

async function isIn(root: string, folder: string): Promise<boolean> {
  const real = await realpath(folder);
  return real === root || inside(root, real);
}
