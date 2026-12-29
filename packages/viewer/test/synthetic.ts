import { assignConstellations, type BundleConstellation, type BundleData, type BundlePerson, type BundleTie, type Sex, type TieEnd, type TieKind } from '@kinlight/schema';
import { Family } from '../src/core/family.js';
import { components } from '../src/core/generations.js';
import { rng } from '../src/core/random.js';

const GIVEN_F = ['Ada', 'Brisa', 'Calla', 'Dorne', 'Elsabet', 'Fenna', 'Greer', 'Hesper', 'Ilsa', 'Jessamy', 'Kestra', 'Liesl'];
const GIVEN_M = ['Aldo', 'Bram', 'Corwin', 'Davin', 'Emmet', 'Fenwick', 'Garrow', 'Hollis', 'Ivo', 'Joran', 'Kell', 'Lorne'];
const SURNAMES = ['Ashvale', 'Brindle', 'Corrow', 'Dunmere', 'Ellery', 'Fallowmere', 'Gorsedge', 'Hatherly', 'Inchcombe', 'Jessop'];

/**
 * A fictional family of about `size` people grown downward from a few founding couples:
 * people marry within their generation (so cousins sometimes marry), marry in from outside,
 * remarry (so there are half-siblings), and some links are left to placeholders. A few
 * small unconnected families and a loner are added at the end. Ids are `<prefix>-<n>`.
 */
export function syntheticFamily(size: number, seed = 1, prefix = 'p'): BundleData {
  const r = rng(seed);
  const pick = <T>(list: readonly T[]) => list[Math.floor(r() * list.length)]!;
  const people: BundlePerson[] = [];
  const ties: BundleTie[] = [];
  const byId = new Map<string, BundlePerson>();

  const make = (sex: Sex | undefined, year: number, surname: string, parents?: [string, string]): BundlePerson => {
    const id = `${prefix}-${people.length}`;
    const given = sex === 'f' ? pick(GIVEN_F) : sex === 'm' ? pick(GIVEN_M) : pick([...GIVEN_F, ...GIVEN_M]);
    const p: BundlePerson = { id, name: `${given} ${surname}`, light: Math.floor(r() * 5) };
    if (sex) p.sex = sex;
    if (r() < 0.75) p.born = r() < 0.15 ? { year: Math.round(year), qualifier: 'about' } : { year: Math.round(year) };
    if (year > 1945) p.living = true;
    else if (r() < 0.6) p.died = { year: Math.round(year + 40 + r() * 40) };
    if (parents) p.parents = [{ id: parents[0], slot: 'father' }, { id: parents[1], slot: 'mother' }];
    if (r() < 0.3) p.line = surname;
    people.push(p);
    byId.set(id, p);
    return p;
  };
  const tie = (a: string, b: string, kind: TieKind, ended?: TieEnd) => ties.push({ ...(a < b ? { a, b } : { a: b, b: a }), kind, ...(ended && { ended }) });
  const surname = (p: BundlePerson) => p.name.split(' ').slice(1).join(' ');
  const yearOf = (p: BundlePerson) => p.born?.year ?? 1800;

  const founders = Math.max(2, Math.round(size / 80));
  let current: BundlePerson[] = [];
  for (let i = 0; i < founders; i++) {
    const fam = SURNAMES[i % SURNAMES.length]!;
    const f = make('m', 1700 + r() * 10, fam);
    const m = make('f', 1702 + r() * 10, pick(SURNAMES));
    const kids = 2 + Math.floor(r() * 3);
    for (let k = 0; k < kids; k++) current.push(make(r() < 0.5 ? 'f' : 'm', 1728 + r() * 15, fam, [f.id, m.id]));
  }

  const budget = size - 12;
  while (people.length < budget && current.length) {
    const pool = [...current].sort(() => r() - 0.5);
    const taken = new Set<string>();
    const next: BundlePerson[] = [];
    for (const a of pool) {
      if (people.length >= budget) break;
      if (taken.has(a.id) || r() < 0.2) continue;
      taken.add(a.id);
      let b = pool.find(
        (c) => !taken.has(c.id) && c.sex !== a.sex && c.parents?.[0]?.id !== a.parents?.[0]?.id && r() < 0.12,
      );
      if (!b) b = make(a.sex === 'f' ? 'm' : 'f', yearOf(a) + (r() - 0.5) * 8, pick(SURNAMES));
      taken.add(b.id);
      const [father, mother] = a.sex === 'm' ? [a, b] : [b, a];
      let mum = mother;
      if (r() < 0.04) {
        mum = make(undefined, yearOf(father), '');
        mum.name = 'Not yet named';
        mum.placeholder = true;
        delete mum.born;
        delete mum.died;
        delete mum.living;
      }
      const room = Math.max(0, budget - people.length);
      const kids = Math.min(room, r() < 0.15 ? 0 : 1 + Math.floor(r() * 3.6));
      for (let k = 0; k < kids; k++)
        next.push(make(r() < 0.06 ? undefined : r() < 0.5 ? 'f' : 'm', yearOf(father) + 22 + r() * 16, surname(father), [father.id, mum.id]));
      if (kids === 0) tie(father.id, mother.id, r() < 0.1 ? 'engaged' : 'married');
      else if (!mum.placeholder) tie(father.id, mum.id, 'married');
      if (r() < 0.08 && people.length < budget) {
        const second = make(a.sex === 'f' ? 'm' : 'f', yearOf(a) + r() * 6, pick(SURNAMES));
        tie(a.id, second.id, 'married');
        tie(a.id, b.id, 'married', 'divorce');
        const [f2, m2] = a.sex === 'm' ? [a, second] : [second, a];
        next.push(make('f', yearOf(a) + 30, surname(f2), [f2.id, m2.id]));
      }
    }
    if (!next.length) break;
    current = next;
  }

  const loner = make('f', 1850, 'Quarrender');
  loner.light = 2;
  for (let i = 0; i < 2; i++) {
    const fam = `Wexley${i ? 'ton' : ''}`;
    const f = make('m', 1820 + i * 30, fam);
    const m = make('f', 1822 + i * 30, 'Yarrow');
    tie(f.id, m.id, 'married');
    for (let k = 0; k < 2 + i; k++) make(k % 2 ? 'f' : 'm', 1850 + i * 30 + k * 2, fam, [f.id, m.id]);
  }

  return { people, ties: dedupe(ties), places: {}, tags: {} };
}

function dedupe(ties: BundleTie[]): BundleTie[] {
  const seen = new Map<string, BundleTie>();
  for (const t of ties) seen.set(`${t.a}|${t.b}`, t);
  return [...seen.values()];
}

/**
 * Several synthetic families in one sky, each a constellation anchored on the youngest
 * person with both parents in its largest group, each joined to the one before by a
 * marriage and a foster link. People outside a family's largest group name their own
 * constellation; everyone else is seated by the source format's rule, as a compiler would.
 */
export function syntheticSky(systems: number, size: number, seed = 1): { data: BundleData; constellations: BundleConstellation[] } {
  const parts = Array.from({ length: systems }, (_, s) => syntheticFamily(size, seed + s, `s${s}`));
  const mains = parts.map((part) => new Set(components(new Family(part))[0]));
  const data: BundleData = { people: parts.flatMap((p) => p.people), ties: parts.flatMap((p) => p.ties), places: {}, tags: {} };
  const anchors = parts.map((part, s) => [...part.people].reverse().find((p) => mains[s]!.has(p.id) && p.parents?.length === 2 && !p.placeholder)!);
  const unwed = (s: number, sex: Sex) =>
    parts[s]!.people.find(
      (p) => mains[s]!.has(p.id) && p.sex === sex && p.parents && !p.placeholder && !parts[s]!.ties.some((t) => t.a === p.id || t.b === p.id),
    )!;
  for (let s = 1; s < systems; s++) {
    const a = unwed(s - 1, 'm');
    const b = unwed(s, 'f');
    data.ties.push(a.id < b.id ? { a: a.id, b: b.id, kind: 'married' } : { a: b.id, b: a.id, kind: 'married' });
    const fostered = parts[s]!.people.find((p) => mains[s]!.has(p.id) && p.parents && !p.placeholder && p.id !== b.id)!;
    (fostered.raisedBy ??= []).push({ id: anchors[s - 1]!.id, kind: 'foster' });
  }
  const constellations: BundleConstellation[] = parts.map((_, s) => ({ id: `sky-${s}`, title: `System ${s}`, anchor: anchors[s]!.id }));
  parts.forEach((part, s) => {
    for (const p of part.people) if (!mains[s]!.has(p.id)) p.constellation = `sky-${s}`;
  });
  const family = new Family(data);
  const seats = assignConstellations(
    data.people.map((p) => ({ id: p.id, ...(p.constellation !== undefined && { constellation: p.constellation }), neighbours: family.neighbours(p.id) })),
    constellations,
  );
  for (const p of data.people) p.constellation = seats.get(p.id)!;
  return { data, constellations };
}
