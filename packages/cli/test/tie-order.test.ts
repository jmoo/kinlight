import { join } from 'node:path';
import { BundleData } from '@kinlight/schema';
import { describe, expect, it } from 'vitest';
import { Family } from '../../viewer/src/core/family.js';
import { compileFamily } from '../src/compile/index.js';
import { family, person } from './helpers.js';

/** Everyone in `people`, by id, with the entries of their `partners`; `held` are living and published by name only. */
async function published(people: Record<string, string[]>, held: readonly string[] = []) {
  const files = Object.entries(people).map(([id, partners]) => {
    const listed = partners.length ? `\npartners:\n${partners.map((entry) => `  - { ${entry} }`).join('\n')}` : '';
    return [`people/${id}.md`, person(`name: ${id}\nliving: ${held.includes(id)}${listed}`)];
  });
  const dir = await family(Object.fromEntries(files));
  const { bundle, diagnostics } = await compileFamily(dir, { cacheDir: join(dir, '.kinlight', 'cache') });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const data = BundleData.parse(JSON.parse(String(bundle!.files.find((file) => file.path === bundle!.manifest.data)!.bytes)));
  return { data, warnings: diagnostics.filter((d) => /order of `partners`/.test(d.message)) };
}

const engaged = 'id: bob, kind: engaged, from: 1921-06';
const married = 'id: bob, kind: married, from: 1921';

describe('ties with dates', () => {
  it('count as beginning on the first day they could have, so 1921 goes before 1921-06 whatever the order of the file', async () => {
    for (const ann of [[engaged, married], [married, engaged]]) {
      const { data, warnings } = await published({ ann, bob: [] });
      expect(data.ties.map((tie) => tie.kind)).toEqual(['married', 'engaged']);
      expect(new Family(data).partner('ann', 'bob')!.kind).toBe('married');
      expect(warnings).toEqual([]);
    }
  });

  it('go in order of the first day each could fall on, whatever the order of the file', async () => {
    for (const [first, second] of [['1920', '1921-06'], ['about 1900', '1895'], ['before 1930', '1895'], ['1919..1923', '1920'], ['1921', 'after 1921']]) {
      for (const ann of [[`id: cy, from: ${first}`, `id: bob, from: ${second}`], [`id: bob, from: ${second}`, `id: cy, from: ${first}`]]) {
        const { data, warnings } = await published({ ann, bob: [], cy: [] });
        expect(data.ties.map((tie) => tie.b), ann.join(', then ')).toEqual(['cy', 'bob']);
        expect(warnings).toEqual([]);
      }
    }
  });

  it('keep the order of the file when the first day they could fall on is the same', async () => {
    for (const [first, second] of [['1921', '1921-01'], ['1921', 'after 1920'], ['before 1930', 'before 1920'], ['1919..1923', '1919'], ['about 1900', '1890']]) {
      for (const [bob, cy] of [[first, second], [second, first]]) {
        const { data, warnings } = await published({ ann: [`id: cy, from: ${cy}`, `id: bob, from: ${bob}`], bob: [], cy: [] });
        expect(data.ties.map((tie) => tie.b), `${cy}, then ${bob}`).toEqual(['cy', 'bob']);
        expect(warnings).toEqual([]);
      }
    }
  });

  it('change places only among themselves, so that one with no date stays where the file lists it', async () => {
    const { data } = await published({ ann: ['id: bob, from: 1930', 'id: cy', 'id: dan, to: 1920'], bob: [], cy: [], dan: [] });
    expect(data.ties.map((tie) => tie.b)).toEqual(['dan', 'cy', 'bob']);
  });

  it('say nothing in the order of ties whose dates are withheld, whatever the file’s order', async () => {
    for (const ann of [[engaged, married], [married, engaged]]) {
      const { data, warnings } = await published({ ann, bob: [] }, ['ann', 'bob']);
      expect(data.ties).toEqual([{ a: 'ann', b: 'bob', kind: 'engaged' }, { a: 'ann', b: 'bob', kind: 'married' }]);
      expect(warnings).toEqual([]);
    }
  });

  it('go in order of date for someone whose own file lists neither', async () => {
    const { data, warnings } = await published({ ann: [], bob: ['id: ann, from: 1930'], cy: ['id: ann, from: 1920'] });
    expect(data.ties.map((tie) => tie.b)).toEqual(['cy', 'bob']);
    expect(warnings).toEqual([]);
  });

  it('are put in order for one person with a thousand of them within the time a test may take', async () => {
    const mates = Array.from({ length: 1000 }, (_, i) => `m${String((i * 7) % 1000).padStart(3, '0')}`);
    const people = Object.fromEntries(mates.map((id) => [id, [] as string[]]));
    const { data } = await published({ ann: mates.map((id) => `id: ${id}, from: ${2000 - Number(id.slice(1))}`), ...people });
    expect(data.ties.map((tie) => tie.b)).toEqual([...mates].sort().reverse());
  });
});

it('two people who list their two ties in opposite orders, with dates that count the same, are given one order and a warning', async () => {
  const [spring, year] = ['kind: engaged, from: 1921-01', 'kind: married, from: 1921'];
  const { data, warnings } = await published({ ann: [`id: bob, ${spring}`, `id: bob, ${year}`], bob: [`id: ann, ${year}`, `id: ann, ${spring}`] });
  expect(data.ties.map((tie) => tie.kind)).toEqual(['engaged', 'married']);
  expect(warnings.map((d) => `${d.file} ${d.message}`)).toEqual([expect.stringMatching(/^people\/ann\.md the order of `partners` here does not agree with the order in people\/bob\.md.* Correct the order in one of the files\.$/)]);
});

it('a warning of orders that disagree asks for `from` when a tie lacks one', async () => {
  const { warnings } = await published({ ann: ['id: bob', 'id: cy, from: 1921'], bob: ['id: cy, from: 1921', 'id: ann'], cy: ['id: ann, from: 1921', 'id: bob, from: 1921'] });
  expect(warnings.map((d) => d.message)).toEqual([expect.stringMatching(/Correct the order in one of the files, or give each tie its `from`\.$/)]);
});

it('a warning of orders that disagree names only files that list partners, and speaks of the dates too', async () => {
  const { warnings } = await published({
    ada: ['id: eve, from: after 1909-12-31', 'id: eve, from: 1890-06', 'id: bo'],
    bo: ['id: eve, from: 1890-06', 'id: ada', 'id: eve, from: 1890..1920'],
    eve: [],
  });
  expect(warnings.map((d) => `${d.file} ${d.message}`)).toEqual([expect.stringMatching(/^people\/ada\.md the order of `partners` here does not agree with the order in people\/bo\.md, so .* than their file or the dates of the ties give\. /)]);
});

describe('random families', () => {
  /** A date as written, and the first day it could be. */
  const DATES: readonly (readonly [text: string, first: number])[] = [
    ['1890', 18900101],
    ['about 1900', 18900101],
    ['1895', 18950101],
    ['1905-03', 19050301],
    ['about 1925', 19150101],
    ['1919..1923', 19190101],
    ['1920', 19200101],
    ['before 1921', -Infinity],
    ['1921', 19210101],
    ['1921-01', 19210101],
    ['1921-06', 19210601],
    ['about 1931-06', 19210601],
    ['1921-06-15', 19210615],
    ['after 1921', 19220101],
    ['1922', 19220101],
    ['before 1930-05', -Infinity],
    ['1930', 19300101],
    ['after 1930-06-30', 19300701],
  ];

  interface Made {
    name: string;
    a: string;
    b: string;
    date?: (typeof DATES)[number];
  }
  interface Home {
    held: string[];
    /** Each person's ties, in the order their file lists them. */
    lists: Map<string, Made[]>;
    files: Record<string, string[]>;
    ties: Made[];
  }

  /** The same numbers from 0 up to 1 for the same seed. */
  function randomFrom(seed: number): () => number {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
  }

  function makeHome(prefix: string, random: () => number): Home {
    const below = (n: number) => Math.floor(random() * n);
    const shuffled = <T>(list: readonly T[]) => {
      const left = [...list];
      return list.map(() => left.splice(below(left.length), 1)[0]!);
    };
    const people = ['ann', 'bob', 'cy', 'dan'].slice(0, 2 + below(3)).map((name) => `${prefix}-${name}`);
    const couples = new Map<string, Made[]>();
    const ties = Array.from({ length: 1 + below(5) }, (_, i): Made => {
      const [a, b] = shuffled(people).slice(0, 2).sort() as [string, string];
      const tie: Made = { name: `${prefix} tie ${i}`, a, b };
      couples.set(`${a} ${b}`, [...(couples.get(`${a} ${b}`) ?? []), tie]);
      return tie;
    });

    const entries = new Map(people.map((id) => [id, [] as { tie: Made; text: string }[]]));
    for (const spells of couples.values()) {
      const dates = shuffled(DATES);
      const alone = spells.length === 1;
      const { a, b } = spells[0]!;
      const [writer, other] = shuffled([a, b]) as [string, string];
      for (const tie of spells) {
        if (!alone || random() < 0.5) tie.date = dates.pop()!;
        const said = tie.date ? `, ${alone && random() < 0.3 ? 'to' : 'from'}: ${tie.date[0]}` : '';
        entries.get(writer)!.push({ tie, text: `id: ${other}, note: ${tie.name}${said}` });
        // A couple's one tie needs no date to be known in the second file.
        if (random() < 0.75) entries.get(other)!.push({ tie, text: `id: ${writer}, note: ${tie.name}${alone && random() < 0.5 ? '' : said}` });
      }
    }
    const listed = new Map([...entries].map(([id, list]) => [id, shuffled(list)]));
    return {
      held: people.filter(() => random() < 0.08),
      lists: new Map([...listed].map(([id, list]) => [id, list.map(({ tie }) => tie)])),
      files: Object.fromEntries([...listed].map(([id, list]) => [id, list.map(({ text }) => text)])),
      ties,
    };
  }

  const orders = <T>(items: readonly T[]): T[][] => (items.length === 0 ? [[]] : items.flatMap((item, i) => orders(items.filter((_, j) => j !== i)).map((rest) => [item, ...rest])));
  const isFull = ({ held }: Home, tie: Made) => !held.includes(tie.a) && !held.includes(tie.b);
  const everyPair = (ties: readonly Made[], holds: (x: Made, y: Made) => boolean) => ties.every((x, i) => ties.slice(i + 1).every((y) => holds(x, y)));

  /** Whether `order`, of every tie published in full, is one that each person's file and the dates of their ties allow. */
  function allows(home: Home, order: readonly Made[]): boolean {
    return [...home.lists].every(([id, all]) => {
      const list = all.filter((tie) => isFull(home, tie));
      const shown = order.filter((tie) => list.includes(tie));
      const dated = order.filter((tie) => tie.date && (tie.a === id || tie.b === id));
      return (
        list.every((tie, i) => tie.date || shown[i] === tie) &&
        everyPair(dated, (x, y) => x.date![1] <= y.date![1]) &&
        everyPair(shown.filter((tie) => tie.date), (x, y) => x.date![1] !== y.date![1] || list.indexOf(x) < list.indexOf(y))
      );
    });
  }

  it('are published in an order that every file and every date allows, and warned of exactly when there is none', async () => {
    const random = randomFrom(33);
    let [settled, warned] = [0, 0];
    for (let batch = 0; batch < 30; batch++) {
      const homes = Array.from({ length: 100 }, (_, i) => makeHome(`h${batch}x${i}`, random));
      const { data, warnings } = await published(Object.assign({}, ...homes.map((home) => home.files)) as Record<string, string[]>, homes.flatMap((home) => home.held));
      const at = new Map(data.ties.map((tie, i) => [tie.note, i]));
      for (const [i, home] of homes.entries()) {
        const shown = home.ties.filter((tie) => at.has(tie.name)).sort((x, y) => at.get(x.name)! - at.get(y.name)!);
        const what = JSON.stringify({ files: home.files, held: home.held, shown: shown.map((tie) => tie.name) });
        const possible = orders(shown).some((order) => allows(home, order));
        expect(shown, what).toHaveLength(home.ties.filter((tie) => isFull(home, tie)).length);
        expect(warnings.some((d) => d.file.startsWith(`people/h${batch}x${i}-`)), what).toBe(!possible);
        if (possible) expect(allows(home, shown), what).toBe(true);
        if (possible) settled++;
        else warned++;
      }
    }
    expect(settled).toBeGreaterThan(2000);
    expect(warned).toBeGreaterThan(50);
  }, 120_000);
});
