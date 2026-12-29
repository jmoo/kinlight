// Draws the development family's two invented old maps, writes them into dev/public/bundle/media,
// and sets the `maps` of their places in the development data file. Run by hand from the
// repository root:
//   nix develop -c node packages/viewer/scripts/oldmaps.mjs
// Each map is drawn turned a few degrees from north, as a surveyor's sheet often is, so the fit is
// not a plain scale. The second is a blueprint, pale lines on a blotched blue ground, so both ways
// a scan can run are in front of anyone using the development server. Every name and number on
// them is made up. It uses the sharp the CLI depends on.
import { createHash } from 'node:crypto';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const bundle = join(dirname(fileURLToPath(import.meta.url)), '..', 'dev', 'public', 'bundle');

const R = 6378137;
const RAD = Math.PI / 180;
const projectX = (lon) => R * lon * RAD;
const projectY = (lat) => -R * Math.atanh(Math.sin(lat * RAD));
const unprojectY = (y) => (2 * Math.atan(Math.exp(-y / R)) - Math.PI / 2) / RAD;

/** The fit of a sheet `w` by `h` pixels centered on lat, lon at `mpp` meters a pixel, turned `turn` degrees clockwise. */
function fitOf({ lat, lon, w, h, mpp, turn }) {
  const s = mpp / Math.cos(lat * RAD);
  const t = turn * RAD;
  const [a, b, c, d] = [s * Math.cos(t), s * Math.sin(t), -s * Math.sin(t), s * Math.cos(t)];
  return [a, b, c, d, projectX(lon) - a * (w / 2) - c * (h / 2), projectY(lat) - b * (w / 2) - d * (h / 2)];
}

/** The pixel of a sheet where lat, lon lies. */
function pixelOf([a, b, c, d, e, f], lat, lon) {
  const x = projectX(lon) - e;
  const y = projectY(lat) - f;
  const det = a * d - b * c;
  return [(d * x - c * y) / det, (a * y - b * x) / det];
}

/** A small fixed sequence of numbers in [0, 1), so the sheets come out the same every run. */
function random(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const INK = '#2b2118';
const paper = (w, h, tone, seed) => `
  <defs>
    <filter id="grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="${seed}"/>
      <feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.28  0 0 0 0 0.18  0 0 0 0.10 0"/>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>
    <radialGradient id="age" cx="50%" cy="50%" r="75%">
      <stop offset="60%" stop-color="${tone}" stop-opacity="0"/>
      <stop offset="100%" stop-color="#8a6a3a" stop-opacity="0.35"/>
    </radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="${tone}"/>
  <rect width="${w}" height="${h}" fill="url(#age)"/>
  <rect width="${w}" height="${h}" fill="#000" filter="url(#grain)"/>
  <rect x="30" y="30" width="${w - 60}" height="${h - 60}" fill="none" stroke="${INK}" stroke-width="5"/>
  <rect x="44" y="44" width="${w - 88}" height="${h - 88}" fill="none" stroke="${INK}" stroke-width="1.5"/>`;

const BLUE = '#2a4c85';
const DEEP = '#203f72';
const LINE = '#e3ebf3';
/** The blotches a blueprint dried in, and its grain, laid over everything drawn on it. */
const blotches = (w, h) => `
  <rect width="${w}" height="${h}" filter="url(#dark)"/>
  <rect width="${w}" height="${h}" filter="url(#light)"/>
  <rect width="${w}" height="${h}" filter="url(#speck)"/>`;
const blueprintGround = (w, h) => `
  <defs>
    <filter id="dark" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.0045" numOctaves="3" seed="11"/>
      <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.6 0 0 0 -0.55"/>
    </filter>
    <filter id="light" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.006" numOctaves="3" seed="23"/>
      <feColorMatrix values="0 0 0 0 0.8  0 0 0 0 0.86  0 0 0 0 1  1.3 0 0 0 -0.58"/>
    </filter>
    <filter id="speck" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="5"/>
      <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.6 0.32"/>
    </filter>
  </defs>
  <rect width="${w}" height="${h}" fill="${BLUE}"/>
  <rect x="30" y="30" width="${w - 60}" height="${h - 60}" fill="none" stroke="${LINE}" stroke-width="5"/>
  <rect x="44" y="44" width="${w - 88}" height="${h - 88}" fill="none" stroke="${LINE}" stroke-width="1.5"/>`;

function northArrow(fit, x, y, ink = INK, paperTone = '#efe6cf') {
  const [nx, ny] = (() => {
    const [a, b, c, d] = fit;
    const det = a * d - b * c;
    const v = [(d * 0 - c * -1) / det, (a * -1 - b * 0) / det];
    const n = Math.hypot(...v);
    return [v[0] / n, v[1] / n];
  })();
  const angle = (Math.atan2(nx, -ny) * 180) / Math.PI;
  return `<g transform="translate(${x} ${y}) rotate(${angle.toFixed(2)})" fill="${ink}" stroke="${ink}">
    <path d="M0 -70 L16 20 L0 8 L-16 20 Z" stroke-width="2"/><path d="M0 -70 L0 8" stroke="${paperTone}" stroke-width="2"/>
    <text x="0" y="-80" font-family="serif" font-size="34" text-anchor="middle" stroke="none">N</text></g>`;
}

function plat() {
  const sheet = { lat: 50.77348, lon: 0.15254, w: 2400, h: 1800, mpp: 0.5, turn: 6 };
  const fit = fitOf(sheet);
  const rnd = random(1874);
  const { w, h } = sheet;
  const parts = [paper(w, h, '#efe3c6', 3)];
  const street = (x1, y1, x2, y2, width, name) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    parts.push(`<g transform="translate(${x1} ${y1}) rotate(${angle})">
      <line x1="0" y1="${-width / 2}" x2="${len}" y2="${-width / 2}" stroke="${INK}" stroke-width="3"/>
      <line x1="0" y1="${width / 2}" x2="${len}" y2="${width / 2}" stroke="${INK}" stroke-width="3"/>
      <text x="${len / 2}" y="9" font-family="serif" font-size="26" letter-spacing="6" text-anchor="middle" fill="${INK}">${name}</text></g>`);
  };
  // Blocks of lots between the streets, each numbered.
  let lot = 1;
  const block = (x0, y0, cols, depth, along = 64) => {
    for (let i = 0; i < cols; i++) {
      const x = x0 + i * along;
      parts.push(`<rect x="${x}" y="${y0}" width="${along}" height="${depth}" fill="none" stroke="${INK}" stroke-width="1.6"/>`);
      parts.push(`<text x="${x + along / 2}" y="${y0 + depth / 2 + 8}" font-family="serif" font-size="22" text-anchor="middle" fill="${INK}">${lot++}</text>`);
    }
  };
  block(150, 560, 13, 190);
  block(1180, 560, 15, 190);
  block(150, 870, 13, 190);
  block(1180, 870, 9, 190);
  block(150, 300, 6, 220, 128);
  block(1180, 300, 7, 220, 120);
  street(80, 815, w - 80, 815, 60, 'HIGH STREET');
  street(1120, 120, 1120, 1300, 52, 'CHURCH LANE');
  street(1830, 1100, 2330, 1560, 44, 'MARSH ROAD');
  // The school stands on its own lot where the place is.
  const [sx, sy] = pixelOf(fit, 50.7746, 0.1551);
  parts.push(`<rect x="${sx - 40}" y="${sy - 30}" width="80" height="60" fill="#b7a27e" stroke="${INK}" stroke-width="2.5"/>
    <text x="${sx}" y="${sy + 62}" font-family="serif" font-size="24" font-style="italic" text-anchor="middle" fill="${INK}">School</text>`);
  // A chapel with its cross.
  parts.push(`<g transform="translate(1660 470)"><rect x="-34" y="-50" width="68" height="100" fill="#b7a27e" stroke="${INK}" stroke-width="2.5"/>
    <path d="M0 -36 V36 M-18 -12 H18" stroke="${INK}" stroke-width="4"/>
    <text x="0" y="84" font-family="serif" font-size="24" font-style="italic" text-anchor="middle" fill="${INK}">Chapel</text></g>`);
  // The creek, wandering across the south of the village.
  let d = 'M60 1240';
  for (let x = 160; x <= w - 40; x += 100) d += ` S${x - 50} ${1262 + Math.sin(x / 300) * 40 + rnd() * 24} ${x} ${1250 + Math.sin(x / 380) * 50}`;
  parts.push(`<path d="${d}" fill="none" stroke="#3d4f63" stroke-width="16" stroke-opacity="0.35"/>
    <path d="${d}" fill="none" stroke="${INK}" stroke-width="2"/>
    <path d="${d}" transform="translate(0 16)" fill="none" stroke="${INK}" stroke-width="2"/>
    <text x="620" y="1360" font-family="serif" font-size="30" font-style="italic" letter-spacing="4" fill="${INK}" transform="rotate(-3 620 1360)">Saltmarsh Creek</text>`);
  // The salt marsh itself: tufts below the creek.
  for (let i = 0; i < 180; i++) {
    const x = 70 + rnd() * (w - 140);
    const y = 1400 + rnd() * 330;
    if (x > 1500 && y > 1440) continue;
    parts.push(`<path d="M${x} ${y} l-6 -12 M${x} ${y} l0 -14 M${x} ${y} l6 -12 M${x - 10} ${y} h20" stroke="${INK}" stroke-width="1.4"/>`);
  }
  // Title block.
  parts.push(`<g transform="translate(1560 1430)"><rect width="760" height="300" fill="#efe3c6" stroke="${INK}" stroke-width="3"/>
    <rect x="10" y="10" width="740" height="280" fill="none" stroke="${INK}" stroke-width="1"/>
    <text x="380" y="70" font-family="serif" font-size="36" letter-spacing="10" text-anchor="middle" fill="${INK}">PLAT</text>
    <text x="380" y="118" font-family="serif" font-size="26" font-style="italic" text-anchor="middle" fill="${INK}">of the Village of</text>
    <text x="380" y="176" font-family="serif" font-size="48" letter-spacing="6" text-anchor="middle" fill="${INK}">SALTMARSH</text>
    <text x="380" y="226" font-family="serif" font-size="24" text-anchor="middle" fill="${INK}">surveyed for the Commissioners, 1874</text>
    <text x="380" y="266" font-family="serif" font-size="20" text-anchor="middle" fill="${INK}">Scale: one inch to two hundred feet</text></g>`);
  parts.push(northArrow(fit, 2220, 250));
  return { sheet, fit, svg: parts.join('\n'), place: 'saltmarsh', title: 'Plat of the Village of Saltmarsh', year: 1874, credit: 'Drawn for the Kinlight example; the village and its survey are invented' };
}

function estuary() {
  // A blueprint: pale lines on a blue ground that dried in blotches.
  const sheet = { lat: 50.7628, lon: 0.1572, w: 2000, h: 1500, mpp: 1.6, turn: -4 };
  const fit = fitOf(sheet);
  const rnd = random(1911);
  const { w, h } = sheet;
  const parts = [blueprintGround(w, h)];
  // The sea along the south, hatched.
  const [, coast] = pixelOf(fit, 50.7592, 0.1565);
  let shore = `M44 ${coast}`;
  for (let x = 120; x <= w - 44; x += 80) shore += ` S${x - 40} ${coast + 18 * Math.sin(x / 90)} ${x} ${coast + 14 * Math.sin(x / 140)}`;
  shore += ` L${w - 44} ${coast}`;
  parts.push(`<path d="${shore} L${w - 44} ${h - 44} L44 ${h - 44} Z" fill="${DEEP}"/>`);
  for (let y = coast + 30; y < h - 50; y += 16) parts.push(`<line x1="46" y1="${y}" x2="${w - 46}" y2="${y}" stroke="${LINE}" stroke-width="0.8" stroke-opacity="0.5"/>`);
  parts.push(`<path d="${shore}" fill="none" stroke="${LINE}" stroke-width="3"/>`);
  parts.push(`<text x="${w / 2}" y="${coast + 150}" font-family="serif" font-size="44" font-style="italic" letter-spacing="14" text-anchor="middle" fill="${LINE}">THE  NARROWS</text>`);
  // The river meeting the sea at the harbor.
  const [hx] = pixelOf(fit, 50.7605, 0.1565);
  let river = `M${hx} ${coast}`;
  for (let y = coast - 80; y > 40; y -= 80) river += ` S${hx - 60 + 90 * Math.sin(y / 120)} ${y + 40} ${hx - 30 + 120 * Math.sin(y / 170)} ${y}`;
  parts.push(`<path d="${river}" fill="none" stroke="${DEEP}" stroke-width="26"/><path d="${river}" fill="none" stroke="${LINE}" stroke-width="2"/>
    <path d="${river}" transform="translate(22 0)" fill="none" stroke="${LINE}" stroke-width="2"/>`);
  // Field parcels with their numbers, and a parish boundary.
  for (let x = 60; x < w - 200; x += 180) {
    for (let y = 300; y < coast - 260; y += 140) {
      if (rnd() < 0.15) continue;
      const fw = 150 + rnd() * 30;
      const fh = 115 + rnd() * 25;
      parts.push(`<rect x="${x}" y="${y}" width="${fw}" height="${fh}" fill="none" stroke="${LINE}" stroke-width="1.2" transform="rotate(${(rnd() - 0.5) * 6} ${x} ${y})"/>
        <text x="${x + fw / 2}" y="${y + fh / 2 + 7}" font-family="serif" font-size="20" text-anchor="middle" fill="${LINE}">${100 + Math.floor(rnd() * 800)}</text>`);
    }
  }
  parts.push(`<path d="M120 ${coast - 40} L520 640 L760 300 L1180 260 L1460 90" fill="none" stroke="${LINE}" stroke-width="3" stroke-dasharray="26 8 4 8"/>
    <text x="560" y="560" font-family="serif" font-size="22" letter-spacing="8" fill="${LINE}" transform="rotate(-52 560 560)">PARISH BOUNDARY</text>`);
  // The coast road.
  parts.push(`<path d="M44 ${coast - 120} C600 ${coast - 200} 1200 ${coast - 90} ${w - 44} ${coast - 230}" fill="none" stroke="${LINE}" stroke-width="12"/>
    <path d="M44 ${coast - 120} C600 ${coast - 200} 1200 ${coast - 90} ${w - 44} ${coast - 230}" fill="none" stroke="${BLUE}" stroke-width="7"/>`);
  // The harbor and its quay.
  parts.push(`<rect x="${hx - 70}" y="${coast - 70}" width="140" height="50" fill="none" stroke="${LINE}" stroke-width="2"/>
    <text x="${hx}" y="${coast - 84}" font-family="serif" font-size="30" letter-spacing="6" text-anchor="middle" fill="${LINE}">GULLHAVEN</text>`);
  // Cartouche.
  parts.push(`<g transform="translate(80 80)"><rect width="560" height="200" fill="${BLUE}" stroke="${LINE}" stroke-width="3"/>
    <text x="280" y="66" font-family="serif" font-size="32" letter-spacing="8" text-anchor="middle" fill="${LINE}">THE ESTUARY</text>
    <text x="280" y="112" font-family="serif" font-size="26" font-style="italic" text-anchor="middle" fill="${LINE}">and its parishes</text>
    <text x="280" y="158" font-family="serif" font-size="22" text-anchor="middle" fill="${LINE}">resurveyed 1911 · six inches to one mile</text></g>`);
  parts.push(northArrow(fit, w - 160, 200, LINE, BLUE));
  parts.push(blotches(w, h));
  return { sheet, fit, svg: parts.join('\n'), place: 'gullhaven', title: 'The Estuary and its parishes', year: 1911, credit: 'Drawn for the Kinlight example; the survey and this blueprint of it are invented' };
}

const sig = (v) => Number(v.toPrecision(10));
const cm = (v) => Math.round(v * 100) / 100;

const dataName = (await readdir(bundle)).find((f) => /^data\..*\.json$/.test(f));
const data = JSON.parse(await readFile(join(bundle, dataName), 'utf8'));
for (const place of Object.values(data.places)) {
  for (const map of place.maps ?? []) await rm(join(bundle, map.src), { force: true });
  delete place.maps;
}
for (const map of [plat(), estuary()]) {
  const { w, h } = map.sheet;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${map.svg}</svg>`;
  const bytes = await sharp(Buffer.from(svg)).webp({ quality: 80, effort: 4 }).toBuffer();
  const src = `media/${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}.webp`;
  await writeFile(join(bundle, src), bytes);
  const [a, b, c, d, e, f] = map.fit;
  const place = data.places[map.place];
  place.maps = [...(place.maps ?? []), { src, w, h, title: map.title, year: map.year, credit: map.credit, fit: [sig(a), sig(b), sig(c), sig(d), cm(e), cm(f)] }];
  console.log(`${map.place}: ${src}, ${(bytes.length / 1024).toFixed(0)} KB, centered at ${unprojectY(f + b * (w / 2) + d * (h / 2)).toFixed(4)}° N`);
}
await writeFile(join(bundle, dataName), `${JSON.stringify(data, null, 2)}\n`);
