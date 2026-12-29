import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ArrivalInput, arrival, sketch } from '../src/core/arrival.js';
import { ARRIVAL_WORDS } from '../src/core/words.js';
import { recallChoice, rememberChoice } from '../src/ui/storage.js';

const two = [{ id: 'marsh' }, { id: 'thorne' }];
const people: Record<string, number> = { ellen: 0, jack: 1 };
const visit = (patch: Partial<ArrivalInput>): ArrivalInput => ({
  c: null,
  p: null,
  constellations: two,
  remembered: null,
  systemOfPerson: (id) => people[id] ?? null,
  ...patch,
});

describe('where a visit opens', () => {
  it('offers the chooser at the bare address when nothing is remembered', () => {
    expect(arrival(visit({}))).toEqual({ kind: 'choose' });
  });

  it('opens the remembered constellation at the bare address, without recording it again', () => {
    expect(arrival(visit({ remembered: 'thorne' }))).toEqual({ kind: 'open', system: 1, record: false });
  });

  it('offers the chooser when the remembered constellation no longer exists', () => {
    expect(arrival(visit({ remembered: 'gone' }))).toEqual({ kind: 'choose' });
  });

  it('treats an empty c or p as naming none', () => {
    expect(arrival(visit({ c: '', p: '' }))).toEqual({ kind: 'choose' });
  });

  it('opens the constellation c names and records it when nothing is remembered', () => {
    expect(arrival(visit({ c: 'thorne' }))).toEqual({ kind: 'open', system: 1, record: true });
  });

  it('opens the constellation c names and keeps an earlier choice', () => {
    expect(arrival(visit({ c: 'thorne', remembered: 'marsh' }))).toEqual({ kind: 'open', system: 1, record: false });
  });

  it('records the constellation c names when the remembered one no longer exists', () => {
    expect(arrival(visit({ c: 'thorne', remembered: 'gone' }))).toEqual({ kind: 'open', system: 1, record: true });
  });

  it('opens the constellation of the person p names, ahead of c, and records it when nothing is remembered', () => {
    expect(arrival(visit({ p: 'jack', c: 'marsh' }))).toEqual({ kind: 'open', system: 1, record: true });
  });

  it('opens the constellation of the person p names and keeps an earlier choice', () => {
    expect(arrival(visit({ p: 'jack', remembered: 'marsh' }))).toEqual({ kind: 'open', system: 1, record: false });
  });

  it('opens the constellation c names when p names nobody in the sky', () => {
    expect(arrival(visit({ p: 'nobody', c: 'thorne' }))).toEqual({ kind: 'open', system: 1, record: true });
  });

  it('opens the first constellation for an unknown c or p, recording nothing and ignoring what is remembered', () => {
    expect(arrival(visit({ p: 'nobody' }))).toEqual({ kind: 'open', system: 0, record: false });
    expect(arrival(visit({ c: 'gone' }))).toEqual({ kind: 'open', system: 0, record: false });
    expect(arrival(visit({ c: 'gone', remembered: 'thorne' }))).toEqual({ kind: 'open', system: 0, record: false });
  });

  it('never offers a choice in a sky of one constellation', () => {
    expect(arrival(visit({ constellations: [{ id: 'marsh' }] }))).toEqual({ kind: 'open', system: 0, record: false });
    expect(arrival(visit({ constellations: [{ id: 'marsh' }], c: 'marsh' }))).toEqual({ kind: 'open', system: 0, record: false });
  });

  it('never offers a choice in a sky without constellations', () => {
    expect(arrival(visit({ constellations: [] }))).toEqual({ kind: 'open', system: 0, record: false });
  });
});

describe('the words of the chooser', () => {
  it('spells out the count of families and says "the other" for two', () => {
    expect(ARRIVAL_WORDS.share(2)).toBe('Two families share this sky. Choose one to begin; you can cross to the other at any time.');
  });

  it('says "the others" for three or more and spells out through ten', () => {
    expect(ARRIVAL_WORDS.share(3)).toBe('Three families share this sky. Choose one to begin; you can cross to the others at any time.');
    expect(ARRIVAL_WORDS.share(10)).toMatch(/^Ten families /);
  });

  it('writes counts above ten in digits', () => {
    expect(ARRIVAL_WORDS.share(11)).toMatch(/^11 families share this sky\./);
  });

  it('counts people in the singular and plural', () => {
    expect(ARRIVAL_WORDS.people(1)).toBe('1 person');
    expect(ARRIVAL_WORDS.people(227)).toBe('227 people');
    expect(ARRIVAL_WORDS.people(1234)).toBe('1,234 people');
  });
});

describe('a constellation’s picture', () => {
  const xy = new Float64Array([0, 0, 200, 100, 100, 50, 900, 900]);

  it('fits the members into the unit square, keeping their shape and centering the short side', () => {
    const stars = sketch(xy, [0, 1, 2], () => 0);
    expect(stars.map(({ x, y }) => [x, y])).toEqual([
      [0, 0.25],
      [1, 0.75],
      [0.5, 0.5],
    ]);
  });

  it('leaves out stars that are not members', () => {
    expect(sketch(xy, [0, 1], () => 0)).toHaveLength(2);
  });

  it('draws the dimmest first, with light rounded into the five levels', () => {
    const light = [3.6, 0.2, 9];
    expect(sketch(xy, [0, 1, 2], (i) => light[i]!).map((s) => s.level)).toEqual([0, 4, 4]);
  });

  it('puts a lone star in the middle', () => {
    expect(sketch(xy, [3], () => 1)).toEqual([{ x: 0.5, y: 0.5, level: 1 }]);
  });

  it('is empty for a constellation with nobody in it', () => {
    expect(sketch(xy, [], () => 0)).toEqual([]);
  });
});

describe('the remembered choice', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function store(): Map<string, string> {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
    });
    return items;
  }

  it('is kept under a key that a rebuild of the bundle does not change', () => {
    const items = store();
    rememberChoice('Marsh and Thorne', 'thorne');
    expect([...items.keys()]).toEqual(['kinlight:Marsh and Thorne']);
    expect(recallChoice('Marsh and Thorne')).toBe('thorne');
  });

  it('is nothing for another family, or when what is stored cannot be read', () => {
    const items = store();
    expect(recallChoice('Marsh and Thorne')).toBeNull();
    items.set('kinlight:Marsh and Thorne', 'not json');
    expect(recallChoice('Marsh and Thorne')).toBeNull();
    items.set('kinlight:Marsh and Thorne', '{"constellation":7}');
    expect(recallChoice('Marsh and Thorne')).toBeNull();
  });

  it('is nothing, and choosing does not fail, when storage throws', () => {
    const fail = () => {
      throw new Error('private browsing');
    };
    vi.stubGlobal('localStorage', { getItem: fail, setItem: fail });
    expect(() => rememberChoice('Marsh and Thorne', 'thorne')).not.toThrow();
    expect(recallChoice('Marsh and Thorne')).toBeNull();
  });
});
