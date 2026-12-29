import type { BundlePlace } from '@kinlight/schema';
import type { Bridge } from './constellations.js';
import type { Family } from './family.js';
import { ancestry, lookup, type Places } from './places.js';

/** Lowercase, without accents, quotes or apostrophes, with letters such as ß and ł written in plain Latin and runs of space collapsed. */
export function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/ø/g, 'o')
    .replace(/ł/g, 'l')
    .replace(/[đð]/g, 'd')
    .replace(/þ/g, 'th')
    .replace(/ı/g, 'i')
    .replace(/[‘’'“”"`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

interface Entry {
  id: string;
  name: string;
  others: string;
  where: string;
  light: number;
  placeholder: boolean;
}

/** Field weights: a hit at the start of a word counts more than one inside it. */
const WEIGHT = {
  name: [10, 4],
  others: [8, 3],
  where: [3, 1],
} as const;

function hit(field: string, token: string, [start, inside]: readonly [number, number]): number {
  if (!field) return 0;
  if (field.startsWith(token) || field.includes(' ' + token)) return start;
  return field.includes(token) ? inside : 0;
}

/** Finds people by name, short name, brief name, other names, place, or tag. */
export class Search {
  private readonly entries: Entry[];

  constructor(family: Family) {
    const { places, tags } = family.data;
    this.entries = family.people.map((p) => {
      const place = lookup(places, p.place);
      return {
        id: p.id,
        name: fold(p.name),
        others: fold([p.short ?? '', p.brief ?? '', ...(p.aka ?? []).map((a) => a.name)].join(' ')),
        where: fold(
          [place?.name ?? '', place?.region ?? '', ...(p.tags ?? []).map((t) => tags[t]?.label ?? t), p.line ?? ''].join(' '),
        ),
        light: p.living ? 2 : p.light,
        placeholder: p.placeholder === true,
      };
    });
  }

  /** Ids, best first, at most `limit`. Every word of the query must match somewhere. Placeholders come last. */
  find(query: string, limit = 8): string[] {
    const q = fold(query);
    if (!q) return [];
    const tokens = q.split(' ');
    const scored: { id: string; score: number; name: string }[] = [];
    for (const e of this.entries) {
      let score = 0;
      for (const token of tokens) {
        const best = Math.max(hit(e.name, token, WEIGHT.name), hit(e.others, token, WEIGHT.others), hit(e.where, token, WEIGHT.where));
        if (!best) {
          score = 0;
          break;
        }
        score += best;
      }
      if (!score) continue;
      if (e.name.startsWith(q) || e.others.startsWith(q)) score += 20;
      score += e.light * 0.5;
      if (e.placeholder) score -= 1000;
      scored.push({ id: e.id, score, name: e.name });
    }
    scored.sort((a, b) => b.score - a.score || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || (a.id < b.id ? -1 : 1));
    return scored.slice(0, limit).map((s) => s.id);
  }
}

/** The people of other constellations at the far end of a link that crosses into constellation `current`. */
export function joinedTo(current: number, links: readonly Bridge[], systemOf: (id: string) => number): Set<string> {
  const out = new Set<string>();
  for (const { a, b } of links) {
    if (systemOf(a) === current) out.add(b);
    else if (systemOf(b) === current) out.add(a);
  }
  return out;
}

/** Matches in another constellation that the list leaves out, best first. */
export interface Held {
  /** The constellation's index. */
  system: number;
  ids: string[];
}

export interface Scoped {
  /** The matches the list shows, best first, at most the limit. */
  hits: string[];
  /** Per other constellation with matches left out, in constellation order. */
  held: Held[];
}

/**
 * Splits ranked matches into those listed while constellation `current` is visited, its own
 * people and those `joined` to it, and the rest, grouped by their constellation. A joined
 * match is listed whatever its rank, its own people giving way to make room; joined matches
 * past the limit are held with their constellation.
 */
export function scope(ranked: readonly string[], current: number, systemOf: (id: string) => number, joined: ReadonlySet<string>, limit = 8): Scoped {
  const own: string[] = [];
  const across: string[] = [];
  const held = new Map<number, string[]>();
  for (const id of ranked) {
    const s = systemOf(id);
    if (s === current) own.push(id);
    else if (joined.has(id) && across.length < limit) across.push(id);
    else {
      const list = held.get(s);
      if (list) list.push(id);
      else held.set(s, [id]);
    }
  }
  const kept = new Set([...across, ...own.slice(0, limit - across.length)]);
  const hits = ranked.filter((id) => kept.has(id));
  return {
    hits,
    held: [...held.entries()].sort((x, y) => x[0] - y[0]).map(([system, ids]) => ({ system, ids })),
  };
}

/** The names a place is found by. */
export const placeNames = (place: BundlePlace): string[] => (place.short ? [place.name, place.short] : [place.name]);

/** The most places a search lists when its rows for people are full. */
export const PLACE_LIMIT = 5;

/** How many places a search lists beside `people` listed people, where `slots` is the most people it lists: the rows people leave empty go to places. */
export const placeRoom = (people: number, slots: number): number => PLACE_LIMIT + Math.max(0, slots - people);

/** Finds the places on one map by name. */
export class PlaceSearch {
  private readonly entries: { id: string; names: string[]; sort: string }[];

  /** `ids` are the places on the map, `places` the bundle's. */
  constructor(ids: Iterable<string>, places: Places) {
    this.entries = [...ids].flatMap((id) => {
      const place = lookup(places, id);
      return place ? [{ id, names: placeNames(place).map(fold), sort: fold(place.name) }] : [];
    });
  }

  /** Ids, best first, at most `limit`. Every word of the query must match one of a place's names. */
  find(query: string, limit = PLACE_LIMIT): string[] {
    const q = fold(query);
    if (!q) return [];
    const tokens = q.split(' ');
    const scored: { id: string; score: number; name: string }[] = [];
    for (const e of this.entries) {
      let score = 0;
      for (const token of tokens) {
        const best = Math.max(...e.names.map((name) => hit(name, token, WEIGHT.name)));
        if (!best) {
          score = 0;
          break;
        }
        score += best;
      }
      if (!score) continue;
      if (e.names.some((name) => name.startsWith(q))) score += 20;
      scored.push({ id: e.id, score, name: e.sort });
    }
    scored.sort((a, b) => b.score - a.score || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || (a.id < b.id ? -1 : 1));
    return scored.slice(0, limit).map((s) => s.id);
  }
}

/** The nearest place `id` sits within that is also on the map, as the map's own nesting has it; null for none. */
export function withinOnMap(id: string, places: Places, onMap: ReadonlySet<string>): string | null {
  const { ancestors, cyclic } = ancestry(id, places);
  return cyclic ? null : (ancestors.find((up) => onMap.has(up)) ?? null);
}

/** One line of the search list. */
export type Row = { kind: 'person'; id: string } | { kind: 'place'; id: string } | { kind: 'more'; system: number; count: number };

/**
 * The search list: the listed people, then the `places` found, then for each constellation
 * with matches held back either one line counting them or, once it is `opened`, its people.
 */
export function rowsOf(scoped: Scoped, places: readonly string[], opened: readonly number[]): Row[] {
  return [
    ...scoped.hits.map((id): Row => ({ kind: 'person', id })),
    ...places.map((id): Row => ({ kind: 'place', id })),
    ...scoped.held.flatMap(({ system, ids }): Row[] =>
      opened.includes(system) ? ids.map((id): Row => ({ kind: 'person', id })) : [{ kind: 'more', system, count: ids.length }],
    ),
  ];
}
