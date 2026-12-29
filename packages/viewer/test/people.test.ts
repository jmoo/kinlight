import { describe, expect, it } from 'vitest';
import { BundleDataReader } from '@kinlight/schema';
import { Family } from '../src/core/family.js';
import { Kinship } from '../src/core/kinship.js';
import { Camera } from '../src/sky/camera.js';
import { careYears, kinChips, lookerLists, lookers, relationLine, viewable, walk } from '../src/ui/people.js';
import { build, cared, tiny } from './tiny.js';

describe('family chips', () => {
  const family = new Family(tiny());

  it('names each relative by how they relate to the person shown', () => {
    const chips = kinChips(family, 'me');
    expect(chips.parents).toEqual([
      { id: 'dad', role: 'father' },
      { id: 'mum', role: 'mother' },
    ]);
    expect(chips.partners).toEqual([{ id: 'wife', role: 'married' }]);
    expect(chips.siblings).toContainEqual({ id: 'halfbro', role: 'half-brother' });
    expect(chips.siblings).toContainEqual({ id: 'sib-x', role: 'sibling' });
    expect(kinChips(family, 'dad').partners).toContainEqual({ id: 'dads-ex', role: 'once married' });
  });

  it('does not call two people who only share a child a couple', () => {
    const f = new Family(build({ kid: ['f', 'pa', 'ada'], pa: ['m'], ada: ['f'], bea: ['f'], one: ['m', 'pa', 'bea'], two: ['m', 'pa', 'bea'] }));
    expect(kinChips(f, 'pa').partners).toEqual([
      { id: 'ada', role: 'child with' },
      { id: 'bea', role: 'children with' },
    ]);
  });

  it('says what each tie is or was, with its notes', () => {
    const data = build({ me: ['m'], a: ['f'], b: ['f'], c: ['f'], d: ['f'], e: ['f'], g: ['f'] });
    data.ties = [
      { a: 'a', b: 'me', kind: 'married', ended: 'divorce', to: { year: 1920 }, note: 'In Hull.' },
      { a: 'a', b: 'me', kind: 'married', from: { year: 1925 }, note: 'Again.' },
      { a: 'b', b: 'me', kind: 'engaged', ended: 'unknown' },
      { a: 'c', b: 'me', ended: 'separation' },
      { a: 'd', b: 'me' },
      { a: 'e', b: 'me', kind: 'married', ended: 'death' },
      { a: 'g', b: 'me', kind: 'married', ended: 'annulment' },
    ];
    expect(kinChips(new Family(data), 'me').partners).toEqual([
      { id: 'a', role: 'married', note: 'In Hull. Again.' },
      { id: 'b', role: 'once engaged to' },
      { id: 'c', role: 'former partner' },
      { id: 'd', role: 'partner' },
      { id: 'e', role: 'married' },
      { id: 'g', role: 'once married' },
    ]);
  });

  it('shows a tie whose bundle writes null for how it ended as a current one', () => {
    const data = { ...build({ me: ['m'], a: ['f'] }), ties: [{ a: 'a', b: 'me', kind: 'married', ended: null, to: null }] };
    expect(kinChips(new Family(BundleDataReader.parse(data)), 'me').partners).toEqual([{ id: 'a', role: 'married' }]);
  });

  it('names a couple with several ties by the weightiest still standing, or the weightiest of all when none stands, the last of equals', () => {
    const engaged = { kind: 'engaged', from: { year: 1921, month: 6 } } as const;
    const married = { kind: 'married', from: { year: 1921 } } as const;
    const partner = { kind: 'partner', from: { year: 1930 } } as const;
    const divorced = { kind: 'married', ended: 'divorce', from: { year: 1910 } } as const;
    const again = { kind: 'married', from: { year: 1925 } } as const;
    const brokenOff = { kind: 'engaged', ended: 'unknown' } as const;
    const widowedThenParted = { kind: 'married', ended: 'separation', from: { year: 1930 } } as const;
    for (const [ties, main, past] of [
      [[engaged, married], married, false],
      [[married, engaged], married, false],
      [[engaged, partner], engaged, false],
      [[partner, {}], partner, false],
      [[divorced, partner], partner, false],
      [[divorced, again], again, false],
      [[again, divorced], again, false],
      [[married, again], again, false],
      [[divorced, brokenOff], divorced, true],
      [[brokenOff, divorced], divorced, true],
      [[divorced, widowedThenParted], widowedThenParted, true],
      [[brokenOff, { ended: 'unknown' }], brokenOff, true],
    ] as const) {
      const data = build({ me: ['m'], a: ['f'] });
      data.ties = ties.map((tie) => ({ a: 'a', b: 'me', ...tie }));
      const shown = new Family(data).partner('me', 'a')!;
      expect({ main: shown.main, kind: shown.kind, past: shown.past }, JSON.stringify(ties)).toEqual({ main: { a: 'a', b: 'me', ...main }, kind: main.kind, past });
    }
  });

  it('does not offer a placeholder as a partner', () => {
    const data = build({ kid: ['f', 'pa', 'gap'], pa: ['m'], gap: [''] });
    data.people.find((p) => p.id === 'gap')!.placeholder = true;
    const f = new Family(data);
    expect(kinChips(f, 'pa').partners).toEqual([]);
    expect(kinChips(f, 'kid').parents.map((c) => c.id)).toEqual(['pa', 'gap']);
  });
});

describe('care chips', () => {
  it('say who raised someone and whom they raised, with the kind when it is known, the years and the note', () => {
    const data = build({ kit: ['f', 'pa'], pa: ['m'], ada: ['f'], tom: ['m'] });
    data.people[0]!.raisedBy = [
      { id: 'ada', kind: 'foster', from: { year: 1902 }, to: { year: 1910 }, note: 'After the fire.' },
      { id: 'tom', kind: 'guardian' },
      { id: 'pa' },
    ];
    const f = new Family(data);
    expect(kinChips(f, 'kit').carers).toEqual([
      { id: 'ada', role: 'raised by · foster · 1902 to 1910', note: 'After the fire.' },
      { id: 'tom', role: 'raised by · guardian' },
      { id: 'pa', role: 'raised by' },
    ]);
    expect(kinChips(f, 'ada').raised).toEqual([{ id: 'kit', role: 'raised · foster · 1902 to 1910', note: 'After the fire.' }]);
    expect(kinChips(f, 'tom').raised).toEqual([{ id: 'kit', role: 'raised · guardian' }]);
  });

  it('give the years that are known', () => {
    expect(careYears({ from: { year: 1902, qualifier: 'about' } })).toBe('from about 1902');
    expect(careYears({ to: { year: 1910 } })).toBe('until 1910');
    expect(careYears({})).toBe('');
  });
});

describe('walking the tree', () => {
  const family = new Family(tiny());

  it('goes up to a parent, down to a child, and across siblings', () => {
    expect(walk(family, 'me', 'up')).toBe('dad');
    expect(walk(family, 'me', 'down')).toBe('son');
    const row = ['halfbro', 'me', 'sib-x', 'sister'];
    expect(walk(family, 'me', 'right')).toBe('sib-x');
    expect(walk(family, 'me', 'left')).toBe('halfbro');
    expect(walk(family, 'sister', 'right')).toBe(row[0]);
  });

  it('goes up to a carer and down to someone raised when there are no parents or children', () => {
    const f = new Family(cared());
    expect(walk(f, 'co-ward', 'up')).toBe('warden');
    expect(walk(f, 'warden', 'down')).toBe('co-ward');
    expect(walk(f, 'me', 'up')).toBe('dad');
  });

  it('goes across partners when there are no siblings', () => {
    expect(walk(family, 'cousins-husband', 'right')).toBe('cousin');
    expect(walk(family, 'stranger', 'right')).toBeNull();
    expect(walk(family, 'grandma', 'up')).toBeNull();
  });
});

describe('the relation line', () => {
  const family = new Family(tiny());
  const kinship = new Kinship(family);

  it('uses kinship when there is a "you", and introduces the person otherwise', () => {
    expect(relationLine(family, kinship, 'me', family.get('aunt')!)).toBe('your aunt');
    expect(relationLine(family, kinship, null, family.get('aunt')!)).toBe('daughter of grandpa & grandma');
    expect(relationLine(family, kinship, 'me', family.get('stranger')!)).toBe('');
  });
});

describe('the camera', () => {
  const camera = () => {
    const c = new Camera();
    c.width = 1000;
    c.height = 600;
    return c;
  };

  it('fits a box inside the insets', () => {
    const c = camera();
    c.insets = { left: 200, right: 0, top: 0, bottom: 0 };
    c.fit(-100, -50, 100, 50, 0, true);
    expect(c.toScreenX(0)).toBeCloseTo(600);
    expect(c.toScreenX(100) - c.toScreenX(-100)).toBeCloseTo(800);
  });

  it('keeps the point under the pointer still while zooming', () => {
    const c = camera();
    c.fit(-100, -100, 100, 100, 0, true);
    const wx = (700 - c.centre.x) / c.current.k + c.current.x;
    c.zoomAt(700, 200, 2);
    c.current = { ...c.target };
    expect((wx - c.current.x) * c.current.k + c.centre.x).toBeCloseTo(700);
  });

  it('eases toward its target and comes to rest', () => {
    const c = camera();
    c.fit(-100, -100, 100, 100, 0, true);
    c.lookAt(50, 50, 2);
    let steps = 0;
    while (c.step(1 / 60, 7) && steps < 1000) steps++;
    expect(steps).toBeLessThan(1000);
    expect(c.current).toEqual(c.target);
  });

  it('zooms no further than the limits its owner sets', () => {
    const c = camera();
    c.fit(-100, -100, 100, 100, 0, true);
    c.limits = { min: 0.001, max: 10 };
    c.zoomAt(500, 300, 1e6);
    expect(c.target.k).toBe(10);
    c.zoomAt(500, 300, 1e-9);
    expect(c.target.k).toBe(0.001);
    c.lookAt(0, 0, 50);
    expect(c.target.k).toBe(10);
  });

  it('reaches past the limits it derives from the fitted zoom when its owner allows', () => {
    const c = camera();
    c.fit(-100, -100, 100, 100, 0, true);
    const derived = c.maxZoom;
    c.limits = { min: 0.001, max: derived * 100 };
    c.zoomAt(500, 300, 1e6);
    expect(c.target.k).toBe(derived * 100);
  });
});

describe('view as', () => {
  const people = [{ id: 'ann' }, { id: 'bo' }, { id: 'cy' }];

  it('offers the people of the constellation being visited', () => {
    expect(lookers(people, ['ann', 'cy'], null)).toEqual([{ id: 'ann' }, { id: 'cy' }]);
  });

  it('keeps whoever is already chosen, even from another constellation', () => {
    expect(lookers(people, ['ann', 'cy'], 'bo')).toEqual([{ id: 'ann' }, { id: 'bo' }, { id: 'cy' }]);
  });

  it('never offers someone left out of the list, even when chosen', () => {
    const marked = [{ id: 'ann' }, { id: 'bo', viewAs: false as const }];
    expect(lookers(marked, ['ann', 'bo'], 'bo')).toEqual([{ id: 'ann' }]);
  });

  it('turns a saved choice of someone left out of the list, or unknown, into nobody in particular', () => {
    const data = build({ ann: ['f'], bo: ['m'] });
    data.people[1]!.viewAs = false;
    const family = new Family(data);
    expect(viewable(family, 'ann')).toBe('ann');
    expect(viewable(family, 'bo')).toBeNull();
    expect(viewable(family, 'nobody-here')).toBeNull();
    expect(viewable(family, '')).toBeNull();
    expect(viewable(family, undefined)).toBeNull();
  });
});

describe('the View as list', () => {
  // zed's children are amy's step-siblings: zed married her mother and is nobody's father here.
  const data = build(
    {
      amy: ['f', 'pa', 'ma'],
      pa: ['m'],
      ma: ['f'],
      bea: ['f', 'pa', 'ma'],
      cal: ['m'],
      dot: ['f', 'cal', 'bea'],
      zed: ['m'],
      abe: ['m', 'zed'],
      ivy: ['f'],
      old: ['m'],
    },
    [
      ['ma', 'zed', 'married'],
      ['abe', 'ivy', 'married'],
    ],
  );
  const person = (id: string) => data.people.find((p) => p.id === id)!;
  for (const id of ['amy', 'bea', 'cal', 'dot', 'zed', 'abe', 'ivy']) person(id).living = true;
  person('bea').name = 'Beatrice Anne Long';
  person('bea').short = 'Bea Long';
  person('old').name = 'Oldham Peter Long';
  person('old').short = 'Old Long';
  person('cal').name = 'Calder Ross Long';
  person('cal').short = 'Calder Long';
  person('cal').brief = 'Cal Long';
  const family = new Family(data);
  const all = data.people.map((p) => p.id);
  const ids = (list: { id: string }[]) => list.map((p) => p.id);

  it("puts the anchor's blood relatives and their partners before the other living", () => {
    expect(ids(lookerLists(family, all, null, 'amy').living)).toEqual(['amy', 'bea', 'cal', 'dot', 'zed', 'abe', 'ivy']);
  });

  it('lists the living in one run when there is no anchor', () => {
    expect(ids(lookerLists(family, all, null, null).living)).toEqual(['abe', 'amy', 'bea', 'cal', 'dot', 'ivy', 'zed']);
  });

  it('shows the living by their brief name, else their short name, and the rest by their full name', () => {
    const lists = lookerLists(family, all, null, 'amy');
    expect(lists.living.find((p) => p.id === 'cal')!.label).toBe('Cal Long');
    expect(lists.living.find((p) => p.id === 'bea')!.label).toBe('Bea Long');
    expect(lists.others.find((p) => p.id === 'old')!.label).toBe('Oldham Peter Long');
    expect(ids(lists.others)).toEqual(['ma', 'old', 'pa']);
  });
});

describe('partners whose marriages have no dates', () => {
  it('are in the order of the bundle, in the introduction and the panel, not of their births', () => {
    const data = build({ kid: ['f', 'pa', 'eve'], pa: ['m'], bea: ['f'], cass: ['f'], dot: ['f'], eve: ['f'] });
    data.ties = ['cass', 'dot', 'bea'].map((b) => ({ a: 'pa', b, kind: 'married' as const }));
    for (const [id, year] of Object.entries({ bea: 1850, eve: 1855, dot: 1860, cass: 1870 })) data.people.find((p) => p.id === id)!.born = { year };
    const family = new Family(data);
    expect(relationLine(family, new Kinship(family), null, family.get('pa')!)).toBe('married cass, then dot, then bea');
    expect(kinChips(family, 'pa').partners.map((c) => c.id)).toEqual(['cass', 'dot', 'bea', 'eve']);
  });
});
