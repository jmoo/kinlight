import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folder holding package.json: the parent of `src/` when run from source, of `dist/` when bundled. */
export const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO_DIR = resolve(PACKAGE_DIR, '..', '..');

export interface Located {
  dir: string | null;
  tried: string[];
}

function first(candidates: (string | undefined)[], test: (dir: string) => boolean): Located {
  const tried = candidates.filter((c): c is string => Boolean(c));
  return { dir: tried.find(test) ?? null, tried };
}

/** A folder named by flag or environment is the only one tried: a wrong path is an error, never a silent fallback. */
export function locateViewer(flag: string | undefined, env: NodeJS.ProcessEnv, cwd: string): Located {
  const named = flag ?? env.KINLIGHT_VIEWER;
  return first(
    named ? [resolve(cwd, named)] : [join(PACKAGE_DIR, 'viewer'), join(REPO_DIR, 'packages', 'viewer', 'dist')],
    (dir) => existsSync(join(dir, 'index.html')),
  );
}

export function locateExample(env: NodeJS.ProcessEnv, cwd: string): Located {
  return first(
    env.KINLIGHT_EXAMPLE
      ? [resolve(cwd, env.KINLIGHT_EXAMPLE)]
      : [join(PACKAGE_DIR, 'example'), join(REPO_DIR, 'examples', 'roosevelt')],
    (dir) => existsSync(join(dir, 'kinlight.yaml')),
  );
}

export function viewerMissing(located: Located): string {
  return [
    'kinlight cannot find the viewer (a folder with index.html). Looked in:',
    ...located.tried.map((t) => `  ${t}`),
    'Build it with `npm run build -w @kinlight/viewer`, or point at a built viewer with --viewer <dir> or KINLIGHT_VIEWER.',
  ].join('\n');
}

export function exampleMissing(located: Located): string {
  return [
    'kinlight cannot find the example family. Looked in:',
    ...located.tried.map((t) => `  ${t}`),
    'Give a family folder, or set KINLIGHT_EXAMPLE to one.',
  ].join('\n');
}
