import type { Family } from './family.js';

/** World units between neighbours on one row of the tree. */
export const TREE_SEP = 96;
/** World units between one generation's row and the next. */
export const TREE_ROW = 170;

export interface TreeSeat {
  x: number;
  y: number;
}

/**
 * One connected group as a family tree: a row for each generation with the oldest at the
 * top, a couple side by side, and children under their parents as nearly as the rows allow.
 * `lane` gives the left-to-right order to start from. The youngest row is at y 0 and the
 * group is centred on x 0.
 */
export function tree(family: Family, group: readonly string[], gens: Map<string, number>, lane: (id: string) => number): Map<string, TreeSeat> {
  const inGroup = new Set(group);
  const rows = new Map<number, string[]>();
  for (const id of group) {
    const g = gens.get(id) ?? 0;
    const row = rows.get(g);
    if (row) row.push(id);
    else rows.set(g, [id]);
  }
  const oldestFirst = [...rows.keys()].sort((a, b) => b - a);
  const x = new Map<string, number>();
  for (const g of oldestFirst) {
    const row = rows.get(g)!;
    const first = new Map(row.map((id, i) => [id, i]));
    row.sort((a, b) => lane(a) - lane(b) || first.get(a)! - first.get(b)!);
    row.forEach((id, i) => x.set(id, (i - (row.length - 1) / 2) * TREE_SEP));
  }

  const mean = (ids: readonly string[]): number | undefined => {
    let sum = 0;
    let count = 0;
    for (const id of ids) {
      if (!inGroup.has(id)) continue;
      sum += x.get(id)!;
      count++;
    }
    return count ? sum / count : undefined;
  };
  const settle = (g: number, toward: 'parents' | 'children' | 'both') => {
    const row = rows.get(g)!;
    const own = new Map<string, number>();
    for (const id of row) {
      const up = toward === 'children' ? undefined : mean(family.parents(id));
      const down = toward === 'parents' ? undefined : mean(family.children(id));
      const t = up !== undefined && down !== undefined ? (up + down) / 2 : (up ?? down);
      if (t !== undefined) own.set(id, t);
    }
    const target = row.map((id) => {
      const t = own.get(id);
      if (t !== undefined) return t;
      const mates = family.partners(id).flatMap((m) => (own.has(m.id) ? [own.get(m.id)!] : []));
      return mates.length ? mates.reduce((s, v) => s + v, 0) / mates.length : x.get(id)!;
    });
    const order = row.map((_, i) => i).sort((a, b) => target[a]! - target[b]! || a - b);
    const placed = spread(order.map((i) => target[i]!), TREE_SEP);
    const next = order.map((i) => row[i]!);
    next.forEach((id, i) => {
      row[i] = id;
      x.set(id, placed[i]!);
    });
  };
  const youngestFirst = [...oldestFirst].reverse();
  for (let pass = 0; pass < 12; pass++) {
    for (const g of oldestFirst) settle(g, 'parents');
    for (const g of youngestFirst) settle(g, 'children');
  }
  for (const g of oldestFirst) settle(g, 'both');

  let min = Infinity;
  let max = -Infinity;
  for (const v of x.values()) {
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  const centre = group.length ? (min + max) / 2 : 0;
  const youngest = youngestFirst[0] ?? 0;
  const seats = new Map<string, TreeSeat>();
  for (const id of group) seats.set(id, { x: x.get(id)! - centre, y: -((gens.get(id) ?? 0) - youngest) * TREE_ROW });
  return seats;
}

/**
 * The positions closest to `wanted`, which is in the order to keep, that leave at least
 * `gap` between neighbours.
 */
export function spread(wanted: readonly number[], gap: number): number[] {
  const blocks: { sum: number; count: number }[] = [];
  wanted.forEach((w, i) => {
    blocks.push({ sum: w - i * gap, count: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1]!;
      const a = blocks[blocks.length - 2]!;
      if (a.sum / a.count <= b.sum / b.count) break;
      a.sum += b.sum;
      a.count += b.count;
      blocks.pop();
    }
  });
  const out: number[] = [];
  for (const b of blocks) for (let k = 0; k < b.count; k++) out.push(b.sum / b.count + out.length * gap);
  return out;
}
