/** The smallest distance between any two points, by the same grid. Infinity for fewer than two. */
export function closestPair(xy: Float64Array, cellSize: number): number {
  const n = xy.length / 2;
  const cells = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.floor(xy[2 * i]! / cellSize)},${Math.floor(xy[2 * i + 1]! / cellSize)}`;
    (cells.get(k) ?? cells.set(k, []).get(k)!).push(i);
  }
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    const cx = Math.floor(xy[2 * i]! / cellSize);
    const cy = Math.floor(xy[2 * i + 1]! / cellSize);
    for (let ox = -1; ox <= 1; ox++)
      for (let oy = -1; oy <= 1; oy++)
        for (const j of cells.get(`${cx + ox},${cy + oy}`) ?? []) {
          if (j <= i) continue;
          best = Math.min(best, Math.hypot(xy[2 * j]! - xy[2 * i]!, xy[2 * j + 1]! - xy[2 * i + 1]!));
        }
  }
  return best;
}
