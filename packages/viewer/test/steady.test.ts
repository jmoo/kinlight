import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BundlePerson, BundlePlace, PlaceKind } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { unproject, worldLength } from '../src/core/geo.js';
import { buildGround, type Ground } from '../src/core/ground.js';
import { visibleAt, wantedPlaces } from '../src/core/kinds.js';
import { nameRank } from '../src/core/places.js';
import { NAME_SCALES, readStreets, type Streets } from '../src/core/streets.js';
import { PinNames, pinRadius, zoomLimits } from '../src/ground/frame.js';
import { placeStreetNames } from '../src/ground/names.js';
import { rng } from '../src/core/random.js';

const W = 1200;
const H = 800;
const free = { x: 0, y: 0, w: W, h: H };
const PHONE = { x: 0, y: 0, w: 375, h: 812 };
/** Frames each way, a 60th of a second apart: each a zoom step of well under one percent, as an eased wheel gives. */
const STEPS = 1500;

/** How names behaved through a sweep, counted over every frame. */
interface Unrest {
  /** A name shown in two frames running that changed where it sits. */
  moves: number;
  /** A move back to where the name was within the last few frames. */
  returns: number;
  /** A name gone for a few frames, then back. */
  blinks: number;
  /** A name that appeared and was gone again within a few frames. */
  brief: number;
  /** The most names shown in one frame. */
  most: number;
  /** Names shown in a frame, on average. */
  mean: number;
}

/**
 * Counts the unrest in frames of where each name sits, `moved` saying whether two positions differ on
 * screen at frame `t`. A name's going counts only while what it names is still in `present`.
 */
function unrest<K>(frames: readonly Map<K, number>[], present: readonly Set<K>[], moved: (a: number, b: number, t: number) => boolean): Unrest {
  const sizes = frames.map((f) => f.size);
  const u: Unrest = { moves: 0, returns: 0, blinks: 0, brief: 0, most: Math.max(...sizes), mean: sizes.reduce((a, b) => a + b, 0) / sizes.length };
  const within = (t: number, n: number) => frames.slice(Math.max(0, t - n), t - 1);
  for (let t = 1; t < frames.length; t++) {
    for (const [key, at] of frames[t]!) {
      const before = frames[t - 1]!.get(key);
      if (before !== undefined && moved(before, at, t)) {
        u.moves++;
        if (within(t, 6).some((f) => f.get(key) === at)) u.returns++;
      }
      if (before !== undefined) continue;
      let gone = t - 1;
      while (gone >= 0 && !frames[gone]!.has(key)) gone--;
      if (gone >= t - 11 && present.slice(gone + 1, t).every((p) => p.has(key))) u.blinks++;
      let n = 0;
      while (t + n < frames.length && frames[t + n]!.has(key)) n++;
      if (t + n < frames.length && n < 10 && present[t + n]!.has(key)) u.brief++;
    }
  }
  return u;
}

/** Zoom ratios from `min` to `max` and back, `STEPS` each way. */
const there = (min: number, max: number) => {
  const ks = Array.from({ length: STEPS + 1 }, (_, i) => min * (max / min) ** (i / STEPS));
  return [...ks, ...[...ks].reverse()];
};

/**
 * Zooms from the farthest zoom to the closest and back about place `at`, held at the middle of a map
 * `screen` wide and high, placing the pins' names each frame. With `hiddenAt`, frame `t` hides the
 * kinds of place it gives.
 */
function sweep(ground: Ground, at: string, screen = free, hiddenAt?: (t: number) => readonly PlaceKind[]): Unrest {
  const { w: W, h: H } = screen;
  const { min, max } = zoomLimits(ground.box, W, H);
  const centre = ground.byId.get(at)!;
  const naming = new PinNames();
  const frames: Map<number, number>[] = [];
  const present: Set<number>[] = [];
  const wanted = new Map<string, Set<string>>();
  for (const k of there(min, max)) {
    const hidden = hiddenAt?.(frames.length) ?? [];
    const key = hidden.join();
    const want = wanted.get(key) ?? wanted.set(key, wantedPlaces(ground, { hidden: new Set(hidden), chosen: null, path: null })).get(key)!;
    const shown = new Set(visibleAt(ground, want, k).shown);
    const pins = ground.places.flatMap((gp, key) => {
      if (!shown.has(gp.id)) return [];
      const x = (gp.x - centre.x) * k + W / 2;
      const y = (gp.y - centre.y) * k + H / 2;
      if (x < -30 || y < -30 || x > W + 30 || y > H + 30) return [];
      return [{ key, x, y, r: pinRadius(gp.people.length), w: gp.place.name.length * 6.6 + 4, rank: nameRank(gp.people.length, gp.place), must: false }];
    });
    const placed = naming.place(pins, screen, frames.length / 60);
    frames.push(new Map([...placed.labels].map(([key, { slot }]) => [key, slot])));
    present.push(new Set(pins.filter((p) => p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H).map((p) => p.key)));
  }
  return unrest(frames, present, (a, b) => a !== b);
}

/** As `sweep`, for the names of streets about a world point, from the zoom they first show at to the closest. A name moves when it jumps over 4 pixels. */
function streetSweep(files: Streets[], centre: { x: number; y: number }): Unrest {
  const lat = unproject(centre.x, centre.y).lat;
  const meters = worldLength(1, lat);
  const ks = there(1 / (NAME_SCALES.from * meters), zoomLimits({ minX: centre.x, minY: centre.y, maxX: centre.x, maxY: centre.y }, W, H).max);
  let previous = new Map<string, number>();
  const frames: Map<string, number>[] = [];
  const present: Set<string>[] = [];
  const keys = new Set(files.flatMap((file) => file.lines.flatMap((line) => (line.name ? [`${line.kind === 'water' ? 'water' : 'road'}|${line.name}`] : []))));
  for (const k of ks) {
    const view = { k, tx: W / 2 - centre.x * k, ty: H / 2 - centre.y * k };
    const placed = placeStreetNames(files, 1 / (k * meters), view, { free, taken: [], width: (line) => line.text.length * 5.4, height: 13.5, previous });
    previous = new Map(placed.map((p) => [p.line.key, p.at]));
    frames.push(previous);
    present.push(keys);
  }
  return unrest(frames, present, (a, b, t) => Math.abs(a - b) * ks[t]! > 4);
}

/** The fictional fixture family's ground, and the streets of its harbor town. With `office` its harbor office stands 77 m off Gullhaven's point rather than on it. */
function fixture(office = false): { ground: Ground; streets: Streets } {
  const dir = join(import.meta.dirname, '../dev/public/bundle');
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const data = JSON.parse(readFileSync(join(dir, manifest.data), 'utf8'));
  if (office) Object.assign(data.places['harbor-office'], { lat: 50.7601, lon: 0.1574 });
  return { ground: buildGround(data.people, data.places)!, streets: readStreets(JSON.parse(readFileSync(join(dir, data.places.gullhaven.streets), 'utf8')))! };
}

/**
 * A crowded invented ground: counties of towns, each town holding buildings, cemeteries and farms,
 * many of them tens of meters apart and some on exactly the same point, a town with 35 places in
 * it, and farms on their own. Everyone visits a few places, so places have from one life to many.
 */
function crowded(seed: number): Ground {
  const r = rng(seed);
  const places: Record<string, BundlePlace> = {};
  const add = (id: string, place: BundlePlace) => (places[id] = place);
  const kinds = ['building', 'cemetery', 'farm', 'church'] as const;
  for (let c = 0; c < 4; c++) {
    const clon = 0.4 * c;
    const clat = 51 + 0.25 * (c % 2);
    add(`county-${c}`, { name: `County ${c + 1}`, kind: 'county', lon: clon, lat: clat });
    const towns = c === 0 ? 7 : 4 + Math.floor(r() * 3);
    for (let t = 0; t < towns; t++) {
      const tid = `town-${c}-${t}`;
      const tlon = clon + (r() - 0.5) * 0.2;
      const tlat = clat + (r() - 0.5) * 0.12;
      add(tid, { name: `Town ${c + 1}.${t + 1}`, kind: 'town', lon: tlon, lat: tlat, within: `county-${c}` });
      const inside = c === 0 && t === 0 ? 35 : 3 + Math.floor(r() * 8);
      for (let b = 0; b < inside; b++) {
        const roll = r();
        // Some stand on the town's own point, some on another place's, most tens to hundreds of meters off.
        const [lon, lat] =
          roll < 0.1
            ? [tlon, tlat]
            : roll < 0.2 && b > 0
              ? [places[`${tid}-${b - 1}`]!.lon!, places[`${tid}-${b - 1}`]!.lat!]
              : [tlon + (r() - 0.5) * (roll < 0.6 ? 0.002 : 0.012), tlat + (r() - 0.5) * (roll < 0.6 ? 0.0012 : 0.008)];
        add(`${tid}-${b}`, { name: `${kinds[b % kinds.length]![0]!.toUpperCase()}${kinds[b % kinds.length]!.slice(1)} ${c + 1}.${t + 1}.${b + 1}`, kind: kinds[b % kinds.length]!, lon, lat, within: tid });
      }
    }
  }
  for (let f = 0; f < 20; f++) add(`farm-${f}`, { name: `Farm ${f + 1}`, kind: 'farm', lon: -0.1 + r() * 1.5, lat: 50.95 + r() * 0.35 });
  const ids = Object.keys(places);
  const people: BundlePerson[] = Array.from({ length: 300 }, (_, i) => {
    const path = Array.from({ length: 1 + Math.floor(r() * 4) }, () => ids[Math.floor(r() ** 2 * ids.length)]!);
    return { id: `p${i}`, name: `Person ${i + 1}`, light: 1, place: path[0]!, places: path.slice(1).map((id) => ({ id })) };
  });
  return buildGround(people, places)!;
}

/** A time limit, in milliseconds. Each sweep places every name on the map afresh in some 3,000 frames, and a test makes up to 16 of them. */
const SLOW = 60_000;

describe('names on the ground while zooming slowly in and out', { timeout: SLOW }, () => {
  const { ground, streets } = fixture();

  /** The sweeps of `centers` that showed unrest, and the fewest names any sweep showed on average. */
  const check = (g: Ground, centers: readonly string[]) => {
    const unsteady: string[] = [];
    let fewest = Infinity;
    for (const screen of [free, PHONE]) {
      for (const place of centers) {
        const u = sweep(g, place, screen);
        if (u.returns || u.blinks || u.brief) unsteady.push(`${place} at ${screen.w} px: ${u.returns} returns, ${u.blinks} blinks, ${u.brief} brief`);
        fewest = Math.min(fewest, u.mean);
      }
    }
    return { unsteady, fewest };
  };

  it('stay beside their pins: none blinks, comes and goes at once, or swings back to where it just was, with the harbor office on Gullhaven or beside it', () => {
    for (const g of [ground, fixture(true).ground]) {
      const { unsteady, fewest } = check(g, ['gullhaven', 'brannoc-down', 'hollins-farm', 'saltmarsh']);
      expect(unsteady).toEqual([]);
      expect(fewest).toBeGreaterThanOrEqual(4);
    }
  });

  it('stay beside their pins on a crowded ground, centered on its busiest town, a place in it, a county, a building and a farm', () => {
    const g = crowded(7);
    const busiest = g.places.reduce((a, b) => (b.children.length > a.children.length ? b : a));
    const ids = g.places.map((p) => p.id);
    const centers = [busiest.id, busiest.children[5]!, ids.find((id) => id.startsWith('county-1'))!, ids.find((id) => /^town-2-\d+-\d+$/.test(id))!, ids.find((id) => id.startsWith('farm-'))!];
    const { unsteady, fewest } = check(g, centers);
    expect(unsteady).toEqual([]);
    expect(fewest).toBeGreaterThanOrEqual(6);
  });

  it('stay beside their pins while kinds of place are turned off and on during the zoom', () => {
    const turns: PlaceKind[][] = [[], ['town'], ['farm', 'building'], ['town', 'county'], ['cemetery', 'church'], ['port', 'other']];
    // Each choice lasts a second, longer than a name takes to settle.
    const hiddenAt = (t: number) => turns[Math.floor(t / 60) % turns.length]!;
    const unsteady: string[] = [];
    const g = crowded(7);
    const busiest = g.places.reduce((a, b) => (b.children.length > a.children.length ? b : a));
    for (const [ground, centers] of [
      [fixture().ground, ['gullhaven', 'brannoc-down', 'saltmarsh']],
      [g, [busiest.id, busiest.children[5]!, 'farm-0']],
    ] as const) {
      for (const screen of [free, PHONE]) {
        for (const place of centers) {
          const u = sweep(ground, place, screen, hiddenAt);
          if (u.returns || u.blinks || u.brief) unsteady.push(`${place} at ${screen.w} px: ${u.returns} returns, ${u.blinks} blinks, ${u.brief} brief`);
        }
      }
    }
    expect(unsteady).toEqual([]);
  });

  it('of streets stay on their lines: none blinks, comes and goes at once, or swings back', () => {
    for (const place of ['gullhaven', 'saltmarsh', 'lifeboat-station']) {
      const u = streetSweep([streets], ground.byId.get(place)!);
      expect({ place, returns: u.returns, blinks: u.blinks, brief: u.brief }).toEqual({ place, returns: 0, blinks: 0, brief: 0 });
      expect(u.most, place).toBeGreaterThanOrEqual(8);
    }
  });
});
