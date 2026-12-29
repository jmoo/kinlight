import type { Box } from './world.js';

/** A stretch of a line that lies inside a box. */
export interface Run {
  /** Interleaved `[x0, y0, x1, y1, …]`. */
  xy: number[];
  /** How far along the whole line the run's first point lies, in the line's units. */
  from: number;
}

/** The part of the segment from `t0` to `t1` of the way along it that lies in `box`, or null. */
function cut(x0: number, y0: number, x1: number, y1: number, box: Box): [number, number] | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;
  for (let side = 0; side < 4; side++) {
    const p = side === 0 ? -dx : side === 1 ? dx : side === 2 ? -dy : dy;
    const q = side === 0 ? x0 - box.minX : side === 1 ? box.maxX - x0 : side === 2 ? y0 - box.minY : box.maxY - y0;
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return null;
      t0 = Math.max(t0, r);
    } else {
      if (r < t0) return null;
      t1 = Math.min(t1, r);
    }
  }
  return [t0, t1];
}

/** The runs of a line of interleaved points that lie in `box`. A closed line also runs from its last point back to its first. */
export function clipLine(xy: ArrayLike<number>, box: Box, closed = false): Run[] {
  const runs: Run[] = [];
  const n = xy.length / 2;
  let run: Run | null = null;
  let along = 0;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    const x0 = xy[2 * i]!;
    const y0 = xy[2 * i + 1]!;
    const x1 = xy[2 * j]!;
    const y1 = xy[2 * j + 1]!;
    const length = Math.hypot(x1 - x0, y1 - y0);
    const inside = cut(x0, y0, x1, y1, box);
    if (inside) {
      const [t0, t1] = inside;
      if (!run || t0 > 0) {
        run = { xy: [x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0], from: along + length * t0 };
        runs.push(run);
      }
      run.xy.push(x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1);
      if (t1 < 1) run = null;
    } else run = null;
    along += length;
  }
  return runs;
}

/**
 * The dashes of runs as separate pieces of interleaved points, `on` long with `off` between,
 * the pattern starting where each run's line starts, so a dash keeps its place however the line
 * was cut. Stroked together, overlapping dashes paint once.
 */
export function dashRuns(runs: readonly Run[], on: number, off: number): number[][] {
  const period = on + off;
  const out: number[][] = [];
  for (const run of runs) {
    let phase = run.from % period;
    let dash: number[] | null = phase < on ? [run.xy[0]!, run.xy[1]!] : null;
    for (let i = 2; i < run.xy.length; i += 2) {
      const x0 = run.xy[i - 2]!;
      const y0 = run.xy[i - 1]!;
      const dx = run.xy[i]! - x0;
      const dy = run.xy[i + 1]! - y0;
      const length = Math.hypot(dx, dy);
      let done = 0;
      while (done < length) {
        const edge = phase < on ? on : period;
        const step = Math.min(edge - phase, length - done);
        done += step;
        phase += step;
        const x = x0 + (dx * done) / length;
        const y = y0 + (dy * done) / length;
        if (dash) dash.push(x, y);
        if (phase >= edge) {
          if (dash) out.push(dash);
          dash = phase >= period ? [x, y] : null;
          if (phase >= period) phase = 0;
        }
      }
    }
    if (dash && dash.length >= 4) out.push(dash);
  }
  return out;
}

/** A closed ring of interleaved points cut to `box`: the same area within the box, its edges along the box where it was cut. Empty when none of it is inside. */
export function clipRing(xy: ArrayLike<number>, box: Box): number[] {
  let ring: ArrayLike<number> = xy;
  const sides: [inside: (x: number, y: number) => boolean, axis: 0 | 1, at: number][] = [
    [(x) => x >= box.minX, 0, box.minX],
    [(x) => x <= box.maxX, 0, box.maxX],
    [(_, y) => y >= box.minY, 1, box.minY],
    [(_, y) => y <= box.maxY, 1, box.maxY],
  ];
  for (const [inside, axis, at] of sides) {
    const out: number[] = [];
    const n = ring.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + n - 1) % n;
      const x = ring[2 * i]!;
      const y = ring[2 * i + 1]!;
      const px = ring[2 * j]!;
      const py = ring[2 * j + 1]!;
      const here = inside(x, y);
      if (here !== inside(px, py)) {
        const t = axis === 0 ? (at - px) / (x - px) : (at - py) / (y - py);
        out.push(axis === 0 ? at : px + (x - px) * t, axis === 1 ? at : py + (y - py) * t);
      }
      if (here) out.push(x, y);
    }
    if (out.length < 6) return [];
    ring = out;
  }
  return ring as number[];
}

/** A quadratic Bézier from `(x0, y0)` to `(x2, y2)` bowed toward `(x1, y1)`. */
export interface Curve {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const NODES = [0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363];
const WEIGHTS = [0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];

/** The length of a curve from its start to `t` of the way along it. */
export function curveLength(c: Curve, t: number): number {
  const ax = c.x1 - c.x0;
  const ay = c.y1 - c.y0;
  const bx = c.x2 - 2 * c.x1 + c.x0;
  const by = c.y2 - 2 * c.y1 + c.y0;
  const speed = (u: number) => 2 * Math.hypot(ax + bx * u, ay + by * u);
  let sum = 0;
  for (let i = 0; i < NODES.length; i++) {
    const d = (NODES[i]! * t) / 2;
    sum += WEIGHTS[i]! * (speed(t / 2 - d) + speed(t / 2 + d));
  }
  return (sum * t) / 2;
}

/**
 * The runs of a curve that lie in `box`, as straight pieces no farther than `flat` from the curve.
 * None for a curve that does not lie at finite points.
 * Only the stretches near the box are divided, so a curve may run any distance beyond it.
 */
export function clipCurve(c: Curve, box: Box, flat = 0.25): Run[] {
  const bend = Math.hypot(c.x0 - 2 * c.x1 + c.x2, c.y0 - 2 * c.y1 + c.y2) / 4;
  if (!Number.isFinite(bend)) return [];
  const at = (t: number): [number, number] => {
    const s = 1 - t;
    return [s * s * c.x0 + 2 * s * t * c.x1 + t * t * c.x2, s * s * c.y0 + 2 * s * t * c.y1 + t * t * c.y2];
  };
  const lines: { start: number; xy: number[] }[] = [];
  let open: { start: number; xy: number[] } | null = null;
  const visit = (a: number, b: number, [ax, ay]: [number, number], [bx, by]: [number, number]): void => {
    const s = 1 - a;
    const h = (b - a) / 2;
    const dx = 2 * (s * (c.x1 - c.x0) + a * (c.x2 - c.x1));
    const dy = 2 * (s * (c.y1 - c.y0) + a * (c.y2 - c.y1));
    const qx = ax + h * dx;
    const qy = ay + h * dy;
    if (Math.max(ax, bx, qx) < box.minX || Math.min(ax, bx, qx) > box.maxX || Math.max(ay, by, qy) < box.minY || Math.min(ay, by, qy) > box.maxY) {
      open = null;
      return;
    }
    if ((b - a) * (b - a) * bend <= flat || b - a < 1e-12) {
      if (!open) {
        open = { start: a, xy: [ax, ay] };
        lines.push(open);
      }
      open.xy.push(bx, by);
      return;
    }
    const m = (a + b) / 2;
    const mid = at(m);
    visit(a, m, [ax, ay], mid);
    visit(m, b, mid, [bx, by]);
  };
  visit(0, 1, [c.x0, c.y0], [c.x2, c.y2]);
  return lines.flatMap((line) => {
    const before = curveLength(c, line.start);
    return clipLine(line.xy, box).map((run) => ({ xy: run.xy, from: before + run.from }));
  });
}
