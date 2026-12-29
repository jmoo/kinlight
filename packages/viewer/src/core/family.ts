import type { BundleData, BundleDate, BundlePerson, BundleTie, CareKind, TieKind } from '@kinlight/schema';
import { dateValue } from './dates.js';
import { personName } from './names.js';

/** Someone a person has a tie with, or only a child with. */
export interface Partner {
  id: string;
  /** Every tie between the two, in the bundle's order. Empty for two people who only share a child: nothing says what they were to each other. */
  ties: readonly BundleTie[];
  /** The weightiest kind of `ties` still standing, or of all of them when none stands; the last of equals. Absent when there are none. */
  main?: BundleTie;
  /** What `main` is. Absent when the bundle does not say. */
  kind?: TieKind;
  /** The two parted. A tie that lasted until a death is not past; one with a `to` that does not say how it ended is. */
  past: boolean;
}

/** Whether a tie is over, by the rule the format publishes ties by: it ended some way other than a death, or has a `to` and does not say how it ended. */
const parted = ({ ended, to }: BundleTie): boolean => (ended !== undefined ? ended !== 'death' : to !== undefined);

const WEIGHT: Record<TieKind, number> = { married: 3, engaged: 2, partner: 1 };
const weight = ({ kind }: BundleTie): number => (kind ? WEIGHT[kind] : 0);

export interface Sibling {
  id: string;
  /** Both have both parents known, and they share only one. */
  half: boolean;
}

/** One person bringing up another, seen from either side. */
export interface Care {
  /** The other person: the carer in `carers`, the person raised in `raised`. */
  id: string;
  kind?: CareKind;
  from?: BundleDate;
  to?: BundleDate;
  note?: string;
}

/** Who is related to whom, by id, with dangling references dropped. */
export class Family {
  readonly people: readonly BundlePerson[];
  readonly data: BundleData;
  private readonly byId = new Map<string, BundlePerson>();
  private readonly kids = new Map<string, string[]>();
  private readonly mates = new Map<string, Partner[]>();
  private readonly cared = new Map<string, Care[]>();
  private readonly wards = new Map<string, Care[]>();

  constructor(data: BundleData) {
    this.data = data;
    this.people = data.people;
    for (const p of data.people) {
      this.byId.set(p.id, p);
      this.kids.set(p.id, []);
      this.mates.set(p.id, []);
      this.cared.set(p.id, []);
      this.wards.set(p.id, []);
    }
    for (const p of data.people) for (const parent of this.parents(p.id)) this.kids.get(parent)!.push(p.id);
    for (const list of this.kids.values()) list.sort(this.siblingOrder);

    const couples = new Map<string, { a: string; b: string; ties: BundleTie[] }>();
    const couple = (a: string, b: string, tie?: BundleTie) => {
      if (a === b || !this.byId.has(a) || !this.byId.has(b)) return;
      const key = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
      const entry = couples.get(key) ?? couples.set(key, { a, b, ties: [] }).get(key)!;
      if (tie) entry.ties.push(tie);
    };
    for (const tie of data.ties) couple(tie.a, tie.b, tie);
    for (const p of data.people) {
      const [first, ...others] = this.parents(p.id);
      for (const other of others) couple(first!, other);
    }
    for (const { a, b, ties } of couples.values()) {
      const standing = ties.filter((tie) => !parted(tie));
      const among = standing.length > 0 ? standing : ties;
      const heaviest = Math.max(...among.map(weight));
      const main = among.filter((tie) => weight(tie) === heaviest).at(-1);
      const said = { ties, ...(main && { main }), ...(main?.kind !== undefined && { kind: main.kind }), past: ties.length > 0 && standing.length === 0 };
      this.mates.get(a)!.push({ id: b, ...said });
      this.mates.get(b)!.push({ id: a, ...said });
    }
    for (const list of this.mates.values()) list.sort((x, y) => this.byBirth(x.id, y.id));

    for (const p of data.people) {
      const carers = this.cared.get(p.id)!;
      for (const { id, ...care } of p.raisedBy ?? []) {
        if (id === p.id || !this.byId.has(id) || carers.some((c) => c.id === id)) continue;
        carers.push({ id, ...care });
        this.wards.get(id)!.push({ id: p.id, ...care });
      }
    }
    for (const list of this.wards.values()) list.sort((x, y) => this.siblingOrder(x.id, y.id));
  }

  get(id: string): BundlePerson | undefined {
    return this.byId.get(id);
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  /** In the bundle's order, father's slot first, as far as they are in the bundle. */
  parents(id: string): string[] {
    return [...new Set((this.byId.get(id)?.parents ?? []).map((parent) => parent.id))].filter((parent) => parent !== id && this.byId.has(parent));
  }

  /** In sibling order. */
  children(id: string): readonly string[] {
    return this.kids.get(id) ?? [];
  }

  /** Everyone this person has a tie or a child with, oldest first. */
  partners(id: string): readonly Partner[] {
    return this.mates.get(id) ?? [];
  }

  partner(a: string, b: string): Partner | undefined {
    return this.partners(a).find((m) => m.id === b);
  }

  /** The people who brought this person up, other than their parents, as listed. */
  carers(id: string): readonly Care[] {
    return this.cared.get(id) ?? [];
  }

  /** The people this person brought up, in sibling order. */
  raised(id: string): readonly Care[] {
    return this.wards.get(id) ?? [];
  }

  /** Brothers and sisters, full and half, in sibling order, without the person themself. */
  siblings(id: string): Sibling[] {
    const self = this.byId.get(id);
    if (!self) return [];
    const found = new Set<string>();
    for (const parent of this.parents(id)) for (const kid of this.children(parent)) if (kid !== id) found.add(kid);
    return [...found].sort(this.siblingOrder).map((other) => ({ id: other, half: this.halfSiblings(id, other) }));
  }

  /** True when both have two known parents and share exactly one. */
  halfSiblings(a: string, b: string): boolean {
    const pa = this.parents(a);
    const pb = this.parents(b);
    if (pa.length < 2 || pb.length < 2) return false;
    return pa.filter((x) => pb.includes(x)).length === 1;
  }

  /** `order` first, then birth date, then id. */
  readonly siblingOrder = (a: string, b: string): number => {
    const pa = this.byId.get(a);
    const pb = this.byId.get(b);
    const oa = pa?.order ?? Infinity;
    const ob = pb?.order ?? Infinity;
    if (oa !== ob) return oa < ob ? -1 : 1;
    return this.byBirth(a, b);
  };

  private byBirth(a: string, b: string): number {
    const ba = this.byId.get(a)?.born;
    const bb = this.byId.get(b)?.born;
    const va = ba ? dateValue(ba) : Infinity;
    const vb = bb ? dateValue(bb) : Infinity;
    if (va !== vb) return va < vb ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  /** The name to show where space is short, as beside a star. Empty for an unknown id. */
  shortName(id: string): string {
    const p = this.byId.get(id);
    return p ? personName(p, 'star') : '';
  }

  /** The name to show in a list crowded with names. Empty for an unknown id. */
  briefName(id: string): string {
    const p = this.byId.get(id);
    return p ? personName(p, 'crowded') : '';
  }

  /** Everyone this person descends from, with the fewest generations to each. */
  ancestorDepths(id: string): Map<string, number> {
    const depth = new Map<string, number>();
    let frontier = [id];
    for (let d = 0; frontier.length; d++) {
      const next: string[] = [];
      for (const x of frontier) {
        if (depth.has(x)) continue;
        depth.set(x, d);
        next.push(...this.parents(x));
      }
      frontier = next;
    }
    return depth;
  }

  /** Ancestors, the person included. */
  ancestors(id: string): Set<string> {
    return new Set(this.ancestorDepths(id).keys());
  }

  /** Descendants, the person included. */
  descendants(id: string): Set<string> {
    const out = new Set<string>();
    const stack = [id];
    while (stack.length) {
      const x = stack.pop()!;
      if (out.has(x) || !this.byId.has(x)) continue;
      out.add(x);
      stack.push(...this.children(x));
    }
    return out;
  }

  /** Parents, children, partners, carers and those raised: the edges of the family graph. */
  neighbours(id: string): string[] {
    return [
      ...this.parents(id),
      ...this.children(id),
      ...this.partners(id).map((m) => m.id),
      ...this.carers(id).map((c) => c.id),
      ...this.raised(id).map((c) => c.id),
    ];
  }
}
