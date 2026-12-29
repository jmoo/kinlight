import type { PlaceKind } from '@kinlight/schema';
import { type Ground, type Leg, legsOf, standIn } from './ground.js';
import { kindOf } from './places.js';

/** The kinds of place in the order the interface lists them, as the Guide does. */
export const KIND_ORDER: readonly PlaceKind[] = ['town', 'city', 'port', 'farm', 'worship', 'church', 'cemetery', 'building', 'district', 'county', 'sea', 'other'];

/** The kinds of place on a ground, in `KIND_ORDER`, each with how many of its places are of that kind. */
export function kindsOf(ground: Ground): { kind: PlaceKind; count: number }[] {
  const counts = new Map<PlaceKind, number>();
  for (const gp of ground.places) counts.set(kindOf(gp.place), (counts.get(kindOf(gp.place)) ?? 0) + 1);
  return KIND_ORDER.flatMap((kind) => (counts.has(kind) ? [{ kind, count: counts.get(kind)! }] : []));
}

/** What the map is asked to show. */
export interface Asked {
  /** The kinds of place turned off. */
  hidden: ReadonlySet<PlaceKind>;
  chosen: string | null;
  /** The chosen person's path. */
  path: readonly string[] | null;
}

/** The places the map shows at any zoom at which they are drawn: those of a kind not turned off, the chosen place, and every place on the chosen path. */
export function wantedPlaces(ground: Ground, asked: Asked): Set<string> {
  const out = new Set(ground.places.filter((gp) => !asked.hidden.has(kindOf(gp.place))).map((gp) => gp.id));
  if (asked.chosen !== null && ground.byId.has(asked.chosen)) out.add(asked.chosen);
  for (const id of asked.path ?? []) out.add(id);
  return out;
}

/**
 * The places drawn at zoom `k`, by name, given the `wanted` ones: each place drawn on its own at that
 * zoom that is wanted or stands for a wanted place inside it. `holding` is those standing for a wanted
 * place inside them, which may themselves be of a kind turned off.
 */
export function visibleAt(ground: Ground, wanted: ReadonlySet<string>, k: number): { shown: string[]; holding: Set<string> } {
  const holding = new Set<string>();
  for (const id of wanted) {
    const at = standIn(ground, id, k);
    if (at !== id) holding.add(at);
  }
  const shown = ground.places.filter((gp) => gp.reveal <= k && (wanted.has(gp.id) || holding.has(gp.id))).map((gp) => gp.id);
  return { shown, holding };
}

/** The web among the `wanted` places: each path with the places not wanted passed over, so that a life stays joined through a place turned off. */
export function webAmong(ground: Ground, wanted: ReadonlySet<string>): Leg[] {
  if (wanted.size === ground.places.length) return ground.web;
  return legsOf([...ground.paths.values()].map((path) => path.filter((id) => wanted.has(id))));
}

/** The `wanted` places and every place they sit within. */
export function reaching(ground: Ground, wanted: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  for (const id of wanted) for (let at: string | null = id; at !== null && !out.has(at); at = ground.byId.get(at)!.parent) out.add(at);
  return out;
}

/**
 * The places left lit while a person's `path` shows: those on it, the `open` place, and every place
 * a place on it sits within, at any depth. The rest dim. Null when no path shows, and nothing dims.
 */
export function litPlaces(ground: Ground, path: readonly string[] | null, open: string | null): Set<string> | null {
  if (path === null) return null;
  const out = reaching(ground, new Set(path));
  if (open !== null) out.add(open);
  return out;
}
