// Takes the pictures in this book and the README's tour from the running viewer, and writes them
// to docs/src/images. Run from anywhere in a checkout:
//   nix develop -c node docs/tools/capture.mjs [name…]     every still, or only those named
//   nix develop -c node docs/tools/capture.mjs --tour      the animated tour
// `--list` names the stills. `--out <dir>` writes somewhere else.
//
// CHROME is the Chrome or Chromium to run, when it is not in a usual place. PORT is the first of
// two free ports to use, 8780 unless set. The tour also needs ffmpeg and gifsicle: FFMPEG and
// GIFSICLE name them, else they are taken from PATH, else from Nix.
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { launch } from './browser.mjs';
import { recordTour } from './tour.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DESKTOP = { width: 1280, height: 800, scale: 2 };
const PHONE = { width: 390, height: 844, scale: 2, touch: true };
const MAX_BYTES = 350 * 1024;
/** The width a page of the book gives a picture, in CSS pixels. A crop is made at least this wide so its words keep their size. */
const COLUMN = 720;

/** The skies the pictures show. The example family wherever it can; `two` is the viewer's invented family with two constellations and old maps. */
const SKIES = {
  roosevelt: { family: join(REPO, 'examples', 'roosevelt') },
  two: { bundle: join(REPO, 'packages', 'viewer', 'dev', 'public', 'bundle') },
  first: { init: true },
};

const enter = (page) => page.click('.splash .enter');

const search = async (page, text) => {
  await page.click('#find');
  await page.type(text);
  await page.see('#find-results [role=option]');
};

const zoom = async (page, direction, times) => {
  for (let i = 0; i < times; i++) await page.click(`.zoom [aria-label="Zoom ${direction}"]`);
};

/** Follows a place's panel to one of its old maps, and waits for the scan to be drawn. */
const oldMap = async (page, place, title) => {
  await page.click('.places button', place);
  await page.click('.panel .chips button', title);
  await page.see('.credit p', 'Old map');
};

const drag = (x, y, dx, dy) => (page) => page.drag({ x, y }, { x: dx, y: dy });

/** The run of a panel's sections from one heading to the end of another, scrolled into view, with some of the sky beside it. */
const sections = (from, to = from) => async (page) => {
  const box = await page.run(
    (from, to) => {
      const panel = document.querySelector('.panel');
      const headings = [...panel.querySelectorAll('h3')];
      const at = (name) => headings.findIndex((h) => h.textContent.trim() === name);
      const [first, last] = [at(from), at(to)];
      if (first < 0 || last < first) return `the panel has no "${first < 0 ? from : to}" heading there`;
      panel.scrollTop += headings[first].getBoundingClientRect().top - 24;
      const top = headings[first].getBoundingClientRect().top - 22;
      const next = headings[last + 1];
      const bottom = next ? next.getBoundingClientRect().top - 12 : panel.querySelector('.body').lastElementChild.getBoundingClientRect().bottom + 24;
      if (bottom > innerHeight) return `"${from}" to "${to}" needs a window ${Math.ceil(bottom - innerHeight)} pixels taller`;
      return { top, bottom, right: innerWidth };
    },
    from,
    to,
  );
  if (typeof box === 'string') throw new Error(box);
  await page.settle();
  return { x: box.right - COLUMN, y: Math.max(0, box.top), width: COLUMN, height: box.bottom - Math.max(0, box.top) };
};

const part = (x, y, width, height) => () => ({ x, y, width, height });

/**
 * Every still. `sky` is one of SKIES, `address` what follows its address, `size` the window,
 * `steps` what a visitor does to reach the view, `crop` the part of the window to keep. The page is
 * left to settle after each step.
 */
const PICTURES = [
  { name: 'sky', sky: 'roosevelt', size: DESKTOP, steps: [enter] },
  { name: 'sky-dome', sky: 'roosevelt', size: DESKTOP, steps: [enter, (p) => p.click('.legend button')] },
  {
    name: 'sky-tree',
    sky: 'roosevelt',
    address: '?p=theodore-roosevelt',
    size: DESKTOP,
    steps: [(p) => p.click('.modes button', 'Tree')],
  },
  { name: 'person-panel', sky: 'roosevelt', address: '?p=theodore-roosevelt', size: DESKTOP, crop: part(580, 0, 700, 800) },
  { name: 'how-we-know', sky: 'two', address: '?p=nell-thorne', size: { ...DESKTOP, height: 1000 }, crop: sections('How we know') },
  { name: 'evidence-panel', sky: 'roosevelt', address: '?p=jacobus-roosevelt-1692', size: { ...DESKTOP, height: 1000 }, crop: sections('How we know', 'Sources') },
  { name: 'pictures-and-papers', sky: 'roosevelt', address: '?p=franklin-d-roosevelt', size: { ...DESKTOP, height: 1200 }, crop: sections('Pictures and papers') },
  { name: 'search', sky: 'roosevelt', size: DESKTOP, steps: [enter, (p) => search(p, 'bull')], crop: part(0, 0, 760, 560) },
  {
    name: 'view-as',
    sky: 'roosevelt',
    size: DESKTOP,
    steps: [
      enter,
      (p) => p.choose('.options select', 'Quentin Roosevelt'),
      (p) => p.click('.panel .close'),
      (p) => search(p, 'Franklin D. Roosevelt'),
      (p) => p.click('#find-results [role=option]', 'Franklin D. Roosevelt'),
      (p) => zoom(p, 'out', 3),
      drag(300, 450, 230, 90),
    ],
  },
  { name: 'threads', sky: 'roosevelt', size: DESKTOP, steps: [enter, (p) => p.click('.filters .chip', 'Presidents')], crop: part(0, 0, 900, 660) },
  { name: 'view-as-setting', sky: 'roosevelt', size: DESKTOP, steps: [enter, (p) => p.hover(1045, 177)], crop: part(560, 0, 720, 380) },
  { name: 'names-and-colors', sky: 'roosevelt', size: DESKTOP, steps: [enter, (p) => p.click('.options button', 'Color')], crop: part(400, 0, 880, 620) },
  { name: 'land', sky: 'roosevelt', size: DESKTOP, steps: [enter, (p) => p.click('.down button'), (p) => p.see('.options button', 'Every path')] },
  {
    name: 'land-nesting',
    sky: 'two',
    address: '?c=wrenfield&v=land',
    size: DESKTOP,
    steps: [enter, (p) => p.click('.places button', 'Brannoc Down'), (p) => zoom(p, 'in', 1)],
  },
  { name: 'place-panel', sky: 'roosevelt', address: '?v=land&at=springwood', size: DESKTOP, steps: [enter] },
  { name: 'person-path', sky: 'roosevelt', address: '?v=land&p=franklin-d-roosevelt', size: DESKTOP },
  {
    name: 'old-map',
    sky: 'two',
    address: '?c=wrenfield&v=land',
    size: DESKTOP,
    steps: [enter, (p) => oldMap(p, 'Gullhaven', 'The Estuary and its parishes')],
  },
  {
    name: 'old-map-fitted',
    sky: 'two',
    address: '?c=wrenfield&v=land',
    size: DESKTOP,
    steps: [
      enter,
      (p) => oldMap(p, 'Gullhaven', 'The Estuary and its parishes'),
      (p) => p.click('.options input[type=range]', undefined, 0.35),
      (p) => zoom(p, 'in', 1),
    ],
    crop: part(0, 0, 840, 640),
  },
  {
    name: 'kinds',
    sky: 'roosevelt',
    address: '?v=land',
    size: DESKTOP,
    steps: [enter, (p) => p.click('.places h2 button', 'Long Island'), (p) => p.click('.options button', 'Kinds'), (p) => p.click('.kinds .only[aria-label*="cemeteries"]')],
  },
  { name: 'choose-a-family', sky: 'two', size: DESKTOP, steps: [(p) => p.see('.chooser .card')], crop: part(240, 20, 800, 680) },
  { name: 'crossing-marker', sky: 'two', address: '?p=mira-wrenfield', size: DESKTOP, steps: [(p) => zoom(p, 'out', 1)] },
  { name: 'constellations-overview', sky: 'two', address: '?c=wrenfield', size: DESKTOP, steps: [enter, (p) => zoom(p, 'out', 5), drag(900, 600, -270, 0)] },
  { name: 'phone-sky', sky: 'roosevelt', size: PHONE, steps: [enter] },
  { name: 'phone-panel', sky: 'roosevelt', address: '?p=eleanor-roosevelt', size: PHONE },
  { name: 'first-sky', sky: 'first', size: DESKTOP, steps: [enter] },
];

const TYPES = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => (said += chunk));
    child.once('error', reject);
    child.once('exit', (status) => (status === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} failed:\n${said}`))));
  });
}

/** Builds the viewer, the command and every sky, each in a folder of its name under `root`. */
async function buildSkies(root) {
  await run('npm', ['run', 'build', '-w', '@kinlight/viewer', '-w', 'kinlight']);
  const kinlight = (...args) => run(process.execPath, [join(REPO, 'packages', 'cli', 'dist', 'kinlight.js'), ...args]);
  for (const [name, { family, bundle, init }] of Object.entries(SKIES)) {
    const out = join(root, 'site', name);
    if (bundle) {
      await cp(join(REPO, 'packages', 'viewer', 'dist'), out, { recursive: true });
      await cp(bundle, join(out, 'bundle'), { recursive: true });
      continue;
    }
    const folder = join(root, 'families', name);
    if (init) await kinlight('init', folder);
    else await cp(family, folder, { recursive: true, filter: (path) => basename(path) !== '.kinlight' });
    await kinlight('site', folder, '--out', out);
  }
}

function serve(root, port) {
  const server = createServer(async (request, response) => {
    if (request.url === '/favicon.ico') return response.writeHead(204).end();
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
    const file = join(root, path.endsWith(sep) ? join(path, 'index.html') : path);
    try {
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      // The viewer asks for kinlight.json and does without it: an empty one keeps a real missing file apart from that.
      if (path.endsWith('/kinlight.json')) response.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
      else response.writeHead(404).end();
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', (error) => reject(new Error(`cannot listen on port ${port}: ${error.message}. Set PORT to another.`)));
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

/** The largest of a few sizes of a PNG, in at most 256 colors, that is under MAX_BYTES. */
async function fitting(png) {
  const { width } = await sharp(png).metadata();
  for (const share of [1, 0.875, 0.75, 0.625, 0.5]) {
    const small = await sharp(png)
      .resize({ width: Math.round(width * share) })
      .png({ palette: true, quality: 95, effort: 10, dither: 0.6 })
      .toBuffer();
    if (small.length <= MAX_BYTES) return small;
  }
  throw new Error(`the picture is over ${MAX_BYTES / 1024} KB even at half size; crop it`);
}

async function take(browser, origin, picture, out) {
  const page = await browser.open(picture.size);
  try {
    await page.goto(`${origin}/${picture.sky}/${picture.address ?? ''}`);
    await page.see('canvas.sky, canvas.ground, .chooser');
    await page.settle();
    for (const step of picture.steps ?? []) {
      await step(page);
      await page.settle();
    }
    const clip = await picture.crop?.(page);
    const png = await fitting(await page.shot(clip));
    page.check();
    const file = join(out, `${picture.name}.png`);
    await writeFile(file, png);
    const { width, height } = await sharp(png).metadata();
    console.log(`${picture.name}.png  ${width}×${height}  ${Math.round(png.length / 1024)} KB`);
  } finally {
    await page.close();
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { list: { type: 'boolean' }, out: { type: 'string' }, tour: { type: 'boolean' } },
  });
  if (values.list) return console.log(PICTURES.map((p) => p.name).join('\n'));
  const unknown = positionals.filter((name) => !PICTURES.some((p) => p.name === name));
  if (unknown.length) throw new Error(`no picture is called ${unknown.join(' or ')}; --list names them all`);
  const wanted = positionals.length ? PICTURES.filter((p) => positionals.includes(p.name)) : PICTURES;
  const out = resolve(values.out ?? join(REPO, 'docs', 'src', 'images'));
  const port = Number(process.env.PORT ?? 8780);
  const origin = `http://127.0.0.1:${port}`;

  const root = await mkdtemp(join(tmpdir(), 'kinlight-pictures-'));
  let server;
  let browser;
  const failed = [];
  try {
    await mkdir(out, { recursive: true });
    console.log('Building the skies…');
    await buildSkies(root);
    server = await serve(join(root, 'site'), port);
    browser = await launch(port + 1);
    if (values.tour) {
      const file = join(out, 'tour.gif');
      const seconds = await recordTour(browser, `${origin}/roosevelt/`, join(root, 'frames'), file);
      console.log(`tour.gif  ${seconds.toFixed(1)} s  ${Math.round((await stat(file)).size / 1024)} KB`);
    } else {
      for (const picture of wanted) {
        await take(browser, origin, picture, out).catch((error) => {
          failed.push(picture.name);
          console.error(`${picture.name}: ${error.message}`);
        });
      }
    }
  } finally {
    await browser?.stop();
    server?.closeAllConnections();
    server?.close();
    await rm(root, { recursive: true, force: true });
  }
  if (failed.length) throw new Error(`not taken: ${failed.join(', ')}`);
}

main().catch((error) => {
  console.error(`capture: ${error.message}`);
  process.exitCode = 1;
});
