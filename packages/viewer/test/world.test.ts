import { BundleData as BundleDataSchema, type BundleFamily } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { bridges, readConstellations } from '../src/core/constellations.js';
import { Family } from '../src/core/family.js';
import { computeLayout, MIN_DISTANCE, MODES } from '../src/core/layout.js';
import { computeWorld, type World } from '../src/core/world.js';
import { journey } from '../src/sky/camera.js';
import { closestPair } from './geometry.js';
import { syntheticFamily, syntheticSky } from './synthetic.js';
import { build, tiny } from './tiny.js';

function world(systems: number, size: number, seed: number): { family: Family; world: World; declared: BundleFamily } {
  const { data, constellations } = syntheticSky(systems, size, seed);
  const family = new Family(data);
  const declared: BundleFamily = { title: 'A sky', constellations };
  return { family, world: computeWorld(family, readConstellations(family, declared)), declared };
}

/** Two households joined by one marriage, with a guardian inside one and a foster link across. */
function marshAndThorne(): { family: Family; declared: BundleFamily } {
  const data = build(
    {
      ellen: ['f', 'walter', 'ida'],
      walter: ['m'],
      ida: ['f'],
      jack: ['m', 'amos', 'ada'],
      amos: ['m'],
      ada: ['f'],
      kit: ['m', 'jack', 'ellen'],
      orphan: ['f'],
      foundling: ['m'],
    },
    [['ellen', 'jack', 'married']],
  );
  const seat: Record<string, string> = { ellen: 'marsh', walter: 'marsh', ida: 'marsh', kit: 'marsh', orphan: 'marsh', jack: 'thorne', amos: 'thorne', ada: 'thorne', foundling: 'thorne' };
  for (const p of data.people) p.constellation = seat[p.id]!;
  data.people.find((p) => p.id === 'orphan')!.raisedBy = [{ id: 'walter', kind: 'guardian' }];
  data.people.find((p) => p.id === 'foundling')!.raisedBy = [{ id: 'ida', kind: 'foster' }];
  const declared: BundleFamily = {
    title: 'Marsh and Thorne',
    constellations: [
      { id: 'marsh', title: 'The Marshes', anchor: 'ellen', start: ['ellen', 'nobody'] },
      { id: 'thorne', title: 'The Thornes', anchor: 'jack' },
    ],
  };
  return { family: new Family(data), declared };
}

describe('constellations', () => {
  it('make one constellation of a bundle without any, from the family’s own fields', () => {
    const family = new Family(tiny());
    const [only, ...rest] = readConstellations(family, { title: 'Tiny', subtitle: 'all of it', anchor: 'me', home: 'here', start: ['me', 'nobody'] });
    expect(rest).toEqual([]);
    expect(only).toMatchObject({ id: '', title: 'Tiny', subtitle: 'all of it', anchor: 'me', home: 'here', start: ['me'] });
    expect(only!.members).toEqual(family.people.map((p) => p.id));
  });

  it('seat people where the bundle says, in bundle order, and anyone unseated in the first', () => {
    const { family, declared } = marshAndThorne();
    family.get('kit')!.constellation = 'nowhere';
    const [marsh, thorne] = readConstellations(family, declared);
    expect(marsh!.members).toEqual(['ellen', 'walter', 'ida', 'kit', 'orphan']);
    expect(thorne!.members).toEqual(['jack', 'amos', 'ada', 'foundling']);
    expect(marsh!.start).toEqual(['ellen']);
  });

  it('find every link that crosses between two constellations, and only those', () => {
    const { family, declared } = marshAndThorne();
    const list = readConstellations(family, declared);
    const of = new Map(list.flatMap((c, i) => c.members.map((id) => [id, i] as const)));
    expect(bridges(family, (id) => of.get(id)!)).toEqual([
      { a: 'ellen', b: 'jack', kind: 'tie' },
      { a: 'kit', b: 'jack', kind: 'parent' },
      { a: 'foundling', b: 'ida', kind: 'care' },
    ]);
  });
});

describe('the world layout', () => {
  it('lays out a single tree exactly as the tree alone', () => {
    for (const [data, anchor] of [
      [tiny(), 'me'],
      [syntheticFamily(300, 3), undefined],
    ] as const) {
      const family = new Family(data);
      const alone = computeLayout(family, anchor);
      const all = computeWorld(family, readConstellations(family, anchor ? { title: 't', anchor } : { title: 't' }));
      expect(all.root).toBe(alone.root);
      for (const mode of MODES) expect([...all.positions[mode]]).toEqual([...alone.positions[mode]]);
      expect([...all.gen]).toEqual([...alone.gen]);
      expect(all.systems).toHaveLength(1);
      expect(all.systems[0]!.offset).toEqual({ x: 0, y: 0 });
    }
  });

  it('lays out each system from its own members, as if the others were not there', () => {
    const { family, declared } = marshAndThorne();
    const list = readConstellations(family, declared);
    const sky = computeWorld(family, list);
    list.forEach((c, s) => {
      const alone = computeLayout(new Family({ ...family.data, people: c.members.map((id) => family.get(id)!) }), c.anchor!);
      const { offset } = sky.systems[s]!;
      c.members.forEach((id, j) => {
        const i = sky.index.get(id)!;
        for (const mode of MODES) {
          expect(sky.positions[mode][2 * i]! - offset.x).toBeCloseTo(alone.positions[mode][2 * j]!, 6);
          expect(sky.positions[mode][2 * i + 1]! - offset.y).toBeCloseTo(alone.positions[mode][2 * j + 1]!, 6);
        }
      });
      expect(sky.systems[s]!.root).toBe(c.anchor);
    });
  });

  describe('of five systems of 500', () => {
    const { family, world: sky, declared } = world(5, 500, 21);

    it('is a valid bundle with five constellations joined by bridges', () => {
      expect(BundleDataSchema.safeParse(family.data).success).toBe(true);
      expect(sky.systems).toHaveLength(5);
      for (const system of sky.systems) expect(system.members.length).toBeGreaterThan(200);
      const of = (id: string) => sky.system[sky.index.get(id)!]!;
      const crossing = bridges(family, of);
      expect(crossing.length).toBeGreaterThanOrEqual(8);
      for (const b of crossing) expect([b.a, b.b, of(b.a) !== of(b.b)]).toEqual([b.a, b.b, true]);
      expect(declared.constellations).toHaveLength(5);
    });

    it('places everyone at finite coordinates inside their own system’s box', () => {
      for (const mode of MODES) {
        const xy = sky.positions[mode];
        sky.ids.forEach((id, i) => {
          const b = sky.systems[sky.system[i]!]!.bounds;
          const [x, y] = [xy[2 * i]!, xy[2 * i + 1]!];
          expect([id, Number.isFinite(x) && Number.isFinite(y)]).toEqual([id, true]);
          expect([id, x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY]).toEqual([id, true]);
        });
      }
    });

    it('keeps clear dark between every two systems', () => {
      const boxes = sky.systems.map((s) => s.bounds);
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i]!;
          const b = boxes[j]!;
          const dark = Math.max(b.minX - a.maxX, a.minX - b.maxX, b.minY - a.maxY, a.minY - b.maxY);
          expect([i, j, dark >= 1600]).toEqual([i, j, true]);
        }
    });

    it('leaves no two stars closer than the minimum', () => {
      const other = world(5, 500, 4).world;
      for (const mode of MODES) expect(closestPair(other.positions[mode], MIN_DISTANCE)).toBeGreaterThanOrEqual(MIN_DISTANCE * 0.99);
      for (const mode of MODES) expect(closestPair(sky.positions[mode], MIN_DISTANCE)).toBeGreaterThanOrEqual(MIN_DISTANCE * 0.99);
    });

    it('is the same every time', () => {
      const again = world(5, 500, 21).world;
      for (const mode of MODES) expect([...again.positions[mode]]).toEqual([...sky.positions[mode]]);
    });
  });

  it('refuses a person in no system or in two', () => {
    const family = new Family(build({ a: ['f'], b: ['m'] }));
    expect(() => computeWorld(family, [{ members: ['a'] }, { members: ['a', 'b'] }])).toThrow('a is in two systems');
    expect(() => computeWorld(family, [{ members: ['a'] }, { members: [] }])).toThrow('b is in no system');
  });
});

describe('a journey between systems', () => {
  const from = { x: 0, y: 0, k: 0.8 };
  const to = { x: 9000, y: 1200, k: 1.1 };
  const trip = journey(from, to, 1400);

  it('starts where the camera is and ends on the view it was sent to', () => {
    expect(trip.at(0)).toEqual(from);
    expect(trip.at(1)).toEqual(to);
    expect(trip.at(1.4)).toEqual(to);
  });

  it('draws back far enough on the way to see both ends at once', () => {
    const middle = trip.at(0.5);
    expect(Math.hypot(to.x - from.x, to.y - from.y) * middle.k).toBeLessThanOrEqual(1400);
    for (let t = 0; t <= 1; t += 0.05) expect(Number.isFinite(trip.at(t).k) && trip.at(t).k > 0).toBe(true);
  });

  it('takes between one and a half and two and a half seconds', () => {
    expect(trip.duration).toBeGreaterThanOrEqual(1.5);
    expect(trip.duration).toBeLessThanOrEqual(2.5);
    expect(journey(from, { x: 10, y: 0, k: 0.8 }, 1400).duration).toBe(1.5);
    expect(journey(from, { x: 1e9, y: 0, k: 0.8 }, 1400).duration).toBe(2.5);
  });
});
