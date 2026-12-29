import { BundleData as BundleDataSchema } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { Family } from '../src/core/family.js';
import { components, generations } from '../src/core/generations.js';
import { computeLayout, MIN_DISTANCE, MODES } from '../src/core/layout.js';
import { spread } from '../src/core/tree.js';
import { closestPair } from './geometry.js';
import { syntheticFamily } from './synthetic.js';
import { build, tiny } from './tiny.js';

describe('the synthetic family', () => {
  it('is a valid bundle with several unconnected groups', () => {
    const data = syntheticFamily(400, 7);
    expect(BundleDataSchema.safeParse(data).success).toBe(true);
    expect(components(new Family(data)).length).toBeGreaterThanOrEqual(4);
  });
});

describe('generations', () => {
  const family = new Family(tiny());

  it('counts ancestors up, descendants down and partners level', () => {
    const gen = generations(family, 'me');
    expect(gen.get('me')).toBe(0);
    expect(gen.get('dad')).toBe(1);
    expect(gen.get('grandpa')).toBe(2);
    expect(gen.get('son')).toBe(-1);
    expect(gen.get('wife')).toBe(0);
    expect(gen.get('aunt')).toBe(1);
    expect(gen.get('cousin')).toBe(0);
    expect(gen.get('aunts-husband')).toBe(1);
    expect(gen.get('wifes-mother')).toBe(1);
  });
});

/** A time limit, in milliseconds: a layout pushes every pair of close stars apart, over and over, in each of its arrangements. */
const SLOW = 60_000;

describe('layout', { timeout: SLOW }, () => {
  for (const [label, data] of [
    ['a small family', tiny()],
    ['a synthetic family of 300', syntheticFamily(300, 3)],
  ] as const) {
    describe(label, () => {
      const family = new Family(data);
      const layout = computeLayout(family);

      it('places everyone, once, at finite coordinates in every mode', () => {
        for (const mode of MODES) {
          const xy = layout.positions[mode];
          expect(xy.length).toBe(2 * data.people.length);
          for (const v of xy) expect(Number.isFinite(v)).toBe(true);
        }
      });

      it('leaves no two stars closer than the minimum', () => {
        for (const mode of MODES) expect(closestPair(layout.positions[mode], MIN_DISTANCE)).toBeGreaterThanOrEqual(MIN_DISTANCE * 0.99);
      });

      it('is the same every time', () => {
        const again = computeLayout(new Family(structuredClone(data)));
        for (const mode of MODES) expect([...again.positions[mode]]).toEqual([...layout.positions[mode]]);
      });

      it('sets the tree in rows, parents above their children and couples level', () => {
        const xy = layout.positions.tree;
        const y = (id: string) => xy[2 * layout.index.get(id)! + 1]!;
        for (const p of data.people) {
          const g = layout.gen[layout.index.get(p.id)!]!;
          for (const parent of family.parents(p.id)) {
            if (layout.gen[layout.index.get(parent)!]! === g + 1) expect(y(parent)).toBeLessThan(y(p.id));
          }
          for (const m of family.partners(p.id)) {
            if (layout.gen[layout.index.get(m.id)!]! === g) expect(y(m.id)).toBe(y(p.id));
          }
        }
      });

      it('keeps the dome above the horizon', () => {
        const xy = layout.positions.dome;
        for (let i = 1; i < xy.length; i += 2) expect(xy[i]!).toBeLessThanOrEqual(-40 + 1e-9);
      });

      it('sets someone who married in beside their partner', () => {
        const xy = layout.positions.dome;
        const far: string[] = [];
        const line = family.ancestors(layout.root);
        let checked = 0;
        for (const p of data.people) {
          if (family.parents(p.id).length || line.has(p.id)) continue;
          for (const m of family.partners(p.id)) {
            if (m.past || !m.ties.length || !family.parents(m.id).length) continue;
            if (layout.gen[layout.index.get(p.id)!] !== layout.gen[layout.index.get(m.id)!]) continue;
            const a = layout.index.get(p.id)!;
            const b = layout.index.get(m.id)!;
            const d = Math.hypot(xy[2 * a]! - xy[2 * b]!, xy[2 * a + 1]! - xy[2 * b + 1]!);
            checked++;
            if (d > 260) far.push(`${p.id}–${m.id}: ${Math.round(d)}`);
          }
        }
        expect(checked).toBeGreaterThan(0);
        expect(far.length / checked).toBeLessThan(0.1);
      });
    });
  }

  it('seats someone known only through care a generation above the person they raised, near them', () => {
    const data = build({ me: ['m', 'dad', 'mum'], dad: ['m'], mum: ['f'], guardian: ['f'], ward: ['m'], loner: ['f'] });
    data.people[0]!.raisedBy = [{ id: 'guardian', kind: 'guardian' }];
    data.people.find((p) => p.id === 'ward')!.raisedBy = [{ id: 'mum', kind: 'foster' }];
    const family = new Family(data);
    const gen = generations(family, 'me');
    expect(gen.get('guardian')).toBe(1);
    expect(gen.get('ward')).toBe(0);
    const layout = computeLayout(family, 'me');
    const xy = layout.positions.dome;
    const distance = (a: string, b: string) => {
      const i = layout.index.get(a)!;
      const j = layout.index.get(b)!;
      return Math.hypot(xy[2 * i]! - xy[2 * j]!, xy[2 * i + 1]! - xy[2 * j + 1]!);
    };
    expect(distance('guardian', 'me')).toBeLessThan(distance('loner', 'me'));
    expect(distance('ward', 'mum')).toBeLessThan(distance('loner', 'mum'));
  });

  it('never lets a care link move someone placed by blood or marriage', () => {
    const plain = tiny();
    const care = tiny();
    care.people.find((p) => p.id === 'me')!.raisedBy = [{ id: 'g6ma', kind: 'guardian' }];
    care.people.find((p) => p.id === 'cousin')!.raisedBy = [{ id: 'stranger', kind: 'foster' }];
    const before = generations(new Family(plain), 'me');
    const after = generations(new Family(care), 'me');
    for (const [id, g] of before) expect([id, after.get(id)]).toEqual([id, g]);
    expect(after.get('stranger')).toBe(1);
  });

  it('hangs the sky from the anchor when given one', () => {
    const family = new Family(tiny());
    expect(computeLayout(family, 'cousin').root).toBe('cousin');
    expect(computeLayout(family).root).toBe('ggchild');
  });

  it('lays out 2,000 people with none too close', () => {
    const data = syntheticFamily(2000, 11);
    expect(data.people.length).toBeGreaterThanOrEqual(1900);
    const family = new Family(data);
    const layout = computeLayout(family);
    for (const mode of MODES) expect(closestPair(layout.positions[mode], MIN_DISTANCE)).toBeGreaterThanOrEqual(MIN_DISTANCE * 0.99);
  });
});

describe('spreading a row', () => {
  it('leaves people where they want to be when there is room', () => {
    expect(spread([0, 100, 250], 50)).toEqual([0, 100, 250]);
  });

  it('opens the gap evenly about a crowd', () => {
    expect(spread([0, 0, 0], 10)).toEqual([-10, 0, 10]);
  });
});
