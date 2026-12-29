import { chmod, cp, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SITE_CONFIG_FILE, SiteConfig } from '@kinlight/schema';
import { refuseLinks } from '../compile/paths.js';
import { holdsBundle, replaceDirectory } from '../compile/write.js';
import { DOCS_URL, REPO_URL } from '../version.js';
import { locateViewer, viewerMissing } from '../locate.js';
import { CommandError, UsageError, compileTo, familyDir, parse, warnLeftovers, type Io } from './common.js';

export const SITE_HELP = `Usage: kinlight site [dir] --out <dir> [--demo] [--docs <url>] [--repo <url>]

Write a complete static website: the viewer and the family's bundle, ready to
upload as-is to any web host, at the top level or under any sub-path.
With no dir, builds the family in the current folder.

Options:
  --out <dir>      where to write the site (required)
  --demo           mark the site as the public example: the viewer introduces Kinlight,
                   linking to the Kinlight docs unless --docs says otherwise
  --docs <url>     the front page of the guide that introduction links to; its quick start
                   is linked too, at guide/quick-start.html under that address
  --repo <url>     the source code the site links to: the address of your version, if you
                   changed the viewer (default ${REPO_URL})
  --viewer <dir>   use this built viewer instead of the bundled one
  --force          replace --out even if it holds files that are not a site

Examples:
  kinlight site my-family --out public
  kinlight site examples/roosevelt --demo --out public --docs https://example.org/docs/`;

/** A viewer installed read-only, as a package manager's store keeps it, must not leave a site its owner cannot replace. */
async function makeWritable(dir: string): Promise<void> {
  await chmod(dir, 0o755);
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await makeWritable(path);
    else await chmod(path, 0o644);
  }
}

export async function site(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(args, {
    out: { type: 'string', short: 'o' },
    demo: { type: 'boolean' },
    docs: { type: 'string' },
    repo: { type: 'string' },
    viewer: { type: 'string' },
    force: { type: 'boolean' },
  });
  if (values.help) {
    io.out(SITE_HELP);
    return 0;
  }
  if (!values.out) throw new UsageError('say where to write the site with --out <dir>');

  const viewer = locateViewer(values.viewer, io.env, io.cwd);
  if (!viewer.dir) throw new CommandError(viewerMissing(viewer));

  const dir = familyDir(io, positionals[0]);
  const config = siteConfig(values);
  const out = resolve(io.cwd, values.out);
  await refuseLinks(dir, out);
  const staging = await mkdtemp(join(tmpdir(), 'kinlight-site-'));
  try {
    const bundle = await compileTo(io, dir, join(staging, 'bundle'));
    if (!bundle) return 1;
    const viewerDir = viewer.dir;
    const leftovers = await replaceDirectory(
      out,
      async (target) => {
        await cp(viewerDir, target, { recursive: true, dereference: true });
        await makeWritable(target);
        await rm(join(target, 'bundle'), { recursive: true, force: true });
        // The print page shows whatever title and address its link gives it, so a public site must not have it.
        await rm(join(target, 'print'), { recursive: true, force: true });
        await cp(join(staging, 'bundle'), join(target, 'bundle'), { recursive: true });
        await writeFile(join(target, SITE_CONFIG_FILE), `${JSON.stringify(config, null, 2)}\n`);
      },
      async (existing) => {
        const has = (name: string) => stat(join(existing, name)).then(() => true, () => false);
        return (await has('index.html')) && (await has(SITE_CONFIG_FILE)) && (await holdsBundle(join(existing, 'bundle')));
      },
      values.force,
    );
    warnLeftovers(io, leftovers);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  io.out(`Wrote the site to ${out}. Upload everything in it to any web host, in place of the last site and not on top of it.`);
  return 0;
}

export function siteConfig(values: { demo?: boolean; docs?: string; repo?: string }): SiteConfig {
  const config: SiteConfig = { repo: values.repo ?? REPO_URL };
  if (values.demo) config.demo = true;
  const docs = values.docs ?? (values.demo ? DOCS_URL : undefined);
  if (docs) config.docs = docs;
  const parsed = SiteConfig.safeParse(config);
  if (!parsed.success) throw new UsageError('--docs and --repo must be http:// or https:// addresses that a browser can open');
  return parsed.data;
}
