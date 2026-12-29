import type { Family } from './family.js';

/**
 * Which of the root's ancestral lines each person belongs to: the root's ancestors at
 * `depth` generations (great-grandparents by default) each start a line, their own
 * ancestors follow them, and everyone else takes the line of a parent or, failing that,
 * a partner. -1 for the root's own household and anyone not reached.
 */
export function lineages(family: Family, root: string, depth = 3): Map<string, number> {
  const depths = family.ancestorDepths(root);
  const deepest = Math.max(0, ...depths.values());
  const at = Math.min(depth, deepest);
  const heads = [...depths].filter(([, d]) => d === at && at > 0).map(([id]) => id);
  const out = new Map<string, number>();
  heads.forEach((head, i) => {
    const stack = [head];
    while (stack.length) {
      const id = stack.pop()!;
      if (out.has(id)) continue;
      out.set(id, i);
      stack.push(...family.parents(id));
    }
  });
  for (const [id, d] of depths) if (d < at) out.set(id, -1);
  for (let changed = true; changed; ) {
    changed = false;
    for (const p of family.people) {
      if (out.has(p.id)) continue;
      const from = [...family.parents(p.id), ...family.partners(p.id).map((m) => m.id)].find((x) => out.has(x));
      if (from !== undefined) {
        out.set(p.id, out.get(from)!);
        changed = true;
      }
    }
  }
  return out;
}
