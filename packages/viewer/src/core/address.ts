/** Where the visitor is, as the address names it: `c`, `p`, `v=land` and `at`. Ids are as written and may name nothing. */
export interface Spot {
  c: string | null;
  p: string | null;
  ground: boolean;
  /** Written only on the ground. */
  at: string | null;
}

/** Where the viewer is, or is to be brought: a constellation by its index, the chosen person and, on the ground, the chosen place. */
export interface Here {
  system: number;
  person: string | null;
  ground: boolean;
  /** Null in the sky. */
  place: string | null;
}

/** What the bundle holds, for checking the ids an address names. */
export interface World {
  /** Constellation ids, in index order. */
  constellations: readonly string[];
  /** The index of the constellation a person belongs to, or null for nobody in the bundle. */
  systemOf: (person: string) => number | null;
  /** The places on a constellation's ground; empty when it has no ground. */
  placesOn: (system: number) => ReadonlySet<string>;
}

/** One move toward a spot, made with the viewer's own moves. */
export type Step =
  | { kind: 'travel'; system: number; person: string | null }
  | { kind: 'down'; person: string | null; place: string | null }
  | { kind: 'up' }
  | { kind: 'choose'; person: string | null; place: string | null };

/** What `v` says on the ground: the word written, then an older one still read. */
const GROUND: readonly string[] = ['land', 'ground'];

export function readSpot(params: URLSearchParams): Spot {
  const ground = GROUND.includes(params.get('v') ?? '');
  return { c: params.get('c') || null, p: params.get('p') || null, ground, at: (ground && params.get('at')) || null };
}

/** `href` with the spot's parameters written over it; other parameters and the fragment are kept. */
export function writeSpot(href: string, spot: Spot): string {
  const url = new URL(href);
  const set = (key: string, value: string | null) => (value ? url.searchParams.set(key, value) : url.searchParams.delete(key));
  set('c', spot.c);
  set('p', spot.p);
  set('v', spot.ground ? GROUND[0]! : null);
  set('at', spot.ground ? spot.at : null);
  return url.href;
}

/**
 * Where a spot can bring the viewer from `here`. A known person decides the constellation, else a
 * known `c`, else it stays. Unknown ids are dropped, the ground is kept only where the constellation
 * has one, and a place only where that ground has it.
 */
export function resolve(spot: Spot, here: Here, world: World): Here {
  const own = spot.p === null ? null : world.systemOf(spot.p);
  const named = spot.c === null ? -1 : world.constellations.indexOf(spot.c);
  const system = own ?? (named >= 0 ? named : here.system);
  const person = own === null ? null : spot.p;
  const places = world.placesOn(system);
  const ground = spot.ground && places.size > 0;
  const place = ground && spot.at !== null && places.has(spot.at) ? spot.at : null;
  return { system, person, ground, place };
}

/** The next move from `here` toward `goal`: the constellation first, then down or up, then the choice. Null once they match. */
export function nextStep(here: Here, goal: Here): Step | null {
  if (here.system !== goal.system) return { kind: 'travel', system: goal.system, person: goal.person };
  if (here.ground !== goal.ground) return goal.ground ? { kind: 'down', person: goal.person, place: goal.place } : { kind: 'up' };
  if (here.person !== goal.person || here.place !== goal.place) return { kind: 'choose', person: goal.person, place: goal.place };
  return null;
}

/** Decides how each address the viewer settles on is kept in the browser's history. */
export class Recorder {
  #replace = true;

  /**
   * How to record the address `next` over the current address `now`: nothing while `busy` (a move
   * or a restore under way) or when they match; a replacement for the first record after the viewer
   * opens or after `replaceNext`; else a new entry.
   */
  record(next: string, now: string, busy: boolean): 'push' | 'replace' | null {
    if (busy) return null;
    const replace = this.#replace;
    this.#replace = false;
    if (next === now) return null;
    return replace ? 'replace' : 'push';
  }

  replaceNext(): void {
    this.#replace = true;
  }
}

/** Steps a restore may take before it stops where it stands. */
export const STEPS = 6;
