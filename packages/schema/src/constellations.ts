/**
 * Which constellation each person belongs to. The rule is part of the source format,
 * so every compiler seats the same person in the same tree.
 */

export interface MembershipPerson {
  id: string;
  /** A constellation named on the person's own file. */
  constellation?: string;
  /** Everyone one step away: parents, children, partners, co-parents, carers and those cared for. */
  neighbours: readonly string[];
}

export interface MembershipConstellation {
  id: string;
  anchor: string;
}

/**
 * Seats every person. A person who names a constellation gets it. Everyone else gets the
 * constellation whose anchor is the fewest steps away, where a step is one link of any kind;
 * the earlier-declared constellation wins a tie, and takes anyone no anchor can reach.
 */
export function assignConstellations(
  people: readonly MembershipPerson[],
  constellations: readonly MembershipConstellation[],
): Map<string, string> {
  const byId = new Map(people.map((person) => [person.id, person]));
  const seat = new Map<string, string>();
  let frontier: string[] = [];
  for (const constellation of constellations) {
    if (byId.has(constellation.anchor) && !seat.has(constellation.anchor)) {
      seat.set(constellation.anchor, constellation.id);
      frontier.push(constellation.anchor);
    }
  }
  // Breadth-first from every anchor at once. The frontier keeps declaration order within
  // each ring, so the earlier constellation reaches a person at equal distance first.
  while (frontier.length > 0) {
    const next: string[] = [];
    for (const id of frontier) {
      const reached = seat.get(id)!;
      for (const neighbour of byId.get(id)!.neighbours) {
        if (!byId.has(neighbour) || seat.has(neighbour)) continue;
        seat.set(neighbour, reached);
        next.push(neighbour);
      }
    }
    frontier = next;
  }
  const first = constellations[0]?.id;
  const result = new Map<string, string>();
  for (const person of people) {
    const chosen = person.constellation ?? seat.get(person.id) ?? first;
    if (chosen !== undefined) result.set(person.id, chosen);
  }
  return result;
}
