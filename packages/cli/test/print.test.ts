import { cp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BrowserError, usualPlaces, type Browsers, type PrintJob } from '../src/browser.js';
import { parseBleed, parseSize } from '../src/cardsize.js';
import { print } from '../src/commands/print.js';
import { main } from '../src/main.js';
import { VIEWER, family, io, listFiles, person, tempDir } from './helpers.js';

const SITE = 'https://sky.example.org';

const TWO_FAMILIES = {
  'kinlight.yaml': `kinlight: 2
title: Marsh and Thorne
constellations:
  - { id: marsh, title: The Marshes, anchor: arthur }
  - { id: thorne, title: The Thornes, anchor: rose }
`,
  'people/arthur.md': person('name: Arthur Marsh'),
  'people/rose.md': person('name: Rose Thorne'),
};
const ONE_FAMILY = { 'people/ann.md': person('name: Ann') };

/** Browsers that write a stand-in for each card and keep what they were asked. */
function fake(overrides: Partial<Browsers> = {}) {
  const jobs: PrintJob[] = [];
  const named: (string | undefined)[] = [];
  const opened: string[] = [];
  const browsers: Browsers = {
    find: async (name) => {
      named.push(name);
      return '/fake/browser';
    },
    print: async (_browser, list) => {
      for (const job of list) {
        expect((await fetch(job.url)).status).toBe(200);
        expect((await fetch(new URL('/bundle/manifest.json', job.url))).status).toBe(200);
        jobs.push(job);
        await writeFile(job.pdf, 'pdf');
        await writeFile(job.png, 'png');
      }
    },
    open: (url) => opened.push(url),
    ...overrides,
  };
  return { browsers, jobs, named, opened };
}

function run(args: string[], browsers: Browsers, env: NodeJS.ProcessEnv = {}) {
  const out = io('/', { browsers, env: { KINLIGHT_VIEWER: VIEWER, ...env } });
  return main(['print', ...args], out).then((code) => ({ code, out }));
}

const asked = (job: PrintJob) => Object.fromEntries(new URL(job.url).searchParams);

describe('a card’s size', () => {
  it('is a name or a measure, turned landscape', () => {
    expect(parseSize('half-letter')).toEqual({ label: 'half-letter', width: 8.5, height: 5.5 });
    expect(parseSize('Postcard')).toEqual({ label: 'postcard', width: 6, height: 4 });
    expect(parseSize('5x7in')).toEqual({ label: '7x5in', width: 7, height: 5 });
    expect(parseSize('A5')).toMatchObject({ label: 'a5', width: expect.closeTo(8.268, 3), height: expect.closeTo(5.827, 3) });
    expect(parseSize('180x120mm')).toMatchObject({ label: '180x120mm', width: expect.closeTo(7.087, 3), height: expect.closeTo(4.724, 3) });
  });

  it('is refused with the reason when it is unreadable, too small or too large', () => {
    for (const text of ['', 'a7', '7x5', '7in', '7x5cm', '-7x5in', 'constructor']) expect(parseSize(text), text).toMatch(/is not a size/);
    expect(parseSize('4x3in')).toMatch(/too small/);
    expect(parseSize('30x20in')).toMatch(/too large/);
  });

  it('takes a bleed in inches or millimeters', () => {
    expect(parseBleed('0.125in')).toBe(0.125);
    expect(parseBleed('.125in')).toBe(0.125);
    expect(parseBleed('3mm')).toBeCloseTo(0.118, 3);
    for (const text of ['', '3', '0mm', '-3mm', '2in', '3cm']) expect(parseBleed(text), text).toMatch(/is not a bleed/);
  });
});

describe('print', () => {
  it('writes a card of each constellation at each size, with and without bleed, into the family’s print folder', async () => {
    const dir = await family(TWO_FAMILIES);
    const { browsers, jobs } = fake();
    const { code } = await run([dir, '--url', SITE, '--size', 'a5', '--size', '7x5in', '--bleed', '0.125in'], browsers);
    expect(code).toBe(0);
    const names = ['marsh', 'thorne'].flatMap((id) => ['7x5in', '7x5in-bleed', 'a5', 'a5-bleed'].flatMap((size) => [`${id}-${size}.pdf`, `${id}-${size}.png`]));
    expect((await listFiles(join(dir, 'print'))).sort()).toEqual(names.sort());
    const bleed = jobs.find((job) => job.pdf.endsWith('thorne-7x5in-bleed.pdf'))!;
    expect(asked(bleed)).toEqual({ c: 'thorne', w: '7', h: '5', bleed: '0.125', url: SITE });
    expect([bleed.width, bleed.height]).toEqual([7.25, 5.25]);
  });

  it('writes one a5 card named sky for a family without constellations', async () => {
    const dir = await family(ONE_FAMILY);
    const out = join(await tempDir(), 'cards');
    const { browsers, jobs } = fake();
    expect((await run([dir, '--url', SITE, '--out', out], browsers)).code).toBe(0);
    expect(await listFiles(out)).toEqual(['sky-a5.pdf', 'sky-a5.png']);
    expect(asked(jobs[0]!)).not.toHaveProperty('c');
  });

  it('prints only the constellations named, with their own title and subtitle when given', async () => {
    const dir = await family(TWO_FAMILIES);
    const { browsers, jobs } = fake();
    expect((await run([dir, '--url', SITE, '--constellation', 'thorne', '--title', 'Rose & co', '--subtitle', ''], browsers)).code).toBe(0);
    expect(jobs.map(asked)).toEqual([expect.objectContaining({ c: 'thorne', title: 'Rose & co', subtitle: '' })]);
    const both = await run([dir, '--url', SITE, '--title', 'Rose'], browsers);
    expect(both.code).toBe(2);
    expect(both.out.text()).toMatch(/--constellation/);
    const unknown = await run([dir, '--url', SITE, '--constellation', 'nobody'], browsers);
    expect(unknown.code).toBe(1);
    expect(unknown.out.text()).toMatch(/`nobody`.*`marsh`, `thorne`/);
  });

  it('needs the site’s address unless the code is left off', async () => {
    const dir = await family(ONE_FAMILY);
    const { browsers, jobs } = fake();
    const without = await run([dir], browsers);
    expect(without.code).toBe(2);
    expect(without.out.text()).toMatch(/--url/);
    expect((await run([dir, '--no-code'], browsers)).code).toBe(0);
    expect(asked(jobs[0]!)).not.toHaveProperty('url');
  });

  it('gives the page the site’s address with its scheme and host in lowercase, and its path as written', async () => {
    const { browsers, jobs } = fake();
    expect((await run([await family(ONE_FAMILY), '--url', 'HTTPS://Sky.Example.org:8443/Our-Sky'], browsers)).code).toBe(0);
    expect(asked(jobs[0]!).url).toBe('https://sky.example.org:8443/Our-Sky');
  });

  it('refuses an address a code should not hold', async () => {
    const { browsers, jobs } = fake();
    for (const url of ['sky.example.org', 'ftp://sky.example.org', `${SITE}?c=marsh`, `${SITE}/#top`, 'https://ann:secret@sky.example.org']) {
      expect((await run(['/nowhere', '--url', url], browsers)).code, url).toBe(2);
    }
    expect(jobs).toEqual([]);
  });

  it('prints nothing for a family with errors', async () => {
    const dir = await family({ 'people/ann.md': person('name: Ann\nfather: ghost') });
    const { browsers, jobs } = fake();
    const { code, out } = await run([dir, '--url', SITE], browsers);
    expect(code).toBe(1);
    expect(out.text()).toMatch(/ghost/);
    expect(jobs).toEqual([]);
  });

  it('uses the browser named by --browser, then by CHROME, and fails when it is not there', async () => {
    const dir = await family(ONE_FAMILY);
    const { browsers, named } = fake();
    await run([dir, '--url', SITE, '--browser', '/my/chrome'], browsers, { CHROME: '/env/chrome' });
    await run([dir, '--url', SITE], browsers, { CHROME: '/env/chrome' });
    await run([dir, '--url', SITE], browsers);
    expect(named).toEqual(['/my/chrome', '/env/chrome', undefined]);
    const missing = await run([dir, '--url', SITE, '--browser', '/my/chrome'], fake({ find: async () => null }).browsers);
    expect(missing.code).toBe(1);
    expect(missing.out.text()).toMatch(/\/my\/chrome/);
  });

  it('says why when a card could not be drawn', async () => {
    const dir = await family(ONE_FAMILY);
    const { browsers } = fake({
      print: async () => {
        throw new BrowserError('The address is too long');
      },
    });
    const { code, out } = await run([dir, '--url', SITE], browsers);
    expect(code).toBe(1);
    expect(out.stderr).toEqual(['kinlight print: The address is too long']);
  });

  it('serves the cards to print by hand when there is no browser, and opens them on --open, until stopped', async () => {
    const dir = await family(ONE_FAMILY);
    for (const open of [false, true]) {
      const { browsers, jobs, opened } = fake(open ? {} : { find: async () => null });
      const out = io('/', { browsers, env: { KINLIGHT_VIEWER: VIEWER } });
      let stop!: () => void;
      const stopped = new Promise<void>((r) => (stop = r));
      const running = print([dir, '--url', SITE, ...(open ? ['--open'] : [])], out, stopped);
      await expect.poll(() => out.stdout.at(-1), { timeout: 10_000 }).toMatch(/Ctrl\+C/);
      expect(out.text()).toMatch(/Save as PDF/);
      const url = /sky-a5\.pdf: (http:\S+)/.exec(out.text())![1]!;
      expect((await fetch(url)).status).toBe(200);
      expect(opened).toEqual(open ? [url] : []);
      stop();
      expect(await running).toBe(0);
      await expect(fetch(url)).rejects.toThrow();
      expect(jobs).toEqual([]);
    }
  });

  it('says how to build a viewer that has no print page', async () => {
    const viewer = join(await tempDir(), 'viewer');
    await cp(VIEWER, viewer, { recursive: true });
    await rm(join(viewer, 'print'), { recursive: true });
    const { code, out } = await run([await family(ONE_FAMILY), '--url', SITE, '--viewer', viewer], fake().browsers);
    expect(code).toBe(1);
    expect(out.text()).toMatch(/no print page/);
  });
});

describe('looking for a browser', () => {
  it('tries the usual places on each system', () => {
    expect(usualPlaces('darwin', {}, '/Users/ann')[0]).toBe('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
    expect(usualPlaces('linux', { PATH: '/usr/bin' }, '/home/ann')).toEqual(expect.arrayContaining(['/usr/bin/google-chrome', '/usr/bin/chromium']));
    expect(usualPlaces('win32', { PROGRAMFILES: 'C:\\Program Files' }, 'C:\\Users\\ann').some((path) => path.includes('msedge.exe'))).toBe(true);
  });
});
