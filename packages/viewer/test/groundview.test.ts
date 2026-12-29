import type { BundlePerson, BundlePlace } from '@kinlight/schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectX, projectY } from '../src/core/geo.js';
import { buildGround } from '../src/core/ground.js';
import { readStreets } from '../src/core/streets.js';
import { GroundRenderer } from '../src/ground/canvas2d.js';
import { GroundView } from '../src/ground/view.js';
import { fakeCanvas, stubCanvas } from './canvas.js';

const W = 1000;
const H = 700;

/** Runs the frame the view has asked for, if any. */
let frame: () => void;

beforeEach(() => {
  stubCanvas();
  let asked: FrameRequestCallback | null = null;
  frame = () => {
    const run = asked;
    asked = null;
    run?.(0);
  };
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    asked = run;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => (asked = null));
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('removeEventListener', () => {});
  vi.stubGlobal('devicePixelRatio', 1);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A view of the places given, all in one life, with what it says was chosen and a way to tap it. */
function viewOf(places: Record<string, BundlePlace>) {
  const heard = new Map<string, (e: object) => void>();
  const canvas = Object.assign(fakeCanvas(), {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }),
    addEventListener: (type: string, handler: (e: object) => void) => heard.set(type, handler),
    removeEventListener: () => {},
    setPointerCapture: () => {},
    classList: { add() {}, remove() {}, toggle() {} },
  });
  const chosen: (string | null)[] = [];
  const ignore = () => {};
  const view = new GroundView(canvas as unknown as HTMLCanvasElement, { choose: (place) => chosen.push(place), visit: ignore, lift: ignore, credits: ignore, oldMaps: ignore, pickMap: ignore });
  const person: BundlePerson = { id: 'ada', name: 'Ada Quill', light: 1, places: Object.keys(places).map((id) => ({ id })) };
  const ground = buildGround([person], places)!;
  view.setGround(ground);
  frame();
  const tap = (clientX: number, clientY: number) => {
    for (const type of ['pointerdown', 'pointerup']) heard.get(type)!({ pointerId: 1, clientX, clientY, timeStamp: 0 });
  };
  return { view, ground, chosen, tap };
}

const SUVA: BundlePlace = { name: 'Suva', kind: 'city', lon: 178.44, lat: -18.14 };

describe('a map of places on both sides of the date line', () => {
  it('draws the streets of a place around it, whichever side of the line they were fetched on', async () => {
    const drawn = vi.spyOn(GroundRenderer.prototype, 'draw');
    const { view, ground } = viewOf({ suva: SUVA, apia: { name: 'Apia', kind: 'city', lon: -171.77, lat: -13.83, streets: 'streets/a.json' } });
    const file = readStreets({ kinlight: 'streets', version: 1, credit: 'c', lines: [{ kind: 'minor', points: [[-171.78, -13.83], [-171.76, -13.83]] }] })!;
    view.setStreets(async () => file);
    view.showPlace('apia', true);
    frame();
    await Promise.resolve();
    frame();
    const { streets } = drawn.mock.lastCall![0];
    expect(streets).toHaveLength(1);
    const { x } = ground.byId.get('apia')!;
    expect(streets[0]!.box.minX).toBeLessThan(x);
    expect(streets[0]!.box.maxX).toBeGreaterThan(x);
  });

  it('chooses land under a tap on either side of the line, in either copy of the world, and nothing beside it', () => {
    const ring = (west: number, east: number): [number, number][] => [[west, -17], [east, -17], [east, -16.7], [west, -16.7], [west, -17]];
    const area = [{ rings: [ring(179.8, 180)] }, { rings: [ring(-180, -179.8)] }];
    const { view, chosen, tap } = viewOf({ suva: SUVA, taveuni: { name: 'Taveuni', kind: 'district', area } });
    const k = 200 / projectX(0.1);
    /** Taps longitude `at` with longitude `middle` at the middle of the view. */
    const tapAt = (at: number, middle: number) => {
      chosen.length = 0;
      view.showBox({ minX: projectX(middle), maxX: projectX(middle), minY: projectY(-16.75), maxY: projectY(-16.75) }, true, projectX(middle));
      Object.assign(view.camera.current, { k });
      Object.assign(view.camera.target, { k });
      frame();
      tap(W / 2 + (at - middle) * (projectX(1) * k), H / 2);
      return chosen[0] ?? null;
    };
    for (const middle of [179.95, 180.05, -180.05, -179.95]) {
      const line = Math.sign(middle) * 180;
      expect([-0.15, 0.15, -0.23, 0.23].map((off) => tapAt(line + off, middle)), String(middle)).toEqual(['taveuni', 'taveuni', null, null]);
    }
  });
});
