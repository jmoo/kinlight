import type { Box } from '../core/world.js';
import { holdView, turnOf, WORLD } from '../core/wrap.js';
import type { Insets } from './types.js';

export interface View {
  x: number;
  y: number;
  /** Screen pixels per world unit. */
  k: number;
}

/**
 * Where the sky is looked at from. `current` eases toward `target`; a drag moves both
 * at once, and a released drag carries on with `velocity` until it dies away.
 */
export class Camera {
  current: View = { x: 0, y: -700, k: 0.4 };
  target: View = { x: 0, y: -700, k: 0.4 };
  /** World units per second. */
  velocity = { x: 0, y: 0 };
  /** The zoom that fits the system being visited; label thresholds, and zoom limits the owner has not set, are relative to it. */
  fitZoom = 0.4;
  /** The zoom that fits every system at once. */
  worldZoom = 0.4;
  width = 0;
  height = 0;
  insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
  /** Zoom limits in screen pixels per world unit, set by the owner. When null they follow `fitZoom` and `worldZoom`. */
  limits: { min: number; max: number } | null = null;
  /**
   * The view is held to the ground's world: east to west it repeats, `current.x` kept within the
   * world centered on 0 and `target.x` moved with it; north to south it never shows above the
   * world's top or below its bottom.
   */
  onGround = false;

  get centre(): { x: number; y: number } {
    const { left, right, top, bottom } = this.insets;
    return { x: left + (this.width - left - right) / 2, y: top + (this.height - top - bottom) / 2 };
  }

  get minZoom(): number {
    return this.limits?.min ?? Math.min(this.fitZoom * 0.6, this.worldZoom * 0.8);
  }

  get maxZoom(): number {
    return this.limits?.max ?? Math.max(this.fitZoom * 9, 2.5);
  }

  /** Relative zoom: 1 when the whole sky fits. */
  get zoom(): number {
    return this.current.k / this.fitZoom;
  }

  toScreenX(x: number): number {
    return (x - this.current.x) * this.current.k + this.centre.x;
  }

  toScreenY(y: number): number {
    return (y - this.current.y) * this.current.k + this.centre.y;
  }

  /** Changes the insets with the picture held still: every world point stays where it stands on screen, now and where the camera is headed. */
  holdInsets(insets: Insets): void {
    const before = this.centre;
    this.insets = insets;
    const after = this.centre;
    for (const view of [this.current, this.target]) {
      view.x += (after.x - before.x) / view.k;
      view.y += (after.y - before.y) / view.k;
    }
  }

  /** The zoom at which a world box fits inside the insets with `margin` pixels around it. */
  zoomToFit(minX: number, minY: number, maxX: number, maxY: number, margin: number): number {
    const { left, right, top, bottom } = this.insets;
    const aw = Math.max(80, this.width - left - right - 2 * margin);
    const ah = Math.max(80, this.height - top - bottom - 2 * margin);
    return Math.min(aw / Math.max(1, maxX - minX), ah / Math.max(1, maxY - minY));
  }

  /** Fits a world box inside the insets, leaving `margin` pixels around it. */
  fit(minX: number, minY: number, maxX: number, maxY: number, margin: number, instant = false): void {
    this.show({ x: (minX + maxX) / 2, y: (minY + maxY) / 2, k: this.zoomToFit(minX, minY, maxX, maxY, margin) }, instant);
  }

  /** Frames one system of several by `frameSystem`. */
  frame(box: Box, instant = false): void {
    this.show(frameSystem(box, this.width, this.height, this.insets), instant);
  }

  private show(view: View, instant: boolean): void {
    this.fitZoom = view.k;
    this.target = view;
    this.velocity = { x: 0, y: 0 };
    if (instant) this.current = { ...this.target };
  }

  /** Heads for a view, leaving `fitZoom` as it is. */
  goTo(view: View, instant = false): void {
    this.target = { ...view, k: Math.min(this.maxZoom, Math.max(this.minZoom, view.k)) };
    this.velocity = { x: 0, y: 0 };
    if (instant) this.current = { ...this.target };
  }

  /** Centres a world point, zooming in at least to `k`. */
  lookAt(x: number, y: number, k: number): void {
    this.target.k = Math.min(this.maxZoom, Math.max(this.target.k, k));
    this.target.x = x;
    this.target.y = y - 30 / this.target.k;
    this.velocity = { x: 0, y: 0 };
  }

  /** Zooms by `factor` keeping the world point under a screen point still. */
  zoomAt(sx: number, sy: number, factor: number): void {
    const c = this.centre;
    const t = this.target;
    const k = Math.min(this.maxZoom, Math.max(this.minZoom, t.k * factor));
    const wx = (sx - c.x) / t.k + t.x;
    const wy = (sy - c.y) / t.k + t.y;
    this.target = { x: wx - (sx - c.x) / k, y: wy - (sy - c.y) / k, k };
    this.velocity = { x: 0, y: 0 };
    this.hold();
  }

  /** Moves the view by a screen distance, immediately. */
  panBy(dx: number, dy: number): void {
    this.current.x -= dx / this.current.k;
    this.current.y -= dy / this.current.k;
    this.target.x = this.current.x;
    this.target.y = this.current.y;
    this.hold();
  }

  /** Advances by `dt` seconds. Returns true while still moving. */
  step(dt: number, rate: number): boolean {
    if (this.velocity.x || this.velocity.y) {
      this.target.x += this.velocity.x * dt;
      this.target.y += this.velocity.y * dt;
      const decay = Math.exp(-dt * 4);
      this.velocity.x *= decay;
      this.velocity.y *= decay;
      if (Math.hypot(this.velocity.x, this.velocity.y) * this.current.k < 4) this.velocity = { x: 0, y: 0 };
    }
    this.hold();
    const f = 1 - Math.exp(-dt * rate);
    const c = this.current;
    const t = this.target;
    c.x += (t.x - c.x) * f;
    c.y += (t.y - c.y) * f;
    c.k += (t.k - c.k) * f;
    const still =
      Math.abs(t.x - c.x) * c.k < 0.05 && Math.abs(t.y - c.y) * c.k < 0.05 && Math.abs(t.k - c.k) / t.k < 1e-4 && !this.velocity.x && !this.velocity.y;
    if (still) this.current = { ...t };
    this.hold();
    return !still;
  }

  /** Applies `onGround` to both views; a fling stops where it meets the top or bottom. Every move the camera makes itself applies it. */
  hold(): void {
    if (!this.onGround || !this.height) return;
    const shift = turnOf(this.current.x) * WORLD;
    this.current.x -= shift;
    this.target.x -= shift;
    const above = this.centre.y;
    const below = this.height - above;
    this.current = holdView(this.current, above, below);
    const held = holdView(this.target, above, below);
    if (held.y !== this.target.y) this.velocity.y = 0;
    this.target = held;
  }
}

/** The closest a system is framed, in screen pixels per world unit, however few its people. */
export const MAX_FRAME_ZOOM = 2.5;

/**
 * The view that frames a system's people in the sky left free by the insets: centred, their
 * box as large as fits inside the free sky less a margin of an eighth of its smaller side all
 * round, and never closer than `max`, in screen pixels per world unit.
 */
export function frameSystem(box: Box, width: number, height: number, insets: Insets, max = MAX_FRAME_ZOOM): View {
  const w = Math.max(80, width - insets.left - insets.right);
  const h = Math.max(80, height - insets.top - insets.bottom);
  const margin = 0.125 * Math.min(w, h);
  const k = Math.min((w - 2 * margin) / Math.max(1, box.maxX - box.minX), (h - 2 * margin) / Math.max(1, box.maxY - box.minY), max);
  return { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2, k };
}

/** The box around the given stars of world x,y pairs (every star when `stars` is absent), or null when there are none. */
export function boxAround(xy: Float64Array, stars?: Iterable<number>): Box | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const take = (i: number) => {
    minX = Math.min(minX, xy[2 * i]!);
    maxX = Math.max(maxX, xy[2 * i]!);
    minY = Math.min(minY, xy[2 * i + 1]!);
    maxY = Math.max(maxY, xy[2 * i + 1]!);
  };
  if (stars) for (const i of stars) take(i);
  else for (let i = 0; i < xy.length / 2; i++) take(i);
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

/**
 * The view that frames those of `matches` among `members` by `frameSystem`, never closer than
 * `max`; null when none of the members matches.
 */
export function frameMatches(xy: Float64Array, members: readonly number[], matches: ReadonlySet<number>, width: number, height: number, insets: Insets, max: number): View | null {
  const box = boxAround(xy, members.filter((i) => matches.has(i)));
  return box && frameSystem(box, width, height, insets, max);
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** A camera journey between two views. */
export interface Journey {
  /** Seconds. */
  duration: number;
  /** The view at `t` from 0 to 1: `from` at 0, `to` at 1. */
  at(t: number): View;
}

/**
 * A smooth journey from one view to another `span` screen pixels wide: out far enough that
 * both ends could be seen at once, across, and back in. Longer journeys take longer, from
 * 1.5 to 2.5 seconds.
 */
export function journey(from: View, to: View, span: number): Journey {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const wide = (span * 0.8) / Math.max(1, distance);
  const a = Math.log(from.k);
  const b = Math.log(to.k);
  const dip = Math.min(0, Math.log(Math.min(Math.sqrt(from.k * to.k), wide)) - (a + b) / 2);
  const screens = (distance * Math.min(from.k, to.k)) / Math.max(1, span);
  return {
    duration: 1.5 + Math.min(1, Math.max(0, Math.log2(Math.max(1, screens)) / 6)),
    at(t: number): View {
      const u = Math.min(1, Math.max(0, t));
      if (u === 1) return { ...to };
      const e = ease(u);
      const across = ease(e);
      return {
        x: from.x + (to.x - from.x) * across,
        y: from.y + (to.y - from.y) * across,
        k: Math.exp(a + (b - a) * e + 4 * e * (1 - e) * dip),
      };
    },
  };
}
