import type { Family } from './family.js';

/** Groups of people joined by any family link, largest first, each in bundle order. */
export function components(family: Family): string[][] {
  const order = new Map(family.people.map((p, i) => [p.id, i]));
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const p of family.people) {
    if (seen.has(p.id)) continue;
    const group: string[] = [];
    const stack = [p.id];
    seen.add(p.id);
    while (stack.length) {
      const id = stack.pop()!;
      group.push(id);
      for (const n of family.neighbours(id)) {
        if (!seen.has(n)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    group.sort((a, b) => order.get(a)! - order.get(b)!);
    out.push(group);
  }
  return out.sort((a, b) => b.length - a.length || order.get(a[0]!)! - order.get(b[0]!)!);
}

/** The person in `ids` with the most ancestors, then the most descendants, then the first listed. */
export function bestConnected(family: Family, ids: readonly string[]): string {
  let best = ids[0]!;
  let bestUp = -1;
  let bestDown = -1;
  for (const id of ids) {
    if (family.get(id)?.placeholder) continue;
    const up = family.ancestorDepths(id).size;
    if (up < bestUp) continue;
    const down = family.descendants(id).size;
    if (up > bestUp || down > bestDown) {
      best = id;
      bestUp = up;
      bestDown = down;
    }
  }
  return best;
}

/**
 * Generation numbers relative to `root`: parents one up, children one down, partners level,
 * carers one above the person they raised. Each person takes the number from their cheapest
 * path to the root, where a step through a partner costs more than a step through blood, so
 * kin are placed by their nearest common ancestor and in-laws by the person they married.
 * A care step costs more than any path without one, so it only places people that blood and
 * marriage cannot reach. People not connected to the root are absent.
 */
export function generations(family: Family, root: string): Map<string, number> {
  const BLOOD = 1;
  const MARRIAGE = 8;
  const CARE = 1e9;
  const gen = new Map<string, number>();
  const cost = new Map<string, number>([[root, 0]]);
  const heap = new Heap();
  let seq = 0;
  heap.push(0, seq++, root, 0);
  while (heap.size) {
    const { cost: c, id, gen: g } = heap.pop()!;
    if (gen.has(id)) continue;
    gen.set(id, g);
    const visit = (next: string, step: number, dg: number) => {
      if (gen.has(next)) return;
      const nc = c + step;
      if (nc < (cost.get(next) ?? Infinity)) {
        cost.set(next, nc);
        heap.push(nc, seq++, next, g + dg);
      }
    };
    for (const p of family.parents(id)) visit(p, BLOOD, 1);
    for (const k of family.children(id)) visit(k, BLOOD, -1);
    for (const m of family.partners(id)) visit(m.id, MARRIAGE, 0);
    for (const c of family.carers(id)) visit(c.id, CARE, 1);
    for (const c of family.raised(id)) visit(c.id, CARE, -1);
  }
  return gen;
}

interface Entry {
  cost: number;
  seq: number;
  id: string;
  gen: number;
}

/** A binary min-heap on (cost, insertion order), so ties resolve the same way every time. */
class Heap {
  private items: Entry[] = [];

  get size(): number {
    return this.items.length;
  }

  push(cost: number, seq: number, id: string, gen: number): void {
    const items = this.items;
    items.push({ cost, seq, id, gen });
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(items[i]!, items[parent]!)) break;
      [items[i], items[parent]] = [items[parent]!, items[i]!];
      i = parent;
    }
  }

  pop(): Entry | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length && last) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < items.length && this.less(items[l]!, items[m]!)) m = l;
        if (r < items.length && this.less(items[r]!, items[m]!)) m = r;
        if (m === i) break;
        [items[i], items[m]] = [items[m]!, items[i]!];
        i = m;
      }
    }
    return top;
  }

  private less(a: Entry, b: Entry): boolean {
    return a.cost < b.cost || (a.cost === b.cost && a.seq < b.seq);
  }
}
