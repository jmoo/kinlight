import type { Rect } from './labels.js';
import type { Target } from './types.js';

/** What a pointer can pick in the sky: a star, by its disc or its name, or a marker, cluster or link. */
export type Hit = { star: number } | Target;

/** Ways of finding what lies under one point. Star probes return a star's index, or -1 for none. */
export interface Probes {
  /** A link's marker or a cluster. */
  marked(): Target | null;
  /** The nearest star within its hit radius. */
  star(): number;
  /** The star whose drawn name holds the point. */
  label(): number;
  /** A link's line. */
  line(): Target | null;
}

/** The first thing found, probing in order: marker or cluster, star, name, line. A star near the point always wins over a name. */
export function resolveHit(probes: Probes): Hit | null {
  const marked = probes.marked();
  if (marked) return marked;
  const star = probes.star();
  if (star >= 0) return { star };
  const named = probes.label();
  if (named >= 0) return { star: named };
  return probes.line();
}

/** The star whose label holds a point, or -1. Labels are given in drawing order, so a later one, drawn on top, wins. */
export function labelAt(labels: Iterable<readonly [number, Rect]>, x: number, y: number): number {
  let found = -1;
  for (const [star, r] of labels) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) found = star;
  return found;
}
