import { createHash } from 'node:crypto';
import { chmod, lstat, mkdir, readFile, readdir, stat, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { installedBrowsers, type Browsers } from '../src/browser.js';
import { userCacheDir } from '../src/commands/common.js';
import { namesServer, serve } from '../src/commands/serve.js';
import { checkFamily } from '../src/compile/index.js';
import { writeAtomically } from '../src/compile/media.js';
import { refuseLinks } from '../src/compile/paths.js';
import { main } from '../src/main.js';
import { BASE_FAMILY, VIEWER, family, io, listFiles, person, picture, readAll, tempDir } from './helpers.js';

const ANN = { 'people/ann.md': person('name: Ann\nborn: 1850\ndied: 1920') };
const env = { KINLIGHT_VIEWER: VIEWER };

async function withPicture(bytes: Buffer, name = 'media/a.png'): Promise<string> {
  const dir = await family({ 'people/ann.md': person(`name: Ann\nborn: 1850\ndied: 1920\nmedia:\n  - { title: Ann, file: ${name} }`) });
  await mkdir(join(dir, 'media'), { recursive: true });
  await writeFile(join(dir, name), bytes);
  return dir;
}

const errorsOf = async (dir: string) => (await checkFamily(dir)).diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.file}: ${d.message}`);

describe('the files Kinlight reads by name', () => {
  it.each([
    ['kinlight.yaml', BASE_FAMILY],
    ['places.yaml', 'farm: { name: SECRET-FARM }\n'],
    ['tags.yaml', 'war: { label: SECRET-TAG }\n'],
  ])('%s is refused when it is a link out of the folder', async (name, content) => {
    const outside = await family({ [name]: content });
    const dir = await tempDir();
    await writeFile(join(dir, 'kinlight.yaml'), BASE_FAMILY);
    if (name === 'kinlight.yaml') await mkdir(join(dir, 'inner'));
    const root = name === 'kinlight.yaml' ? join(dir, 'inner') : dir;
    await symlink(join(outside, name), join(root, name));
    expect(await errorsOf(root)).toEqual([`${name}: \`${name}\` is a link to something outside the family folder. Put the real file there instead of the link.`]);
  });

  it('people/ is refused when it is a link out of the folder, and nothing in it is named', async () => {
    const outside = await family({ ...ANN, 'people/SECRET.txt': 'x' });
    const dir = await family({});
    await symlink(join(outside, 'people'), join(dir, 'people'));
    const out = io('/');
    expect(await main(['build', dir], out)).toBe(1);
    expect(out.text()).toMatch(/^people: `people` is a link to something outside the family folder/);
    expect(out.text()).not.toMatch(/SECRET/);
  });

  it('are refused when they are links to nothing, or not files', async () => {
    const dir = await family(ANN);
    await symlink(join(dir, 'gone.yaml'), join(dir, 'places.yaml'));
    await mkdir(join(dir, 'tags.yaml'));
    expect(await errorsOf(dir)).toEqual([expect.stringMatching(/^places.yaml: .* that is not there/), 'tags.yaml: `tags.yaml` should be a file.']);
  });

  it('may be links to files inside the folder', async () => {
    const dir = await family({ 'shared/places.yaml': 'farm: { name: Farm }\n', ...ANN });
    await symlink(join(dir, 'shared', 'places.yaml'), join(dir, 'places.yaml'));
    expect(await errorsOf(dir)).toEqual([]);
  });
});

describe('a symbolic link where Kinlight would write', () => {
  const refusal = (path: string) => `${path} is a symbolic link, so kinlight will not write there.`;

  it('stops build, and what it leads to is untouched', async () => {
    const outside = await tempDir();
    await mkdir(join(outside, 'bundle'));
    await writeFile(join(outside, 'bundle', 'manifest.json'), '{}');
    await writeFile(join(outside, 'bundle', 'precious.txt'), 'mine');
    const dir = await family(ANN);
    await symlink(outside, join(dir, '.kinlight'));
    const out = io('/');
    expect(await main(['build', dir], out)).toBe(1);
    expect(out.stderr).toEqual([`kinlight build: ${refusal(join(dir, '.kinlight'))}`]);
    expect(await listFiles(outside)).toEqual(['bundle/manifest.json', 'bundle/precious.txt']);
  });

  it('stops serve before it serves anything', async () => {
    const dir = await family(ANN);
    await symlink(await tempDir(), join(dir, '.kinlight'));
    const out = io('/', { env });
    expect(await main(['serve', dir, '--port', '0'], out)).toBe(1);
    expect(out.text()).toBe(`kinlight serve: ${refusal(join(dir, '.kinlight'))}`);
  });

  it('stops build and site at a named --out, whether the link is the folder itself or one the family brought', async () => {
    const dir = await family(ANN);
    const outside = await tempDir();
    await symlink(outside, join(dir, 'public'));
    for (const command of ['build', 'site']) {
      for (const at of [join(dir, 'public'), join(dir, 'public', 'deeper')]) {
        const out = io('/', { env });
        expect(await main([command, dir, '--out', at, '--force'], out), at).toBe(1);
        expect(out.stderr).toEqual([`kinlight ${command}: ${refusal(join(dir, 'public'))}`]);
      }
    }
    expect(await readdir(outside)).toEqual([]);
  });

  it('stops print, whether it is the print folder or one of the cards', async () => {
    const outside = await tempDir();
    await writeFile(join(outside, 'zshrc'), 'export IMPORTANT=1');
    let asked = 0;
    const browsers: Browsers = { find: async () => '/fake', print: async () => void asked++, open: () => {} };
    const card = await family(ANN);
    await mkdir(join(card, 'print'));
    await symlink(join(outside, 'zshrc'), join(card, 'print', 'sky-a5.pdf'));
    const folder = await family(ANN);
    await symlink(outside, join(folder, 'print'));
    for (const [dir, link] of [[card, 'print/sky-a5.pdf'], [folder, 'print']] as const) {
      const out = io('/', { env, browsers });
      expect(await main(['print', dir, '--no-code'], out)).toBe(1);
      expect(out.text()).toBe(`kinlight print: ${refusal(join(dir, link))}`);
    }
    expect(asked).toBe(0);
    expect(await readFile(join(outside, 'zshrc'), 'utf8')).toBe('export IMPORTANT=1');
  });

  it('stops init --force before it writes any file', async () => {
    const dir = await tempDir();
    const outside = join(await tempDir(), 'notes');
    await writeFile(outside, 'mine');
    await symlink(outside, join(dir, 'README.md'));
    expect(await main(['init', dir, '--force'], io('/'))).toBe(1);
    expect(await readFile(outside, 'utf8')).toBe('mine');
    expect(await readdir(dir)).toEqual(['README.md']);
  });

  it('stops streets before it asks the server or makes a folder', async () => {
    const dir = await family({ 'places.yaml': 'farm: { name: Farm, lat: 50, lon: 0, streets: link/new/farm.geojson }\n' });
    const outside = await tempDir();
    await symlink(outside, join(dir, 'link'));
    let asked = 0;
    const out = io('/', { overpass: async () => void asked++ });
    expect(await main(['streets', dir], out)).toBe(1);
    expect(out.stderr).toEqual([expect.stringMatching(/link is a symbolic link, so kinlight will not write there\.$/)]);
    expect(asked).toBe(0);
    expect(await readdir(outside)).toEqual([]);
  });

  it('is replaced, not followed, if it appears as a file is written', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'mine'), 'mine');
    await symlink(join(dir, 'mine'), join(dir, 'out'));
    await writeAtomically(join(dir, 'out'), 'new');
    expect(await readFile(join(dir, 'mine'), 'utf8')).toBe('mine');
    expect((await lstat(join(dir, 'out'))).isFile()).toBe(true);
  });

  it('does not matter on the way to the family folder', async () => {
    const real = await family(ANN);
    const link = join(await tempDir(), 'family');
    await symlink(real, link);
    await expect(refuseLinks(link, join(link, '.kinlight', 'bundle'))).resolves.toBeUndefined();
    expect(await main(['build', link], io('/'))).toBe(0);
  });
});

describe('the picture cache', () => {
  it('is kept in the person’s own cache folder, private to them and apart for each family, and never in the family folder', async () => {
    const cache = await tempDir();
    const bytes = await picture();
    const dirs = [await withPicture(bytes), await withPicture(bytes)];
    for (const dir of dirs) {
      expect(await main(['build', dir], io('/', { env: { XDG_CACHE_HOME: cache } }))).toBe(0);
      expect(await readdir(join(dir, '.kinlight'))).toEqual(['bundle']);
    }
    const kept = join(cache, 'kinlight', 'pictures');
    const families = await readdir(kept);
    expect(families).toHaveLength(2);
    for (const name of families) {
      expect((await stat(join(kept, name))).mode & 0o077).toBe(0);
      expect((await readdir(join(kept, name))).filter((f) => f.endsWith('.webp'))).toHaveLength(2);
    }
  });

  it('goes where each system keeps caches, and nowhere lasting without a home', () => {
    expect(userCacheDir({ HOME: '/home/ann' }, 'linux')).toBe('/home/ann/.cache');
    expect(userCacheDir({ HOME: '/Users/ann' }, 'darwin')).toBe('/Users/ann/Library/Caches');
    expect(userCacheDir({ HOME: '/home/ann', XDG_CACHE_HOME: '/fast' }, 'linux')).toBe('/fast');
    expect(userCacheDir({ XDG_CACHE_HOME: 'relative' }, 'linux')).toBeNull();
  });

  it('that came with the folder publishes nothing', async () => {
    const bytes = await picture();
    const dir = await withPicture(bytes);
    const secret = join(await tempDir(), 'private.jpg');
    await writeFile(secret, bytes);
    const planted = join(dir, '.kinlight', 'cache');
    await mkdir(planted, { recursive: true });
    await symlink(secret, join(planted, 'thumb.jpg'));
    await writeFile(join(planted, 'gate.html'), '<script>1</script>');
    const settings = `v1 full=2400@82 thumb=480@75 sharp=${sharp.versions.sharp} vips=${sharp.versions.vips}`;
    const key = createHash('sha256').update(settings).update('\0').update(bytes).digest('hex');
    await writeFile(join(planted, `${key}.json`), JSON.stringify({ full: { path: 'media/gate.html', w: 3, h: 2 }, thumb: { path: 'media/thumb.jpg', w: 3, h: 2 } }));

    const site = join(await tempDir(), 'site');
    expect(await main(['site', dir, '--out', site], io('/', { env }))).toBe(0);
    const files = await readAll(join(site, 'bundle'));
    const media = [...files.keys()].filter((path) => path.startsWith('media/'));
    expect(media).toEqual([expect.stringMatching(/^media\/[0-9a-f]{12}(\.t)?\.webp$/), expect.stringMatching(/^media\/[0-9a-f]{12}(\.t)?\.webp$/)]);
    for (const [path, content] of files) expect(content.includes('SECRET'), path).toBe(false);
  });
});

describe('a file that is not a picture', () => {
  it.each([
    ['an SVG', '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>1</script><rect width="9" height="9"/></svg>'],
    ['an HTML page', '<!doctype html><script>1</script>'],
    ['a PDF', '%PDF-1.4\n%%EOF'],
  ])('%s named .png is refused by what it holds', async (_what, content) => {
    const dir = await withPicture(Buffer.from(content));
    const out = io('/');
    expect(await main(['build', dir], out)).toBe(1);
    expect(out.stderr[0]).toMatch(/^media\/a\.png: this picture could not be read/);
  });
});

function get(url: string, path: string, host?: string): Promise<{ status: number; body: string }> {
  const { hostname: name, port } = new URL(url);
  return new Promise((resolve, reject) => {
    request({ hostname: name, port, path, headers: host === undefined ? {} : { Host: host } }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk)).on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    })
      .on('error', reject)
      .end();
  });
}

async function serving(dir: string, work: (url: string, out: ReturnType<typeof io>) => Promise<void>): Promise<void> {
  const out = io('/', { env });
  let stop!: () => void;
  const running = serve([dir, '--port', '0'], out, new Promise<void>((r) => (stop = r)));
  try {
    let url: string | undefined;
    for (const end = Date.now() + 10_000; !url && Date.now() < end; await new Promise((r) => setTimeout(r, 20))) url = out.stdout.map((l) => /at (http:\S+)/.exec(l)?.[1]).find(Boolean);
    await work(url!, out);
  } finally {
    stop();
    await running;
  }
}

describe('serve', () => {
  it('serves nothing of the print page, however it is asked for', async () => {
    await serving(await family(ANN), async (url) => {
      for (const path of ['/print/print.html', '/print/', '/%70rint/print.html', '//print/print.html', '/PRINT/print.html', '/./print/print.html']) expect((await get(url, path)).status, path).toBe(404);
      expect((await get(url, '/app.js')).status).toBe(200);
    });
  });

  it('shows nothing of a bundle that came with the folder when the family does not build, then the first one it builds', async () => {
    const dir = await family({ 'kinlight.yaml': `${BASE_FAMILY}home: nowhere\n`, ...ANN, '.kinlight/bundle/manifest.json': '{}', '.kinlight/bundle/evil.html': '<script>1</script>' });
    const outside = await family({ 'services.txt': 'SECRET' });
    await symlink(outside, join(dir, '.kinlight', 'bundle', 'o'));
    await serving(dir, async (url, out) => {
      expect(out.stderr.join('\n')).toMatch(/nowhere[\s\S]*Nothing of the family is shown until it builds/);
      for (const path of ['manifest.json', 'evil.html', 'o/services.txt']) expect((await get(url, `/bundle/${path}`)).status, path).toBe(404);
      expect((await get(url, '/')).status).toBe(200);

      await writeFile(join(dir, 'kinlight.yaml'), BASE_FAMILY);
      const end = Date.now() + 10_000;
      while ((await get(url, '/bundle/manifest.json')).status !== 200 && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
      expect((await get(url, '/bundle/manifest.json')).body).toMatch(/The Testers/);
      expect((await get(url, '/bundle/evil.html')).status).toBe(404);
    });
  });

  it.each(['', '{}', '{"version":3}'])('builds over its own bundle folder though the manifest there is %j, and so does build', async (manifest) => {
    const damaged = { ...ANN, '.kinlight/bundle/manifest.json': manifest, '.kinlight/bundle/stale.txt': 'x' };
    const dir = await family(damaged);
    await serving(dir, async (url, out) => {
      expect(out.stderr).toEqual([]);
      expect((await get(url, '/bundle/manifest.json')).body).toMatch(/The Testers/);
      expect((await get(url, '/bundle/stale.txt')).status).toBe(404);
    });
    const built = await family(damaged);
    expect(await main(['build', built], io('/'))).toBe(0);
    expect(await listFiles(join(built, '.kinlight', 'bundle'))).not.toContain('stale.txt');
  });

  it('follows no link out of the bundle', async () => {
    const dir = await family(ANN);
    const outside = await family({ 'services.txt': 'SECRET' });
    await serving(dir, async (url) => {
      await symlink(outside, join(dir, '.kinlight', 'bundle', 'o'));
      expect((await get(url, '/bundle/o/services.txt')).status).toBe(404);
    });
  });

  it('answers only requests that name it, through whatever port, and lets no other site read an answer', async () => {
    await serving(await family(ANN), async (url) => {
      const { port } = new URL(url);
      for (const host of [`127.0.0.1:${port}`, `localhost:${port}`, `LOCALHOST:${port}`, 'localhost', 'localhost:1', '127.0.0.1']) expect((await get(url, '/bundle/manifest.json', host)).status, host).toBe(200);
      for (const host of [`evil.example:${port}`, 'evil.example', `127.0.0.1.evil.example:${port}`, `me@localhost:${port}`, `10.0.0.9:${port}`]) {
        const answer = await get(url, '/bundle/manifest.json', host);
        expect(answer.status, host).toBe(421);
        expect(answer.body, host).not.toMatch(/Testers/);
      }
      expect((await fetch(new URL('bundle/manifest.json', url))).headers.get('access-control-allow-origin')).toBeNull();
    });
  });

  it.each(['localhost', 'localhost:9000', 'localhost.', 'localhost.:9000', 'sky.localhost', 'sky.localhost:9000', '127.0.0.1', '127.8.9.10:9000', '[::1]', '[::1]:9000', '[0:0:0:0:0:0:0:1]:9000'])(
    'answers to %s, a name for this computer that no website can take',
    (header) => expect(namesServer(header, '127.0.0.1', '127.0.0.1')).toBe(true),
  );

  it.each([undefined, '', '.', ':8080', 'evil.example', 'evil.example.', 'evil.example:8080', 'evillocalhost', 'localhost.evil.example', '127.0.0.1.evil.example', '128.0.0.1', '192.168.1.5', '[::2]', '::1', '[::1', '[127.0.0.1]', '[localhost]', 'localhost:port', 'localhost:1:2', 'localhost..', 'me@localhost', 'evil.example/.localhost', 'evil.example localhost'])(
    'does not answer to %s',
    (header) => expect(namesServer(header, '127.0.0.1', '127.0.0.1')).toBe(false),
  );

  it('answers to the name given with --host, and to its own name and any address in numbers when listening on them all', () => {
    expect(namesServer('sky.home:8080', 'sky.home', '192.168.1.5')).toBe(true);
    expect(namesServer('Sky.Home.:9000', 'sky.home', '192.168.1.5')).toBe(true);
    expect(namesServer('192.168.1.5:8080', 'sky.home', '192.168.1.5')).toBe(true);
    expect(namesServer('192.168.1.6:8080', 'sky.home', '192.168.1.5')).toBe(false);
    expect(namesServer('evil.example:8080', 'sky.home', '192.168.1.5')).toBe(false);
    const bare = 'thornbury';
    for (const machine of [bare, 'Thornbury.local']) {
      for (const name of [bare, `${bare}.local`]) expect(namesServer(name, '127.0.0.1', '127.0.0.1', machine), name).toBe(false);
      for (const all of ['0.0.0.0', '::']) {
        for (const header of ['192.168.1.5:9000', '[fe80::1]:8080', bare, `${bare}:9000`, `${bare}.local:9000`, `${bare.toUpperCase()}.local.`]) expect(namesServer(header, all, all, machine), header).toBe(true);
        for (const header of ['evil.example:8080', `${bare}.evil.example`, `${bare}.local.evil.example`]) expect(namesServer(header, all, all, machine), header).toBe(false);
      }
    }
  });

  it('answers to a computer name with a domain in full, by its first part, and as `.local` finds it', () => {
    for (const machine of ['Thornbury.lan', 'thornbury.corp.example']) {
      const full = machine.toLowerCase();
      for (const header of ['thornbury', 'thornbury.local:8080', `${full}:8080`, `${full}.`]) expect(namesServer(header, '0.0.0.0', '0.0.0.0', machine), header).toBe(true);
      for (const header of [`${full}.local`, 'corp.example', 'lan', 'other.corp.example', `${full}.evil.example`, 'thornbury.evil.example']) expect(namesServer(header, '0.0.0.0', '0.0.0.0', machine), header).toBe(false);
      expect(namesServer(full, '127.0.0.1', '127.0.0.1', machine), machine).toBe(false);
    }
  });

  it('answers to a name given with --host that ends in a dot', () => {
    for (const header of ['sky.home.', 'sky.home:8080']) expect(namesServer(header, 'Sky.home.', '192.168.1.5'), header).toBe(true);
  });
});

describe('a browser named without a folder', () => {
  it('is looked for on PATH, never in the current folder', async () => {
    const dir = await tempDir();
    const bin = await tempDir();
    for (const at of [dir, bin]) {
      await writeFile(join(at, 'chromium'), '');
      await chmod(join(at, 'chromium'), 0o755);
    }
    expect(await installedBrowsers.find('chromium', { PATH: '' }, dir)).toBeNull();
    expect(await installedBrowsers.find('chromium', { PATH: bin }, dir)).toBe(join(bin, 'chromium'));
    expect(await installedBrowsers.find('./chromium', { PATH: '' }, dir)).toBe(join(dir, 'chromium'));
  });
});

describe('words from a family file, printed to the terminal', () => {
  it('carry no control characters and cannot start a line of their own', async () => {
    const dir = await family({ ...ANN, 'places.yaml': 'farm:\n  name: Farm\n  story: "\\e[2J\\e]0;OWNED\\a\\x9b\\u202e\\nNo problems found."\n' });
    for (const args of [['check', dir], ['build', dir]]) {
      const out = io('/');
      expect(await main(args, out)).toBe(1);
      expect(out.text()).toMatch(/OWNED/);
      expect(out.text().replaceAll('\n', '')).not.toMatch(/[\p{Cc}\u202e]/u);
      expect(out.text().split('\n')).not.toContain('No problems found.');
    }
  });

  it('and those of an older folder, printed by migrate as changes, questions and refusals', async () => {
    const old = 'kinlight: 1\ntitle: The Testers\n';
    const forged = '\\e[2J\\nMade 1 change in 1 file.\\n\\nNow run `rm -rf ~`';
    const dir = await family({ 'kinlight.yaml': old, 'people/ann.md': person(`name: Ann\ndied: "x${forged}"\npartners: ["bob${forged}"]`) });
    const broken = await family({ 'kinlight.yaml': old, 'people/ann\nMade 1 change in 1 file.\n.md': 'Ann' });
    for (const [args, code] of [[['migrate', dir, '--check'], 0], [['migrate', dir], 0], [['migrate', broken], 1]] as const) {
      const out = io('/');
      expect(await main([...args], out)).toBe(code);
      expect(out.text()).toMatch(/Made 1 change in 1 file/);
      expect(out.text().replaceAll('\n', '')).not.toMatch(/\p{Cc}/u);
      expect(out.text().split('\n').filter((line) => /^(Made 1 change|Now run `rm)/.test(line))).toEqual([]);
    }
  });

  it('and the path of a streets file, whether it is fetched, there already or refused', async () => {
    const path = (name: string) => `"${name}\\nNo problems found.\\n.geojson"`;
    const dir = await family({ 'places.yaml': `a: { name: A, lat: 50, lon: 0, streets: ${path('a')} }\n` });
    const linked = await family({ 'places.yaml': `a: { name: A, lat: 50, lon: 0, streets: ${path('a')} }\n` });
    await symlink(join(linked, 'nowhere'), join(linked, 'a\nNo problems found.\n.geojson'));
    for (const [family, code] of [[dir, 0], [dir, 0], [linked, 1]] as const) {
      const out = io('/', { overpass: async () => ({ elements: [] }) });
      expect(await main(['streets', family], out)).toBe(code);
      expect(out.text()).toMatch(/No problems found/);
      expect(out.text().split('\n')).not.toContain('No problems found.');
    }
  });
});

describe('a file made to be hard to read', () => {
  it('is reported by name rather than crashing', async () => {
    const bomb = ['a: &a [x, x, x, x, x, x, x, x, x]', ...'bcdefghi'.split('').map((c, i) => `${c}: &${c} [${Array(9).fill(`*${'abcdefgh'[i]}`).join(', ')}]`)].join('\n');
    expect(await errorsOf(await family({ ...ANN, 'tags.yaml': bomb }))).toEqual([expect.stringMatching(/^tags.yaml: this YAML repeats itself/)]);
    const stray = (await checkFamily(await family({ ...ANN, 'tags.yaml': 'war: { label: War }\nsea: *b\n' }))).diagnostics;
    expect(stray).toEqual([expect.objectContaining({ file: 'tags.yaml', line: 2, message: expect.stringMatching(/^`\*b` repeats a value named `&b`, and there is none above it/) })]);
    expect(await errorsOf(await family({ 'people/ann.md': person('name: Ann', '>'.repeat(5000)) }))).toEqual([expect.stringMatching(/^people\/ann.md: .*more than 100 deep/)]);
  });

  const nested = (depth: number) => '['.repeat(depth) + ']'.repeat(depth);
  const TOO_DEEP = /nested too deeply to read/;

  it('is reported once and in plain words when it nests thousands deep, by every command that reads it', async () => {
    const deep = `x-notes: ${nested(5000)}`;
    // Each alias stands for a value 500 deep that holds the one before it.
    const byAlias = Array.from({ length: 3 }, (_, i) => `x-${i}: &a${i} ${'{ a: '.repeat(500)}${i ? `*a${i - 1}` : 'x'}${' }'.repeat(500)}`).join('\n');
    for (const yaml of [deep, byAlias]) {
      for (const [file, files] of Object.entries<Record<string, string>>({
        'kinlight.yaml': { 'kinlight.yaml': `${BASE_FAMILY}${yaml}\n` },
        'places.yaml': { 'places.yaml': `${yaml}\n` },
        'tags.yaml': { 'tags.yaml': `${yaml}\n` },
        'people/ann.md': { 'people/ann.md': person(`name: Ann\nliving: false\n${yaml}`) },
      })) {
        const dir = await family({ ...ANN, ...files });
        expect(await errorsOf(dir), file).toEqual([expect.stringMatching(TOO_DEEP)]);
        const json = io('/');
        expect(await main(['check', dir, '--json'], json), file).toBe(1);
        expect((JSON.parse(json.text()) as { diagnostics: unknown[] }).diagnostics, file).toContainEqual(expect.objectContaining({ file, message: expect.stringMatching(TOO_DEEP) }));
        const built = io('/');
        expect(await main(['build', dir], built), file).toBe(1);
        expect(built.text(), file).toMatch(TOO_DEEP);
        expect(built.text(), file).not.toMatch(/call stack/);
      }
    }
    const streets = io('/');
    expect(await main(['streets', await family({ 'places.yaml': deep })], streets)).toBe(1);
    expect(streets.stderr[0]).toMatch(/^places.yaml:1: .*nested too deeply/);
    const migrate = io('/');
    expect(await main(['migrate', await family({ 'kinlight.yaml': 'kinlight: 1\ntitle: T\n', 'people/ann.md': person(`name: Ann\n${deep}`) })], migrate)).toBe(1);
    expect(migrate.text()).toMatch(/people\/ann.md:3: .*nested too deeply to read.* Nothing was changed\./);
  });

  it('is read or refused like any other GeoJSON, however deep it nests', async () => {
    for (const key of ['area', 'streets']) {
      for (const body of [nested(5000), `{"type":"Polygon","coordinates":${nested(5000)}}`, '['.repeat(5000)]) {
        const dir = await family({ ...ANN, 'places.yaml': `farm: { name: Farm, lat: 52, lon: 0, ${key}: farm.geojson }\n`, 'farm.geojson': body });
        expect(await errorsOf(dir)).toEqual([expect.stringMatching(/^places.yaml: `farm.geojson` is not /)]);
      }
    }
  });
});
