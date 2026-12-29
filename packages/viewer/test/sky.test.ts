import type { Sex } from '@kinlight/schema';
import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Camera } from '../src/sky/camera.js';
import { Canvas2DRenderer, centuryMarks } from '../src/sky/canvas2d.js';
import { drawBackdrop } from '../src/sky/scenes.js';
import type { SkyState } from '../src/sky/types.js';
import { buildModel } from '../src/ui/model.js';
import Plate from '../src/ui/Plate.svelte';
import { calls, fakeCanvas, stubCanvas } from './canvas.js';
import { build } from './tiny.js';

beforeEach(stubCanvas);
afterEach(() => vi.unstubAllGlobals());

describe('the years marked on the date scales', () => {
  const scale = (minYear: number, maxYear: number) => ({ ref: Math.max(2060, Math.ceil(maxYear) + 40), stretch: 1, minYear, maxYear });

  it('are half-centuries, centuries or every two, as the span needs', () => {
    expect(centuryMarks(scale(1880, 1990))).toEqual([1850, 1900, 1950, 2000]);
    expect(centuryMarks(scale(1620, 1990))).toEqual([1600, 1700, 1800, 1900, 2000]);
    expect(centuryMarks(scale(410, 1990))).toEqual([400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000]);
    expect(centuryMarks(scale(1, 9999))).toHaveLength(51);
  });

  it('are few, whatever the years', () => {
    for (const [from, to] of [[-1e12, 2000], [-1e300, 1e300], [1e300, 1e300], [-Number.MAX_VALUE, Number.MAX_VALUE], [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]] as const) {
      expect(centuryMarks(scale(from, to)).length, `${from} to ${to}`).toBeLessThan(150);
    }
  });
});

/** Two constellations joined by a marriage, looked at from inside the first. */
function twoSkies() {
  const people: Record<string, [Sex, string?, string?]> = { ann: ['f'], amy: ['f', undefined, 'ann'], bo: ['m'], ben: ['m', 'bo'] };
  const data = build(people, [['amy', 'ben', 'married']]);
  for (const p of data.people) p.constellation = p.id.startsWith('a') ? 'marsh' : 'thorne';
  const family = { title: 'T', constellations: [{ id: 'marsh', title: 'Marsh', anchor: 'ann' }, { id: 'thorne', title: 'Thorne', anchor: 'bo' }] };
  const model = buildModel({
    site: {},
    manifest: { kinlight: 'bundle', version: 3, generated: '2026-01-01T00:00:00Z', generator: 'test', data: 'data.json', family, counts: { people: 4, media: 0 } },
    data,
    manifestUrl: 'https://sky.example/bundle/manifest.json',
  });
  const camera = new Camera();
  camera.width = 1000;
  camera.height = 700;
  camera.frame(model.layout.systems[0]!.bounds, true);
  const positions = model.layout.positions.dome;
  const screen = positions.map((v, i) => (i % 2 ? camera.toScreenY(v) : camera.toScreenX(v)));
  const renderer = new Canvas2DRenderer(fakeCanvas());
  renderer.resize(1000, 700, 1);
  renderer.setScene(model.scene);
  const state: SkyState = { mode: 'dome', system: 0, selected: -1, hovered: -1, related: null, path: null, highlight: null, names: 'auto', hue: 'light', backdrop: 'town' };
  const draw = () => {
    calls.length = 0;
    return renderer.draw({ width: 1000, height: 700, time: 0, motion: false, camera, positions, screen, insets: camera.insets, overview: false, travel: null, covered: () => [] }, state);
  };
  return { draw, bridges: model.scene.bridges };
}

describe('a link to another constellation, with reduced motion', () => {
  it('asks for frames until its line is drawn to its marker, and then no more', () => {
    const { draw, bridges } = twoSkies();
    expect(bridges).toHaveLength(1);
    let frames = 1;
    while (draw() && frames < 10) frames++;
    expect(frames).toBeLessThan(10);
    const marker = calls.filter((c) => c.name === 'roundRect').at(-1)!.args as [x: number, y: number, w: number, h: number];
    const ends = calls.filter((c) => c.name === 'quadraticCurveTo').map((c) => c.args.slice(2) as [number, number]);
    const [x, y, w, h] = marker;
    expect(ends.some(([ex, ey]) => ex >= x && ex <= x + w && (ey === y || ey === y + h))).toBe(true);
  });
});

describe('the drawn skyline', () => {
  it('of a county has no dome, the mark of one country’s courthouses', () => {
    const c = fakeCanvas().getContext('2d')!;
    drawBackdrop(c, 'county', 0, 100, 400, 100, '#000', false);
    expect(calls.filter((call) => call.name === 'arc' && call.args[3] === Math.PI)).toEqual([]);
  });

  it('carries its caption on a darkened foot, and no foot when there is nothing to say', () => {
    const plate = (caption: string) => render(Plate, { props: { backdrop: 'town', image: null, credit: undefined, caption, seed: 'x' } }).body;
    expect(plate('Saltquay')).toMatch(/<figcaption class="[^"]*drawn[^"]*"/);
    expect(plate('')).not.toContain('figcaption');
  });
});
