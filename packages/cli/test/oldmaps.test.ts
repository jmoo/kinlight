import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { checkFamily } from '../src/compile/index.js';
import { family, scan } from './helpers.js';

const NOW = new Date('2026-12-09T00:00:00Z');

/** A point on a 100 by 80 pixel map a kilometer or so across, drawn north up, near 52° N. */
const at = (x: number, y: number, nudge = { lat: 0, lon: 0 }) => ({ x, y, lat: +(52 - y * 0.0001 + nudge.lat).toFixed(7), lon: +(x * 0.00016 + nudge.lon).toFixed(7) });
type Point = ReturnType<typeof at>;
const CORNERS = [at(0, 0), at(100, 0), at(100, 80), at(0, 80)];

function places(points: Point[], extra = '', place = '  lat: 51.996\n  lon: 0.008\n'): string {
  const list = points.map((p) => `      - { x: ${p.x}, y: ${p.y}, lat: ${p.lat}, lon: ${p.lon} }`).join('\n');
  return `town:\n  name: Town\n${place}  maps:\n    - file: old.png\n      title: Plan of the Town\n      year: 1910\n      credit: Drawn for the tests\n${extra}      points:\n${list}\n`;
}

async function check(placesYaml: string, image: Buffer | string | null = null) {
  const dir = await family({ 'places.yaml': placesYaml });
  await writeFile(join(dir, 'old.png'), image ?? (await scan(100, 80)));
  return checkFamily(dir, NOW);
}

const said = (list: { file: string; line?: number; message: string }[]) => list.map((d) => `${d.file}:${d.line} ${d.message}`);
const errors = async (yaml: string, image?: Buffer | string) => said((await check(yaml, image)).diagnostics.filter((d) => d.severity === 'error'));
const warnings = async (yaml: string) => said((await check(yaml)).diagnostics.filter((d) => d.severity === 'warning'));

describe('an old map', () => {
  it('fitted by good points has nothing to say but how well it fits', async () => {
    const result = await check(places(CORNERS));
    expect(result.diagnostics).toEqual([]);
    expect(result.maps).toEqual([
      expect.objectContaining({ file: 'places.yaml', line: 6, title: 'Plan of the Town', year: 1910, points: 4, worstPoint: expect.any(Number), text: expect.stringMatching(/^old map "Plan of the Town" \(1910\): 4 points, off by 0 m on average and 0 m at most, at point \d\.$/) }),
    ]);
  });

  it('with three points says its fit cannot be checked, rather than that it is exact', async () => {
    const { maps } = await check(places(CORNERS.slice(0, 3)));
    expect(maps[0]!.text).toBe('old map "Plan of the Town" (1910): three points, so the fit cannot be checked. A fourth point would show how well the others agree.');
    expect(maps[0]).not.toHaveProperty('worst');
  });

  it('whose image is missing, outside the folder, or not a picture is an error', async () => {
    expect(await errors(places(CORNERS).replace('file: old.png', 'file: gone.png'))).toEqual([expect.stringMatching(/^places.yaml:6 `gone.png` does not exist/)]);
    expect(await errors(places(CORNERS).replace('file: old.png', 'file: ../old.png'))).toEqual([expect.stringMatching(/^places.yaml:6 `..\/old.png` points outside the family folder/)]);
    expect(await errors(places(CORNERS), 'not a picture')).toEqual(['places.yaml:6 `old.png` is not a picture Kinlight can read. Save the scan as a JPEG, PNG, WebP or TIFF.']);
  });

  it('with fewer than three points is an error', async () => {
    expect(await errors(places(CORNERS.slice(0, 2)))).toEqual([
      'places.yaml:10 `town.maps[1].points`: an old map needs at least three `points`, each a spot on the image (`x`, `y`) and where it lies on the ground (`lat`, `lon`).',
    ]);
  });

  it('with its points on one line is an error, on the image or on the ground', async () => {
    expect(await errors(places([at(0, 0), at(50, 40), at(100, 80), at(25, 20)]))).toEqual([expect.stringMatching(/^places.yaml:10 the points of "Plan of the Town" \(1910\) lie on one line, on the image, so they cannot tell/)]);
    const flat = [at(0, 0), at(100, 0), { ...at(50, 80), lat: 52 }];
    expect(await errors(places(flat))).toEqual([expect.stringMatching(/^places.yaml:10 the points of "Plan of the Town" \(1910\) lie on one line, on the ground,/)]);
  });

  it('with a point outside its image is an error naming the point and the image size', async () => {
    expect(await errors(places([...CORNERS.slice(0, 3), at(140, 20)]))).toEqual([
      'places.yaml:14 point 4 of "Plan of the Town" (1910), at x 140 and y 20, is outside its image, which is 100 pixels across and 80 down. Read the point again from the image as your picture editor shows it, the right way up.',
    ]);
    expect(await errors(places([...CORNERS.slice(0, 3), { ...at(10, 20), x: -1 }]))).toEqual([expect.stringMatching(/^places.yaml:14 point 4 of .* at x -1 and y 20, is outside its image/)]);
  });

  it('reads the image the right way up when the scan says it is turned', async () => {
    const turned = await sharp({ create: { width: 100, height: 80, channels: 3, background: { r: 230, g: 220, b: 200 } } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const upright = [at(0, 0), at(80, 0), at(80, 100), at(0, 100)];
    expect(await errors(places(upright), turned)).toEqual([]);
    expect(await errors(places(CORNERS), turned)).toEqual([
      expect.stringMatching(/^places.yaml:12 point 2 of .* at x 100 and y 0, is outside its image, which is 80 pixels across and 100 down/),
      expect.stringMatching(/^places.yaml:13 point 3 of .* at x 100 and y 80, is outside its image/),
    ]);
  });

  it('with a point whose latitude or longitude is out of range is an error', async () => {
    expect(await errors(places([...CORNERS.slice(0, 3), { ...at(0, 80), lat: 95 }]))).toEqual(['places.yaml:14 `town.maps[1].points[4].lat`: a latitude is between -90 and 90.']);
    expect(await errors(places([...CORNERS.slice(0, 3), { ...at(0, 80), lon: -190 }]))).toEqual(['places.yaml:14 `town.maps[1].points[4].lon`: a longitude is between -180 and 180.']);
  });

  it('whose points would turn it over, as when every longitude has lost its minus sign, is an error', async () => {
    const mirrored = CORNERS.map((p) => ({ ...p, lon: +(0.02 - p.lon).toFixed(7) }));
    expect(await errors(places(mirrored))).toEqual([expect.stringMatching(/^places.yaml:10 the points of "Plan of the Town" \(1910\) would turn the map over, as in a mirror./)]);
  });

  it('on a place that is not on the map is an error', async () => {
    expect(await errors(places(CORNERS, '', '')))
      .toEqual([expect.stringMatching(/^places.yaml:3 `town` has `maps` but no `lat` and `lon` or `area`, so it is not on the map/)]);
  });

  it('without a credit or a title is an error', async () => {
    expect(await errors(places(CORNERS).replace('      credit: Drawn for the tests\n', ''))).toEqual([
      'places.yaml:6 `town.maps[1].credit` is required.',
    ]);
    expect(await errors(places(CORNERS).replace('credit: Drawn for the tests', "credit: ' '"))).toEqual([
      'places.yaml:9 `town.maps[1].credit`: an old map needs a `credit` saying who made it and where the scan is from.',
    ]);
    expect(await errors(places(CORNERS).replace('title: Plan of the Town', "title: ' '"))).toEqual([
      'places.yaml:7 `town.maps[1].title`: an old map needs a `title`, such as the name printed on it.',
    ]);
  });

  it('whose points disagree by more than a map its size should hold is warned of, at the point that misses most', async () => {
    const off = [...CORNERS.slice(0, 3), at(0, 80, { lat: 0.001, lon: 0 }), at(50, 40)];
    expect(await warnings(places(off))).toEqual([
      expect.stringMatching(/^places.yaml:14 the points of "Plan of the Town" \(1910\) disagree: the map is off by \d+ m on average and \d+ m at point 4, more than the 11 m a map this size should hold./),
    ]);
    expect(await warnings(places([...CORNERS.slice(0, 3), at(0, 80, { lat: 0.00003, lon: 0 })]))).toEqual([]);
  });

  it('stretched far more one way than the other is warned of', async () => {
    const stretched = [at(0, 0), at(100, 0), { ...at(0, 80), lat: 52 - 80 * 0.0004 }];
    expect(await warnings(places(stretched))).toEqual([expect.stringMatching(/^places.yaml:10 the points of "Plan of the Town" \(1910\) stretch the map to \d\.\d times as long one way as the other/)]);
  });

  it('far from its own place is warned of', async () => {
    expect(await warnings(places(CORNERS, '', '  lat: 53\n  lon: 0\n'))).toEqual([expect.stringMatching(/^places.yaml:6 "Plan of the Town" \(1910\) lies 1\d\d km from `town`/)]);
  });
});

describe('an old map across the 180° line', () => {
  const over = (lon: number) => +(lon > 180 ? lon - 360 : lon).toFixed(7);
  const across = CORNERS.map((p) => ({ ...p, lon: over(p.lon + 179.992) }));

  it('fits as any other, whichever side its place and first point are on', async () => {
    expect(new Set(across.map((p) => Math.sign(p.lon)))).toEqual(new Set([1, -1]));
    for (const points of [across, [...across].reverse()]) {
      for (const lon of [179.995, -179.995]) {
        const { diagnostics, maps } = await check(places(points, '', `  lat: 51.996\n  lon: ${lon}\n`));
        expect(diagnostics).toEqual([]);
        expect(maps[0]!.text).toMatch(/off by 0 m on average/);
      }
    }
  });
});
