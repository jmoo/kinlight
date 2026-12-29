import type { BundleFamily } from '@kinlight/schema';
import type { Family } from './family.js';

/** One tree of the sky. A bundle without constellations is one, made from the family's own fields. */
export interface Constellation {
  /** Empty for a bundle without constellations. */
  id: string;
  title: string;
  subtitle?: string;
  description?: string[];
  /** The anchor, when it names someone in the bundle. */
  anchor: string | null;
  home?: string;
  /** The `start` stories that exist, each once. */
  start: string[];
  /** Ids in bundle order. */
  members: string[];
}

/**
 * The constellations in the order they are offered, each with its members as the bundle
 * seats them. A person naming no declared constellation is seated in the first.
 */
export function readConstellations(family: Family, declared: BundleFamily): Constellation[] {
  const real = (id: string | undefined) => (id && family.has(id) ? id : null);
  const existing = (ids: readonly string[] | undefined) => [...new Set(ids)].filter((id) => family.has(id));
  const list = declared.constellations ?? [];
  if (!list.length) {
    return [
      {
        id: '',
        title: declared.title,
        ...(declared.subtitle !== undefined && { subtitle: declared.subtitle }),
        ...(declared.description !== undefined && { description: declared.description }),
        anchor: real(declared.anchor),
        ...(declared.home !== undefined && { home: declared.home }),
        start: existing(declared.start),
        members: family.people.map((p) => p.id),
      },
    ];
  }
  const out: Constellation[] = list.map((c) => ({
    id: c.id,
    title: c.title,
    ...(c.subtitle !== undefined && { subtitle: c.subtitle }),
    ...(c.description !== undefined && { description: c.description }),
    anchor: real(c.anchor),
    ...(c.home !== undefined && { home: c.home }),
    start: existing(c.start),
    members: [],
  }));
  const byId = new Map(out.map((c) => [c.id, c]));
  for (const p of family.people) ((p.constellation !== undefined && byId.get(p.constellation)) || out[0]!).members.push(p.id);
  return out;
}

export type LinkKind = 'parent' | 'tie' | 'care';

/** A family link whose two people are in different constellations. */
export interface Bridge {
  /** The child, the first of a couple, or the person raised. */
  a: string;
  /** The parent, the second of a couple, or the carer. */
  b: string;
  kind: LinkKind;
}

/** Every link that crosses between constellations, in bundle order. */
export function bridges(family: Family, systemOf: (id: string) => number): Bridge[] {
  const out: Bridge[] = [];
  const cross = (a: string, b: string, kind: LinkKind) => {
    if (systemOf(a) !== systemOf(b)) out.push({ a, b, kind });
  };
  for (const p of family.people) {
    for (const parent of family.parents(p.id)) cross(p.id, parent, 'parent');
    for (const m of family.partners(p.id)) if (p.id < m.id && m.ties.length) cross(p.id, m.id, 'tie');
    for (const c of family.carers(p.id)) cross(p.id, c.id, 'care');
  }
  return out;
}
