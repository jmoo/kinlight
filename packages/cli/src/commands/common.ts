import { createHash } from 'node:crypto';
import { access, constants, mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { parseArgs, type ParseArgsConfig } from 'node:util';
import { countPeople, oneLine } from '../compile/diagnostics.js';
import { compileFamily, formatDiagnostic, summarize, writeBundle, type CompiledBundle, type Diagnostic, type Seated } from '../compile/index.js';
import { refuseLinks } from '../compile/paths.js';
import type { Leftovers } from '../compile/write.js';
import type { Browsers } from '../browser.js';
import type { Overpass } from '../overpass.js';

export interface Io {
  out(text: string): void;
  err(text: string): void;
  env: NodeJS.ProcessEnv;
  cwd: string;
  /** Sends a query to an Overpass server, for `streets`. */
  overpass?: Overpass;
  /** The browsers `print` can use. */
  browsers?: Browsers;
}

export class UsageError extends Error {}
export class CommandError extends Error {}

type Options = NonNullable<ParseArgsConfig['options']>;

export function parse<O extends Options>(args: string[], options: O, maxPositionals = 1) {
  let parsed;
  try {
    parsed = parseArgs({ args, options: { ...options, help: { type: 'boolean', short: 'h' } }, allowPositionals: true, strict: true });
  } catch (error) {
    throw new UsageError((error as Error).message.replace(/\. To specify a positional.*$/s, '.'));
  }
  if (parsed.positionals.length > maxPositionals) {
    throw new UsageError(`unexpected argument: ${parsed.positionals.slice(maxPositionals).join(' ')}`);
  }
  return parsed as typeof parsed & { values: { help?: boolean } };
}

export function familyDir(io: Io, positional: string | undefined): string {
  return resolve(io.cwd, positional ?? '.');
}

/** `240 people in 2 constellations (The Marshes 180, The Thornes 60)`, or `240 people` for one tree. */
export function peopleIn(total: number, seated: Seated[]): string {
  if (seated.length === 0) return countPeople(total);
  return `${countPeople(total)} in ${seated.length} constellations (${seated.map((s) => `${oneLine(s.title)} ${s.people}`).join(', ')})`;
}

/** Prints each diagnostic, then each of `notes`, then the summary. */
export function printDiagnostics(io: Io, list: Diagnostic[], showClean = true, seated: Seated[] = [], notes: string[] = []): void {
  for (const d of list) (d.severity === 'error' ? io.err : io.out)(formatDiagnostic(d));
  for (const note of notes) io.out(oneLine(note));
  if (list.length === 0 && !showClean) return;
  const failed = list.some((d) => d.severity === 'error');
  const total = seated.reduce((sum, s) => sum + s.people, 0);
  const sky = failed || seated.length === 0 ? '' : ` ${peopleIn(total, seated)}.`;
  (failed ? io.err : io.out)(`${summarize(list)}${sky}`);
}

/** Where this person's programs keep caches, or null when the environment does not say. */
export function userCacheDir(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): string | null {
  const absolute = (path: string | undefined) => (path && isAbsolute(path) ? path : null);
  const named = absolute(env.XDG_CACHE_HOME) ?? (platform === 'win32' ? absolute(env.LOCALAPPDATA) : null);
  if (named) return named;
  const home = absolute(env.HOME);
  return home && join(home, ...(platform === 'darwin' ? ['Library', 'Caches'] : ['.cache']));
}

/**
 * Runs `work` with the folder that keeps the resized pictures of the family at `dir` between
 * builds, one for each family, outside the family folder. When there is nowhere to keep one,
 * `work` gets an empty folder that is removed afterward.
 */
export async function withPictureCache<T>(env: NodeJS.ProcessEnv, dir: string, work: (cacheDir: string) => Promise<T>): Promise<T> {
  const base = userCacheDir(env);
  if (base) {
    const family = createHash('sha256').update(await realpath(dir).catch(() => dir)).digest('hex');
    const kept = join(base, 'kinlight', 'pictures', family);
    const usable = await mkdir(kept, { recursive: true, mode: 0o700 })
      .then(() => access(kept, constants.W_OK))
      .then(
        () => true,
        () => false,
      );
    if (usable) return work(kept);
  }
  const scratch = await mkdtemp(join(tmpdir(), 'kinlight-pictures-'));
  try {
    return await work(scratch);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/** Names each folder that this build or an earlier one left beside its output. */
export function warnLeftovers(io: Io, { stuck, kept }: Leftovers): void {
  for (const folder of kept) io.out(oneLine(`warning: an earlier run that failed left what was there before in ${folder}. Look inside before you remove it: it may hold the only copy.`));
  for (const folder of stuck) io.out(oneLine(`warning: ${folder} is left over from a build and could not be removed. Nothing uses it; delete that folder by hand.`));
}

/** Kinlight's own folder in the family folder `dir`: whatever is in it may be replaced. */
export function defaultOut(dir: string): string {
  return join(dir, '.kinlight', 'bundle');
}

/** Compiles `dir` into `out`, which without `force` must be empty, hold a bundle, or be the family's `defaultOut`. Prints diagnostics; returns null when there were errors. */
export async function compileTo(
  io: Io,
  dir: string,
  out: string,
  { force = false, quietWhenClean = false } = {},
): Promise<CompiledBundle | null> {
  await refuseLinks(dir, out);
  return withPictureCache(io.env, dir, async (cacheDir) => {
    const result = await compileFamily(dir, { cacheDir });
    if (result.diagnostics.length || !quietWhenClean) printDiagnostics(io, result.diagnostics, false);
    if (!result.bundle) {
      if (!result.diagnostics.some((d) => d.severity === 'error')) io.err('The family could not be built.');
      return null;
    }
    warnLeftovers(io, await writeBundle(out, result.bundle.files, force || out === defaultOut(dir)));
    return result.bundle;
  });
}
