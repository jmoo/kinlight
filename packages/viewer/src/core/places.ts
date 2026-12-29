import type { BundlePerson, BundlePlace, PlaceKind } from '@kinlight/schema';

export type Places = Readonly<Record<string, BundlePlace>>;

/** Hazard: `places` is a plain object, so `places.constructor` is not undefined. */
export const lookup = (places: Places, id: string | undefined): BundlePlace | undefined =>
  id !== undefined && Object.hasOwn(places, id) ? places[id] : undefined;

/**
 * The places as one constellation's land shows them. A place with words of its own for that
 * constellation adds its story, pictures and sources after the shared ones and takes its tagline in
 * place of the shared one. What other constellations say of a place is left out.
 */
export function placesFor(places: Places, constellation: string): Places {
  return Object.fromEntries(
    Object.entries(places).map(([id, { constellations, ...shared }]) => {
      const own = constellations && Object.hasOwn(constellations, constellation) ? constellations[constellation] : undefined;
      if (!own) return [id, shared];
      const both = <T>(a: readonly T[] = [], b: readonly T[] = []) => (a.length + b.length ? [...a, ...b] : undefined);
      const [story, media, sources] = [both(shared.story, own.story), both(shared.media, own.media), both(shared.sources, own.sources)];
      return [id, { ...shared, ...(own.tagline !== undefined && { tagline: own.tagline }), ...(story && { story }), ...(media && { media }), ...(sources && { sources }) }];
    }),
  );
}

/** The kind a place is shown as: `other` when the bundle does not say. */
export const kindOf = (place: Pick<BundlePlace, 'kind'>): PlaceKind => place.kind ?? 'other';

/** Whether a place can be put on the map: it has `lat` and `lon`, or an `area`. */
export const locatable = (place: BundlePlace | undefined): place is BundlePlace =>
  place !== undefined && ((place.lat !== undefined && place.lon !== undefined) || (place.area?.length ?? 0) > 0);

/** A person's path: their `place`, then their `places`, without repeats, as far as they are in `places`. */
export function placesOf(person: BundlePerson, places: Places): string[] {
  const ids = new Set<string>();
  for (const id of [...(person.place !== undefined ? [person.place] : []), ...(person.places ?? []).map((p) => p.id)]) if (lookup(places, id)) ids.add(id);
  return [...ids];
}

/** The person's note on a place in their path, if they gave one. */
export const noteOf = (person: BundlePerson, id: string): string | undefined =>
  person.places?.find((p) => p.id === id)?.note;

/** The places `id` sits within, innermost first, and whether the chain leads back to `id`. */
export function ancestry(id: string, places: Places): { ancestors: string[]; cyclic: boolean } {
  const ancestors: string[] = [];
  const seen = new Set([id]);
  let next = lookup(places, id)?.within;
  while (next !== undefined && lookup(places, next)) {
    if (seen.has(next)) return { ancestors, cyclic: next === id };
    seen.add(next);
    ancestors.push(next);
    next = lookup(places, next)!.within;
  }
  return { ancestors, cyclic: false };
}

/** The places these people's ground shows: every locatable place they touch, and the locatable places those sit within. */
export function groundPlaceIds(people: readonly BundlePerson[], places: Places): Set<string> {
  const out = new Set<string>();
  for (const person of people) {
    for (const id of placesOf(person, places)) {
      if (!locatable(places[id])) continue;
      out.add(id);
      for (const up of ancestry(id, places).ancestors) if (locatable(places[up])) out.add(up);
    }
  }
  return out;
}

/** Whether a place has words or papers of its own to show: a story, or pictures and documents. */
export const told = (place: BundlePlace): boolean => (place.story?.length ?? 0) > 0 || (place.media?.length ?? 0) > 0;

/** How strongly a place's pin claims its name on a crowded map: the lives that touch it, and one more for a place that is told. */
export const nameRank = (lives: number, place: BundlePlace): number => lives + (told(place) ? 1 : 0);

/** A story longer than this many words opens folded. */
export const FOLD_WORDS = 160;
/** A folded story shows its first paragraphs, as many as fit in this many words, and always the first. */
export const OPENING_WORDS = 90;

/** How many of a story's paragraphs show before it is unfolded: all of them for a short story. */
export function opening(paragraphs: readonly string[]): number {
  const words = paragraphs.map((p) => p.split(/\s+/).filter(Boolean).length);
  if (words.reduce((a, b) => a + b, 0) <= FOLD_WORDS) return paragraphs.length;
  let shown = 1;
  let total = words[0]!;
  while (shown < paragraphs.length && total + words[shown]! <= OPENING_WORDS) total += words[shown++]!;
  return shown;
}
