import { isAbsolute, relative, resolve } from 'node:path';
import { plural } from '../compile/diagnostics.js';
import { compileTo, defaultOut, familyDir, parse, peopleIn, type Io } from './common.js';

export const BUILD_HELP = `Usage: kinlight build [dir] [--out <dir>] [--force]

Compile a family folder into a bundle: the files a viewer loads.
The same folder always builds to the same files. Set SOURCE_DATE_EPOCH to fix
the build time recorded in the manifest as well.

Options:
  --out <dir>   where to write the bundle (default: <dir>/.kinlight/bundle)
  --force       replace --out even if it holds files that are not a bundle

Examples:
  kinlight build
  kinlight build my-family --out public/bundle`;

export async function build(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(args, { out: { type: 'string', short: 'o' }, force: { type: 'boolean' } });
  if (values.help) {
    io.out(BUILD_HELP);
    return 0;
  }
  const dir = familyDir(io, positionals[0]);
  const out = values.out ? resolve(io.cwd, values.out) : defaultOut(dir);
  const bundle = await compileTo(io, dir, out, { force: values.force });
  if (!bundle) return 1;
  const { people, media } = bundle.manifest.counts;
  io.out(`Built ${peopleIn(people, bundle.seated)} and ${plural(media, 'picture')} into ${shown(io.cwd, out)}.`);
  return 0;
}

function shown(cwd: string, path: string): string {
  const rel = relative(cwd, path);
  return rel === '' ? '.' : rel.startsWith('..') || isAbsolute(rel) ? path : rel;
}
