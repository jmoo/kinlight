/** What a visit opens with: the chooser of constellations, or a constellation by its index. */
export type Arrival = { kind: 'choose' } | { kind: 'open'; system: number; record: boolean };

export interface ArrivalInput {
  /** The address's `c`; null or empty when it names none. */
  c: string | null;
  /** The address's `p`; null or empty when it names none. */
  p: string | null;
  constellations: readonly { id: string }[];
  /** The constellation id this device remembers choosing, if any. */
  remembered: string | null;
  /** The index of the constellation a person belongs to, or null for nobody in the bundle. */
  systemOfPerson: (id: string) => number | null;
}

/**
 * Where a visit opens. A sky of two or more constellations reached at its bare address opens the
 * remembered constellation, or the chooser when none is remembered. An address naming a person
 * opens theirs, else one naming a constellation opens it, else the first. `record` is true when
 * the opening should be remembered as the choice: a visit by `c` or `p` that lands on a
 * constellation while nothing valid is remembered.
 */
export function arrival({ c, p, constellations, remembered, systemOfPerson }: ArrivalInput): Arrival {
  if (constellations.length < 2) return { kind: 'open', system: 0, record: false };
  const indexOf = (id: string | null) => (id ? constellations.findIndex((x) => x.id === id) : -1);
  const known = indexOf(remembered);
  if (!c && !p) return known >= 0 ? { kind: 'open', system: known, record: false } : { kind: 'choose' };
  const person = p ? systemOfPerson(p) : null;
  const system = person ?? indexOf(c);
  if (system < 0) return { kind: 'open', system: 0, record: false };
  return { kind: 'open', system, record: known < 0 };
}

/** A star of a constellation's picture: `x` and `y` within the unit square, `level` its light from 0 to 4. */
export interface SketchStar {
  x: number;
  y: number;
  level: number;
}

/**
 * The stars of one constellation as a small picture: `members` (star indices) at their positions in
 * `xy` (x, y pairs), scaled to fit the unit square with their shape kept and centered, dimmest first
 * so the bright ones are drawn over them.
 */
export function sketch(xy: Float64Array, members: readonly number[], light: (index: number) => number): SketchStar[] {
  if (!members.length) return [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const i of members) {
    minX = Math.min(minX, xy[2 * i]!);
    maxX = Math.max(maxX, xy[2 * i]!);
    minY = Math.min(minY, xy[2 * i + 1]!);
    maxY = Math.max(maxY, xy[2 * i + 1]!);
  }
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const left = (1 - (maxX - minX) / span) / 2;
  const top = (1 - (maxY - minY) / span) / 2;
  return members
    .map((i) => ({
      x: left + (xy[2 * i]! - minX) / span,
      y: top + (xy[2 * i + 1]! - minY) / span,
      level: Math.max(0, Math.min(4, Math.round(light(i)))),
    }))
    .sort((a, b) => a.level - b.level);
}
