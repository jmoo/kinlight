import { build } from 'esbuild';
import { chmod } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outfile = join(root, 'dist', 'kinlight.js');

await build({
  entryPoints: [join(root, 'src', 'cli.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  external: ['sharp'],
  legalComments: 'none',
  banner: {
    js: "#!/usr/bin/env node\nimport { createRequire as __kinlightRequire } from 'node:module';\nconst require = __kinlightRequire(import.meta.url);",
  },
});
await chmod(outfile, 0o755);
