import { jitter } from './random.js';

export interface RelaxOptions {
  /** No two points end closer than this. */
  min: number;
  /** Points are kept at or above this world y (smaller y is higher on screen). */
  maxY?: number;
  iterations?: number;
}

/**
 * Pushes apart any two points closer than `min`, in place. `xy` holds x,y pairs; `mobility`
 * says how readily each point moves (a pair shares the correction in proportion). Uses a
 * grid of `min`-sized cells, so each pass is linear in the number of points. Deterministic.
 * Every mobility must be greater than zero.
 * Returns the number of passes taken.
 */
export function relax(xy: Float64Array, mobility: ArrayLike<number>, ids: readonly string[], options: RelaxOptions): number {
  const { min, maxY } = options;
  const iterations = options.iterations ?? 400;
  const n = ids.length;
  const min2 = min * min;
  const cells = new Map<number, number[]>();
  const key = (cx: number, cy: number) => (cx + 1048576) * 2097152 + (cy + 1048576);

  if (maxY !== undefined) for (let i = 0; i < n; i++) if (xy[2 * i + 1]! > maxY) xy[2 * i + 1] = maxY;

  for (let pass = 0; pass < iterations; pass++) {
    cells.clear();
    for (let i = 0; i < n; i++) {
      const k = key(Math.floor(xy[2 * i]! / min), Math.floor(xy[2 * i + 1]! / min));
      const cell = cells.get(k);
      if (cell) cell.push(i);
      else cells.set(k, [i]);
    }
    let moved = false;
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(xy[2 * i]! / min);
      const cy = Math.floor(xy[2 * i + 1]! / min);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const cell = cells.get(key(cx + ox, cy + oy));
          if (!cell) continue;
          for (const j of cell) {
            if (j <= i) continue;
            let dx = xy[2 * j]! - xy[2 * i]!;
            let dy = xy[2 * j + 1]! - xy[2 * i + 1]!;
            const d2 = dx * dx + dy * dy;
            if (d2 >= min2 * 0.99) continue;
            let q = Math.sqrt(d2);
            if (q < 1e-6) {
              dx = jitter(ids[i]!, 'x') + 0.001 * (j - i);
              dy = jitter(ids[j]!, 'y') + 0.001;
              q = Math.hypot(dx, dy);
            }
            const share = mobility[i]! + mobility[j]!;
            const push = ((min * 1.002 - q) / q) * (pass > iterations / 2 ? 1 : 0.75);
            const wa = mobility[i]! / share;
            const wb = mobility[j]! / share;
            xy[2 * i] = xy[2 * i]! - dx * push * wa;
            xy[2 * i + 1] = xy[2 * i + 1]! - dy * push * wa;
            xy[2 * j] = xy[2 * j]! + dx * push * wb;
            xy[2 * j + 1] = xy[2 * j + 1]! + dy * push * wb;
            if (maxY !== undefined) {
              if (xy[2 * i + 1]! > maxY) xy[2 * i + 1] = maxY;
              if (xy[2 * j + 1]! > maxY) xy[2 * j + 1] = maxY;
            }
            moved = true;
          }
        }
      }
    }
    if (!moved) return pass + 1;
  }
  return iterations;
}
