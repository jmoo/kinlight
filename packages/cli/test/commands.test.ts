import { chmod, cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { serve } from '../src/commands/serve.js';
import { replaceDirectory } from '../src/compile/write.js';
import { main } from '../src/main.js';
import { VERSION } from '../src/version.js';
import { FIXTURES, VIEWER, ashdown, family, io, listFiles, person, readAll, tempDir } from './helpers.js';

describe('kinlight', () => {
  it('prints its version, matching package.json', async () => {
    const pkg = JSON.parse(await readFile(join(FIXTURES, '..', '..', 'package.json'), 'utf8')) as { version: string };
    const out = io('/');
    expect(await main(['--version'], out)).toBe(0);
    expect(out.stdout).toEqual([pkg.version]);
    expect(VERSION).toBe(pkg.version);
  });

  it('has help for every command', async () => {
    for (const command of ['init', 'check', 'streets', 'build', 'serve', 'site', 'print', 'import', 'export']) {
      const out = io('/');
      expect(await main([command, '--help'], out), command).toBe(0);
      expect(out.text(), command).toMatch(/Usage: kinlight/);
      expect(out.text(), command).toMatch(/Examples?:/);
    }
  });

  it('knows only its own commands', async () => {
    for (const word of ['constructor', 'toString', '__proto__', 'nope']) {
      const out = io('/');
      expect(await main([word], out), word).toBe(2);
      expect(out.text(), word).toMatch(new RegExp(`unknown command "${word}"`));
      const help = io('/');
      expect(await main(['help', word], help), word).toBe(0);
      expect(help.text(), word).toMatch(/Usage: kinlight <command>/);
    }
  });

  it('explains a bad option', async () => {
    const out = io('/');
    expect(await main(['build', '--nope'], out)).toBe(2);
    expect(out.text()).toMatch(/kinlight build --help/);
  });
});

describe('init and check', () => {
  it('scaffolds a family that checks and builds cleanly', async () => {
    const dir = join(await tempDir(), 'fam');
    expect(await main(['init', dir], io('/'))).toBe(0);
    expect(await listFiles(dir)).toEqual([
      '.gitignore',
      'README.md',
      'kinlight.yaml',
      'media/.gitkeep',
      'people/june-example.md',
      'people/mira-example.md',
      'people/tomas-example.md',
      'places.yaml',
      'tags.yaml',
    ]);
    const checked = io(dir);
    expect(await main(['check'], checked)).toBe(0);
    expect(checked.stdout).toEqual(['No problems found.']);
    const built = io(dir);
    expect(await main(['build'], built)).toBe(0);
    expect(built.stdout.at(-1)).toMatch(/Built 3 people and 0 pictures into \.kinlight\/bundle/);
  });

  it('refuses to scaffold into a folder with files unless forced', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'notes.txt'), 'mine');
    const out = io('/');
    expect(await main(['init', dir], out)).toBe(1);
    expect(out.text()).toMatch(/--force/);
    expect(await main(['init', dir, '--force'], io('/'))).toBe(0);
    expect(await readFile(join(dir, 'notes.txt'), 'utf8')).toBe('mine');
  });

  it('prints problems as file:line: message, errors first, with a summary', async () => {
    const dir = await family({
      'people/ann.md': person('name: Ann\nfather: nobody\ntags: [ww1]\nliving: false'),
    });
    const out = io(dir);
    expect(await main(['check'], out)).toBe(1);
    expect(out.stderr).toEqual(['people/ann.md:3: father `nobody`: there is no `people/nobody.md`.', '1 error, 1 warning.']);
    expect(out.stdout).toEqual([expect.stringMatching(/^people\/ann.md:4: warning: tag `ww1`/)]);
  });

  it('prints machine-readable problems with --json', async () => {
    const dir = await family({ 'people/ann.md': person('name: Ann\ntags: [ww1]\nliving: false') });
    const out = io(dir);
    expect(await main(['check', '--json'], out)).toBe(0);
    const report = JSON.parse(out.stdout.join('\n'));
    expect(report).toEqual({
      errors: 0,
      warnings: 1,
      diagnostics: [{ severity: 'warning', file: 'people/ann.md', line: 3, message: expect.stringMatching(/ww1/) }],
      unpublished: { places: [], tags: [] },
      maps: [],
    });
  });

  it('says which places and tags nothing shown leads to', async () => {
    const dir = await family({
      'places.yaml': 'farm:\n  name: Farm\n  within: vale\nvale:\n  name: Vale\nport:\n  name: Port\n',
      'tags.yaml': 'ww1:\n  label: War\nsea:\n  label: Sea\n',
      'people/ann.md': person('name: Ann\nliving: false\nplace: farm\ntags: [ww1]'),
      'people/bob.md': person('name: Bob\nliving: true\nmother: ann\nplace: port\ntags: [sea]'),
    });
    const out = io(dir);
    expect(await main(['check'], out)).toBe(0);
    expect(out.stdout).toEqual([
      '1 place left out of the sky, because nothing shown in it leads there: port.',
      '1 tag left out of the sky, because nothing shown in it leads there: sea.',
      'No problems found.',
    ]);
    const json = io(dir);
    await main(['check', '--json'], json);
    expect(JSON.parse(json.stdout.join('\n')).unpublished).toEqual({ places: ['port'], tags: ['sea'] });
  });

  it('says how closely each old map fits, after the problems', async () => {
    const dir = await ashdown();
    const out = io(dir);
    expect(await main(['check'], out)).toBe(0);
    expect(out.stdout).toEqual(['places.yaml:13: old map "Plan of Wexley" (1902): 4 points, off by 1 m on average and 2 m at most, at point 1.', 'No problems found.']);
    const json = io(dir);
    await main(['check', '--json'], json);
    expect(JSON.parse(json.stdout.join('\n')).maps).toEqual([
      { file: 'places.yaml', line: 13, title: 'Plan of Wexley', year: 1902, points: 4, mean: expect.any(Number), worst: expect.any(Number), worstPoint: 1, limit: expect.closeTo(14.4, 0) },
    ]);
  });
});

describe('init', () => {
  it('names the folder in the command that shows it, in its last words and the README', async () => {
    const dir = join(await tempDir(), 'ours');
    const out = io('/');
    expect(await main(['init', dir], out)).toBe(0);
    expect(out.text()).toMatch(/`kinlight serve \.`/);
    expect(await readFile(join(dir, 'README.md'), 'utf8')).toMatch(/`kinlight serve \.`/);
  });
});

describe('build', () => {
  it('writes to --out and reports errors without writing', async () => {
    const dir = await ashdown();
    const out = join(await tempDir(), 'out');
    expect(await main(['build', dir, '--out', out], io('/'))).toBe(0);
    expect(await listFiles(out)).toContain('manifest.json');

    await writeFile(join(dir, 'people', 'edwin-ashdown.md'), person('name: Edwin\nfather: ghost'));
    const failed = io('/');
    expect(await main(['build', dir, '--out', out], failed)).toBe(1);
    expect(failed.stderr[0]).toMatch(/^people\/edwin-ashdown.md:3: father `ghost`/);
    expect(await listFiles(out)).toContain('manifest.json');
  });
});

async function waitFor<T>(fn: () => T | undefined | Promise<T | undefined>, ms = 10000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 50));
  }
}

function rawStatus(base: string, path: string): Promise<number> {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    request({ hostname, port, path, method: 'GET' }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    })
      .on('error', reject)
      .end();
  });
}

describe('serve', () => {
  it('serves the viewer, the bundle and live reload, and keeps the last good bundle', async () => {
    const dir = await ashdown();
    const out = io('/', { env: { KINLIGHT_VIEWER: VIEWER } });
    let stop!: () => void;
    const stopped = new Promise<void>((r) => (stop = r));
    const running = serve([dir, '--port', '0'], out, stopped);
    const url = await waitFor(() => out.stdout.map((l) => /at (http:\S+)/.exec(l)?.[1]).find(Boolean));
    try {
      const page = await fetch(url).then((r) => r.text());
      expect(page).toMatch(/Stand-in viewer/);
      expect(page).toMatch(/<script src="\/__kinlight\/reload\.js"><\/script>/);
      expect(page).not.toMatch(/<script>/);
      expect(await fetch(new URL('/__kinlight/reload.js', url)).then((r) => r.text())).toMatch(/EventSource\("\/__kinlight\/reload"\)/);
      expect(await fetch(new URL('app.js', url)).then((r) => r.text())).toMatch(/stand-in/);
      const manifest = await fetch(new URL('bundle/manifest.json', url)).then((r) => r.json() as Promise<{ family: { title: string } }>);
      expect(manifest.family.title).toBe('The Ashdowns');
      for (const path of ['/bundle/../../kinlight.yaml', '/bundle/%2e%2e/%2e%2e/kinlight.yaml', '/..%2fkinlight.yaml', '/bundle/..%5c..%5ckinlight.yaml', '/bundle/..%2f..%2fkinlight.yaml', '/..%2fashdown%2fkinlight.yaml']) {
        expect(await rawStatus(url, path), path).toBe(404);
      }
      expect(await rawStatus(url, '/bundle/manifest.json')).toBe(200);
      expect(await fetch(new URL('kinlight.json', url)).then((r) => r.json())).toEqual({ repo: 'https://github.com/jmoo/kinlight' });

      const controller = new AbortController();
      const events = await fetch(new URL('__kinlight/reload', url), { signal: controller.signal });
      const reader = events.body!.getReader();
      await reader.read();
      const yaml = join(dir, 'kinlight.yaml');
      await writeFile(yaml, (await readFile(yaml, 'utf8')).replace('The Ashdowns', 'The Ashdowns Renamed'));
      const message = new TextDecoder().decode((await reader.read()).value);
      expect(message).toMatch(/data: reload/);
      controller.abort();
      const renamed = await fetch(new URL('bundle/manifest.json', url)).then((r) => r.json() as Promise<{ family: { title: string } }>);
      expect(renamed.family.title).toBe('The Ashdowns Renamed');

      await writeFile(join(dir, 'people', 'bad.md'), person('name: Bad\nfather: ghost'));
      await waitFor(() => (out.stderr.some((l) => l.includes('ghost')) ? true : undefined));
      const still = await fetch(new URL('bundle/manifest.json', url)).then((r) => r.json() as Promise<{ family: { title: string } }>);
      expect(still.family.title).toBe('The Ashdowns Renamed');
    } finally {
      stop();
      expect(await running).toBe(0);
    }
  });

  it('serves the example family as a demo when no folder is given', async () => {
    const example = await ashdown();
    const out = io('/', { env: { KINLIGHT_VIEWER: VIEWER, KINLIGHT_EXAMPLE: example } });
    let stop!: () => void;
    const stopped = new Promise<void>((r) => (stop = r));
    const running = serve(['--port', '0'], out, stopped);
    const url = await waitFor(() => out.stdout.map((l) => /at (http:\S+)/.exec(l)?.[1]).find(Boolean));
    try {
      const config = await fetch(new URL('kinlight.json', url)).then((r) => r.json() as Promise<{ family: { title: string } }>);
      expect(config).toEqual({ demo: true, docs: expect.stringMatching(/^https:/), repo: expect.stringMatching(/^https:/) });
      expect((await fetch(new URL('bundle/manifest.json', url))).status).toBe(200);
    } finally {
      stop();
      await running;
    }
  });

  it('says how to build the viewer when it cannot find one', async () => {
    const out = io('/', { env: { KINLIGHT_VIEWER: '/nonexistent' } });
    expect(await main(['serve', await ashdown(), '--viewer', '/also-nonexistent'], out)).toBe(1);
    expect(out.text()).toMatch(/cannot find the viewer[\s\S]*--viewer/);
  });
});

describe('site', () => {
  it('leaves a site the owner can replace when the viewer is installed read-only', async () => {
    const viewer = join(await tempDir(), 'viewer');
    await cp(VIEWER, viewer, { recursive: true });
    for (const file of await listFiles(viewer)) await chmod(join(viewer, file), 0o444);
    const out = join(await tempDir(), 'public');
    expect(await main(['site', await ashdown(), '--out', out, '--viewer', viewer], io('/'))).toBe(0);
    expect((await stat(join(out, 'index.html'))).mode & 0o200).toBe(0o200);
    expect(await main(['site', await ashdown(), '--out', out, '--viewer', viewer], io('/'))).toBe(0);
  });

  it('writes the viewer and the bundle, ready for any host', async () => {
    const dir = await ashdown();
    const out = join(await tempDir(), 'public');
    expect(await main(['site', dir, '--out', out, '--viewer', VIEWER], io('/'))).toBe(0);
    const files = await listFiles(out);
    expect(files).toEqual(expect.arrayContaining(['index.html', 'app.js', 'bundle/manifest.json']));
    expect(files.filter((f) => f.startsWith('print/'))).toEqual([]);
    expect(files.some((f) => /^bundle\/data\.[0-9a-f]{12}\.json$/.test(f))).toBe(true);
    expect(files.some((f) => /^bundle\/media\/[0-9a-f]{12}\.webp$/.test(f))).toBe(true);
    expect(await readFile(join(out, 'index.html'), 'utf8')).not.toMatch(/__kinlight/);
  });

  it('links a family’s site to Kinlight’s source, or to the address of a changed version', async () => {
    const dir = await ashdown();
    const out = join(await tempDir(), 'public');
    const config = async () => JSON.parse(await readFile(join(out, 'kinlight.json'), 'utf8')) as unknown;
    expect(await main(['site', dir, '--out', out, '--viewer', VIEWER], io('/'))).toBe(0);
    expect(await config()).toEqual({ repo: 'https://github.com/jmoo/kinlight' });
    expect(await main(['site', dir, '--out', out, '--viewer', VIEWER, '--repo', 'https://code.example/ours'], io('/'))).toBe(0);
    expect(await config()).toEqual({ repo: 'https://code.example/ours' });
  });

  it('refuses a source address that is not a web address', async () => {
    const out = join(await tempDir(), 'public');
    const result = io('/', { env: { KINLIGHT_VIEWER: VIEWER } });
    for (const args of [['--repo', 'javascript:alert(1)'], ['--repo', 'https://[bad'], ['--docs', 'https://example.org:99999/']]) {
      expect(await main(['site', await ashdown(), '--out', out, ...args], result), args.join(' ')).toBe(2);
      expect(result.stderr.at(-2), args.join(' ')).toMatch(/--docs and --repo must be/);
    }
  });

  it('builds the family in the current folder when none is named, and says how to upload it', async () => {
    const out = join(await tempDir(), 'public');
    const env = { KINLIGHT_VIEWER: VIEWER, KINLIGHT_EXAMPLE: await ashdown() };
    const here = await family({ 'kinlight.yaml': 'kinlight: 2\ntitle: The Marshes\n', 'people/ann.md': person('name: Ann\nliving: false') });
    const result = io(here, { env });
    expect(await main(['site', '--out', out], result)).toBe(0);
    expect(JSON.parse(await readFile(join(out, 'bundle', 'manifest.json'), 'utf8')).family.title).toBe('The Marshes');
    expect(result.text()).toMatch(/in place of the last site and not on top of it/);
    const empty = io(await tempDir(), { env });
    expect(await main(['site', '--out', out], empty)).toBe(1);
    expect(empty.text()).toMatch(/kinlight\.yaml/);
  });

  it('writes kinlight.json for a demo site', async () => {
    const out = join(await tempDir(), 'public');
    const env = { KINLIGHT_VIEWER: VIEWER };
    expect(await main(['site', await ashdown(), '--out', out, '--demo', '--docs', 'https://docs.example/'], io('/', { env }))).toBe(0);
    expect(JSON.parse(await readFile(join(out, 'kinlight.json'), 'utf8'))).toEqual({ demo: true, docs: 'https://docs.example/', repo: expect.stringMatching(/^https:/) });
  });

  it('will not overwrite a folder that is not a site', async () => {
    const out = await tempDir();
    await mkdir(join(out, 'photos'));
    const result = io('/', { env: { KINLIGHT_VIEWER: VIEWER } });
    expect(await main(['site', await ashdown(), '--out', out], result)).toBe(1);
    expect(result.text()).toMatch(/--force/);
  });
});

describe('a folder that already holds files', () => {
  const env = { KINLIGHT_VIEWER: VIEWER };

  it('is left as it is by build and site when it holds the manifest of something else', async () => {
    const dir = await ashdown();
    for (const manifest of ['{"name":"App","start_url":"/"}', '{"version":3}', '{"kinlight":"bundle"}', 'null', 'not json']) {
      for (const [command, path] of [['build', 'manifest.json'], ['site', 'bundle/manifest.json'], ['site', 'manifest.json']] as const) {
        const taken = await family({ 'index.html': '<p>My app</p>', [path]: manifest });
        const before = await readAll(taken);
        const out = io('/', { env });
        expect(await main([command, dir, '--out', taken], out), `${command}: ${manifest}`).toBe(1);
        expect(out.stderr.join('\n')).toMatch(/already holds other files, so kinlight will not replace it\. .*--force/);
        expect(await readAll(taken)).toEqual(before);
      }
    }
  });

  it('is left as it is by site when it is a page of one’s own with a bundle in it', async () => {
    const dir = await ashdown();
    const taken = await tempDir();
    await writeFile(join(taken, 'index.html'), '<p>My app</p>');
    expect(await main(['build', dir, '--out', join(taken, 'bundle')], io('/', { env }))).toBe(0);
    const before = await listFiles(taken);
    const out = io('/', { env });
    expect(await main(['site', dir, '--out', taken], out)).toBe(1);
    expect(out.stderr.join('\n')).toMatch(/already holds other files, so kinlight will not replace it\. .*--force/);
    expect(await listFiles(taken)).toEqual(before);
    expect(await readFile(join(taken, 'index.html'), 'utf8')).toBe('<p>My app</p>');
  });

  it('is replaced by build and site when an earlier one wrote it, in this bundle version or another', async () => {
    const dir = await ashdown();
    for (const [command, path] of [['build', 'manifest.json'], ['site', 'bundle/manifest.json']] as const) {
      const out = join(await tempDir(), 'public');
      expect(await main([command, dir, '--out', out], io('/', { env })), command).toBe(0);
      const manifest = JSON.parse(await readFile(join(out, path), 'utf8')) as { version: number };
      await writeFile(join(out, 'stale.txt'), 'x');
      await writeFile(join(out, path), JSON.stringify({ ...manifest, version: manifest.version - 1 }));
      expect(await main([command, dir, '--out', out], io('/', { env })), command).toBe(0);
      expect(await listFiles(out)).not.toContain('stale.txt');
      expect(JSON.parse(await readFile(join(out, path), 'utf8'))).toMatchObject({ version: manifest.version });
    }
  });
});

describe('replacing a folder', () => {
  const owned = async () => true;
  /** Leaves nothing to move into place, as when another program takes the new folder away. */
  const vanishing = (dir: string) => rm(dir, { recursive: true });

  it('puts the old one back when the new one cannot take its place, and says so', async () => {
    const parent = await tempDir();
    const out = join(parent, 'public');
    await replaceDirectory(out, (dir) => writeFile(join(dir, 'a.txt'), 'old'), owned);
    await expect(replaceDirectory(out, vanishing, owned)).rejects.toThrow(/could not be put at .*What was there before is as it was/);
    expect(await readFile(join(out, 'a.txt'), 'utf8')).toBe('old');
    expect(await readdir(parent)).toEqual(['public']);
  });
});
